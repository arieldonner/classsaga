const mongoose = require("mongoose");

const dailyCareLogSchema = new mongoose.Schema(
    {
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        dateKey: {
            type: String,
            required: true,
        },
        feedUsed: {
            type: Boolean,
            default: false,
        },
        playUsed: {
            type: Boolean,
            default: false,
        },
        brushUsed: {
            type: Boolean,
            default: false,
        },
        loginBonusClaimed: {
            type: Boolean,
            default: false,
        },

        // The booleans above gate the ONE free action of each kind per day, so
        // they cap at 3 and ignore premium (paid) care entirely. These count
        // every action, free or paid, which is what "care for your pet N times"
        // actually means. Logs written before these existed have no value here,
        // so readers fall back to the booleans.
        feedCount: { type: Number, default: 0 },
        playCount: { type: Number, default: 0 },
        brushCount: { type: Number, default: 0 },

        // Training counters live here rather than in their own daily
        // collection. Despite the name, this document IS the student's record
        // of a day, and two things fall out of keeping it that way:
        //
        //   1. `activeDays` counts these documents, so a day where the student
        //      only practised math still counts as a day they showed up. A
        //      separate collection would have made that metric lie.
        //   2. The achievement metrics pass does not gain a query.
        //
        // Counters, never booleans: the care booleans above are exactly the
        // mistake that capped the Caretaker achievement at 3 actions a day.
        trainingQuestions: { type: Number, default: 0 },
        trainingCorrect: { type: Number, default: 0 },
        trainingSetsCompleted: { type: Number, default: 0 },
        // Sets that actually paid points, which stops at the daily cap while
        // trainingSetsCompleted keeps climbing.
        trainingSetsRewarded: { type: Number, default: 0 },
        trainingPoints: { type: Number, default: 0 },
        trainingXp: { type: Number, default: 0 },
    },
    { timestamps: true }
);

dailyCareLogSchema.index({ student: 1, dateKey: 1 }, { unique: true });

module.exports = mongoose.model("DailyCareLog", dailyCareLogSchema);