const express = require("express");
const Classroom = require("../models/Classroom");
const Pet = require("../models/Pet");
const PointTransaction = require("../models/PointTransaction");
const { generateUniqueJoinCode } = require("../utils/generateJoinCode");
const { protect } = require("../middleware/authMiddleware");
const User = require("../models/User");
const { levelFromTotalXp, petLifetimeXp } = require("../utils/getStudentLevel");
const { startOfDay, endOfDay } = require("../utils/dayRange");
const generateTempPassword = require("../utils/generateTempPassword");
const { validateUsername } = require("../utils/validateUsername");
const { validatePersonName } = require("../utils/validatePersonName");
const logActivity = require("../utils/logActivity");

const router = express.Router();

// Teacher creates a classroom
router.post("/", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can create classrooms." });
        }

        const { name, description } = req.body;

        if (!name) {
            return res.status(400).json({ message: "Classroom name is required." });
        }

        const joinCode = await generateUniqueJoinCode(Classroom);

        const classroom = await Classroom.create({
            name,
            description,
            teacher: req.user._id,
            joinCode,
            students: [], 
        });

        res.status(201).json(classroom);
    } catch (err) {
        res.status(500).json({ message: "Failed to create classroom." });
    }
});

// Teacher sees their classrooms
router.get("/my-classrooms", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can view teacher classrooms." });
        }

        const classrooms = await Classroom.find({ teacher: req.user._id, $or: [{ isArchived: false }, { isArchived: { $exists: false } }, ], }).sort({
            createdAt: -1,
        });

        res.json(classrooms);
    } catch (err) {
        res.status(500).json({ message: "Failed to fetch classrooms." });
    }
});

// Student joins a classroom by join code
// Regenerate a classroom's join code
router.patch("/:id/join-code", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can change join codes." });
        }

        const classroom = await Classroom.findOne({
            _id: req.params.id,
            teacher: req.user._id,
        });

        if (!classroom) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        classroom.joinCode = await generateUniqueJoinCode(Classroom);
        await classroom.save();

        res.json({ joinCode: classroom.joinCode });
    } catch (err) {
        res.status(500).json({ message: "Failed to regenerate join code." });
    }
});

// Block a student: removes them from the roster and bars them from rejoining
router.post("/:id/students/:studentId/block", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can block students." });
        }

        const classroom = await Classroom.findOneAndUpdate(
            { _id: req.params.id, teacher: req.user._id },
            {
                $pull: { students: req.params.studentId },
                $addToSet: { blockedStudents: req.params.studentId },
            },
            { returnDocument: "after" }
        ).populate("students", "name username points")
            .populate("blockedStudents", "name username")
            .populate("teacher", "name");

        if (!classroom) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        res.json(classroom);
    } catch (err) {
        res.status(500).json({ message: "Failed to block student." });
    }
});

// Unblock: lifts the bar, but does not re-enrol them
router.delete("/:id/blocked/:studentId", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can unblock students." });
        }

        const classroom = await Classroom.findOneAndUpdate(
            { _id: req.params.id, teacher: req.user._id },
            { $pull: { blockedStudents: req.params.studentId } },
            { returnDocument: "after" }
        ).populate("students", "name username points")
            .populate("blockedStudents", "name username")
            .populate("teacher", "name");

        if (!classroom) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        res.json(classroom);
    } catch (err) {
        res.status(500).json({ message: "Failed to unblock student." });
    }
});

