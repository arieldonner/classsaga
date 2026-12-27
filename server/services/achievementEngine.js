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
                    // A concurrent evaluation already recorded this unlock, so
                    // this one must not report it a second time.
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

            // NOTHING is paid out here. What a tier owes is the gap between
            // its definition and the earn record's `granted`, and closing that
            // gap is claimRewards' job -- see the note on it below.
        }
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

    return { metrics, unlocked, firstEvaluation };
};

// What a tier still owes: the gap between what its definition promises and what
// the earn record says was actually handed over.
//
// This gap is the ENTIRE representation of "earned but not collected". No extra
// flag exists, and none is wanted: `granted` is already documented as what was
// handed over rather than what was promised, so a tier whose payout is raised
// after the fact simply becomes claimable again, and a student who predates
// claiming has granted.points equal to the definition and owes nothing.
const owedBy = (tier, earn) => ({
    points: Math.max(0, (tier.points ?? 0) - (earn?.granted?.points ?? 0)),
    cosmeticKey:
        tier.cosmeticKey && !earn?.granted?.cosmeticKey ? tier.cosmeticKey : null,
});

const hasOwed = (owed) => owed.points > 0 || Boolean(owed.cosmeticKey);

// Hands over everything a student has earned but not yet collected.
//
// Unlocking and being paid are deliberately separate. evaluate() writes the
// earn record the moment a threshold is met, which happens on whatever page the
// student was on -- attachAchievements runs on every student mutation -- so the
// payout used to land silently in a balance nobody was looking at. Now it waits
// here until the student comes and takes it, which is the part they can see.
//
// `targets` limits the claim to specific tiers; omit it to take everything.
//
// The conditional update IS the lock, the same way the battle token spend is:
// the filter requires granted.points to still be short of what the definition
// promises, so two clicks racing each other cannot both pay out. The loser
// matches no document and walks away with nothing.
const claimRewards = async (studentId, targets = null) => {
    const wanted = targets && new Set(targets.map((t) => `${t.key}:${t.tier}`));
    const earns = await AchievementEarn.find({ student: studentId });
    const byId = new Map(earns.map((e) => [`${e.key}:${e.tier}`, e]));

    const claimed = [];
    const transactions = [];
    let pointsToGrant = 0;

    for (const def of ACHIEVEMENTS) {
        for (let i = 0; i < def.tiers.length; i++) {
            const tier = def.tiers[i];
            const tierNum = i + 1;
            const id = `${def.key}:${tierNum}`;

            if (wanted && !wanted.has(id)) continue;

            // No earn record means the tier was never reached. Claiming cannot
            // create one: a request naming an unearned tier gets nothing.
            const earn = byId.get(id);
            if (!earn) continue;

            const owed = owedBy(tier, earn);
            if (!hasOwed(owed)) continue;

            if (owed.points > 0) {
                const before = await AchievementEarn.findOneAndUpdate(
                    {
                        student: studentId,
                        key: def.key,
                        tier: tierNum,
                        "granted.points": { $lt: tier.points },
                    },
                    { $set: { "granted.points": tier.points } },
                    // The PRE-update document, so the delta is what this call
                    // actually closed rather than what it set out to close.
                    { new: false }
                );

                if (!before) continue;

                pointsToGrant += tier.points - (before.granted?.points ?? 0);

                transactions.push({
                    student: studentId,
                    amount: tier.points - (before.granted?.points ?? 0),
                    reason: `${def.name} (${TIER_NAMES[i]})`,
                    type: "achievement",
                    classroom: null,
                });
            }

            if (owed.cosmeticKey) {
                const before = await AchievementEarn.findOneAndUpdate(
                    {
                        student: studentId,
                        key: def.key,
                        tier: tierNum,
                        "granted.cosmeticKey": null,
                    },
                    { $set: { "granted.cosmeticKey": owed.cosmeticKey } },
                    { new: false }
                );

                if (before) await grantCosmetic(studentId, owed.cosmeticKey);
            }

            claimed.push({
                key: def.key,
                name: def.name,
                icon: def.icon,
                tier: tierNum,
                tierName: TIER_NAMES[i],
                tierColor: TIER_COLORS[i],
                points: owed.points,
            });
        }
    }

    // The balance AFTER the increment, so the caller can hand the client a
    // number to display. Without it the navbar keeps rendering whatever was in
    // localStorage at login: the points really move, the student just cannot
    // see them move, which reads exactly like a payment that failed.
    //
    // Null when nothing was owed. A double-click pays nothing on its second
    // press, and that press must not overwrite the display.
    let newBalance = null;

    if (pointsToGrant > 0) {
        // $inc rather than read-modify-write: a battle reward or login bonus
        // landing at the same moment would otherwise clobber one of the two.
        // `new: true` costs nothing extra and saves a second read.
        const updated = await User.findByIdAndUpdate(
            studentId,
            { $inc: { points: pointsToGrant } },
            { new: true, select: "points" }
        );

        newBalance = updated?.points ?? null;

        // One transaction per achievement so the student's activity reads
        // "Caretaker (Bronze) +10" instead of an opaque lump sum. classroom
        // stays null, which is what keeps these out of the teacher's classroom
        // insights -- that aggregation matches on classroom id.
        await PointTransaction.insertMany(transactions);
    }

    return { claimed, pointsGranted: pointsToGrant, points: newBalance };
};

