// Training (math fact practice) definitions and tunables.
//
// The economy here pays for MASTERING A FACT, not for answering a question.
// There are only 78 commutative multiplication facts in 1-12, so the total
// reward available is bounded by the curriculum rather than by time spent. That
// removes the incentive to grind easy problems structurally -- picking the 1s
// and 2s tables masters them out in minutes, after which they pay the review
// trickle and nothing more. The daily points cap is a second line of defense,
// not the primary one.
//
// RULE: anything age-sensitive belongs behind a per-student value or a
// student-selected option, never a constant read straight out of this file.
// The product has to serve 3rd graders and 7th graders from the same code.

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

// Only multiplication is registered for now. The shape is deliberately generic
// so adding an operation is a new entry here plus art-free UI copy, not a
// refactor of the generator, the mastery table or the reward path.
//
// When subtraction and division are added they must be generated from their
// INVERSES -- pick the addition/multiplication fact first, then present it
// backwards (8 x 7 = 56 becomes "56 / 8"). Generating them directly produces
// remainders and negative answers, which are wrong for early grades. It also
// means 8 x 7 and 56 / 8 share one mastery record, which is correct: they are
// the same piece of knowledge.
// A FACT is always a pair (a, b). What changes per operation is how that pair
// is read out and what counts as the answer.
//
// Subtraction and division are generated from their inverses rather than
// directly, which is what keeps every answer whole and non-negative:
//
//   mul  (a, b) shows  a  x  b        answer a*b
//   div  (a, b) shows a*b /  a        answer b      a is the divisor
//   add  (a, b) shows  a  +  b        answer a+b
//   sub  (a, b) shows a+b -  a        answer b      a is the subtrahend
//
// So `a` is always the number the student chose to drill -- their 8 times
// table, dividing by 8, adding 8, subtracting 8 -- and `b` sweeps the range.
// One selector shape serves all four.
//
// `commutative` decides whether (a, b) and (b, a) are the same fact. They are
// for multiplication and addition, which halves 144 ordered pairs to 78 and
// stops a student being asked to master the same knowledge twice. They are
// NOT for division and subtraction: 56 / 8 and 56 / 7 are different retrievals
// and a student can have one automatic without the other.
const OPERATIONS = {
    add: {
        key: "add",
        name: "Addition",
        symbol: "+",
        focusLabel: "add",
        focusPrefix: "+",
        commutative: true,
        selectable: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        gridRowLabel: "First number",
        gridColLabel: "Second number",
        partnerRange: [1, 12],
        answer: (a, b) => a + b,
        display: (a, b) => [a, b],
    },

    sub: {
        key: "sub",
        name: "Subtraction",
        symbol: "-",
        focusLabel: "subtract",
        focusPrefix: "-",
        commutative: false,
        selectable: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        gridRowLabel: "Subtract",
        gridColLabel: "Answer",
        partnerRange: [1, 12],
        // Built from a + b = c, then asked backwards, so it never goes
        // negative. Stored as (subtrahend, difference), shown as the sum minus
        // the subtrahend.
        answer: (a, b) => b,
        display: (a, b) => [a + b, a],
    },

    mul: {
        key: "mul",
        name: "Multiplication",
        symbol: "x",
        // How the focus selector should read for this operation.
        focusLabel: "times table",
        focusPrefix: "",
        commutative: true,
        selectable: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        gridRowLabel: "First number",
        gridColLabel: "Second number",
        partnerRange: [1, 12],
        answer: (a, b) => a * b,
        // The operands AS SHOWN. For a commutative operation they are the
        // stored pair, and generation randomizes the order so a focus of [8]
        // is not always "8 x n".
        display: (a, b) => [a, b],
    },

    div: {
        key: "div",
        name: "Division",
        symbol: "\u00f7",
        focusLabel: "divide by",
        focusPrefix: "÷",
        // 56 / 8 and 56 / 7 are different facts.
        commutative: false,
        selectable: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        gridRowLabel: "Divide by",
        gridColLabel: "Answer",
        partnerRange: [1, 12],
        // Built from a x b = c, then asked backwards, so it never produces a
        // remainder.
        answer: (a, b) => b,
        // Stored as (divisor, quotient) but SHOWN as dividend over divisor --
        // the pair is the fact's identity, not the question on screen.
        display: (a, b) => [a * b, a],
    },
};
const DEFAULT_OPERATION = "add";

