const express = require("express");
const router = express.Router();

const Classroom = require("../models/Classroom");
const { protect } = require("../middleware/authMiddleware");
const { evaluate, gatherMetrics, buildBoard } = require("../services/achievementEngine");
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
