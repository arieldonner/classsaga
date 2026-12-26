const express = require("express");
const router = express.Router();

const User = require("../models/User");
const PointTransaction = require("../models/PointTransaction");
const { protect } = require("../middleware/authMiddleware");
const { pendingRewardItems } = require("../services/achievementEngine");

// The student's notification list, behind the bell in the header.
//
// Two sources, and they behave differently on purpose:
//
//   - An unclaimed achievement reward is a TO-DO. It stays in the list and
//     stays counted until the student claims it. Marking it read on sight
//     would stop the bell doing the one job it exists for.
//
//   - A teacher's point award is a MESSAGE. Seeing it is the whole of dealing
//     with it, so it stops counting once the list has been opened, which is
//     what notificationsSeenAt records.
//
// Both are derived from records that already exist. Nothing here writes a
// notification document, so there is no feed to keep in step with reality and
// nothing to backfill for students who predate the bell.

// How many awards to carry. Enough to be a short history rather than a feed:
// the dashboard already lists the full ledger.
const AWARD_LIMIT = 10;

// Routing paths live on the client, but these two are stable and the item is
// useless without somewhere to go.
const REWARDS_TO = "/student/achievements";
const AWARDS_TO = "/student";

const buildNotifications = async (studentId, seenAt) => {
    const [rewards, awards] = await Promise.all([
        pendingRewardItems(studentId),
        PointTransaction.find(
            { student: studentId, type: "award" },
            { amount: 1, reason: 1, createdAt: 1, teacher: 1 }
        )
            .sort({ createdAt: -1 })
            .limit(AWARD_LIMIT)
            .populate("teacher", "name")
            .lean(),
    ]);

    const items = [
        ...rewards.map((r) => ({
            id: `reward:${r.key}:${r.tier}`,
            kind: "reward",
            title: `${r.name} (${r.tierName})`,
            detail: r.points > 0 ? `${r.points} points to claim` : "Reward to claim",
            icon: r.icon,
            color: r.tierColor,
            to: REWARDS_TO,
            at: r.at,
            // Always, until claimed. See the note above.
            unread: true,
        })),
        ...awards.map((a) => ({
            id: `award:${a._id}`,
            kind: "award",
            title:
                a.amount >= 0
                    ? `+${a.amount} points from ${a.teacher?.name ?? "your teacher"}`
                    : `${a.amount} points from ${a.teacher?.name ?? "your teacher"}`,
            detail: a.reason,
            icon: "bi-star-fill",
            color: "var(--color-amber)",
            to: AWARDS_TO,
            at: a.createdAt,
            unread: !seenAt || (a.createdAt && a.createdAt > seenAt),
        })),
    ];

    // Newest first, with anything missing a date last rather than first -- an
    // earn record written before earnedAt existed should not lead the list.
    items.sort((a, b) => {
        if (!a.at && !b.at) return 0;
        if (!a.at) return 1;
        if (!b.at) return -1;
        return new Date(b.at) - new Date(a.at);
    });

    return { items, unread: items.filter((i) => i.unread).length };
};

router.get("/", protect, async (req, res) => {
    try {
        // Teachers get an empty list rather than a 403: the bell is not
        // rendered for them, and a failing request in the header is noisier
        // than an honest nothing.
        if (req.user.role !== "student") {
            return res.json({ items: [], unread: 0 });
        }

        res.json(
            await buildNotifications(req.user._id, req.user.notificationsSeenAt ?? null)
        );
    } catch (err) {
        res.status(500).json({ message: "Failed to load notifications." });
    }
});

// Opening the list marks the messages in it as seen. Rewards are unaffected,
// so the count drops to however many are still waiting to be claimed.
router.post("/seen", protect, async (req, res) => {
    try {
        if (req.user.role !== "student") {
            return res.json({ items: [], unread: 0 });
        }

        const seenAt = new Date();
        await User.findByIdAndUpdate(req.user._id, {
            $set: { notificationsSeenAt: seenAt },
        });

        res.json(await buildNotifications(req.user._id, seenAt));
    } catch (err) {
        res.status(500).json({ message: "Failed to update notifications." });
    }
});

module.exports = router;