// ---------------------------------------------------------------------------
// Mastery
// ---------------------------------------------------------------------------

// A fact climbs these in order. The split between SOLID and AUTOMATIC is the
// whole point of the feature: an older student can reach the right answer by
// deriving it (8 x 7 = 8 x 5 + 8 x 2) or counting up, so correctness alone
// would let them "master" the entire table without gaining any recall speed.
// Paying again at AUTOMATIC aims the remaining reward at exactly that gap.
const MASTERY = {
    UNSEEN: 0,
    LEARNING: 1,
    SOLID: 2,     // right 3 times in a row, at any speed
    AUTOMATIC: 3, // right 3 times in a row, fast
};

const MASTERY_NAMES = ["Not started", "Learning", "Solid", "Automatic"];

// Consecutive correct answers needed to advance a level.
const MASTERY_STREAK = 3;

// Consecutive MISSES needed to demote an automatic fact back to solid.
//
// Two, not one, because a single wrong answer is as likely to be a typo or a
// mis-tap as a genuine lapse -- and demoting a fact the student does know, on
// evidence that weak, is both wrong and discouraging. One slip is forgiven;
// missing the same fact twice in a row is real. Any correct answer clears the
// count.
const DEMOTE_AFTER_MISSES = 2;

// Recall-speed targets, in milliseconds.
//
// For typed answers this is measured to the FIRST KEYSTROKE, not to submit:
// submit time includes typing a two or three digit number, which measures
// dexterity rather than recall. For multiple choice it is measured to the
// click, with a longer allowance because reading four options takes time.
//
// The defaults are deliberately generous -- they have to be survivable for a
// 3rd grader, and an unreachable bar is worse than a loose one: a student who
// never clears it stops trying. Tighten per student once they are clearing it
// comfortably.
//
// Raising or lowering this later is SAFE and non-destructive. A correct answer
// can only ever raise a fact's level (every branch takes the max of the old
// level), and demotion needs two consecutive MISSES -- so tightening the bar
// never revokes an Automatic, a cake or an achievement. It just means the next
// not-yet-automatic fact has to be answered quicker.
//
// 5s is a fluency bar rather than a strict automaticity one: some facts can be
// derived inside it, by doubling or counting in fives. That is a reasonable
// place to start for a student still building recall, and the override is how
// it gets stricter later.
const RECALL_TARGET_MS = {
    input: 5000,
    // Vestigial: multiple choice cannot reach AUTOMATIC, so nothing compares
    // against this any more. Kept so the mode still reports a coherent target.
    choice: 6000,
};

// How long after the first keystroke a typed answer may still be submitted and
// still count as fast.
//
// This closes a hole in measuring to the first keystroke. On its own, that
// rewards the recall moment correctly -- but it can be gamed by hitting any
// digit the instant the question appears, thinking for twenty seconds, then
// clearing it and typing the real answer. The first keystroke was fast; the
// recall was not. Requiring the submission to land within this window of it
// makes that impossible, while leaving honest typing of a two or three digit
// number comfortable room.
const TYPE_ALLOWANCE_MS = 2500;

// FLOOR on a plausible answer.
//
// Added after watching a real student click straight through a multiple-choice
// set. Guessing at random is right a quarter of the time, and every one of
// those paid XP and counted toward mastery -- so three lucky taps in a row
// could push a fact to Solid that the student could not actually do.
//
// Nobody reads a question, reads four options and decides inside 600ms; in
// typed mode the floor is lower, because a known fact can be struck almost on
// reflex and the first keystroke is what gets timed. An answer under the floor
// is recorded and scored, but it pays nothing and moves no mastery -- and the
// student is told why, since silently ignoring input is worse than refusing
// it out loud.
const MIN_PLAUSIBLE_MS = {
    input: 300,
    choice: 600,
};

