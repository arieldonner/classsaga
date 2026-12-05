const express = require("express");
const router = express.Router();
const { registerUser, loginUser, changePassword, getMe, setAvatar, updateProfile } = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");
const {
    loginLimiter,
    loginIpLimiter,
    registerLimiter,
    passwordChangeLimiter,
} = require("../middleware/rateLimiters");

// Order matters: the loose per-network ceiling runs first, then the tight
// per-account limit. Both skip successful sign-ins.
router.post("/register", registerLimiter, registerUser);
router.post("/login", loginIpLimiter, loginLimiter, loginUser);
router.get("/me", protect, getMe);
router.patch("/password", protect, passwordChangeLimiter, changePassword);
router.patch("/avatar", protect, setAvatar);
router.patch("/profile", protect, updateProfile);

module.exports = router;
