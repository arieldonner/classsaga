const Classroom = require("../models/Classroom");

// A teacher may act on a student only through a classroom they own that the
// student is enrolled in. Returns the classroom, or null.
const teacherOwnsStudent = async (teacherId, studentId, classroomId = null) => {
    const query = {
        teacher: teacherId,
        students: studentId,
    };

    if (classroomId) query._id = classroomId;

    return Classroom.findOne(query);
};

module.exports = teacherOwnsStudent;
