// A student's display name, as shown to their teacher.
//
// Separate from validatePetName only in length: a person's name needs room
// for two words ("Christopher Williams" is already 20 characters), while a
// pet name is deliberately short. The obscenity matcher is shared rather than
// rebuilt, since constructing it is not cheap.
const { matcher } = require("./validatePetName");

const MAX_LENGTH = 40;
const ALLOWED = /^[A-Za-z0-9 '.-]+$/;

// Returns { error } or { name } with the trimmed value to store.
const validatePersonName = (raw) => {
    const name = String(raw ?? "").trim().replace(/\s+/g, " ");

    if (!name) return { error: "Please enter a name." };

    if (name.length > MAX_LENGTH) {
        return { error: `Names can be up to ${MAX_LENGTH} characters.` };
    }

    if (!ALLOWED.test(name)) {
        return { error: "Names can only use letters, spaces and basic punctuation." };
    }

    const collapsed = name.toLowerCase().replace(/[^a-z0-9]/g, "");

    if (matcher.hasMatch(name) || matcher.hasMatch(collapsed)) {
        return { error: "Please choose a different name." };
    }

    return { name };
};

module.exports = { validatePersonName, MAX_LENGTH };