// Bonus XP for a run of correct answers inside one set, paid as the run
// reaches each milestone.
//
// This is the other half of the anti-clicking fix, and the more important half
// because it is a carrot. Random guessing in four-option multiple choice
// reaches a run of five about one time in a thousand, so moving reward from
// "per correct answer" (which guessing farms at 25%) toward "correct answers
// in a row" makes paying attention strictly better than tapping -- without
// taking anything away from a student who is simply wrong sometimes.
//
// Capped by arithmetic: a set is 10 questions, so the most any set can pay is
// the 5 and the 10 milestone together.
const STREAK_BONUS_XP = {
    5: 5,
    10: 15,
};

const streakBonusFor = (streak) => STREAK_BONUS_XP[streak] ?? 0;

// Anything slower than this is thrown away for speed purposes. The student
// walked off, got interrupted, or lost the thread -- common enough with ADHD
// that treating it as a slow answer would quietly block mastery forever. The
// answer still counts for correctness; only the timing is discarded.
const LATENCY_IGNORE_MS = 30000;

// Single source of truth for "was that fast enough". Everything about recall
// speed goes through here so it can become self-calibrating later -- deriving
// the target from the student's own median latency on facts they have already
// automated would adapt to any grade level with no configuration at all.
//
// `student.trainingRecallTargetMs`, when set, is the typed-answer target; the
// multiple-choice allowance scales with it.
const recallTargetMs = (mode, student) => {
    const override = student?.trainingRecallTargetMs;

    if (typeof override === "number" && override > 0) {
        return mode === "choice" ? override + 1000 : override;
    }

    return RECALL_TARGET_MS[mode] ?? RECALL_TARGET_MS.input;
};

// ---------------------------------------------------------------------------
// Sets and rewards
// ---------------------------------------------------------------------------

const SET_LENGTH = 10;

// Answer modes, in difficulty order. Multiple choice is a scaffold: with
// options 54/56/63/72 showing, 8 x 7 can be solved by elimination without
// recall, so it pays less. Paying MORE for the harder mode is not exploitable,
// because the exploit direction is always downward -- and mastery-based payment
// already closes that one.
// `canReachAutomatic` is the important field here.
//
// Multiple choice cannot demonstrate automaticity, so it cannot award it. With
// four options showing, 8 x 7 can be solved by ELIMINATION -- recognizing 56
// among 54/63/72 is a different skill from retrieving it, and recognition is
// the easier one. A student could clear the whole table in multiple choice
// without ever producing a single answer from memory.
//
// So multiple choice tops out at SOLID. It stays available as a scaffold, and
// it never un-earns an Automatic the student already has, but the last step is
// reserved for typing the answer. That also means the reward item, which now
// hangs off Automatic, cannot be collected in the easier mode.
const MODES = {
    choice: {
        key: "choice",
        name: "Multiple choice",
        xpMultiplier: 1,
        optionCount: 4,
        canReachAutomatic: false,
    },
    input: {
        key: "input",
        name: "Type the answer",
        xpMultiplier: 1.5,
        canReachAutomatic: true,
    },
};

const DEFAULT_MODE = "input";

// XP is the generous lever. It is not the teacher's currency and cannot be
// spent, so there is no reason to be stingy with it: a good set on weak facts
// lands around 40 XP against roughly 35 XP from every other daily source
// combined. "Math grows your pet faster than anything else" is the intended
// message.
const XP = {
    ADVANCE: 3,          // a correct answer that moved a fact up a level
    CORRECT: 2,          // a correct answer on a fact still being learned
    REVIEW: 1,           // a correct answer on an already-automatic fact
    ACCURACY_BONUS: 10,  // set finished at or above ACCURACY_BONUS_MIN
};

const ACCURACY_BONUS_MIN = 0.9;

// Points are capped. Paid once per completed SET rather than per question, so
// what gets rewarded is finishing rather than tapping -- and a set abandoned
// half way pays no points while still paying all the XP it earned, which
// matters for a student who runs out of attention mid-set.
const POINTS_PER_SET = 5;
const MAX_REWARDED_SETS_PER_DAY = 2;

// => 10 points/day, matching the daily login bonus.
const MAX_POINTS_PER_DAY = POINTS_PER_SET * MAX_REWARDED_SETS_PER_DAY;