router.post("/join", protect, async (req, res) => {
    try {
        if (req.user.role !== "student") {
            return res.status(403).json({ message: "Only students can join classrooms." });
        }

        const { joinCode } = req.body;

        if (!joinCode) {
            return res.status(400).json({ message: "Join code is required." });
        }

        const classroom = await Classroom.findOne({
            joinCode: joinCode.toUpperCase(),
        });

        if (!classroom) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        if (classroom.isArchived) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        const isBlocked = classroom.blockedStudents.some(
            (id) => id.toString() === req.user._id.toString()
        );

        if (isBlocked) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        const alreadyJoined = classroom.students.some(
            (studentId) => studentId.toString() === req.user._id.toString()
        );

        if (alreadyJoined) {
            return res.status(400).json({ message: "You have already joined this classroom." });
        }

        classroom.students.push(req.user._id);
        await classroom.save();

        res.json({
            message: "Joined classroom successfully.",
            classroom,
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to join classroom." });
    }
});

// Student views joined classrooms
router.get("/student-classrooms", protect, async (req, res) => {
    try {
        if (req.user.role !== "student") {
            return res.status(403).json({ message: "Only students can view joined classrooms." });
        }

        const classrooms = await Classroom.find({
            students: req.user._id,
            isArchived: { $ne: true },
        })
            .populate("teacher", "name")
            .sort({ createdAt: -1 });

        res.json(classrooms);
    } catch (err) {
        res.status(500).json({ message: "Failed to fetch joined classrooms." });
    }
});

// Get single classroom (teacher)
router.get("/archived", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can view archived classrooms." });
        }

        const classrooms = await Classroom.find({
            teacher: req.user._id,
            isArchived: true,
        }).sort({ updatedAt: -1 });

        res.json(classrooms);
    } catch (err) {
        res.status(500).json({ message: "Failed to fetch archived classrooms." });
    }
});

router.get("/:id", protect, async (req, res) => {
    try {
        const classroom = await Classroom.findById(req.params.id)
            .populate("students", "name username points")
            .populate("blockedStudents", "name username")
            .populate("teacher", "name");

        if (!classroom) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        // Only the teacher who owns the class can view it
        if (classroom.teacher._id.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: "Not authorized to view this classroom." });
        }

        res.json(classroom);
    } catch (err) {
        res.status(500).json({ message: "Failed to fetch classroom." });
    }
});

// Archive a classroom (teacher)
router.patch("/:id/unarchive", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can restore classrooms." });
        }

        const classroom = await Classroom.findOneAndUpdate(
            { _id: req.params.id, teacher: req.user._id },
            { isArchived: false },
            { returnDocument: "after" }
        );

        if (!classroom) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        res.json(classroom);
    } catch (err) {
        res.status(500).json({ message: "Failed to restore classroom." });
    }
});

router.patch("/:id/archive", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can archive classrooms." });
        }

        const classroom = await Classroom.findById(req.params.id);

        if (!classroom || classroom.teacher.toString() !== req.user._id.toString()) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        classroom.isArchived = true;
        await classroom.save();

        res.json({ message: "Classroom archived successfully." });
    } catch (err) {
        res.status(500).json({ message: "Failed to archive classroom." });
    }
});

// Edit classroom (teacher)
router.put("/:id", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can edit classrooms." });
        }

        const { name, description } = req.body;

        const classroom = await Classroom.findById(req.params.id);

        if (!classroom || classroom.teacher.toString() !== req.user._id.toString()) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        if (name) classroom.name = name;
        if (description !== undefined) classroom.description = description;

        await classroom.save();

        // match the shape of GET /:id, which the client replaces wholesale
        await classroom.populate("students", "name username points");
        await classroom.populate("teacher", "name");

        res.json(classroom);
    } catch (err) {
        res.status(500).json({ message: "Failed to update classroom." });
    }
});

// Point history for one student in one classroom, filterable and paged.
// Scoped to this classroom: a teacher should not see what a colleague
// awarded in a different class.
router.get("/:id/students/:studentId/history", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can view student history." });
        }

        const classroom = await Classroom.findOne({
            _id: req.params.id,
            teacher: req.user._id,
            students: req.params.studentId,
        });

        if (!classroom) {
            return res.status(404).json({ message: "Student not found in this classroom." });
        }

        const query = {
            student: req.params.studentId,
            classroom: classroom._id,
        };

        if (req.query.q) {
            // escape so a stray ( or * cannot break or stall the query
            const safe = String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            query.reason = new RegExp(safe, "i");
        }

        // Both bounds resolve in the app timezone, so "to the 28th" covers the
        // whole of the 28th as the teacher sees it, not a UTC-shifted window.
        const from = req.query.from ? startOfDay(String(req.query.from)) : null;
        const to = req.query.to ? endOfDay(String(req.query.to)) : null;

        if (from || to) {
            query.createdAt = {};
            if (from) query.createdAt.$gte = from;
            if (to) query.createdAt.$lte = to;
        }

        const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 200);
        const skip = Math.max(Number(req.query.skip) || 0, 0);

        const [items, total] = await Promise.all([
            PointTransaction.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
            PointTransaction.countDocuments(query),
        ]);

        res.json({
            total,
            skip,
            limit,
            items: items.map((t) => ({
                _id: t._id,
                amount: t.amount,
                reason: t.reason,
                createdAt: t.createdAt,
            })),
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to fetch student history." });
    }
});

