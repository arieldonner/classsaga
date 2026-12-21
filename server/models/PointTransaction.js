const mongoose = require("mongoose");

const pointTransactionSchema = new mongoose.Schema(
    {
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        teacher: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        classroom: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Classroom",
            default: null,
        },
        amount: {
            type: Number,
            required: true,
        },
        reason: {
            type: String,
            required: true,
            trim: true,
        },
        type: {
            type: String,
            // Classroom Star counts only "award", so training and achievement income
            // cannot inflate the teacher's own signal.
            enum: ["award", "spend", "login", "achievement", "training"],
            default: "award",
        },
        batchId: {
            type: String,
            default: null,
        },
    },
    { timestamps: true }
);

module.exports = mongoose.model("PointTransaction", pointTransactionSchema);