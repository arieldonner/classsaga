const mongoose = require("mongoose");
const argon2 = require("argon2");

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
        },

        username: {
            type: String,
            trim: true,
            // Canonical lowercase: login looks up the lowercased input, so
            // storing mixed case would make "Wesley" unreachable.
            lowercase: true,
            unique: true,
            sparse: true,
        },

        email: {
            type: String,
            trim: true,
            lowercase: true,
            unique: true,
            sparse: true,
        },

        password: {
            type: String,
            required: true,
        },

        role: {
            type: String,
            enum: ["student", "teacher"],
            required: true,
        },

        points: {
            type: Number,
            default: 0,
        },

        // What kind of grown-up this is: a classroom teacher, a private
        // tutor, or a parent. Deliberately NOT part of `role`, which is the
        // permission boundary -- all three can do exactly the same things, so
        // widening `role` would mean rewriting every authorization check for
        // no gain. This drives vocabulary, onboarding and billing instead.
        accountType: {
            type: String,
            enum: ["teacher", "tutor", "parent"],
            default: "teacher",
        },

        // Bumped whenever a credential changes, which invalidates every
        // token issued before it. Without this a password reset leaves any
        // existing session working until the 7 day expiry -- so resetting
        // because someone else got in would not actually lock them out.
        tokenVersion: {
            type: Number,
            default: 0,
        },

        // Species of a pet the student owns, shown as their profile icon.
        // Stored as species rather than a pet id so it survives the pet being
        // switched or released. Null means fall back to initials.
        avatar: {
            type: String,
            enum: ["wolfy", "pengu", "snazake", "slimepet", "prickling", "dustbunny", "babydragon", null],
            default: null,
        },

        // When the student last opened the notification list.
        //
        // One timestamp rather than a read flag per notification, because the
        // only thing that needs one is a teacher's point award: it is a message,
        // and seeing it is the whole of dealing with it. An unclaimed
        // achievement reward needs no flag at all -- it clears by being
        // claimed, and marking it read on sight would stop the bell doing the
        // one job it was added for.
        //
        // Null means everything is new, which is the right answer for a student
        // who has never opened the list.
        notificationsSeenAt: {
            type: Date,
            default: null,
        },
    },
    { timestamps: true }
);

userSchema.pre("validate", function () {
    if (this.role === "teacher") {
        if (!this.email) {
            this.invalidate("email", "Teachers must have an email.");
        }
        if (this.username) {
            this.invalidate("username", "Teachers should not have a username.");
        }
    }

    if (this.role === "student") {
        if (!this.username) {
            this.invalidate("username", "Students must have a username.");
        }
        if (this.email) {
            this.invalidate("email", "Students should not have an email.");
        }
    }
});

userSchema.pre("save", async function () {
    if (!this.isModified("password")) return;

    this.password = await argon2.hash(this.password);
});

module.exports = mongoose.model("User", userSchema);