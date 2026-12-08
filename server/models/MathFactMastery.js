const mongoose = require("mongoose");

const { MASTERY } = require("../config/training");

// One document per student per FACT, not per question answered.
//
// Operands are stored canonically (a <= b) for commutative operations, so
// "8 x 7" and "7 x 8" share a single record. They are the same knowledge, and
// collapsing them halves 144 ordered pairs to 78 real facts.
//
// Separate documents rather than one document per student holding a map: this
// way `factsMastered` for the achievement engine is a countDocuments() against
// an index instead of loading every fact and counting in JS.
const mathFactMasterySchema = new mongoose.Schema(
    {
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        operation: {
            type: String,
            required: true,
        },
        a: { type: Number, required: true },
        b: { type: Number, required: true },

        // CURRENT standing. A wrong answer demotes an automatic fact back to
        // solid, because missing 8 x 7 is proof it is not automatic. It never
        // falls below LEARNING, so a bad day cannot erase a fact's progress.
        level: {
            type: Number,
            default: MASTERY.UNSEEN,
            min: MASTERY.UNSEEN,
            max: MASTERY.AUTOMATIC,
        },

        // High-water mark, never decreases.
        //
        // This exists to close a grind: advancement XP is paid only for
        // reaching a level this fact has NEVER reached, so deliberately
        // missing an automatic fact and re-mastering it pays nothing the
        // second time. Without it, demotion would be a renewable income
        // source and the bounded-reward property of the whole design would be
        // gone.
        //
        // It is also what the `factsMastered` achievement counts, so a
        // permanent earn record can never be contradicted by a later slip.
        highestLevel: {
            type: Number,
            default: MASTERY.UNSEEN,
            min: MASTERY.UNSEEN,
            max: MASTERY.AUTOMATIC,
        },

        attempts: { type: Number, default: 0 },
        correctCount: { type: Number, default: 0 },

        // Reset by a wrong answer. `consecutiveFast` only counts answers that
        // were both correct AND inside the recall target, which is what
        // separates "can work it out" from "knows it".
        consecutiveCorrect: { type: Number, default: 0 },
        consecutiveFast: { type: Number, default: 0 },

        // Consecutive wrong answers, cleared by any correct one. An automatic
        // fact is demoted only once this reaches DEMOTE_AFTER_MISSES, so a
        // single typo cannot take away something the student earned.
        consecutiveMisses: { type: Number, default: 0 },

        // Best observed latency, for the self-calibrating recall target later:
        // a student's own median across automatic facts is a better speed bar
        // than any constant, at any grade level.
        bestLatencyMs: { type: Number, default: null },

        lastSeenAt: { type: Date, default: null },
    },
    { timestamps: true }
);

// Identity. Also the index that makes the per-fact lookups in a set cheap.
mathFactMasterySchema.index(
    { student: 1, operation: 1, a: 1, b: 1 },
    { unique: true }
);

// The question picker weights by current level.
mathFactMasterySchema.index({ student: 1, operation: 1, level: 1 });

// The achievement metric counts the high-water mark instead, so a demotion
// never has to revoke something already earned.
mathFactMasterySchema.index({ student: 1, highestLevel: 1 });

module.exports = mongoose.model("MathFactMastery", mathFactMasterySchema);