// What training hands over, and when.
//
// The scarcity is inverted on purpose: the COMMON reward is the cheaper one.
//
//   every fact made automatic   -> a battle token  (444 across all four ops)
//   every table finished        -> a cake           (48 across all four ops)
//   a perfect set               -> one roll on the drop table, capped daily
//
// All three are bounded by the curriculum rather than by time spent, which is
// the property the whole economy rests on. Items are referenced by ShopItem.key
// so renaming one in the shop cannot silently break the reward that grants it.

// Earned on each fact reaching AUTOMATIC. Buys one extra battle on a day the
// free one is already spent.
//
// A token is the right COMMON reward because it is spent rather than kept:
// 444 of them across the four operations is 444 extra fights, but it is not
// 444 of anything permanent. The cake, which grants +1 to every battle stat,
// has to stay on the rare side for exactly that reason.
//
// Needs no cap and no idempotency guard of its own: mastery is a high-water
// mark, so a fact can mint exactly one token in its lifetime. The guard that
// stops the XP regrind is the same guard that stops a second token.
const MASTERY_REWARD_ITEM_KEY = "battleToken";

// Earned when every fact in a table is automatic: 48 across the four
// operations, against 444 tokens.
//
// A cake grants +1 to every battle stat permanently, so it belongs here and
// nowhere more common -- and it cannot be purchasable either, since no price
// bounds a permanent stat. Earned-only, and only for finishing a whole table,
// is the bound.
const TABLE_REWARD_ITEM_KEY = "cake";

// One roll when a set is finished with no mistakes, and only while the day
// still has point-earning sets left -- the same gate as the points and the
// accuracy bonus, so perfect sets cannot be farmed indefinitely.
const PERFECT_SET_DROPS = [
    { key: "battleToken", chance: 0.3 },
    { key: null, chance: 0.3 },  // a random active consumable
];

// Plain-language explanation of the mastery ladder, built FROM the constants
// above rather than written out separately -- otherwise changing
// MASTERY_STREAK silently leaves the UI telling students a rule that is no
// longer the rule.
//
// The speed bar is given as an approximate number of seconds, not as a
// countdown. Students should know what the rule is; they should not have a
// clock ticking at them while they try to remember 8 x 7. Those are different
// things, and only the second one makes a struggling student stop showing up.
const masteryCriteria = (student) => {
    const seconds = Math.floor(recallTargetMs("input", student) / 1000);

    return [
        { level: MASTERY.UNSEEN, name: MASTERY_NAMES[MASTERY.UNSEEN], how: "You haven't tried this one yet." },
        { level: MASTERY.LEARNING, name: MASTERY_NAMES[MASTERY.LEARNING], how: "You've started practicing this fact." },
        {
            level: MASTERY.SOLID,
            name: MASTERY_NAMES[MASTERY.SOLID],
            how: `Right ${MASTERY_STREAK} times in a row. You can work it out.`,
        },
        {
            level: MASTERY.AUTOMATIC,
            name: MASTERY_NAMES[MASTERY.AUTOMATIC],
            how: `Right ${MASTERY_STREAK} times in a row, each in about ${seconds} seconds or less, with the answer typed in. You just know it.`,
        },
    ];
};

module.exports = {
    OPERATIONS,
    masteryCriteria,
    DEFAULT_OPERATION,
    MASTERY,
    MASTERY_NAMES,
    MASTERY_STREAK,
    DEMOTE_AFTER_MISSES,
    MIN_PLAUSIBLE_MS,
    STREAK_BONUS_XP,
    streakBonusFor,
    TYPE_ALLOWANCE_MS,
    RECALL_TARGET_MS,
    LATENCY_IGNORE_MS,
    recallTargetMs,
    SET_LENGTH,
    MODES,
    DEFAULT_MODE,
    XP,
    ACCURACY_BONUS_MIN,
    POINTS_PER_SET,
    MAX_REWARDED_SETS_PER_DAY,
    MAX_POINTS_PER_DAY,
    MASTERY_REWARD_ITEM_KEY,
    TABLE_REWARD_ITEM_KEY,
    PERFECT_SET_DROPS,
};
