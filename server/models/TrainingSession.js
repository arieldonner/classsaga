const mongoose = require("mongoose");

// A single set of practice questions.
//
// The questions AND THEIR ANSWERS are generated and stored server-side, and
// the client is never sent the answer key. Grading happens on the server from
// this document. That is not paranoia: this feature pays real points, XP and
// items, so a client that reports its own score is a client that can mint
// rewards. Latency is client-reported (it has to be -- only the browser knows
// when the question was painted), but it is clamped on arrival and only ever
// affects mastery speed, never correctness or payout size.
const trainingQuestionSchema = new mongoose.Schema(
    {
        // Canonical fact identity, matching MathFactMastery (a <= b).
        a: { type: Number, required: true },
        b: { type: Number, required: true },

        // Presentation order, randomized so a focus of [8] is not always
        // "8 x n" -- recall should not depend on which side the number is on.
        shownA: { type: Number, required: true },
        shownB: { type: Number, required: true },

        answer: { type: Number, required: true },

        // Multiple choice only. Empty for typed answers.
        options: { type: [Number], default: [] },

        response: { type: Number, default: null },
        correct: { type: Boolean, default: null },
        latencyMs: { type: Number, default: null },
        // Whether the timing counted toward speed, or was discarded as a
        // walk-away. Kept so the student-facing summary can say "not timed"
        // instead of silently looking like a slow answer.
        timed: { type: Boolean, default: null },
        answeredAt: { type: Date, default: null },

        // Mastery level after this answer was graded, and whether this answer
        // was the one that moved the fact up. Drives both the XP paid and the
        // "Automatic!" line in the set summary.
        levelAfter: { type: Number, default: null },
        advanced: { type: Boolean, default: false },

        xpAwarded: { type: Number, default: 0 },

        // Set when this answer made the fact automatic and a reward item was
        // handed over. Recorded per answer because that is where the grant
        // happens, and it is what the set summary counts.
        itemKey: { type: String, default: null },

        // Beat the plausible-response floor: scored, but paid nothing and
        // moved no mastery.
        tooFast: { type: Boolean, default: false },

        // Set when this question was requeued after a miss earlier in the set,
        // so the summary can show it as a retry rather than a new fact.
        isRetry: { type: Boolean, default: false },
    },
    { _id: false }
);

const trainingSessionSchema = new mongoose.Schema(
    {
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        operation: { type: String, required: true },
        mode: { type: String, required: true },

        // What the student chose to drill: `focus` is the "just my 8s" / "1 to
        // 5" selection, `partnerRange` bounds the other operand.
        focus: { type: [Number], default: [] },
        partnerRange: { type: [Number], default: [] },

        questions: { type: [trainingQuestionSchema], default: [] },

        // Index of the next unanswered question. Answers are accepted only at
        // this position, so a replayed or out-of-order submission is rejected
        // rather than double-counted.
        cursor: { type: Number, default: 0 },

        startedAt: { type: Date, default: Date.now },
        completedAt: { type: Date, default: null },

        // The idempotency lock for payout. Rewards are granted in the same
        // atomic update that flips this, so a double-submitted final answer
        // cannot pay twice -- the same pattern as the achievement earn record.
        rewardGranted: { type: Boolean, default: false },

        // Consecutive correct answers in this set, and the longest such run.
        // Server-side because the streak now decides a bonus -- a number the
        // client reports is a number the client can invent.
        streak: { type: Number, default: 0 },
        bestStreak: { type: Number, default: 0 },

        // Set finished with every answer correct. Stored as a flag because
        // "no mistakes" cannot be filtered cheaply over the questions array,
        // and the Flawless achievement reads it on every evaluation.
        perfect: { type: Boolean, default: false },

        // What was actually handed over, not what the config promises. Lets a
        // set's summary be rebuilt later, and makes a capped day legible
        // ("completed, but the daily points cap was already reached").
        awarded: {
            points: { type: Number, default: 0 },
            xp: { type: Number, default: 0 },
            items: { type: Number, default: 0 },
            pointsCapped: { type: Boolean, default: false },
        },
    },
    { timestamps: true }
);

// The student's own history, newest first.
trainingSessionSchema.index({ student: 1, createdAt: -1 });

// The Flawless achievement metric.
trainingSessionSchema.index({ student: 1, perfect: 1 });

module.exports = mongoose.model("TrainingSession", trainingSessionSchema);
