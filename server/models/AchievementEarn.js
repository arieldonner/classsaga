const mongoose = require("mongoose");

const achievementEarnSchema = new mongoose.Schema(
    {
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        // Family key from config/achievements.js, e.g. "caretaker".
        key: {
            type: String,
            required: true,
        },

        // 1 = Bronze, 2 = Silver, 3 = Gold.
        tier: {
            type: Number,
            required: true,
        },

        earnedAt: {
            type: Date,
            default: Date.now,
        },

        // What was actually handed over, NOT what the definition promises.
        // Every evaluation compares this against the current definition, so a
        // reward added to a tier later (cosmetics are not ready yet) is granted
        // retroactively instead of being silently skipped for students who had
        // already earned that tier.
        granted: {
            points: { type: Number, default: 0 },
            cosmeticKey: { type: String, default: null },
        },
    },
    { timestamps: true }
);

// The idempotency lock. The insert succeeds exactly once per student+key+tier,
// so two evaluations racing each other cannot double-pay: the loser gets a
// duplicate key error and skips the reward.
achievementEarnSchema.index({ student: 1, key: 1, tier: 1 }, { unique: true });

module.exports = mongoose.model("AchievementEarn", achievementEarnSchema);
