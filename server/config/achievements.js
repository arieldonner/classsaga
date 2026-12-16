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
//
// RULE: changing a family's METRIC or raising its THRESHOLDS means changing its
// `key` as well. Earn records are permanent and are matched by key, so editing
// criteria in place leaves old earns wearing the new label -- a student who met
// the old bar shows as having met one they never saw. A new key starts the
// family clean; the orphaned records are simply never read again. Renaming the
// display `name` alone is always safe.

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
        key: "studentLevel",
        name: "Growing Up",
        icon: "bi-graph-up-arrow",
        // Student level, not the ACTIVE pet's level. Reading the active pet
        // meant buying a new pet and switching to it dropped the metric to 1,
        // so the progress bar regressed from "18/20" to "1/20". Student level
        // sums lifetime XP across every pet, and is also what gates the shop.
        //
        // Thresholds assume ~35 XP on an active day (3 free care actions at 5,
        // plus one battle at 20), so roughly one level every three days.
        metric: "studentLevel",
        describe: (n) => `Reach student level ${n}`,
        tiers: [
            { threshold: 5, points: 10 },
            { threshold: 15, points: 25 },
            { threshold: 40, points: 50, cosmeticKey: null },
        ],
    },
    {
        key: "collector",
        name: "Item Collector",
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
        key: "petCollector",
        name: "Pet Collector",
        icon: "bi-collection-fill",
        metric: "petsOwned",
        describe: (n) => `Own ${n} different pets`,
        // Gold stops at 6 of the current 7 species on purpose. Tying it to
        // "all of them" would mean raising the bar every time a species is
        // added, which makes a completed card read as unfinished. If a
        // collect-them-all goal is wanted once the roster settles, it belongs
        // in its own family rather than mutating this one.
        tiers: [
            { threshold: 2, points: 10 },
            { threshold: 4, points: 25 },
            { threshold: 6, points: 50, cosmeticKey: null },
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
    // One family per operation.
    //
    // There used to be a single `factsMastered` counting every operation at
    // once, under the name "Times Table" -- so mastering addition facts
    // advanced a multiplication achievement. Splitting it is a METRIC change,
    // which per the rule above means new keys: the old earns are orphaned and
    // never read again, and the points already granted stay with the student.
    //
    // Thresholds are the same for all four even though the commutative
    // operations have 78 facts and the others 144. 60 is reachable in every
    // one of them, which is what matters; division and subtraction simply
    // have more headroom above it.
    {
        key: "factsAdd",
        name: "Addition Facts",
        icon: "bi-plus-lg",
        metric: "factsAdd",
        describe: (n) => `Make ${n} addition facts automatic`,
        // Counted by the HIGH-WATER mark, so a later slip can never
        // contradict an earn record that is permanent.
        tiers: [
            { threshold: 10, points: 10 },
            { threshold: 30, points: 25 },
            { threshold: 60, points: 50, cosmeticKey: null },
        ],
    },
    {
        key: "factsSub",
        name: "Subtraction Facts",
        icon: "bi-dash-lg",
        metric: "factsSub",
        describe: (n) => `Make ${n} subtraction facts automatic`,
        // Counted by the HIGH-WATER mark, so a later slip can never
        // contradict an earn record that is permanent.
        tiers: [
            { threshold: 10, points: 10 },
            { threshold: 30, points: 25 },
            { threshold: 60, points: 50, cosmeticKey: null },
        ],
    },
    {
        key: "factsMul",
        name: "Times Table",
        icon: "bi-x-lg",
        metric: "factsMul",
        describe: (n) => `Make ${n} multiplication facts automatic`,
        // Counted by the HIGH-WATER mark, so a later slip can never
        // contradict an earn record that is permanent.
        tiers: [
            { threshold: 10, points: 10 },
            { threshold: 30, points: 25 },
            { threshold: 60, points: 50, cosmeticKey: null },
        ],
    },
    {
        key: "factsDiv",
        name: "Division Facts",
        icon: "bi-slash-lg",
        metric: "factsDiv",
        describe: (n) => `Make ${n} division facts automatic`,
        // Counted by the HIGH-WATER mark, so a later slip can never
        // contradict an earn record that is permanent.
        tiers: [
            { threshold: 10, points: 10 },
            { threshold: 30, points: 25 },
            { threshold: 60, points: 50, cosmeticKey: null },
        ],
    },
    {
        key: "questionsAnswered",
        name: "Practice Makes Perfect",
        icon: "bi-pencil-fill",
        metric: "trainingQuestions",
        describe: (n) => `Answer ${n} training questions`,
        tiers: [
            { threshold: 100, points: 10 },
            { threshold: 500, points: 25 },
            { threshold: 2000, points: 50, cosmeticKey: null },
        ],
    },
    {
        key: "perfectSets",
        name: "Flawless",
        icon: "bi-check-circle-fill",
        metric: "perfectSets",
        describe: (n) => `Finish ${n} training ${n === 1 ? "set" : "sets"} with no mistakes`,
        // This replaces the consecutive-day family that was considered and
        // rejected: some students have no daily access, so a streak would
        // punish circumstance rather than effort. Quality within a single
        // sitting is something any student can reach on their own schedule.
        tiers: [
            { threshold: 1, points: 10 },
            { threshold: 10, points: 25 },
            { threshold: 50, points: 50, cosmeticKey: null },
        ],
    },
];

const TIER_NAMES = ["Bronze", "Silver", "Gold"];

// Frame colors for the badge. Gold reuses the existing palette amber.
//
// Silver is a darker pewter than the obvious #aab0b6: against the parchment
// background a light silver sat at roughly 2.6:1, too close both to the page
// and to the unearned state. Unearned badges are also distinguished by SHAPE
// (dashed, unfilled) rather than by being greyed out, because a gray silver
// badge and a greyed-out bronze one are the same thing to look at.
const TIER_COLORS = ["#cd7f32", "#7f8c99", "var(--color-amber)"];

module.exports = { ACHIEVEMENTS, TIER_NAMES, TIER_COLORS };
