// Omits O/0 and I/1: students copy these codes off a whiteboard, and those are
// the characters they get wrong.
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateJoinCode(length = 6) {
    let code = "";

    for (let i = 0; i < length; i++) {
        code += CHARS.charAt(Math.floor(Math.random() * CHARS.length));
    }

    return code;
}

// Retries until the code is unused. Takes the model to avoid a circular import.
async function generateUniqueJoinCode(Classroom) {
    let code;
    let existing;

    do {
        code = generateJoinCode();
        existing = await Classroom.findOne({ joinCode: code });
    } while (existing);

    return code;
}

module.exports = generateJoinCode;
module.exports.generateJoinCode = generateJoinCode;
module.exports.generateUniqueJoinCode = generateUniqueJoinCode;
