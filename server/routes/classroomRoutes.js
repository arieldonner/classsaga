const express = require("express");
const Classroom = require("../models/Classroom");
const Pet = require("../models/Pet");
const { generateUniqueJoinCode } = require("../utils/generateJoinCode");
const { protect } = require("../middleware/authMiddleware");
const { levelFromTotalXp, petLifetimeXp } = require("../utils/getStudentLevel");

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
            { new: true }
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
            { new: true }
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
            { new: true }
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
            { new: true }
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