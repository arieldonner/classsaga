const DailyCareLog = require("../models/DailyCareLog");
const InventoryItem = require("../models/InventoryItem");
const MathFactMastery = require("../models/MathFactMastery");
const Pet = require("../models/Pet");
const PointTransaction = require("../models/PointTransaction");
const ShopItem = require("../models/ShopItem");
const TrainingSession = require("../models/TrainingSession");
const applyLevelUps = require("../utils/applyLevelUps");
const logActivity = require("../utils/logActivity");
const {
    OPERATIONS,
    MASTERY,
    MASTERY_STREAK,
    DEMOTE_AFTER_MISSES,
    MIN_PLAUSIBLE_MS,
    TYPE_ALLOWANCE_MS,
    LATENCY_IGNORE_MS,
    recallTargetMs,
    SET_LENGTH,
    MODES,
    XP,
    ACCURACY_BONUS_MIN,
    POINTS_PER_SET,
    MAX_REWARDED_SETS_PER_DAY,
    MASTERY_REWARD_ITEM_KEY,
    TABLE_REWARD_ITEM_KEY,
    PERFECT_SET_DROPS,
} = require("../config/training");

// ---------------------------------------------------------------------------
// Facts
// ---------------------------------------------------------------------------

// Commutative operations store one record per unordered pair, so every lookup
// has to agree on which operand is `a`.
const canonical = (opDef, x, y) =>
    opDef.commutative && x > y ? { a: y, b: x } : { a: x, b: y };

// Every fact reachable from the student's selection. `focus` is the "just my
// 8s" / "1 to 5" choice; the partner operand sweeps the full range.
const buildFactPool = (opDef, focus, partnerRange) => {
    const [lo, hi] = partnerRange;
    const seen = new Set();
    const pool = [];

    focus.forEach((f) => {
        for (let partner = lo; partner <= hi; partner++) {
            const { a, b } = canonical(opDef, f, partner);
            const id = `${a}:${b}`;

            // `continue`, not `return`: inside a forEach callback a return
            // would abandon the rest of THIS focus value's partners, not just
            // skip the duplicate. That collapsed every pool to 12 facts.
            if (seen.has(id)) continue;

            seen.add(id);
            pool.push({ a, b });
        }
    });

    return pool;
};

// How badly each fact needs practice. SOLID is weighted nearly as high as
// unknown facts on purpose: a fact the student can reach but not recall is the
// entire point of the feature, and for an older student that is most of the
// table. AUTOMATIC facts still appear occasionally so recall is maintained
// rather than assumed.
const LEVEL_WEIGHTS = {
    [MASTERY.UNSEEN]: 10,
    [MASTERY.LEARNING]: 12,
    [MASTERY.SOLID]: 8,
    [MASTERY.AUTOMATIC]: 1.5,
};

const weightedPick = (candidates) => {
    const total = candidates.reduce((sum, c) => sum + c.weight, 0);
    let roll = Math.random() * total;

    for (const candidate of candidates) {
        roll -= candidate.weight;
        if (roll <= 0) return candidate;
    }

    return candidates[candidates.length - 1];
};

// Plausible wrong answers for multiple choice. Near-misses only -- offering
// 56 against 9, 23 and 71 turns recall into a sanity check.
//
// The candidates differ by operation because the MISTAKES differ. For
// multiplication and addition the classic slip is landing on the neighbouring
// row or column, so those answers make the best decoys. For division and
// subtraction the answer is just `b`, which means perturbing `a` returns the
// correct answer and the old shared implementation quietly collapsed to
// answer +/- 1. Their real confusion is different anyway: answering with the
// number you divided or subtracted BY.
const nearMisses = (opDef, a, b) => {
    const answer = opDef.answer(a, b);
    const candidates = [answer + 1, answer - 1, answer + 2, answer - 2];

    if (opDef.commutative) {
        candidates.push(
            opDef.answer(a, b + 1),
            opDef.answer(a, b - 1),
            opDef.answer(a + 1, b),
            opDef.answer(a - 1, b)
        );
    } else {
        // `a` is the divisor or the subtrahend: 56 / 8 answered as 8.
        candidates.push(a, answer + 3, answer - 3);
    }

    return candidates;
};

