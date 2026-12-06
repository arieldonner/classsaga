// Length and a blocklist, deliberately no composition rules.
//
// NIST SP 800-63B moved against requiring mixed character types: the rule
// does not produce random passwords, it produces predictable ones
// ("Password1!"), while making them harder to remember. Length carries the
// entropy. For a young student a symbol requirement is also a real barrier --
// a rule that sends a 3rd grader to a sticky note is worse than no rule.
//
// Students get a lower floor than teachers on purpose: a teacher account
// holds every student's data, a student account holds a pet.
const MIN_LENGTH = { teacher: 8, student: 6 };

// argon2 has no input length limit (unlike bcrypt's 72 bytes), so this cap
// exists only to stop a megabyte of text reaching the hasher.
const MAX_LENGTH = 200;

const COMMON = new Set([
    "password", "password1", "passw0rd", "123456", "1234567", "12345678",
    "123456789", "qwerty", "qwertyuiop", "abc123", "letmein", "welcome",
    "iloveyou", "admin", "football", "monkey", "dragon", "sunshine",
    "princess", "superman", "starwars", "trustno1", "changeme", "secret",
]);

// Collapse leetspeak and separators so "P@ssw0rd" and "pass-word" are caught
// by the same blocklist entry.
const normalise = (value) =>
    value
        .toLowerCase()
        .replace(/[@]/g, "a")
        .replace(/[$5]/g, "s")
        .replace(/[0]/g, "o")
        .replace(/[1!|]/g, "i")
        .replace(/[3]/g, "e")
        .replace(/[^a-z]/g, "");

// The blocklist has to be compared in both forms: normalising only the input
// let "abc123" through, since it collapses to "abcie" while the list held the
// raw spelling. Entries that normalise to nothing (all-digit ones) are
// dropped, or every numeric password would match the empty string.
const COMMON_NORMALISED = new Set(
    [...COMMON].map(normalise).filter(Boolean)
);

// `identity` is the username or email the password would sit beside.
const validatePassword = (password, { role = "student", identity = "", name = "" } = {}) => {
    if (typeof password !== "string" || !password) {
        return "Password is required.";
    }

    const min = MIN_LENGTH[role] ?? MIN_LENGTH.teacher;

    if (password.length < min) {
        return `Password must be at least ${min} characters.`;
    }

    if (password.length > MAX_LENGTH) {
        return `Password must be ${MAX_LENGTH} characters or fewer.`;
    }

    const lower = password.toLowerCase();
    const cleaned = normalise(password);

    if (COMMON.has(lower) || (cleaned && COMMON_NORMALISED.has(cleaned))) {
        return "That password is too common. Please choose another.";
    }

    // The single most likely weak choice in a classroom.
    const local = String(identity).split("@")[0];

    if (local && cleaned && normalise(local) === cleaned) {
        return "Your password cannot be the same as your username.";
    }

    if (name && cleaned && normalise(name) === cleaned) {
        return "Your password cannot be your name.";
    }

    return null; // valid
};

module.exports = { validatePassword, MIN_LENGTH };
