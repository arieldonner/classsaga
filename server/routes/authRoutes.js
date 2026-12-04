const express = require("express");
const router = express.Router();
const { registerUser, loginUser, changePassword, getMe, setAvatar, updateProfile } = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");

router.post("/register", registerUser);
router.post("/login", loginUser);
router.get("/me", protect, getMe);
router.patch("/password", protect, changePassword);
router.patch("/avatar", protect, setAvatar);
router.patch("/profile", protect, updateProfile);

module.exports = router;