const buildDistractors = (opDef, a, b, count) => {
    const answer = opDef.answer(a, b);

    const picked = [];
    const used = new Set([answer]);

    // Shuffle so the same three distractors do not follow a fact around.
    nearMisses(opDef, a, b)
        .map((value) => ({ value, sort: Math.random() }))
        .sort((x, y) => x.sort - y.sort)
        .forEach(({ value }) => {
            if (picked.length >= count) return;
            if (value <= 0 || used.has(value)) return;

            used.add(value);
            picked.push(value);
        });

    // Pathological case (tiny answers, most near-misses non-positive): pad
    // upward so the question always has a full set of options.
    let pad = answer + 2;

    while (picked.length < count) {
        if (!used.has(pad)) {
            used.add(pad);
            picked.push(pad);
        }
        pad++;
    }

    return picked;
};

const shuffle = (values) =>
    values
        .map((value) => ({ value, sort: Math.random() }))
        .sort((x, y) => x.sort - y.sort)
        .map(({ value }) => value);

// Builds one question document from a canonical fact.
const buildQuestion = (opDef, mode, fact, { isRetry = false } = {}) => {
    const answer = opDef.answer(fact.a, fact.b);

    // The operands AS SHOWN, which is not the stored pair for division and
    // subtraction: those are stored by the fact they identify and asked as
    // their inverse, so (8, 7) is shown as 56 / 8, not 8 / 7.
    const [left, right] = opDef.display(fact.a, fact.b);

    // Presentation order is randomized for commutative operations: recall of
    // 8 x 7 should not depend on the 8 being on the left. Never flipped for
    // the others, where the order IS the question.
    const flip = opDef.commutative && Math.random() < 0.5;

    return {
        a: fact.a,
        b: fact.b,
        shownA: flip ? right : left,
        shownB: flip ? left : right,
        answer,
        options:
            mode === "choice"
                ? shuffle([answer, ...buildDistractors(opDef, fact.a, fact.b, MODES.choice.optionCount - 1)])
                : [],
        isRetry,
    };
};

// Picks the questions for a set, weighted toward where the student actually
// needs work and never asking the same fact twice in a row.
const generateQuestions = async ({ studentId, opDef, mode, focus, partnerRange, count = SET_LENGTH }) => {
    const pool = buildFactPool(opDef, focus, partnerRange);

    if (!pool.length) return [];

    const records = await MathFactMastery.find(
        { student: studentId, operation: opDef.key },
        { a: 1, b: 1, level: 1 }
    ).lean();

    const levelByFact = new Map(records.map((r) => [`${r.a}:${r.b}`, r.level]));

    const candidates = pool.map((fact) => {
        const level = levelByFact.get(`${fact.a}:${fact.b}`) ?? MASTERY.UNSEEN;
        return { ...fact, level, weight: LEVEL_WEIGHTS[level] };
    });

    const questions = [];
    let lastId = null;

    for (let i = 0; i < count; i++) {
        // A pool of one fact has no way to avoid repeating it.
        const eligible =
            candidates.length > 1
                ? candidates.filter((c) => `${c.a}:${c.b}` !== lastId)
                : candidates;

        const fact = weightedPick(eligible);

        lastId = `${fact.a}:${fact.b}`;
        questions.push(buildQuestion(opDef, mode, fact));
    }

    return questions;
};

// ---------------------------------------------------------------------------
// Grading
// ---------------------------------------------------------------------------

