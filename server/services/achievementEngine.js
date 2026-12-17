const mongoose = require("mongoose");

const AchievementEarn = require("../models/AchievementEarn");
const BattleState = require("../models/BattleState");
const DailyCareLog = require("../models/DailyCareLog");
const InventoryItem = require("../models/InventoryItem");
const Pet = require("../models/Pet");
const MathFactMastery = require("../models/MathFactMastery");
const PointTransaction = require("../models/PointTransaction");
const TrainingSession = require("../models/TrainingSession");
const User = require("../models/User");
const { ACHIEVEMENTS, TIER_NAMES, TIER_COLORS } = require("../config/achievements");
const { MASTERY } = require("../config/training");
const { levelFromTotalXp, petLifetimeXp } = require("../utils/getStudentLevel");

const MAX_LOG_ENTRIES = 50;

// Achievements are derived from CURRENT STATE rather than from events. That
// means a student who has been playing since before achievements existed earns
// everything their history already justifies the first time this runs -- no
// backfill script, nothing destructive against live pilot data. It also means a
// new achievement added later retro-awards itself, and an evaluation bug
// self-heals on the next run.
const gatherMetrics = async (studentId) => {
    // aggregate() does not cast strings to ObjectId the way find() does, so a
    // raw string here would silently match nothing.
    const sid = new mongoose.Types.ObjectId(String(studentId));

    const [careAgg, pets, battle, itemsOwned, pointAgg, factsByOp, perfectSets] = await Promise.all([
        // One pass over DailyCareLog feeds three different families.
        DailyCareLog.aggregate([
            { $match: { student: sid } },
            {
                $group: {
                    _id: null,
                    activeDays: { $sum: 1 },
                    // $max of the counter and the boolean: logs written
                    // before the counters existed have no count field, and the
                    // boolean is the only record that a free action happened.
                    // Taking the larger is correct in every mix of the two.
                    careActions: {
                        $sum: {
                            $add: [
                                { $max: [{ $ifNull: ["$feedCount", 0] }, { $cond: ["$feedUsed", 1, 0] }] },
                                { $max: [{ $ifNull: ["$playCount", 0] }, { $cond: ["$playUsed", 1, 0] }] },
                                { $max: [{ $ifNull: ["$brushCount", 0] }, { $cond: ["$brushUsed", 1, 0] }] },
                            ],
                        },
                    },
                    trainingQuestions: { $sum: { $ifNull: ["$trainingQuestions", 0] } },
                    perfectDays: {
                        $sum: {
                            $cond: [
                                { $and: ["$feedUsed", "$playUsed", "$brushUsed"] },
                                1,
                                0,
                            ],
                        },
                    },
                },
            },
        ]),
        Pet.find({ student: studentId }, { level: 1, experience: 1 }).lean(),
        BattleState.findOne({ student: studentId }).select("monsterIndex"),
        InventoryItem.countDocuments({ student: studentId, quantity: { $gt: 0 } }),
        // Only teacher awards count toward Classroom Star -- login bonuses and
        // achievement payouts must not inflate it.
        PointTransaction.aggregate([
            { $match: { student: sid, type: "award" } },
            { $group: { _id: null, total: { $sum: "$amount" } } },
        ]),
        // Grouped by operation, because the achievements are now per
        // operation -- a single total let addition facts advance a
        // multiplication achievement.
        //
        // highestLevel, not level: a fact demoted by a later slip must not
        // contradict an earn record that can never be revoked.
        MathFactMastery.aggregate([
            { $match: { student: sid, highestLevel: MASTERY.AUTOMATIC } },
            { $group: { _id: "$operation", count: { $sum: 1 } } },
        ]),
        TrainingSession.countDocuments({ student: sid, perfect: true }),
    ]);

    const care = careAgg[0] ?? {};

    // Student level is derived here from the same pets query rather than
    // calling getStudentLevel(), which would repeat the lookup.
    const totalXp = pets.reduce((sum, pet) => sum + petLifetimeXp(pet), 0);

    const automaticBy = Object.fromEntries(factsByOp.map((row) => [row._id, row.count]));

    return {
        careActions: care.careActions ?? 0,
        perfectDays: care.perfectDays ?? 0,
        activeDays: care.activeDays ?? 0,
        studentLevel: levelFromTotalXp(totalXp).level,
        petsOwned: pets.length,
        monsterIndex: battle?.monsterIndex ?? 0,
        itemsOwned,
        pointsEarned: pointAgg[0]?.total ?? 0,
        trainingQuestions: care.trainingQuestions ?? 0,
        factsAdd: automaticBy.add ?? 0,
        factsSub: automaticBy.sub ?? 0,
        factsMul: automaticBy.mul ?? 0,
        factsDiv: automaticBy.div ?? 0,
        perfectSets,
    };
};

// Placeholder until the exclusive art exists. Every definition currently has
// cosmeticKey null, so this never runs yet. When it does, it should upsert an
// InventoryItem against a ShopItem marked isActive:false -- inactive keeps it
// out of both the shop and battle drops, while inventory and equip ignore the
// flag, so it stays exclusive but fully usable.
const grantCosmetic = async (studentId, cosmeticKey) => {
    console.warn(
        `[achievements] cosmetic "${cosmeticKey}" for ${studentId} not granted: no art wired up yet`
    );
};

