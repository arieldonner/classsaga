const express = require("express");
const router = express.Router();

const MathFactMastery = require("../models/MathFactMastery");
const User = require("../models/User");
const TrainingSession = require("../models/TrainingSession");
const { protect } = require("../middleware/authMiddleware");
const getTodayDateKey = require("../utils/getTodayDateKey");
const { XP_PER_LEVEL } = require("../utils/getStudentLevel");
const teacherOwnsStudent = require("../utils/teacherOwnsStudent");
const DailyCareLog = require("../models/DailyCareLog");
const {
    OPERATIONS,
    DEFAULT_OPERATION,
    MASTERY,
    MASTERY_NAMES,
    MASTERY_STREAK,
    MIN_PLAUSIBLE_MS,
    TABLE_REWARD_ITEM_KEY,
    streakBonusFor,
    MODES,
    DEFAULT_MODE,
    SET_LENGTH,
    POINTS_PER_SET,
    MAX_REWARDED_SETS_PER_DAY,
    MAX_POINTS_PER_DAY,
    recallTargetMs,
    masteryCriteria,
} = require("../config/training");
const {
    generateQuestions,
    buildQuestion,
    applyAnswer,
    awardPetXp,
    grantRewardItem,
    tablesCompletedBy,
    completeSet,
    buildGrid,
} = require("../services/trainingService");

// How many questions ahead a missed fact is requeued. Far enough that the
// answer is not still on screen, near enough to be the same sitting. This is
// where most of the actual learning happens -- a fact you just missed and then
// retrieved is the one that sticks.
const RETRY_GAP = 2;

const studentsOnly = (req, res) => {
    if (req.user.role !== "student") {
        res.status(403).json({ message: "Only students can train." });
        return false;
    }
    return true;
};

// The client must never receive the answer key for a question it has not
// answered yet. Grading is server-side precisely so the payout cannot be
// faked, and shipping the answers would hand that back.
const publicQuestion = (q, index) => ({
    index,
    shownA: q.shownA,
    shownB: q.shownB,
    options: q.options,
    isRetry: q.isRetry,
    answered: q.correct !== null,
    // Only ever present for a question already graded.
    ...(q.correct !== null
        ? {
              answer: q.answer,
              response: q.response,
              correct: q.correct,
              levelAfter: q.levelAfter,
              advanced: q.advanced,
              xpAwarded: q.xpAwarded,
              timed: q.timed,
          }
        : {}),
});

const publicSession = (session) => ({
    id: session._id,
    operation: session.operation,
    mode: session.mode,
    focus: session.focus,
    partnerRange: session.partnerRange,
    cursor: session.cursor,
    length: session.questions.length,
    completedAt: session.completedAt,
    questions: session.questions.map(publicQuestion),
});

const dailyStatus = (log) => {
    const setsRewarded = log?.trainingSetsRewarded ?? 0;

    return {
        setsCompleted: log?.trainingSetsCompleted ?? 0,
        setsRewarded,
        setsRewardableLeft: Math.max(0, MAX_REWARDED_SETS_PER_DAY - setsRewarded),
        pointsEarned: log?.trainingPoints ?? 0,
        pointsMax: MAX_POINTS_PER_DAY,
        questionsAnswered: log?.trainingQuestions ?? 0,
    };
};