// The mastery state transition, kept pure and separate from the database so
// it can be tested directly -- in particular the rule that stops a demoted
// fact becoming a renewable source of advancement XP.
//
// `prev` is the stored counters; the return value is what they become.
const advanceMastery = (prev, { correct, fast, timed = true, canAutomate = true }) => {
    const next = {
        consecutiveCorrect: correct ? prev.consecutiveCorrect + 1 : 0,
        consecutiveMisses: correct ? 0 : (prev.consecutiveMisses ?? 0) + 1,
        level: prev.level,
        highestLevel: prev.highestLevel,
        consecutiveFast: prev.consecutiveFast,
    };

    if (!correct) {
        next.consecutiveFast = 0;
    } else if (canAutomate && timed) {
        next.consecutiveFast = fast ? prev.consecutiveFast + 1 : 0;
    }
    // Otherwise the fast streak is left untouched. Two cases land here and
    // both must be NEUTRAL rather than a reset:
    //
    //   - An untimed answer (the walk-away rule). The timing was discarded, so
    //     it should neither count for nor against the student.
    //   - A multiple-choice answer. Leaving the streak alone rather than
    //     crediting it is what stops speed in the easy mode from carrying over
    //     into a typed promotion later.

    if (correct) {
        if (canAutomate && next.consecutiveFast >= MASTERY_STREAK) {
            next.level = MASTERY.AUTOMATIC;
        } else if (next.consecutiveCorrect >= MASTERY_STREAK) {
            next.level = Math.max(prev.level, MASTERY.SOLID);
        } else {
            next.level = Math.max(prev.level, MASTERY.LEARNING);
        }
    } else if (next.consecutiveMisses >= DEMOTE_AFTER_MISSES) {
        // Missing the same fact twice in a row is real evidence it is not
        // automatic. It still never falls below LEARNING -- a bad day does not
        // erase a fact's progress.
        next.level = Math.min(Math.max(prev.level, MASTERY.LEARNING), MASTERY.SOLID);
    } else {
        // One slip is forgiven. A single wrong answer is as likely to be a
        // typo as a lapse, and that is too weak a basis for taking away
        // something the student earned.
        next.level = Math.max(prev.level, MASTERY.LEARNING);
    }

    // A mode that cannot demonstrate automaticity cannot award it -- but it
    // must not strip an Automatic the student already holds either, which is
    // what the prev.level term protects.
    next.level = Math.min(next.level, Math.max(canAutomate ? MASTERY.AUTOMATIC : MASTERY.SOLID, prev.level));

    // Advancement pays only for ground never reached before. Without this,
    // deliberately missing an automatic fact and re-earning it would pay
    // again, and the bounded-reward property the whole economy rests on
    // would be gone.
    next.advanced = next.level > prev.highestLevel;

    if (next.advanced) next.highestLevel = next.level;

    return next;
};

// XP for one graded answer. Wrong answers pay nothing -- never negative;
// there is no punishment anywhere in this loop.
const xpForAnswer = ({ correct, advanced, highestLevel }, mode) => {
    const base = !correct
        ? 0
        : advanced
            ? XP.ADVANCE
            : highestLevel >= MASTERY.AUTOMATIC
                ? XP.REVIEW
                : XP.CORRECT;

    return Math.round(base * (MODES[mode]?.xpMultiplier ?? 1));
};

