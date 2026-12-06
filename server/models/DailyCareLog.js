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
    },
    { timestamps: true }
);

dailyCareLogSchema.index({ student: 1, dateKey: 1 }, { unique: true });

module.exports = mongoose.model("DailyCareLog", dailyCareLogSchema);