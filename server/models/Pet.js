const mongoose = require("mongoose");

const petSchema = new mongoose.Schema(
    {
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        species: {
            type: String,
            required: true,
            enum: ["wolfy", "pengu", "snazake", "slimepet", "prickling", "dustbunny", "babydragon"],
            trim: true,
        },

        name: {
            type: String,
            required: true,
            trim: true,
        },

        isActive: {
            type: Boolean,
            default: true,
        },

        hunger: {
            type: Number,
            default: 80,
            min: 0,
            max: 100,
        },
        happiness: {
            type: Number,
            default: 80,
            min: 0,
            max: 100,
        },
        cleanliness: {
            type: Number,
            default: 80,
            min: 0,
            max: 100,
        },

        level: {
            type: Number,
            default: 1,
            min: 1,
        },
        experience: {
            type: Number,
            default: 0,
            min: 0,
        },

        strength: {
            type: Number,
            default: 1,
            min: 0,
        },
        speed: {
            type: Number,
            default: 1,
            min: 0,
        },
        defense: {
            type: Number,
            default: 1,
            min: 0,
        },

        renameLocked: {
            type: Boolean,
            default: false,
        },
        renameLockedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        renameLockedAt: {
            type: Date,
            default: null,
        },
        activityLog: [
            {
                text: { type: String, required: true },
                type: { type: String, enum: ["reward", "cost", "neutral", "notice"], default: "neutral" },
                at: { type: Date, default: Date.now },
            },
        ],
        lastUpdated: {
            type: Date,
            default: Date.now,
        },
    },
    { timestamps: true }
);

module.exports = mongoose.model("Pet", petSchema);