// Applies one answer to the student's record of that fact.
//
// Returns what changed, so the caller can pay XP and tell the student whether
// they just made a fact automatic.
const applyAnswer = async ({ studentId, operation, fact, correct, latencyMs, submitMs, mode, student }) => {
    const record =
        (await MathFactMastery.findOne({
            student: studentId,
            operation,
            a: fact.a,
            b: fact.b,
        })) ||
        new MathFactMastery({ student: studentId, operation, a: fact.a, b: fact.b });

    // A walk-away is not a slow answer. With ADHD in the picture this happens
    // often enough that counting it as slow would quietly make the fact
    // unmasterable.
    const target = recallTargetMs(mode, student);
    const canAutomate = MODES[mode]?.canReachAutomatic ?? true;

    // Below the floor nobody could have read the question. Recorded, scored,
    // but worth nothing and moving no mastery.
    const floor = MIN_PLAUSIBLE_MS[mode] ?? 0;
    const tooFast = typeof latencyMs === "number" && latencyMs >= 0 && latencyMs < floor;

    // Either clock running past the walk-away bound discards the timing.
    const total = typeof submitMs === "number" && submitMs >= 0 ? submitMs : latencyMs;
    const timed =
        typeof latencyMs === "number" &&
        latencyMs >= 0 &&
        latencyMs <= LATENCY_IGNORE_MS &&
        (typeof total !== "number" || total <= LATENCY_IGNORE_MS);

    // Fast means the RECALL was fast and the answer actually arrived while it
    // was still fresh. The second half is what stops a digit tapped on sight,
    // a long think, and then a corrected answer from reading as instant.
    const fast =
        timed &&
        latencyMs <= target &&
        (typeof total !== "number" || total <= latencyMs + TYPE_ALLOWANCE_MS);

    record.attempts += 1;
    record.lastSeenAt = new Date();

    if (correct) {
        record.correctCount += 1;

        if (timed && (record.bestLatencyMs === null || latencyMs < record.bestLatencyMs)) {
            record.bestLatencyMs = latencyMs;
        }
    }

    const levelBefore = record.level;

    // A tap that beat the floor leaves the record exactly where it was: the
    // streaks are not advanced, and they are not reset either. Resetting would
    // punish a student whose finger slipped, and advancing would let guessing
    // buy mastery.
    if (tooFast) {
        await record.save();

        return {
            correct,
            tooFast: true,
            timed: false,
            fast: false,
            canAutomate,
            level: record.level,
            levelBefore,
            demoted: false,
            slipForgiven: false,
            highestLevel: record.highestLevel,
            advanced: false,
            consecutiveFast: record.consecutiveFast,
            consecutiveCorrect: record.consecutiveCorrect,
            xp: 0,
        };
    }

    const next = advanceMastery(
        {
            level: record.level,
            highestLevel: record.highestLevel,
            consecutiveCorrect: record.consecutiveCorrect,
            consecutiveFast: record.consecutiveFast,
            consecutiveMisses: record.consecutiveMisses,
        },
        { correct, fast, timed, canAutomate }
    );

    record.level = next.level;
    record.highestLevel = next.highestLevel;
    record.consecutiveCorrect = next.consecutiveCorrect;
    record.consecutiveFast = next.consecutiveFast;
    record.consecutiveMisses = next.consecutiveMisses;

    await record.save();

    return {
        correct,
        tooFast: false,
        timed,
        fast,
        canAutomate,
        level: next.level,
        levelBefore: levelBefore,
        // A fact sliding backwards is otherwise invisible -- the student would
        // just see the grid change later and have no idea why.
        demoted: next.level < levelBefore,
        // The slip that was forgiven. Worth saying so, because it is the only
        // moment the two-miss rule is relevant.
        slipForgiven: !correct && next.level === levelBefore && next.consecutiveMisses > 0,
        highestLevel: next.highestLevel,
        advanced: next.advanced,
        consecutiveFast: next.consecutiveFast,
        consecutiveCorrect: next.consecutiveCorrect,
        xp: xpForAnswer({ correct, advanced: next.advanced, highestLevel: next.highestLevel }, mode),
    };
};

// Pays XP to the active pet. Deliberately NOT accompanied by an activity log
// entry: the log keeps only 50 entries, and ten lines per set would bury the
// student's care and battle history inside a single practice session. The set
// summary writes one line instead.
const awardPetXp = async (studentId, xp) => {
    if (xp <= 0) return null;

    const pet = await Pet.findOne({ student: studentId, isActive: true });

    if (!pet) return null;

    pet.experience += xp;

    const leveledUp = applyLevelUps(pet);

    await pet.save();

    return { pet, leveledUp };
};

// ---------------------------------------------------------------------------
// Set completion
// ---------------------------------------------------------------------------

// The cake. Looked up by the stable `key` rather than by display name, with a
// one-time self-heal for an item that predates that field: matching on name is
// how the existing shop item gets adopted, and the key is then written so the
// name never matters again. No migration script runs against pilot data.
const findRewardItem = async (key) => {
    const byKey = await ShopItem.findOne({ key });

    if (byKey) return byKey;

    const byName = await ShopItem.findOne({
        name: new RegExp(`^${key}$`, "i"),
        itemType: "consumable",
    });

    if (!byName) return null;

    byName.key = key;
    await byName.save();

    return byName;
};

