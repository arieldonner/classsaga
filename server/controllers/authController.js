const User = require("../models/User");
const argon2 = require("argon2");
const jwt = require("jsonwebtoken");
const Pet = require("../models/Pet");
const { validatePassword, MIN_LENGTH } = require("../utils/validatePassword");
const { validateUsername } = require("../utils/validateUsername");

// Generate JWT
const generateToken = (user) => {
    return jwt.sign(
        {
            id: user._id,
            role: user.role,
        },
        process.env.JWT_SECRET,
        {expiresIn: "7d"}
    );
};

// Register User
exports.registerUser = async (req, res) => {
    try {
        const { name, username, email, password, role } = req.body;

        // Check that all fields are filled in
        if (!name || !password || !role) {
            return res.status(400).json({message: "Missing required fields."});
        }

        // Same rules as changing a password later, so an account can never be
        // created weaker than its owner is allowed to change it to.
        const passwordError = validatePassword(password, {
            role,
            identity: email || username,
            name,
        });

        if (passwordError) {
            return res.status(400).json({ message: passwordError });
        }

        // Check for existing users
        if (role === "teacher" && email) {
            const existingTeacher = await User.findOne({ email: email.toLowerCase().trim() });
            if (existingTeacher) {
                return res.status(400).json({message: "Email is already in use."});
            }
        }
        
        // Canonical lowercase form, validated with the same rules a teacher's
        // edit uses, so a username can never be created in a shape a teacher
        // would be forbidden from setting.
        let canonicalUsername = username;

        if (role === "student") {
            const result = validateUsername(username);

            if (result.error) {
                return res.status(400).json({ message: result.error });
            }

            canonicalUsername = result.username;

            const existingStudent = await User.findOne({ username: canonicalUsername });
            if (existingStudent) {
                return res.status(400).json({message: "Username is already taken."});
            }
        }

        const user = new User({name, username: canonicalUsername, email, password, role});
        await user.save();

        // if (user.role === "student") {
        //     await Pet.create({
        //         student: user._id,
        //         species: "wolfy", 
        //         isActive: true,
        //     });
        // }

        const token = generateToken(user);

        res.status(201).json({
            token,
            user: {
                id: user._id,
                name: user.name,
                role: user.role,
                points: user.points,
                avatar: user.avatar || null,
            },
        });
    } catch (error) {
        res.status(500).json({message: error.message});
    }
};

// Login user
exports.loginUser = async (req, res) => {
    try {
        const { username, email, password } = req.body;

        if (!password) {
            return res.status(400).json({message: "Password is required."});
        }

        const hasEmail = typeof email === "string" && email.trim().length > 0;
        const hasUsername = typeof username === "string" && username.trim().length > 0;

        if (hasEmail === hasUsername) {
            return res.status(400).json({message: "Provide one email or username."});
        }

        const user = hasEmail
            ? await User.findOne({ email: email.toLowerCase().trim() })
            // Lowercased to match how usernames are stored: an exact match
            // meant a student who capitalised differently could not log in.
            : await User.findOne({ username: username.trim().toLowerCase() });

        if (!user) {
            return res.status(400).json({message: "Invalid user credentials."});
        }

        const validPassword = await argon2.verify(user.password, password);
        if (!validPassword) {
            return res.status(400).json({message: "Invalid user credentials."});
        }

        const token = generateToken(user);

        return res.status(200).json({
            token,
            user: {
                id: user._id,
                name: user.name,
                role: user.role,
                points: user.points,
                avatar: user.avatar || null,
            },
        });
    } catch (error) {
        return res.status(500).json({message: error.message});
    }
};
// Change own password. Both roles use this: before it, nobody could change
// their own password at all.
exports.changePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;

        if (!currentPassword || !newPassword) {
            return res.status(400).json({ message: "Current and new password are required." });
        }

        // protect() strips the password, so re-read the document with it.
        const user = await User.findById(req.user._id);

        if (!user) {
            return res.status(404).json({ message: "User not found." });
        }

        // Required even though they are already signed in: classroom laptops
        // get left unattended, and for a student whose teacher just reset the
        // password it confirms they actually received the new one.
        const valid = await argon2.verify(user.password, currentPassword);

        if (!valid) {
            return res.status(400).json({ message: "Current password is incorrect." });
        }

        const passwordError = validatePassword(newPassword, {
            role: user.role,
            identity: user.email || user.username,
            name: user.name,
        });

        if (passwordError) {
            return res.status(400).json({ message: passwordError });
        }

        if (await argon2.verify(user.password, newPassword)) {
            return res.status(400).json({ message: "That is already your password." });
        }

        // The pre("save") hook hashes it; never store the plain value.
        user.password = newPassword;
        await user.save();

        res.json({ message: "Password updated." });
    } catch (error) {
        res.status(500).json({ message: "Failed to update password." });
    }
};

// The signed-in user's own profile. The client's stored copy only holds
// name/role/points, and goes stale, so settings reads from here instead.
exports.getMe = async (req, res) => {
    try {
        res.json({
            id: req.user._id,
            name: req.user.name,
            username: req.user.username || null,
            email: req.user.email || null,
            role: req.user.role,
            points: req.user.points,
            avatar: req.user.avatar || null,
            // Sent so the form's hint cannot drift from the server's rule.
            passwordMinLength: MIN_LENGTH[req.user.role] ?? MIN_LENGTH.teacher,
        });
    } catch (error) {
        res.status(500).json({ message: "Failed to load profile." });
    }
};

// Set the signed-in user's profile icon to a pet.
//
// A pet rather than an uploaded image: no moderation, no storage, and none of
// the COPPA exposure that a photograph of a child would carry.
//
// Students may only use a pet they own, so the icon is part of the collection
// loop -- a new pet is also a new avatar. Ownership is verified rather than
// trusted, since the picker only offers owned pets but the species arrives
// from the client. Teachers collect nothing, so any species is fair game.
exports.setAvatar = async (req, res) => {
    try {
        const { avatar } = req.body;

        // null clears it, falling back to initials.
        if (avatar !== null && req.user.role === "student") {
            const owned = await Pet.exists({ student: req.user._id, species: avatar });

            if (!owned) {
                return res.status(400).json({ message: "You do not own that pet." });
            }
        }

        const user = await User.findByIdAndUpdate(
            req.user._id,
            { avatar: avatar || null },
            { returnDocument: "after", runValidators: true }
        ).select("-password");

        res.json({ avatar: user.avatar });
    } catch (error) {
        res.status(500).json({ message: "Failed to update profile icon." });
    }
};
