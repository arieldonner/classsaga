// Shape check only, deliberately permissive.
//
// There is no regex that matches the email spec, and the strict-looking ones
// mostly reject valid addresses (plus-tags, new TLDs, apostrophes). The only
// real proof an address works is sending to it, so this catches typos and
// obvious nonsense and leaves the rest to verification later.
const MAX_LENGTH = 254; // RFC 5321 limit on a forward path

// one @, something before it, a dotted domain after it, no spaces
const SHAPE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

// Returns { error } or { email } with the canonical value to store.
const validateEmail = (raw) => {
    const email = String(raw ?? "").trim().toLowerCase();

    if (!email) return { error: "Please enter an email address." };

    if (email.length > MAX_LENGTH) {
        return { error: "That email address is too long." };
    }

    if (!SHAPE.test(email)) {
        return { error: "Please enter a valid email address." };
    }

    return { email };
};

module.exports = { validateEmail, MAX_LENGTH };