// Hands over one reward item. Called when a fact first becomes AUTOMATIC.
//
// No idempotency guard is needed here, and that is not an oversight: the
// caller fires this only on `advanced && level === AUTOMATIC`, and `advanced`
// is derived from the high-water mark, which by construction can cross into
// AUTOMATIC exactly once per fact. The guard that stops the regrind exploit is
// the same guard that stops a second cake.
const grantRewardItem = async (studentId, key = MASTERY_REWARD_ITEM_KEY) => {
    const rewardItem = await findRewardItem(key);

    if (!rewardItem) {
        // Never worth failing the student's action over. It only means no
        // ShopItem carries this key yet.
        console.warn(`[training] reward item "${key}" not found; skipping item grant`);
        return null;
    }

    await InventoryItem.findOneAndUpdate(
        { student: studentId, shopItem: rewardItem._id },
        { $inc: { quantity: 1 }, $setOnInsert: { student: studentId, shopItem: rewardItem._id } },
        { upsert: true }
    );

    return { key: rewardItem.key, name: rewardItem.name, imageKey: rewardItem.imageKey };
};

// Did this answer finish a whole times table?
//
// Checked only when a fact has just become automatic, and only for the two
// numbers that fact belongs to -- 8 x 7 can complete the 8s or the 7s and
// nothing else. Two counts rather than a sweep of all twelve tables.
const tablesCompletedBy = async (studentId, operation, fact) => {
    const opDef = OPERATIONS[operation];

    if (!opDef) return [];

    // Which tables this fact could have finished.
    //
    // For a commutative operation it belongs to two: 8 x 7 sits in the 8s and
    // the 7s. For division and subtraction it belongs to ONE -- (a, b) is
    // "divide by a, answer b", so it is in the a table and has nothing to do
    // with the b table. Checking b there would test a row this fact is not
    // even a member of.
    const candidates = opDef.commutative ? new Set([fact.a, fact.b]) : new Set([fact.a]);

    const finished = [];

    for (const value of candidates) {
        const facts = opDef.selectable.map((partner) => canonical(opDef, value, partner));
        const unique = [...new Map(facts.map((f) => [`${f.a}:${f.b}`, f])).values()];

        const automatic = await MathFactMastery.countDocuments({
            student: studentId,
            operation,
            highestLevel: MASTERY.AUTOMATIC,
            $or: unique.map((f) => ({ a: f.a, b: f.b })),
        });

        if (automatic === unique.length) finished.push(value);
    }

    return finished;
};

// One roll on the perfect-set table. Returns what was granted, if anything.
const rollPerfectSetDrop = async (studentId) => {
    let roll = Math.random();

    for (const { key, chance } of PERFECT_SET_DROPS) {
        if (roll < chance) {
            if (key) return grantRewardItem(studentId, key);

            // A null key means "any active consumable", so the drop stays
            // interesting as the shop grows rather than naming one item here.
            const pool = await ShopItem.find({ itemType: "consumable", isActive: true });

            if (!pool.length) return null;

            const pick = pool[Math.floor(Math.random() * pool.length)];

            await InventoryItem.findOneAndUpdate(
                { student: studentId, shopItem: pick._id },
                { $inc: { quantity: 1 }, $setOnInsert: { student: studentId, shopItem: pick._id } },
                { upsert: true }
            );

            return { key: pick.key, name: pick.name, imageKey: pick.imageKey };
        }

        roll -= chance;
    }

    return null;
};

