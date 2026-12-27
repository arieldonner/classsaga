const express = require("express");
const router = express.Router();

const Classroom = require("../models/Classroom");
const { protect } = require("../middleware/authMiddleware");
const {
    evaluate,
    gatherMetrics,
    buildBoard,
    claimRewards,
} = require("../services/achievementEngine");
const { THEMES } = require("../config/achievements");

// Lane metadata travels with the board so the page has one source of truth for
// the grouping. The colors are CSS variable names, resolved by the client --
// the same arrangement TIER_COLORS already uses for the badge frames.
const themeList = THEMES.map(({ key, name, icon, blurb, color, ink, wash }) => ({
    key,
    name,
    icon,
    blurb,
    color,
    ink,
    wash,
}));

// The student's own board. Evaluating here is what makes achievements work at
// all for a student who predates the feature, and it is idempotent, so calling
// it on every page load is safe.
router.get("/", protect, async (req, res) => {
    try {
        if (req.user.role !== "student") {
            return res.status(403).json({ message: "Only students have achievements." });
        }

        const { metrics, unlocked, firstEvaluation } = await evaluate(req.user._id);
        const board = await buildBoard(req.user._id, metrics);

        res.json({
            board,
            themes: themeList,
            achievementsUnlocked: unlocked,
            achievementsFirstRun: firstEvaluation,
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to load achievements." });
    }
});

// Collecting rewards.
//
// Two routes rather than one taking an optional body, so neither can be
// mistaken for the other in a log or a client call: /claim takes one tier,
// /claim-all takes everything outstanding.
//
// Both re-evaluate first. A student can reach a threshold and claim it in the
// same visit -- the achievements page is a GET, which attachAchievements skips,
// so without this the reward would not exist to be claimed until some other
// request happened to trigger an evaluation.
//
// Both are idempotent: claiming something already collected pays nothing and
// still returns 200 with the current board, because a double-click is not an
// error worth showing a child.
const claimHandler = (pickTargets) => async (req, res) => {
    try {
        if (req.user.role !== "student") {
            return res.status(403).json({ message: "Only students have achievements." });
        }

        const targets = pickTargets(req);
        if (targets && !targets.length) {
            return res.status(400).json({ message: "Nothing specified to claim." });
        }

        await evaluate(req.user._id);
        const { claimed, pointsGranted, points } = await claimRewards(
            req.user._id,
            targets
        );

        const metrics = await gatherMetrics(req.user._id);
        const board = await buildBoard(req.user._id, metrics);

        // `points` is the student's balance after the payout, or null if this
        // claim paid nothing. The client's copy of the user is seeded from
        // localStorage and only changes when a response tells it to, so a route
        // that moves points and does not report the new total leaves the navbar
        // showing a stale number that surviving a page refresh makes look like
        // a failed write.
        res.json({ board, themes: themeList, claimed, pointsGranted, points });
    } catch (err) {
        res.status(500).json({ message: "Failed to claim rewards." });
    }
};

// Takes a LIST rather than one tier: a student can cross two thresholds in the
// same action, so one family's Claim button may have two tiers behind it.
const MAX_CLAIM_TARGETS = 50;

router.post(
    "/claim",
    protect,
    claimHandler((req) => {
        const raw = Array.isArray(req.body?.targets) ? req.body.targets : [];

        return raw
            .slice(0, MAX_CLAIM_TARGETS)
            .map((t) => ({ key: String(t?.key ?? "").trim(), tier: Number(t?.tier) }))
            .filter((t) => t.key && Number.isInteger(t.tier));
    })
);

router.post(
    "/claim-all",
    protect,
    // null means "everything outstanding", which is not the same as an empty
    // list -- the handler rejects an empty list as a malformed request.
    claimHandler(() => null)
);

// A teacher viewing one of their students.
//
// Deliberately READ ONLY: if this evaluated, a teacher opening the page would
// create the earn records and the student would never see the toast for
// achievements they actually earned. Slightly stale for the teacher is the
// right trade.
router.get("/student/:studentId", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Teachers only." });
        }

        const { studentId } = req.params;

        const shared = await Classroom.exists({
            teacher: req.user._id,
            students: studentId,
        });

        if (!shared) {
            return res.status(404).json({ message: "Student not found." });
        }

        const metrics = await gatherMetrics(studentId);
        const board = await buildBoard(studentId, metrics);

        // No achievementsUnlocked key: nothing was evaluated, and the teacher
        // should never be shown the student's unlock toasts.
        res.json({ board, themes: themeList });
    } catch (err) {
        res.status(500).json({ message: "Failed to load achievements." });
    }
});

module.exports = router;
