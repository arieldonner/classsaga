const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

// Rate limits for the unauthenticated auth endpoints.
//
// The important decision here is keying on IP *and* username rather than IP
// alone. A classroom sits behind one school NAT, so every student shares an
// address: a pure IP limit means one child mistyping their password five
// times locks out the whole class. That is a denial of service against your
// own users, delivered by the thing meant to protect them.
//
// So there are two layers:
//   - a tight limit per (IP, username), which is what actually stops someone
//     guessing at one account
//   - a loose ceiling per IP, generous enough for a class logging in together
//     but low enough to stop a serious brute-force run
//
// Successful logins never count toward either, so normal use cannot
// accumulate toward a lockout.

const FIFTEEN_MINUTES = 15 * 60 * 1000;

// Normalises IPv6 (an attacker otherwise gets a fresh /128 per request).
const ipKey = (req) => ipKeyGenerator(req.ip ?? "");

const identifierOf = (req) =>
    String(req.body?.username || req.body?.email || "")
        .trim()
        .toLowerCase();

// Tight: targeted guessing against one account.
const loginLimiter = rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit: 8,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${ipKey(req)}:${identifierOf(req)}`,
    message: {
        message:
            "Too many sign-in attempts for that account. Please wait a few minutes and try again.",
    },
});

// Loose: broad attacks, while staying clear of a whole class signing in at
// once. 25 students at two attempts each is 50, so this leaves real headroom.
const loginIpLimiter = rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit: 200,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: ipKey,
    message: {
        message: "Too many sign-in attempts from this network. Please try again later.",
    },
});

// Account creation. Deliberately generous: a teacher may walk a class through
// signing up from one room, and blocking that is worse than a little spam.
const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 50,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: ipKey,
    message: {
        message: "Too many accounts created from this network. Please try again later.",
    },
});

// Changing a password requires the current one, which makes it a password
// oracle for anyone holding a stolen token. Keyed by user, since the request
// is authenticated by the time it arrives.
const passwordChangeLimiter = rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => String(req.user?._id ?? ipKey(req)),
    message: {
        message: "Too many attempts. Please wait a few minutes and try again.",
    },
});

module.exports = {
    loginLimiter,
    loginIpLimiter,
    registerLimiter,
    passwordChangeLimiter,
};