// Grants the rewards for a finished set.
//
// Order matters. The session's `rewardGranted` flag is claimed FIRST, in the
// filter of the update that sets it, so a double-submitted final answer loses
// the race instead of paying twice -- the same lock pattern as the achievement
// earn record. Only after the claim succeeds does anything get handed over.
const completeSet = async ({ session, student, dateKey }) => {
    const claimed = await TrainingSession.findOneAndUpdate(
        { _id: session._id, student: student._id, rewardGranted: false },
        { $set: { rewardGranted: true, completedAt: session.completedAt ?? new Date() } },
        { new: true }
    );

    // Someone else already paid for this set.
    if (!claimed) return null;

    const answered = session.questions.filter((q) => q.correct !== null);
    const correctCount = answered.filter((q) => q.correct).length;
    const accuracy = answered.length ? correctCount / answered.length : 0;
    const advancedCount = answered.filter((q) => q.advanced).length;
    const automaticFacts = answered
        .filter((q) => q.advanced && q.levelAfter === MASTERY.AUTOMATIC)
        // a and b identify the fact; shownA and shownB are how it was ASKED,
        // which is what the summary has to print. Sending only the stored pair
        // had the list render a division fact as "8 / 7 = 7" instead of
        // "56 / 8 = 7" -- the same slip the teacher's needs-work chips had.
        .map((q) => ({
            a: q.a,
            b: q.b,
            shownA: q.shownA,
            shownB: q.shownB,
            answer: q.answer,
        }));
    const automaticCount = automaticFacts.length;

    // The day record. Upserted without the cap filter first, so the
    // conditional increment below has a document to act on.
    await DailyCareLog.findOneAndUpdate(
        { student: student._id, dateKey },
        { $setOnInsert: { student: student._id, dateKey } },
        { upsert: true }
    );

    // Conditional increment IS the cap. Doing it as one atomic filtered update
    // means two sets finishing at the same moment cannot both slip past the
    // daily limit.
    const paidDay = await DailyCareLog.findOneAndUpdate(
        { student: student._id, dateKey, trainingSetsRewarded: { $lt: MAX_REWARDED_SETS_PER_DAY } },
        { $inc: { trainingSetsRewarded: 1, trainingPoints: POINTS_PER_SET } },
        { new: true }
    );

    const pointsAwarded = paidDay ? POINTS_PER_SET : 0;
    const pointsCapped = !paidDay;

    // The accuracy bonus rides the SAME daily cap as the points and the cake,
    // because all three are set-completion rewards.
    //
    // Without this, XP was effectively uncapped: a student who had already
    // automated the table could run set after set of review and collect
    // roughly 300 XP a day against the 35 available from every other activity
    // combined -- a grind, just denominated in pet levels instead of points.
    // Per-answer XP stays uncapped, so practice beyond the cap still pays at
    // about the rate of a daily battle, and the big payouts stay bounded by
    // the curriculum.
    const bonusXp =
        paidDay && accuracy >= ACCURACY_BONUS_MIN
            ? Math.round(XP.ACCURACY_BONUS * (MODES[session.mode]?.xpMultiplier ?? 1))
            : 0;

    await DailyCareLog.updateOne(
        { student: student._id, dateKey },
        { $inc: { trainingSetsCompleted: 1, trainingXp: bonusXp } }
    );

    if (pointsAwarded > 0) {
        student.points += pointsAwarded;
        await student.save();

        await PointTransaction.create({
            student: student._id,
            amount: pointsAwarded,
            reason: `Training set complete (${correctCount}/${answered.length})`,
            type: "training",
        });
    }

    // Items earned DURING the set (a token per fact made automatic) were
    // granted answer by answer; the summary just counts them.
    const itemsAwarded = answered.filter((q) => q.itemKey).length;

    // A perfect set gets one roll -- but only while the day still has
    // point-earning sets left, so it cannot be farmed by replaying sets.
    const perfectAll = answered.length === session.questions.length && correctCount === answered.length;
    const perfectDrop = perfectAll && paidDay ? await rollPerfectSetDrop(student._id) : null;

    // The pet is loaded once here, because the set's summary line must be
    // written whether or not there is a bonus to pay. Routing this through
    // awardPetXp meant a capped day (bonus of 0) returned null and the set
    // silently left no trace in the activity log at all.
    const pet = await Pet.findOne({ student: student._id, isActive: true });
    let leveledUp = false;

    if (pet) {
        if (bonusXp > 0) {
            pet.experience += bonusXp;
            leveledUp = applyLevelUps(pet);
        }

        // One log entry per set, not per question: the log keeps only 50
        // entries, and ten lines per set would bury the student's care and
        // battle history inside a single practice session.
        const parts = [`Training: ${correctCount}/${answered.length} correct`];

        if (automaticCount > 0) {
            parts.push(`${automaticCount} fact${automaticCount === 1 ? "" : "s"} automatic`);
        } else if (advancedCount > 0) {
            parts.push(`${advancedCount} fact${advancedCount === 1 ? "" : "s"} improved`);
        }

        if (bonusXp > 0) parts.push(`Accuracy bonus XP +${bonusXp}`);
        if (pointsAwarded > 0) parts.push(`+${pointsAwarded} pts`);

        logActivity(pet, parts.join(" • "), "reward");

        if (leveledUp) {
            logActivity(pet, `Level Up! ${pet.name} reached Level ${pet.level}`, "reward");
        }

        await pet.save();
    }

    const totalXp = session.questions.reduce((sum, q) => sum + (q.xpAwarded || 0), 0) + bonusXp;

    // Flawless requires the whole set, not just a perfect run of whatever
    // happened to be answered.
    const perfect = perfectAll;

    await TrainingSession.updateOne(
        { _id: session._id },
        {
            $set: {
                perfect,
                "awarded.points": pointsAwarded,
                "awarded.xp": totalXp,
                "awarded.items": itemsAwarded,
                "awarded.pointsCapped": pointsCapped,
            },
        }
    );

    return {
        correctCount,
        total: answered.length,
        accuracy,
        perfect,
        bestStreak: session.bestStreak,
        tooFastCount: answered.filter((q) => q.tooFast).length,
        advancedCount,
        automaticCount,
        automaticFacts,
        pointsAwarded,
        // The balance after the award, not the delta. `pointsAwarded` tells the
        // summary what to celebrate; this tells the navbar what to show, and
        // the client has no other way to learn it -- its copy of the user comes
        // from localStorage and only changes when a response updates it.
        points: student.points,
        pointsCapped,
        bonusXp,
        totalXp,
        itemsAwarded,
        perfectDrop,
        leveledUp,
        setsRewardedToday: paidDay?.trainingSetsRewarded ?? MAX_REWARDED_SETS_PER_DAY,
    };
};

