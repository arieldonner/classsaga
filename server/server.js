const express = require('express');
const cors = require('cors');
const mongoose = require("mongoose");
require('dotenv').config();

const authRoutes = require("./routes/authRoutes");
const classroomRoutes = require("./routes/classroomRoutes");
const pointRoutes = require("./routes/pointRoutes");
const petRoutes = require("./routes/petRoutes");
const shopRoutes = require("./routes/shopRoutes");
const inventoryRoutes = require("./routes/inventoryRoutes");
const battleRoutes = require("./routes/battleRoutes");
const achievementRoutes = require("./routes/achievementRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const trainingRoutes = require("./routes/trainingRoutes");
const attachAchievements = require("./middleware/attachAchievements");

const app = express();

app.use(cors());
app.use(express.json());

//MongoDB connection
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.error("MongoDB connection error:", err));

app.get("/", (req, res) => {
  res.status(200).send("API running");
});

app.use("/api/auth", authRoutes);
app.use("/api/classrooms", classroomRoutes);
app.use("/api/points", attachAchievements, pointRoutes);
app.use("/api/pets", attachAchievements, petRoutes);
app.use("/api/shop", attachAchievements, shopRoutes);
app.use("/api/inventory", attachAchievements, inventoryRoutes);
app.use("/api/battle", attachAchievements, battleRoutes);
app.use("/api/training", attachAchievements, trainingRoutes);
app.use("/api/achievements", achievementRoutes);
// No attachAchievements: the bell reads state, and evaluating on a read of
// the notification list would be five extra queries per page load.
app.use("/api/notifications", notificationRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