// The rewards sitting unclaimed, as notification items.
//
// Deliberately cheap: one indexed query on the earn records and no metric
// gathering at all. The navbar asks for this on every page load, so it must not
// cost what the achievements page costs.
//
// It also does NOT evaluate, which means a threshold crossed since the last
// mutation is not listed here. That is the right trade: evaluation already runs
// on every student mutation, and the client adds newly unlocked tiers from the
// same event that fires the toast.
const pendingRewardItems = async (studentId) => {
    const earns = await AchievementEarn.find(
        { student: studentId },
        { key: 1, tier: 1, granted: 1, earnedAt: 1 }
    ).lean();

    const byId = new Map(earns.map((e) => [`${e.key}:${e.tier}`, e]));
    const items = [];

    for (const def of ACHIEVEMENTS) {
        for (let i = 0; i < def.tiers.length; i++) {
            const earn = byId.get(`${def.key}:${i + 1}`);
            if (!earn) continue;

            const owed = owedBy(def.tiers[i], earn);
            if (!hasOwed(owed)) continue;

            items.push({
                key: def.key,
                tier: i + 1,
                name: def.name,
                tierName: TIER_NAMES[i],
                tierColor: TIER_COLORS[i],
                icon: def.icon,
                points: owed.points,
                at: earn.earnedAt ?? null,
            });
        }
    }

    return items;
};

// What a tier pays, described for display.
//
// Returned as a LIST so the page renders whatever a tier happens to carry
// rather than knowing the kinds itself. Points are the only reward today;
// when items, shop unlocks or titles are added to the tier definitions, they
// are appended here and the page needs no change.
//
// `short` is what fits under a badge, `label` is the full phrase for the
// tooltip and the next-up line.
const describeRewards = (tier) => {
    const rewards = [];

    if ((tier.points ?? 0) > 0) {
        rewards.push({
            kind: "points",
            icon: "bi-coin",
            short: String(tier.points),
            label: `${tier.points} points`,
        });
    }

    if (tier.cosmeticKey) {
        rewards.push({
            kind: "cosmetic",
            icon: "bi-gift-fill",
            short: "Item",
            label: "Exclusive item",
        });
    }

    return rewards;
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
                const owed = owedBy(tier, earn);

                return {
                    tier: i + 1,
                    tierName: TIER_NAMES[i],
                    tierColor: TIER_COLORS[i],
                    threshold: tier.threshold,
                    points: tier.points ?? 0,
                    rewards: describeRewards(tier),
                    // Earned but not yet collected. An unearned tier is never
                    // claimable however short `granted` looks.
                    claimable: Boolean(earn) && hasOwed(owed),
                    owedPoints: earn ? owed.points : 0,
                    description: def.describe(tier.threshold),
                    earned: Boolean(earn),
                    earnedAt: earn?.earnedAt ?? null,
                    progress: Math.min(value / tier.threshold, 1),
                };
            }),
        };
    });
};

module.exports = {
    evaluate,
    gatherMetrics,
    buildBoard,
    claimRewards,
    pendingRewardItems,
};