// One student's detail: their pets and derived level
router.get("/:id/students/:studentId", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can view student details." });
        }

        const classroom = await Classroom.findOne({
            _id: req.params.id,
            teacher: req.user._id,
            students: req.params.studentId,
        }).populate({ path: "students", select: "name username points" });

        if (!classroom) {
            return res.status(404).json({ message: "Student not found in this classroom." });
        }

        const student = classroom.students.find(
            (s) => s._id.toString() === req.params.studentId
        );

        const pets = await Pet.find({ student: req.params.studentId })
            .populate("renameLockedBy", "name")
            .sort({ createdAt: 1 });

        const totalXp = pets.reduce((sum, pet) => sum + petLifetimeXp(pet), 0);

        res.json({
            classroom: { _id: classroom._id, name: classroom.name },
            student: {
                _id: student._id,
                name: student.name,
                username: student.username,
                points: student.points,
            },
            studentLevel: levelFromTotalXp(totalXp),
            pets,
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to fetch student." });
    }
});

// Edits one student's name and username. Students sign up unsupervised, so a
// teacher needs a way to fix a typo, a nickname, or something inappropriate.
//
// Both fields are optional: the form sends only what changed.
router.patch("/:id/students/:studentId/profile", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can edit students." });
        }

        const classroom = await Classroom.findOne({
            _id: req.params.id,
            teacher: req.user._id,
            students: req.params.studentId,
        });

        if (!classroom) {
            return res.status(404).json({ message: "Student not found in this classroom." });
        }

        const student = await User.findOne({ _id: req.params.studentId, role: "student" });

        if (!student) {
            return res.status(404).json({ message: "Student not found." });
        }

        const updates = {};
        const notices = [];

        if (req.body.name !== undefined) {
            const result = validatePersonName(req.body.name);

            if (result.error) {
                return res.status(400).json({ message: result.error });
            }

            if (result.name !== student.name) {
                updates.name = result.name;
                notices.push(`Your teacher changed your name to ${result.name}`);
            }
        }

        if (req.body.username !== undefined) {
            const result = validateUsername(req.body.username);

            if (result.error) {
                return res.status(400).json({ message: result.error });
            }

            if (result.username !== student.username) {
                // Unique across the whole app, not just this classroom, so the
                // clash may be with a student this teacher cannot see.
                const taken = await User.findOne({
                    username: result.username,
                    _id: { $ne: student._id },
                });

                if (taken) {
                    return res.status(400).json({ message: "That username is already taken." });
                }

                updates.username = result.username;
                // The value matters here: without it the student cannot log in.
                notices.push(`Your teacher changed your username to ${result.username}`);
            }
        }

        if (Object.keys(updates).length === 0) {
            return res.json({
                message: "No changes made.",
                student: { _id: student._id, name: student.name, username: student.username },
            });
        }

        Object.assign(student, updates);
        await student.save();

        // Best effort, matching how pet renames announce themselves.
        try {
            const pet = await Pet.findOne({ student: student._id, isActive: true });

            if (pet) {
                notices.forEach((text) => logActivity(pet, text, "notice"));
                await pet.save();
            }
        } catch (logErr) {
            console.error("Failed to log profile change activity", logErr);
        }

        res.json({
            message: "Student updated.",
            student: { _id: student._id, name: student.name, username: student.username },
        });
    } catch (err) {
        if (err?.code === 11000) {
            return res.status(400).json({ message: "That username is already taken." });
        }

        res.status(500).json({ message: "Failed to update student." });
    }
});

