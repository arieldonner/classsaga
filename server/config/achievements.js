// Achievement definitions live in code rather than the database: they are
// versioned, reviewable in a diff, and need no seed script to run against live
// pilot data.
//
// Thresholds are CUMULATIVE and can never be lost. Nothing here is a streak, so
// a missed day or a bad week never resets progress.
//
// `cosmeticKey` is null everywhere for now because the exclusive art does not
// exist yet. Gold still pays points. When the art is ready, fill in the key and
// the engine grants it retroactively to everyone who already earned that tier.

const ACHIEVEMENTS = [
    {
        key: "caretaker",
        name: "Caretaker",
        icon: "bi-heart-fill",
        metric: "careActions",
        describe: (n) => `Care for your pet ${n} times`,
        tiers: [
            { threshold: 10, points: 10 },
            { threshold: 50, points: 25 },
            { threshold: 200, points: 50, cosmeticKey: null },
        ],
    },
    {
        key: "perfectDay",
        name: "Perfect Day",
        icon: "bi-calendar-check-fill",
        metric: "perfectDays",
        describe: (n) => `Feed, play and brush on the same day ${n} ${n === 1 ? "time" : "times"}`,
        tiers: [
            { threshold: 1, points: 10 },
            { threshold: 10, points: 25 },
            { threshold: 50, points: 50, cosmeticKey: null },
        ],
    },
    {
        key: "growingUp",
        name: "Growing Up",
        icon: "bi-graph-up-arrow",
        metric: "petLevel",
        describe: (n) => `Reach level ${n} with your pet`,
        tiers: [
            { threshold: 5, points: 10 },
            { threshold: 10, points: 25 },
            { threshold: 20, points: 50, cosmeticKey: null },
        ],
    },
    {
        key: "collector",
        name: "Collector",
        icon: "bi-bag-fill",
        metric: "itemsOwned",
        describe: (n) => `Own ${n} different items`,
        tiers: [
            { threshold: 5, points: 10 },
            { threshold: 15, points: 25 },
            { threshold: 30, points: 50, cosmeticKey: null },
        ],
    },
    {
        key: "monsterHunter",
        name: "Monster Hunter",
        icon: "bi-shield-fill",
        metric: "monsterIndex",
        describe: (n) => `Defeat ${n} ${n === 1 ? "monster" : "monsters"}`,
        tiers: [
            { threshold: 1, points: 10 },
            { threshold: 5, points: 25 },
            { threshold: 10, points: 50, cosmeticKey: null },
        ],
    },
    {
        key: "regular",
        name: "Regular",
        icon: "bi-sun-fill",
        metric: "activeDays",
        describe: (n) => `Visit on ${n} different days`,
        tiers: [
            { threshold: 10, points: 10 },
            { threshold: 30, points: 25 },
            { threshold: 100, points: 50, cosmeticKey: null },
        ],
    },
    {
        key: "classroomStar",
        name: "Classroom Star",
        icon: "bi-star-fill",
        metric: "pointsEarned",
        describe: (n) => `Earn ${n} points from your teacher`,
        tiers: [
            { threshold: 50, points: 10 },
            { threshold: 250, points: 25 },
            { threshold: 1000, points: 50, cosmeticKey: null },
        ],
    },
];

const TIER_NAMES = ["Bronze", "Silver", "Gold"];

// Frame colours for the badge. Gold reuses the existing palette amber.
//
// Silver is a darker pewter than the obvious #aab0b6: against the parchment
// background a light silver sat at roughly 2.6:1, too close both to the page
// and to the unearned state. Unearned badges are also distinguished by SHAPE
// (dashed, unfilled) rather than by being greyed out, because a grey silver
// badge and a greyed-out bronze one are the same thing to look at.
const TIER_COLORS = ["#cd7f32", "#7f8c99", "var(--color-amber)"];

module.exports = { ACHIEVEMENTS, TIER_NAMES, TIER_COLORS };