// ---------------------------------------------------------------------------
// Progress surfaces
// ---------------------------------------------------------------------------

// The mastery grid: every fact in the operation's selectable range with its
// current standing. This is the motivating surface for an older student --
// seeing "54 of 78 automatic" is progress toward a real finish line, which is
// the honest version of the bounded-reward property the economy depends on.
const buildGrid = async (studentId, operationKey) => {
    const opDef = OPERATIONS[operationKey];

    if (!opDef) return null;

    const records = await MathFactMastery.find(
        { student: studentId, operation: operationKey },
        { a: 1, b: 1, level: 1, highestLevel: 1, bestLatencyMs: 1 }
    ).lean();

    const byFact = new Map(records.map((r) => [`${r.a}:${r.b}`, r]));
    const values = opDef.selectable;

    const cells = [];
    const counts = { 0: 0, 1: 0, 2: 0, 3: 0 };

    values.forEach((x) => {
        values.forEach((y) => {
            // Upper triangle only for a commutative operation: the lower half
            // would be the same facts mirrored.
            if (opDef.commutative && y < x) return;

            const { a, b } = canonical(opDef, x, y);
            const record = byFact.get(`${a}:${b}`);
            const level = record?.level ?? MASTERY.UNSEEN;

            counts[level] += 1;

            const [left, right] = opDef.display(a, b);

            cells.push({
                a,
                b,
                level,
                highestLevel: record?.highestLevel ?? MASTERY.UNSEEN,
                bestLatencyMs: record?.bestLatencyMs ?? null,
                answer: opDef.answer(a, b),
                // The fact as it is asked, so a tooltip reads "56 / 8" rather
                // than the stored pair "8, 7".
                question: `${left} ${opDef.symbol} ${right}`,
            });
        });
    });

    return {
        operation: operationKey,
        name: opDef.name,
        symbol: opDef.symbol,
        values,
        cells,
        counts,
        total: cells.length,
        automatic: counts[MASTERY.AUTOMATIC],
        // The grid has to know this. A commutative operation stores one record
        // per unordered pair, so the component mirrors the upper triangle;
        // division and subtraction store every ordered pair and must be read
        // straight. Mirroring those would show the wrong cell's progress.
        commutative: Boolean(opDef.commutative),
        // What the axes mean, which differs per operation: for division a row
        // is the divisor and a column is the quotient.
        rowLabel: opDef.gridRowLabel ?? "",
        colLabel: opDef.gridColLabel ?? "",
    };
};

module.exports = {
    canonical,
    grantRewardItem,
    tablesCompletedBy,
    rollPerfectSetDrop,
    advanceMastery,
    xpForAnswer,
    buildFactPool,
    generateQuestions,
    buildQuestion,
    applyAnswer,
    awardPetXp,
    completeSet,
    buildGrid,
};