// Resets one student's password to a generated temporary one. Students have
// no email, so a teacher is the only recovery path they have -- without this
// a forgotten password locks a child out of their pet permanently.
//
// The password is generated rather than chosen: a teacher under time pressure
// picks something like the student's own name.
router.patch("/:id/students/:studentId/password", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can reset passwords." });
        }

        const classroom = await Classroom.findOne({
            _id: req.params.id,
            teacher: req.user._id,
            students: req.params.studentId,
        });

        if (!classroom) {
            return res.status(404).json({ message: "Student not found in this classroom." });
        }

        // Belt and braces: the roster should only ever hold students, but a
        // teacher must never be able to reset another teacher's password.
        const student = await User.findOne({ _id: req.params.studentId, role: "student" });

        if (!student) {
            return res.status(404).json({ message: "Student not found." });
        }

        const tempPassword = generateTempPassword();

        // Assigning the plain value is correct: the pre("save") hook on User
        // hashes it with argon2. Never store or log the plain value.
        student.password = tempPassword;
        // No token is reissued here: the teacher is acting, not the student,
        // and signing the student out everywhere is the point. If the reset
        // is because someone else got into the account, that session dies.
        student.tokenVersion = (student.tokenVersion ?? 0) + 1;
        await student.save();

        // Tell the student what happened, matching how renames announce
        // themselves. Best effort -- a missing pet must not fail the reset.
        try {
            const pet = await Pet.findOne({ student: student._id, isActive: true });

            if (pet) {
                logActivity(pet, "Your teacher reset your password", "notice");
                await pet.save();
            }
        } catch (logErr) {
            console.error("Failed to log password reset activity", logErr);
        }

        res.json({
            message: `Password reset for ${student.name}.`,
            tempPassword,
            student: { _id: student._id, name: student.name, username: student.username },
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to reset password." });
    }
});

// The awards behind one reason. Unlike the aggregate view this names
// students, so it is only loaded when a teacher asks for it.
router.get("/:id/insights/awards", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can view insights." });
        }

        const classroom = await Classroom.findOne({
            _id: req.params.id,
            teacher: req.user._id,
        });

        if (!classroom) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        const days = Math.min(Number(req.query.days) || 30, 180);
        const since = new Date(Date.now() - days * 86400000);

        const query = {
            classroom: classroom._id,
            amount: { $gt: 0 },
            createdAt: { $gte: since },
        };

        if (req.query.reason) query.reason = req.query.reason;

        const limit = Math.min(Number(req.query.limit) || 50, 200);
        const skip = Math.max(Number(req.query.skip) || 0, 0);

        const [awards, total] = await Promise.all([
            PointTransaction.find(query)
                .populate("student", "name username")
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit),
            PointTransaction.countDocuments(query),
        ]);

        res.json({
            total,
            skip,
            limit,
            awards: awards.map((a) => ({
                _id: a._id,
                amount: a.amount,
                reason: a.reason,
                createdAt: a.createdAt,
                student: a.student ? { name: a.student.name, username: a.student.username } : null,
            })),
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to fetch awards." });
    }
});

