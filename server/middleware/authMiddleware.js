const jwt = require("jsonwebtoken");
const User = require("../models/User");

exports.protect = async (req, res, next) => {
    try {
        const header = req.headers.authorization;

        if (!header || !header.startsWith("Bearer ")) {
            return res.status(401).json({message: "Not authorized. No token."});
        }

        const token = header.split(" ")[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        const user = await User.findById(decoded.id).select("-password");
        if (!user) {
            return res.status(401).json({message: "Not authorized."});
        }

        // A credential change bumps tokenVersion, retiring every token issued
        // before it. Both sides default to 0, so tokens minted before this
        // field existed stay valid rather than logging everyone out at once.
        if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
            return res.status(401).json({
                message: "Your password was changed. Please sign in again.",
            });
        }

        req.user = user;
        next();
    } catch (error) {
        return res.status(401).json({message: "Not authorized. Token invalid."});
    }
};