const express = require("express");
const router = express.Router();
const { registerUser, loginUser, changePassword, getMe, setAvatar } = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");

router.post("/register", registerUser);
router.post("/login", loginUser);
router.get("/me", protect, getMe);
router.patch("/password", protect, changePassword);
router.patch("/avatar", protect, setAvatar);

module.exports = router;
