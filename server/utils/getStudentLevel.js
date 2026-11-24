const Pet = require("../models/Pet");

const XP_PER_LEVEL = 100;

// Lifetime XP for one pet: levelling consumes experience, so reconstruct it.
const petLifetimeXp = (pet) => (pet.level - 1) * XP_PER_LEVEL + pet.experience;

const levelFromTotalXp = (totalXp) => ({
    level: Math.floor(totalXp / XP_PER_LEVEL) + 1,
    totalXp,
    xpIntoLevel: totalXp % XP_PER_LEVEL,
    xpForNext: XP_PER_LEVEL,
});

// A student's level is derived from the lifetime XP of every pet they own,
// so caring for any pet makes progress rather than only the active one.
const getStudentLevel = async (studentId) => {
    const pets = await Pet.find({ student: studentId }, { level: 1, experience: 1 }).lean();

    return levelFromTotalXp(pets.reduce((sum, pet) => sum + petLifetimeXp(pet), 0));
};

module.exports = getStudentLevel;
module.exports.getStudentLevel = getStudentLevel;
module.exports.levelFromTotalXp = levelFromTotalXp;
module.exports.petLifetimeXp = petLifetimeXp;
module.exports.XP_PER_LEVEL = XP_PER_LEVEL;