const evaluate = async (studentId) => {
    const metrics = await gatherMetrics(studentId);
    const existing = await AchievementEarn.find({ student: studentId });

    // No prior records means this student predates achievements, so the unlocks
    // below are a backfill rather than something they just did. The client
    // shows one summary instead of a screenful of toasts.
    const firstEvaluation = existing.length === 0;

    const byId = new Map(existing.map((e) => [`${e.key}:${e.tier}`, e]));

    const unlocked = [];
    const logEntries = [];
    // Built in the reconcile step rather than from `unlocked`, so a tier whose
    // payout is raised after the fact still produces a history entry for the
    // difference instead of silently topping up the balance.
    const transactions = [];
    let pointsToGrant = 0;

    for (const def of ACHIEVEMENTS) {
        const value = metrics[def.metric] ?? 0;

        for (let i = 0; i < def.tiers.length; i++) {
            const tier = def.tiers[i];
            const tierNum = i + 1;

            // Tiers ascend, so the first one not met ends this family.
            if (value < tier.threshold) break;

            const id = `${def.key}:${tierNum}`;
            const earn = byId.get(id);

            if (!earn) {
                try {
                    // The earn record goes in BEFORE any reward. Its unique
                    // index is the lock: granting first and crashing here would
                    // pay again on the next run.
                    await AchievementEarn.create({
                        student: studentId,
                        key: def.key,
                        tier: tierNum,
                        granted: { points: 0, cosmeticKey: null },
                    });
                } catch (err) {
                    // A concurrent evaluation already created it and owns the
                    // payout.
                    if (err.code === 11000) continue;
                    throw err;
                }

                unlocked.push({
                    key: def.key,
                    name: def.name,
                    icon: def.icon,
                    tier: tierNum,
                    tierName: TIER_NAMES[i],
                    tierColor: TIER_COLORS[i],
                    points: tier.points ?? 0,
                });

                logEntries.push({
                    text: `Achievement unlocked: ${def.name} (${TIER_NAMES[i]})`,
                    type: "reward",
                    at: new Date(),
                });
            }

            // Reconcile what has actually been handed over against what the
            // definition currently promises. This covers a brand new earn and
            // an old one whose tier gained a reward after the fact.
            const already = earn?.granted ?? { points: 0, cosmeticKey: null };

            if ((tier.points ?? 0) > (already.points ?? 0)) {
                const delta = tier.points - (already.points ?? 0);
                pointsToGrant += delta;

                transactions.push({
                    student: studentId,
                    amount: delta,
                    reason: `${def.name} (${TIER_NAMES[i]})`,
                    type: "achievement",
                    classroom: null,
                });

                await AchievementEarn.updateOne(
                    { student: studentId, key: def.key, tier: tierNum },
                    { $set: { "granted.points": tier.points } }
                );
            }

            if (tier.cosmeticKey && !already.cosmeticKey) {
                await grantCosmetic(studentId, tier.cosmeticKey);
                await AchievementEarn.updateOne(
                    { student: studentId, key: def.key, tier: tierNum },
                    { $set: { "granted.cosmeticKey": tier.cosmeticKey } }
                );
                // Deliberately not toasted: a cosmetic backfilled onto an old
                // earn lands quietly in inventory, but the log records it.
                logEntries.push({
                    text: `New reward added for ${def.name} (${TIER_NAMES[i]})`,
                    type: "reward",
                    at: new Date(),
                });
            }
        }
    }

    if (pointsToGrant > 0) {
        // $inc rather than read-modify-write: a battle reward or login bonus
        // landing at the same moment would otherwise clobber one of the two.
        await User.findByIdAndUpdate(studentId, { $inc: { points: pointsToGrant } });

        // One transaction per achievement so the student's activity reads
        // "Caretaker (Bronze) +10" instead of an opaque lump sum. classroom
        // stays null, which is what keeps these out of the teacher's classroom
        // insights -- that aggregation matches on classroom id.
        await PointTransaction.insertMany(transactions);
    }

    if (logEntries.length) {
        // Atomic push with a server-side cap. logActivity() mutates in memory
        // and needs pet.save(), which would clobber a concurrent care action
        // writing the same log.
        await Pet.updateOne(
            { student: studentId, isActive: true },
            { $push: { activityLog: { $each: logEntries, $slice: -MAX_LOG_ENTRIES } } }
        );
    }

    return { metrics, unlocked, firstEvaluation, pointsGranted: pointsToGrant };
};

// Shapes the full board for the achievements page: every family, every tier,
// earned state and progress toward the next one.
const buildBoard = async (studentId, metrics) => {
    const earned = await AchievementEarn.find({ student: studentId });
    const byId = new Map(earned.map((e) => [`${e.key}:${e.tier}`, e]));

    return ACHIEVEMENTS.map((def) => {
        const value = metrics[def.metric] ?? 0;

        return {
            key: def.key,
            name: def.name,
            icon: def.icon,
            // Which lane this family is shown in. Display only -- see THEMES
            // in config/achievements.js.
            theme: def.theme,
            value,
            tiers: def.tiers.map((tier, i) => {
                const earn = byId.get(`${def.key}:${i + 1}`);
                return {
                    tier: i + 1,
                    tierName: TIER_NAMES[i],
                    tierColor: TIER_COLORS[i],
                    threshold: tier.threshold,
                    points: tier.points ?? 0,
                    // Lets the page show a reward marker on a tier that also
                    // carries an exclusive cosmetic, once the art exists.
                    cosmetic: Boolean(tier.cosmeticKey),
                    description: def.describe(tier.threshold),
                    earned: Boolean(earn),
                    earnedAt: earn?.earnedAt ?? null,
                    progress: Math.min(value / tier.threshold, 1),
                };
            }),
        };
    });
};

module.exports = { evaluate, gatherMetrics, buildBoard };