// What the student can choose, plus where they stand today. One call so the
// setup screen does not have to stitch three together.
router.get("/options", protect, async (req, res) => {
    try {
        if (!studentsOnly(req, res)) return;

        const log = await DailyCareLog.findOne({
            student: req.user._id,
            dateKey: getTodayDateKey(),
        }).lean();

        res.json({
            operations: Object.values(OPERATIONS).map((op) => ({
                key: op.key,
                name: op.name,
                symbol: op.symbol,
                // How the number picker should read: "times table", "divide
                // by", "add", "subtract".
                focusLabel: op.focusLabel,
                commutative: Boolean(op.commutative),
                selectable: op.selectable,
                partnerRange: op.partnerRange,
            })),
            modes: Object.values(MODES).map((m) => ({
                key: m.key,
                name: m.name,
                optionCount: m.optionCount ?? null,
                canReachAutomatic: m.canReachAutomatic ?? true,
            })),
            defaults: {
                operation: DEFAULT_OPERATION,
                mode: DEFAULT_MODE,
                setLength: SET_LENGTH,
            },
            rewards: {
                pointsPerSet: POINTS_PER_SET,
                maxRewardedSetsPerDay: MAX_REWARDED_SETS_PER_DAY,
                maxPointsPerDay: MAX_POINTS_PER_DAY,
            },
            masteryNames: MASTERY_NAMES,
            masteryCriteria: masteryCriteria(req.user),
            setLength: SET_LENGTH,
            // So the XP bar does not hardcode the level size client-side.
            xpPerLevel: XP_PER_LEVEL,
            today: dailyStatus(log),
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to load training options." });
    }
});

// Start a set.
router.post("/session", protect, async (req, res) => {
    try {
        if (!studentsOnly(req, res)) return;

        const operationKey = req.body.operation ?? DEFAULT_OPERATION;
        const opDef = OPERATIONS[operationKey];

        if (!opDef) {
            return res.status(400).json({ message: "Unknown operation." });
        }

        const mode = req.body.mode ?? DEFAULT_MODE;

        if (!MODES[mode]) {
            return res.status(400).json({ message: "Unknown answer mode." });
        }

        // Focus defaults to the whole table, so "just start" works without
        // making any choices -- the setup screen should never be a wall.
        const requested = Array.isArray(req.body.focus) && req.body.focus.length
            ? req.body.focus
            : opDef.selectable;

        const focus = [...new Set(requested.map(Number))].filter((n) =>
            opDef.selectable.includes(n)
        );

        if (!focus.length) {
            return res.status(400).json({ message: "Choose at least one number to practice." });
        }

        // Clamp the partner range into the operation's own bounds rather than
        // trusting the client; a range of [1, 10000] would generate facts that
        // do not exist in the grid.
        const [opLo, opHi] = opDef.partnerRange;
        const rawRange = Array.isArray(req.body.partnerRange) ? req.body.partnerRange : [];
        const lo = Math.max(opLo, Math.min(opHi, Number(rawRange[0]) || opLo));
        const hi = Math.max(lo, Math.min(opHi, Number(rawRange[1]) || opHi));

        const questions = await generateQuestions({
            studentId: req.user._id,
            opDef,
            mode,
            focus,
            partnerRange: [lo, hi],
        });

        if (!questions.length) {
            return res.status(400).json({ message: "That selection has no questions in it." });
        }

        const session = await TrainingSession.create({
            student: req.user._id,
            operation: operationKey,
            mode,
            focus,
            partnerRange: [lo, hi],
            questions,
        });

        res.status(201).json({
            session: publicSession(session),
            recallTargetMs: recallTargetMs(mode, req.user),
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to start training set." });
    }
});

// Resume a set in progress (a refresh, or coming back to the tab).
router.get("/session/:id", protect, async (req, res) => {
    try {
        if (!studentsOnly(req, res)) return;

        const session = await TrainingSession.findOne({
            _id: req.params.id,
            student: req.user._id,
        });

        if (!session) {
            return res.status(404).json({ message: "Training set not found." });
        }

        res.json({
            session: publicSession(session),
            recallTargetMs: recallTargetMs(session.mode, req.user),
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to load training set." });
    }
});

// Answer the question at the cursor.
router.post("/session/:id/answer", protect, async (req, res) => {
    try {
        if (!studentsOnly(req, res)) return;

        const session = await TrainingSession.findOne({
            _id: req.params.id,
            student: req.user._id,
        });

        if (!session) {
            return res.status(404).json({ message: "Training set not found." });
        }

        if (session.completedAt) {
            return res.status(400).json({ message: "That set is already finished." });
        }

        // Answers are accepted only at the cursor, so a replayed request
        // cannot re-grade a question or advance the set twice.
        const index = Number(req.body.index);

        if (!Number.isInteger(index) || index !== session.cursor) {
            return res.status(409).json({
                message: "That question is no longer the current one.",
                cursor: session.cursor,
            });
        }

        const question = session.questions[index];

        if (!question) {
            return res.status(400).json({ message: "No such question." });
        }

        const opDef = OPERATIONS[session.operation];

        const rawResponse = Number(req.body.answer);
        const hasResponse = Number.isFinite(rawResponse);
        const correct = hasResponse && rawResponse === question.answer;

        // Client-reported, because only the browser knows when the question
        // was painted. Clamped here, and it can only ever affect mastery
        // speed -- never correctness, never the size of the payout.
        //
        // Two clocks: `latencyMs` is the recall moment (first keystroke, or
        // the click in multiple choice) and `submitMs` is when the answer
        // actually arrived. Both are needed -- the first alone can be gamed by
        // tapping a digit on sight and correcting it after a long think.
        const rawLatency = Number(req.body.latencyMs);
        const latencyMs = Number.isFinite(rawLatency) && rawLatency >= 0 ? Math.round(rawLatency) : null;
        const rawSubmit = Number(req.body.submitMs);
        const submitMs = Number.isFinite(rawSubmit) && rawSubmit >= 0 ? Math.round(rawSubmit) : null;

        const result = await applyAnswer({
            studentId: req.user._id,
            operation: session.operation,
            fact: { a: question.a, b: question.b },
            correct,
            latencyMs,
            submitMs,
            mode: session.mode,
            student: req.user,
        });

        question.response = hasResponse ? rawResponse : null;
        question.correct = correct;
        question.latencyMs = latencyMs;
        question.timed = result.timed;
        question.answeredAt = new Date();
        question.levelAfter = result.level;
        question.advanced = result.advanced;
        question.tooFast = result.tooFast;

        // The run of correct answers in this set. A sub-floor tap neither
        // extends nor breaks it -- it simply does not participate.
        if (!result.tooFast) {
            session.streak = correct ? session.streak + 1 : 0;
            session.bestStreak = Math.max(session.bestStreak, session.streak);
        }

        const streakBonusXp = result.tooFast ? 0 : streakBonusFor(session.streak);

        question.xpAwarded = result.xp + streakBonusXp;

        // The reward item hangs off mastery, not off finishing a set. Firing
        // on `advanced && AUTOMATIC` makes it once-per-fact for free: the
        // high-water mark can only cross into AUTOMATIC once, which is the
        // same property that stops a demoted fact being regrindable for XP.
        const becameAutomatic = result.advanced && result.level === MASTERY.AUTOMATIC;
        const itemAwarded = becameAutomatic ? await grantRewardItem(req.user._id) : null;

        if (itemAwarded) question.itemKey = itemAwarded.key;

        // Finishing a fact can finish a whole table, which is the bigger
        // prize. Checked only on the answer that made a fact automatic, and
        // only for the two tables that fact belongs to.
        const tablesFinished = becameAutomatic
            ? await tablesCompletedBy(req.user._id, session.operation, {
                  a: question.a,
                  b: question.b,
              })
            : [];

        const tableAward =
            tablesFinished.length > 0
                ? await grantRewardItem(req.user._id, TABLE_REWARD_ITEM_KEY)
                : null;

        session.cursor = index + 1;

        // Requeue a missed fact a couple of questions later. This REPLACES a
        // later question rather than inserting one, so the set stays exactly
        // SET_LENGTH long and the progress bar does not move backwards.
        let requeuedIndex = null;

        if (!correct) {
            const slot = index + 1 + RETRY_GAP;

            if (slot < session.questions.length && session.questions[slot].correct === null) {
                session.questions[slot] = buildQuestion(
                    opDef,
                    session.mode,
                    { a: question.a, b: question.b },
                    { isRetry: true }
                );
                requeuedIndex = slot;
            }
        }

        const finished = session.cursor >= session.questions.length;

        if (finished) session.completedAt = new Date();

        await session.save();

        // XP is paid per answer so an abandoned set still keeps what it
        // earned. The activity log is deliberately left alone until the set
        // finishes -- see awardPetXp.
        const petResult = await awardPetXp(req.user._id, result.xp + streakBonusXp);

        await DailyCareLog.findOneAndUpdate(
            { student: req.user._id, dateKey: getTodayDateKey() },
            {
                $setOnInsert: { student: req.user._id, dateKey: getTodayDateKey() },
                $inc: {
                    trainingQuestions: 1,
                    trainingCorrect: correct ? 1 : 0,
                    trainingXp: result.xp + streakBonusXp,
                },
            },
            { upsert: true }
        );

        const summary = finished
            ? await completeSet({ session, student: req.user, dateKey: getTodayDateKey() })
            : null;

        res.json({
            correct,
            answer: question.answer,
            xpAwarded: result.xp + streakBonusXp,
            streakBonusXp,
            // The streak comes back from the server so the combo meter and the
            // bonus can never disagree about how long the run is.
            streak: session.streak,
            tooFast: result.tooFast,
            minPlausibleMs: MIN_PLAUSIBLE_MS[session.mode] ?? 0,
            level: result.level,
            levelName: MASTERY_NAMES[result.level],
            levelBeforeName: MASTERY_NAMES[result.levelBefore],
            demoted: result.demoted,
            slipForgiven: result.slipForgiven,
            isAutomatic: result.level === MASTERY.AUTOMATIC,
            advanced: result.advanced,
            becameAutomatic,
            itemAwarded,
            tablesFinished,
            tableAward,
            timed: result.timed,
            fast: result.fast,
            // How close this fact now is to the next rung. Lets the drill say
            // "one more quick answer and this is Automatic" instead of leaving
            // the student to infer it from the grid afterwards.
            remainingForAutomatic:
                result.canAutomate && result.level < MASTERY.AUTOMATIC
                    ? Math.max(0, MASTERY_STREAK - result.consecutiveFast)
                    : null,
            remainingForSolid:
                result.level < MASTERY.SOLID
                    ? Math.max(0, MASTERY_STREAK - result.consecutiveCorrect)
                    : null,
            requeued: requeuedIndex !== null,
            // The requeue REPLACED a question the client is already holding,
            // so it has to be told. Without this the student would be shown
            // the stale question at that slot while the server graded the
            // requeued fact -- a guaranteed wrong answer on a question they
            // answered correctly.
            requeuedQuestion:
                requeuedIndex === null
                    ? null
                    : publicQuestion(session.questions[requeuedIndex], requeuedIndex),
            cursor: session.cursor,
            finished,
            summary,
            pet: petResult
                ? {
                      level: petResult.pet.level,
                      experience: petResult.pet.experience,
                      leveledUp: petResult.leveledUp,
                  }
                : null,
            studentPoints: req.user.points,
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to submit answer." });
    }
});

// Give up on a set. Nothing is clawed back: the XP earned per answer stays,
// and no points are paid because the set was not finished.
router.post("/session/:id/abandon", protect, async (req, res) => {
    try {
        if (!studentsOnly(req, res)) return;

        const session = await TrainingSession.findOneAndUpdate(
            { _id: req.params.id, student: req.user._id, completedAt: null },
            { $set: { completedAt: new Date() } },
            { new: true }
        );

        if (!session) {
            return res.status(404).json({ message: "Training set not found." });
        }

        res.json({ session: publicSession(session) });
    } catch (err) {
        res.status(500).json({ message: "Failed to close training set." });
    }
});

// The mastery grid, for the student's own progress view.
router.get("/grid", protect, async (req, res) => {
    try {
        if (!studentsOnly(req, res)) return;

        const grid = await buildGrid(req.user._id, req.query.operation ?? DEFAULT_OPERATION);

        if (!grid) {
            return res.status(400).json({ message: "Unknown operation." });
        }

        res.json({ ...grid, masteryNames: MASTERY_NAMES, masteryCriteria: masteryCriteria(req.user) });
    } catch (err) {
        res.status(500).json({ message: "Failed to load mastery grid." });
    }
});

// Teacher view of a student's grid. Read-only by design, mirroring the
// achievements endpoint: a teacher opening the page must not alter anything.
router.get("/student/:studentId/grid", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Teachers only." });
        }

        // A teacher reaches a student only through a classroom they own, so
        // the id in the URL is not on its own authority to read anything.
        const shared = await teacherOwnsStudent(req.user._id, req.params.studentId);

        if (!shared) {
            return res.status(404).json({ message: "Student not found." });
        }

        const operationKey = req.query.operation ?? DEFAULT_OPERATION;
        const opDef = OPERATIONS[operationKey];

        if (!opDef) {
            return res.status(400).json({ message: "Unknown operation." });
        }

        const grid = await buildGrid(req.params.studentId, operationKey);

        if (!grid) {
            return res.status(400).json({ message: "Unknown operation." });
        }

        const weakestRecords = await MathFactMastery.find(
            {
                student: req.params.studentId,
                operation: operationKey,
                level: { $lt: MASTERY.AUTOMATIC },
                attempts: { $gt: 0 },
            },
            { a: 1, b: 1, level: 1, attempts: 1, correctCount: 1 }
        )
            .sort({ level: 1, correctCount: 1 })
            .limit(12)
            .lean();

        // Rendered here, the same way grid cells are. The page used to print
        // `a x b` for every operation, so a division fact showed as its stored
        // pair "8 x 7" rather than the question actually asked, "56 / 8".
        // Display has never matched the stored pair; keeping the mapping on the
        // server is what stops the two drifting apart again.
        const weakest = weakestRecords.map((f) => {
            const [left, right] = opDef.display(f.a, f.b);
            return { ...f, question: `${left} ${opDef.symbol} ${right}` };
        });

        res.json({
            ...grid,
            // So the teacher's picker can be built from the registry rather
            // than a hardcoded list. /options carries this for students, but
            // that route is student-only.
            operations: Object.values(OPERATIONS).map((op) => ({
                key: op.key,
                name: op.name,
                symbol: op.symbol,
            })),
            masteryNames: MASTERY_NAMES,
            // The student's own target, not the teacher's: the criteria are
            // per-student, so a teacher must see the bar the student is
            // actually being held to.
            masteryCriteria: masteryCriteria(await User.findById(req.params.studentId).lean()),
            weakest,
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to load mastery grid." });
    }
});

module.exports = router;
