// A username is a login credential typed by a child, so the rules are tighter
// than for a display name: no spaces, no punctuation that is hard to find on a
// keyboard, and a single canonical case.
//
// Case is normalised to lower because login previously did an exact match,
// which meant "Wesley" and "wesley" were different accounts and a student who
// capitalised differently got "Invalid user credentials" with no way to tell
// why. Callers should store the returned value, not the raw input.
const { matcher } = require("./validatePetName");

const MIN_LENGTH = 3;
const MAX_LENGTH = 20;

// Letters, digits, and the three separators a child can find easily.
const ALLOWED = /^[a-z0-9._-]+$/;

// Names that would misrepresent who the account belongs to.
const RESERVED = new Set([
    "admin", "administrator", "root", "teacher", "classsaga", "support",
    "system", "moderator", "staff", "help", "null", "undefined",
]);

// Returns { error } or { username } with the canonical value to store.
const validateUsername = (raw) => {
    const username = String(raw ?? "").trim().toLowerCase();

    if (!username) return { error: "Please enter a username." };

    if (username.length < MIN_LENGTH) {
        return { error: `Usernames must be at least ${MIN_LENGTH} characters.` };
    }

    if (username.length > MAX_LENGTH) {
        return { error: `Usernames can be up to ${MAX_LENGTH} characters.` };
    }

    if (!ALLOWED.test(username)) {
        return {
            error: "Usernames can only use letters, numbers, and . _ or - (no spaces).",
        };
    }

    if (!/^[a-z0-9]/.test(username)) {
        return { error: "Usernames must start with a letter or number." };
    }

    if (RESERVED.has(username)) {
        return { error: "That username is not available." };
    }

    // Strip separators too, so "f.u.c.k" does not slip past the matcher.
    const collapsed = username.replace(/[^a-z0-9]/g, "");

    if (matcher.hasMatch(username) || matcher.hasMatch(collapsed)) {
        return { error: "Please choose a different username." };
    }

    return { username };
};

module.exports = { validateUsername, MIN_LENGTH, MAX_LENGTH };
