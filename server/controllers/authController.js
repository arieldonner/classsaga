const User = require("../models/User");
const argon2 = require("argon2");
const jwt = require("jsonwebtoken");
const Pet = require("../models/Pet");
const { validatePassword, MIN_LENGTH } = require("../utils/validatePassword");
const { validateUsername } = require("../utils/validateUsername");
const { validatePersonName } = require("../utils/validatePersonName");
const { validateEmail } = require("../utils/validateEmail");

// Generate JWT
const generateToken = (user) => {
    return jwt.sign(
        {
            id: user._id,
            role: user.role,
            tv: user.tokenVersion ?? 0,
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

        // Same validators the settings page uses, so an account cannot be
        // created in a shape its owner would be forbidden from saving later.
        const nameResult = validatePersonName(name);

        if (nameResult.error) {
            return res.status(400).json({ message: nameResult.error });
        }

        let canonicalEmail = email;

        // Only meaningful for the grown-up roles; a student has no variant.
        const ACCOUNT_TYPES = ["teacher", "tutor", "parent"];
        const accountType = ACCOUNT_TYPES.includes(req.body.accountType)
            ? req.body.accountType
            : "teacher";

        if (role === "teacher") {
            const result = validateEmail(email);

            if (result.error) {
                return res.status(400).json({ message: result.error });
            }

            canonicalEmail = result.email;

            const existingTeacher = await User.findOne({ email: canonicalEmail });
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

        const user = new User({
            name: nameResult.name,
            username: canonicalUsername,
            email: canonicalEmail,
            password,
            role,
            ...(role === "teacher" ? { accountType } : {}),
        });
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
        // Retires every token issued before now, so a session on another
        // device cannot keep using the old password's access.
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;
        await user.save();

        // The caller is the account owner and is still entitled to be signed
        // in, so hand them a token on the new version rather than logging the
        // person who just changed their password out of their own browser.
        res.json({ message: "Password updated.", token: generateToken(user) });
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
            accountType: req.user.accountType || "teacher",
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

// A teacher updating their own name and email.
//
// Students are not allowed here on purpose: their name and username are
// managed by their teacher, which keeps a classroom roster identifiable and
// means a child cannot rename themselves mid-term.
exports.updateProfile = async (req, res) => {
    try {
        if (req.user.role !== "teacher") {
            return res.status(403).json({ message: "Ask your teacher to change your details." });
        }

        const user = await User.findById(req.user._id);

        if (!user) {
            return res.status(404).json({ message: "User not found." });
        }

        const updates = {};

        if (req.body.name !== undefined) {
            const result = validatePersonName(req.body.name);

            if (result.error) {
                return res.status(400).json({ message: result.error });
            }

            if (result.name !== user.name) updates.name = result.name;
        }

        if (req.body.accountType !== undefined) {
            const ACCOUNT_TYPES = ["teacher", "tutor", "parent"];

            if (!ACCOUNT_TYPES.includes(req.body.accountType)) {
                return res.status(400).json({ message: "Pick a valid account type." });
            }

            // No credential implications, so no password and no token bump.
            if (req.body.accountType !== user.accountType) {
                updates.accountType = req.body.accountType;
            }
        }

        if (req.body.email !== undefined) {
            const result = validateEmail(req.body.email);

            if (result.error) {
                return res.status(400).json({ message: result.error });
            }

            if (result.email !== user.email) {
                // Email is a login credential, so proving the current password
                // stops an unattended session being used to take the account.
                // Once mail sending exists this should also verify the new
                // address before switching, or a typo is a permanent lockout.
                if (!req.body.currentPassword) {
                    return res.status(400).json({
                        message: "Enter your current password to change your email.",
                    });
                }

                const valid = await argon2.verify(user.password, req.body.currentPassword);

                if (!valid) {
                    return res.status(400).json({ message: "Current password is incorrect." });
                }

                const taken = await User.findOne({
                    email: result.email,
                    _id: { $ne: user._id },
                });

                if (taken) {
                    return res.status(400).json({ message: "That email is already in use." });
                }

                updates.email = result.email;
            }
        }

        if (Object.keys(updates).length === 0) {
            return res.json({
                message: "No changes made.",
                name: user.name,
                email: user.email,
            });
        }

        Object.assign(user, updates);

        // Only the email is a credential. A name change must not sign anyone
        // out -- being logged out for fixing a typo is hostile.
        const credentialChanged = updates.email !== undefined;

        if (credentialChanged) {
            user.tokenVersion = (user.tokenVersion ?? 0) + 1;
        }

        await user.save();

        res.json({
            message: "Details updated.",
            name: user.name,
            email: user.email,
            accountType: user.accountType,
            ...(credentialChanged ? { token: generateToken(user) } : {}),
        });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(400).json({ message: "That email is already in use." });
        }

        res.status(500).json({ message: "Failed to update your details." });
    }
};