// Aggregate insights for a classroom. Deliberately contains no student names:
// this view is safe to show on a projector.
router.get("/:id/insights", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can view insights." });
        }

        const classroom = await Classroom.findOne({
            _id: req.params.id,
            teacher: req.user._id,
        });

        if (!classroom) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        const days = Math.min(Number(req.query.days) || 30, 180);
        const since = new Date(Date.now() - days * 86400000);

        const match = {
            classroom: classroom._id,
            amount: { $gt: 0 },
            createdAt: { $gte: since },
        };

        const [byReason, byWeek, totals] = await Promise.all([
            PointTransaction.aggregate([
                { $match: match },
                {
                    $group: {
                        _id: "$reason",
                        count: { $sum: 1 },
                        points: { $sum: "$amount" },
                    },
                },
                { $sort: { count: -1 } },
            ]),
            PointTransaction.aggregate([
                { $match: match },
                {
                    $group: {
                        _id: {
                            $dateTrunc: { date: "$createdAt", unit: "week", startOfWeek: "monday" },
                        },
                        count: { $sum: 1 },
                        points: { $sum: "$amount" },
                    },
                },
                { $sort: { _id: 1 } },
            ]),
            PointTransaction.aggregate([
                { $match: match },
                {
                    $group: {
                        _id: null,
                        count: { $sum: 1 },
                        points: { $sum: "$amount" },
                        students: { $addToSet: "$student" },
                    },
                },
            ]),
        ]);

        const summary = totals[0] || { count: 0, points: 0, students: [] };

        // Awards may belong to students who have since left the classroom, so
        // only count those still on the roster against the roster total.
        const currentStudents = new Set(classroom.students.map((id) => id.toString()));

        const recognisedCurrent = summary.students.filter((id) =>
            currentStudents.has(id.toString())
        ).length;

        res.json({
            classroom: { _id: classroom._id, name: classroom.name },
            days,
            summary: {
                awards: summary.count,
                points: summary.points,
                studentsRecognised: recognisedCurrent,
                studentsTotal: classroom.students.length,
            },
            byReason: byReason.map((r) => ({
                reason: r._id || "No reason given",
                count: r.count,
                points: r.points,
            })),
            byWeek: byWeek.map((w) => ({
                weekStart: w._id,
                count: w.count,
                points: w.points,
            })),
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to fetch insights." });
    }
});

router.get("/:id/students-overview", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can view student overview." });
        }

        const classroom = await Classroom.findById(req.params.id)
            .populate({
                path: "students",
                select: "name username points",
            });

        if (!classroom || classroom.teacher.toString() !== req.user._id.toString()) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        // Get pets for these students
        const studentIds = classroom.students.map((s) => s._id);

        // Every pet for these students, in one query: the active ones for the
        // care columns, all of them for the student level.
        // Most recent teacher award per student in this classroom, so the
        // overview can show who has not been recognised lately.
        const lastAwards = await PointTransaction.aggregate([
            {
                $match: {
                    student: { $in: studentIds },
                    classroom: classroom._id,
                    amount: { $gt: 0 },
                },
            },
            { $group: { _id: "$student", lastAt: { $max: "$createdAt" } } },
        ]);

        const lastAwardByStudent = new Map(
            lastAwards.map((row) => [row._id.toString(), row.lastAt])
        );

        const allPets = await Pet.find(
            { student: { $in: studentIds } },
            { student: 1, name: 1, level: 1, experience: 1, hunger: 1, happiness: 1, cleanliness: 1, isActive: 1, updatedAt: 1 }
        ).lean();

        const pets = allPets.filter((p) => p.isActive);

        const xpByStudent = new Map();

        allPets.forEach((pet) => {
            const key = pet.student.toString();
            xpByStudent.set(key, (xpByStudent.get(key) || 0) + petLifetimeXp(pet));
        });

        // Map pets to students
        const studentData = classroom.students.map((student) => {
            const pet = pets.find((p) => p.student.toString() === student._id.toString());

            return {
                _id: student._id,
                name: student.name,
                username: student.username,
                points: student.points,
                studentLevel: levelFromTotalXp(xpByStudent.get(student._id.toString()) || 0),
                lastRecognisedAt: lastAwardByStudent.get(student._id.toString()) || null,
                pet: pet
                    ? {
                            name: pet.name,
                            level: pet.level,
                            hunger: pet.hunger,
                            happiness: pet.happiness,
                            cleanliness: pet.cleanliness,
                            updatedAt: pet.updatedAt,
                      }
                    : null,
            };
        });

        res.json(studentData);
    } catch (err) {
        res.status(500).json({ message: "Failed to fetch student overview." });
    }
});

// Remove student from classroom
router.delete("/:id/students/:studentId", protect, async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Only teachers can remove students." });
        }

        const classroom = await Classroom.findOneAndUpdate(
            { _id: req.params.id, teacher: req.user._id },
            { $pull: { students: req.params.studentId } },
            { returnDocument: "after" }
        ).populate("students", "name username points")
            .populate("teacher", "name");

        if (!classroom) {
            return res.status(404).json({ message: "Classroom not found." });
        }

        res.json(classroom);
    } catch (err) {
        res.status(500).json({ message: "Failed to remove student." });
    }
});


module.exports = router;