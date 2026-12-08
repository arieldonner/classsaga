import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import api from "../../api/api";
import MasteryGrid from "../../components/MasteryGrid";
import "./Training.css";

// Practice math facts.
//
// Two things drive the presentation, both of them deliberate:
//
//  1. NO VISIBLE TIMER. Recall speed is measured -- it is what separates
//     "can work it out" from "knows it" -- but a countdown on screen turns
//     practice into a test, and a student who already knows they are behind
//     on these facts will simply stop opening the page.
//  2. RESTRAINED FEEDBACK. A tick and the next question, not confetti. This
//     has to work for a 7th grader as well as a 3rd grader, and effusive
//     praise reads as condescending to the older one. The warmth comes from
//     the pet, the XP and the grid filling in.
//
// Correct answers auto-advance. A miss waits for a click, so the right answer
// is actually read rather than skipped past.
//
// The hold has to outlast two things or they get cut off mid-flight: the
// pet's reaction animation, and the +XP number floating up (1.1s).
//
// It also has to be long enough to READ. The hold therefore scales with how
// much the feedback actually says -- a bare "Correct" needs less time on
// screen than "Correct - XP +5", and a fact becoming automatic is worth
// pausing on properly. Keeping the pace brisk matters, but not at the cost of
// the student never seeing what they earned.
const CORRECT_HOLD_MS = 900;
const XP_READ_MS = 300;
const BIG_MOMENT_HOLD_MS = 1800;

const holdFor = (data) => {
    if (data.becameAutomatic || data.pet?.leveledUp) return BIG_MOMENT_HOLD_MS;

    return data.xpAwarded > 0 ? CORRECT_HOLD_MS + XP_READ_MS : CORRECT_HOLD_MS;
};

const Training = () => {
    const [options, setOptions] = useState(null);
    const [phase, setPhase] = useState("setup"); // setup | drill | summary | grid
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    // Setup choices
    const [mode, setMode] = useState("input");
    const [focus, setFocus] = useState([]); // empty = whole table

    // Drill
    const [session, setSession] = useState(null);
    const [cursor, setCursor] = useState(0);
    const [typed, setTyped] = useState("");
    // Which option was clicked, so the tiles themselves can carry the result.
    // The server does not echo the response back, and it does not need to --
    // this is purely what to paint.
    const [chosen, setChosen] = useState(null);
    const [feedback, setFeedback] = useState(null);
    const [sessionXp, setSessionXp] = useState(0);
    // Indexed by question: true correct, false wrong, undefined unanswered.
    // Kept here because the client's copy of the session is not updated with
    // grades -- only a requeued question is patched back into it.
    const [results, setResults] = useState([]);
    const [summary, setSummary] = useState(null);

    // Pet
    const [pet, setPet] = useState(null);
    // "" | nodding | cheering | celebrating -- escalating, so an ordinary
    // right answer stays small and the big reaction still means something.
    const [petReaction, setPetReaction] = useState("");
    const [streak, setStreak] = useState(0);
    // Keyed so each gain remounts the floating number and replays it.
    const [xpFloat, setXpFloat] = useState(null);
    // Which way the pet is facing, and whether it is mid-turn. A fourth idle
    // channel on its own clock -- see the turn effect below.
    const [facing, setFacing] = useState(1);
    const [turning, setTurning] = useState(false);

    const [grid, setGrid] = useState(null);

    // Latency is measured from when the question was painted. For a typed
    // answer we stop at the FIRST KEYSTROKE, not at submit: submit time
    // includes typing a two or three digit number, which measures dexterity
    // rather than recall.
    const shownAtRef = useRef(null);
    const firstKeyAtRef = useRef(null);
    const inputRef = useRef(null);
    const advanceTimerRef = useRef(null);
    // Read by the turn scheduler. A ref rather than the state value so that
    // scheduler does not restart -- and re-randomise its interval -- on every
    // single answer.
    const petReactionRef = useRef("");

    const loadOptions = useCallback(async () => {
        try {
            const res = await api.get("/api/training/options");
            setOptions(res.data);
            setMode(res.data.defaults.mode);
        } catch {
            setError("Could not load training options.");
        }
    }, []);

    const loadGrid = useCallback(async () => {
        try {
            const res = await api.get("/api/training/grid");
            setGrid(res.data);
        } catch {
            // The grid is a progress surface, not load-bearing for drilling.
        }
    }, []);

    useEffect(() => {
        loadOptions();
        loadGrid();

        api.get("/api/pets/my-pet")
            .then((res) => setPet(res.data))
            .catch(() => setPet(null));
    }, [loadOptions, loadGrid]);

    // Clear any pending auto-advance on unmount so a timer cannot fire into
    // an unmounted component.
    useEffect(() => () => clearTimeout(advanceTimerRef.current), []);

    // The pet turns around now and then.
    //
    // Not a mirror flip: snapping to scaleX(-1) reads as a rendering glitch.
    // The sprite squeezes to nothing, the facing swaps at the midpoint, and it
    // expands the other way -- which reads as the pet turning to look around.
    //
    // The interval is re-randomised every time rather than fixed, so the turns
    // never fall into a rhythm with the sway and breathe loops. That is the
    // whole point of another channel: it only adds life if it stays out of
    // step with the others.
    useEffect(() => {
        if (!pet) return;

        let turnTimer;
        let swapTimer;
        let endTimer;

        const scheduleTurn = () => {
            turnTimer = setTimeout(() => {
                // Never turn over the top of a reaction -- the two animations
                // target the same sprite and would fight.
                if (petReactionRef.current === "") {
                    setTurning(true);
                    swapTimer = setTimeout(() => setFacing((f) => -f), 130);
                    endTimer = setTimeout(() => setTurning(false), 280);
                }

                scheduleTurn();
            }, 7000 + Math.random() * 7000);
        };

        scheduleTurn();

        return () => {
            clearTimeout(turnTimer);
            clearTimeout(swapTimer);
            clearTimeout(endTimer);
        };
    }, [pet]);

    useEffect(() => {
        petReactionRef.current = petReaction;
    }, [petReaction]);

    const operation = useMemo(
        () => options?.operations?.find((op) => op.key === (options?.defaults?.operation ?? "mul")),
        [options]
    );

    // Per-table mastery, derived from the grid the page already loaded rather
    // than asking the server for a second shape of the same data.
    const tableStats = useMemo(() => {
        if (!grid || !operation) return {};

        const byFact = new Map(grid.cells.map((c) => [`${c.a}:${c.b}`, c]));
        const stats = {};

        operation.selectable.forEach((value) => {
            let automatic = 0;
            let total = 0;

            operation.selectable.forEach((partner) => {
                const a = Math.min(value, partner);
                const b = Math.max(value, partner);
                const cell = byFact.get(`${a}:${b}`);

                if (!cell) return;

                total += 1;
                if (cell.level >= 3) automatic += 1;
            });

            stats[value] = { automatic, total };
        });

        return stats;
    }, [grid, operation]);

    // The three tables with the most ground left, so "where do I even start"
    // is one click instead of a judgement call. Tables already finished are
    // excluded rather than ranked last.
    const weakestTables = useMemo(
        () =>
            Object.entries(tableStats)
                .filter(([, s]) => s.total > 0 && s.automatic < s.total)
                .sort((x, y) => x[1].automatic - y[1].automatic)
                .slice(0, 3)
                .map(([value]) => Number(value))
                .sort((x, y) => x - y),
        [tableStats]
    );

    const question = session?.questions?.[cursor] ?? null;

    // Reset the clock whenever a new question comes up.
    useEffect(() => {
        if (phase !== "drill" || !question) return;

        shownAtRef.current = performance.now();
        firstKeyAtRef.current = null;
        setTyped("");

        if (mode === "input") inputRef.current?.focus();
    }, [phase, cursor, question, mode]);

    const toggleFocus = (value) => {
        setFocus((prev) =>
            prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value].sort((a, b) => a - b)
        );
    };

    const startSet = async () => {
        setBusy(true);
        setError("");

        try {
            const res = await api.post("/api/training/session", {
                operation: operation?.key,
                mode,
                focus, // empty array = the whole table, handled server-side
            });

            setSession(res.data.session);
            setCursor(res.data.session.cursor);
            setSessionXp(0);
            setSummary(null);
            setFeedback(null);
            setStreak(0);
            setXpFloat(null);
            setResults([]);
            setChosen(null);
            setPhase("drill");
        } catch (err) {
            setError(err.response?.data?.message || "Could not start a training set.");
        } finally {
            setBusy(false);
        }
    };

    const goToNext = useCallback(() => {
        clearTimeout(advanceTimerRef.current);
        setFeedback(null);
        setChosen(null);
        setPetReaction("");
        setCursor((c) => c + 1);
    }, []);

    const submit = async (value) => {
        if (busy || feedback || !question) return;

        const numeric = Number(value);

        if (!Number.isFinite(numeric)) return;

        setChosen(numeric);

        // Two clocks. The recall moment is the first keystroke for a typed
        // answer (or the click in multiple choice); the submit clock is when
        // the answer was actually sent. The server needs both -- the first
        // alone can be gamed by tapping a digit on sight and correcting it
        // after a long think.
        const now = performance.now();
        const recalledAt = mode === "input" ? firstKeyAtRef.current ?? now : now;
        const latencyMs = shownAtRef.current === null ? null : Math.round(recalledAt - shownAtRef.current);
        const submitMs = shownAtRef.current === null ? null : Math.round(now - shownAtRef.current);

        setBusy(true);

        try {
            const res = await api.post(`/api/training/session/${session.id}/answer`, {
                index: cursor,
                answer: numeric,
                latencyMs,
                submitMs,
            });

            const data = res.data;

            setFeedback(data);
            setSessionXp((xp) => xp + (data.xpAwarded || 0));
            setResults((prev) => {
                const next = [...prev];
                next[cursor] = data.correct;
                return next;
            });

            // A miss requeues the fact a few questions later by REPLACING a
            // question still ahead of us. The copy held here is now stale, so
            // patch it -- otherwise that slot would render the old question
            // while the server grades the requeued one.
            if (data.requeuedQuestion) {
                setSession((prev) => {
                    if (!prev) return prev;

                    const questions = [...prev.questions];
                    questions[data.requeuedQuestion.index] = data.requeuedQuestion;

                    return { ...prev, questions };
                });
            }

            if (data.pet) {
                setPet((prev) => (prev ? { ...prev, level: data.pet.level, experience: data.pet.experience } : prev));
            }

            // Reactions escalate rather than all being loud. A nod for an
            // ordinary right answer, a cheer once a run is going, and the big
            // existing celebration reserved for the two things that actually
            // matter: a fact becoming automatic, or a level up.
            if (data.correct) {
                const nextStreak = streak + 1;

                setStreak(nextStreak);
                setPetReaction(
                    data.becameAutomatic || data.pet?.leveledUp
                        ? "celebrating"
                        : nextStreak >= 3
                            ? "cheering"
                            : "nodding"
                );

                if (data.xpAwarded > 0) {
                    setXpFloat({ id: `${cursor}-${Date.now()}`, amount: data.xpAwarded });
                }
            } else {
                // A miss resets the run but provokes no sad animation. A pet
                // looking hurt when a student misses a fact turns practice
                // into something to avoid.
                setStreak(0);
            }

            const hold = holdFor(data);

            if (data.finished) {
                setSummary(data.summary);
                // Let the last answer's feedback land before switching views.
                advanceTimerRef.current = setTimeout(() => {
                    setPhase("summary");
                    setFeedback(null);
                    setPetReaction("");
                    loadGrid();
                    loadOptions();
                }, data.correct ? hold + 300 : 1200);
            } else if (data.correct) {
                // Correct answers do not need acknowledging; a miss does.
                advanceTimerRef.current = setTimeout(goToNext, hold);
            }
        } catch (err) {
            setError(err.response?.data?.message || "Could not submit that answer.");
        } finally {
            setBusy(false);
        }
    };

    const onTypedChange = (e) => {
        // Stamp the recall moment once, on the first character.
        if (firstKeyAtRef.current === null && e.target.value !== "") {
            firstKeyAtRef.current = performance.now();
        }

        // Digits only, so a stray letter cannot look like a wrong answer.
        setTyped(e.target.value.replace(/[^0-9]/g, ""));
    };

    const quit = async () => {
        if (!session) return;

        try {
            await api.post(`/api/training/session/${session.id}/abandon`);
        } catch {
            // Closing the set is a courtesy; the XP is already paid.
        }

        setSession(null);
        setPhase("setup");
        loadGrid();
        loadOptions();
    };

    const today = options?.today;
    const symbol = operation?.symbol ?? "x";

    // -----------------------------------------------------------------------

    const renderPet = () => {
        if (!pet) return null;

        const xpPerLevel = options?.xpPerLevel ?? 100;
        const xpPct = Math.min(100, Math.round(((pet.experience ?? 0) / xpPerLevel) * 100));

        return (
            <div className={`training-pet pet-container ${petReaction}`}>
                {/* Three animation channels on three different elements, each
                    with its own period: a slow sway, a faster breath, and the
                    reaction. They drift in and out of phase, which is what
                    makes the pet look alive -- rather than making any single
                    motion bigger. */}
                <div className="training-pet-stage">
                    {/* One element per animation channel. Stacking them on a
                        single element does not work -- a CSS animation and an
                        inline transform both write `transform`, and the later
                        one simply wins. */}
                    <div className={`training-pet-turn ${turning ? "turning" : ""}`}>
                        <div className="training-pet-facing" style={{ transform: `scaleX(${facing})` }}>
                            <div className="training-pet-sway">
                                <div className="pet-sprite">
                                    <img
                                        className="training-pet-breathe"
                                        src={`/assets/pets/${pet.species}.png`}
                                        alt={pet.name}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    {xpFloat && (
                        <span key={xpFloat.id} className="training-xp-float" aria-hidden="true">
                            +{xpFloat.amount} XP
                        </span>
                    )}

                </div>

                <div className="small mt-1">
                    <strong>{pet.name}</strong> • Level {pet.level}
                </div>

                {/* The XP bar is the point of paying per question: the student
                    can watch their own answers move it. */}
                <div className="training-xp-bar mt-1" role="img"
                    aria-label={`${pet.name} has ${pet.experience} of ${xpPerLevel} XP toward level ${pet.level + 1}`}>
                    <div className="training-xp-fill" style={{ width: `${xpPct}%` }} />
                </div>
                <div className="training-xp-text">
                    {pet.experience ?? 0} / {xpPerLevel} XP to level {pet.level + 1}
                </div>
            </div>
        );
    };

    const renderSetup = () => (
        <>
            {/* Nothing here was obvious from the screen alone. Kept short and
                concrete -- the numbers come from the server so they cannot
                disagree with what the rewards actually do. */}
            <div className="card shadow-sm p-4 mb-4 training-howto">
                <h5 className="mb-3">How training works</h5>
                <ol className="mb-3">
                    <li>
                        Pick the numbers you want to practise, then answer{" "}
                        {options?.setLength ?? 10} questions.
                    </li>
                    <li>
                        Every correct answer gives <strong>{pet?.name ?? "your pet"}</strong> XP
                        straight away. You can watch the XP bar fill up as you go.
                    </li>
                    <li>
                        Finishing a set earns <strong>{options?.rewards?.pointsPerSet ?? 5} points</strong>,
                        for the first {options?.rewards?.maxRewardedSetsPerDay ?? 2} sets each day.
                        After that, practice still gives XP.
                    </li>
                    <li>
                        Every time you make a fact <strong>Automatic</strong>, you get a snack for
                        your pet. There's one for every fact, so there are{" "}
                        {grid?.total ?? 78} to collect in all.
                    </li>
                    <li>
                        Getting one wrong never costs you points or XP, and one slip won't undo a
                        fact you've already mastered — it just comes back a few questions later so
                        you get another go. Miss the same fact twice in a row and it drops from
                        Automatic back to Solid until you get it quick again.
                    </li>
                </ol>
                <p className="mb-0 text-muted small">
                    There's no timer on the screen. Answering quickly is how a fact becomes
                    Automatic, but nothing is ever counted against you for taking your time.
                </p>
            </div>

            <div className="card shadow-sm p-4 mb-4">
                <h5 className="mb-3">What do you want to practise?</h5>

                {/* The number picker IS the progress display.
                    "78 facts" is not a goal anyone can feel progress toward;
                    "my 8s, 9 of 12" is. Twelve tables means twelve reachable
                    sub-goals, each one completable in a sitting, and showing
                    them here means choosing what to practise and seeing where
                    you are weak are the same screen rather than two drab ones. */}
                <div className="mb-4">
                    <div className="d-flex justify-content-between align-items-end mb-2">
                        <div className="form-label mb-0">Pick a times table</div>
                        <div className="d-flex gap-2">
                            {weakestTables.length > 0 && (
                                <button
                                    type="button"
                                    className="btn btn-sm btn-outline-primary"
                                    onClick={() => setFocus(weakestTables)}
                                >
                                    Practise my weakest
                                </button>
                            )}
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() => setFocus([])}
                            >
                                Whole table
                            </button>
                        </div>
                    </div>

                    <div className="training-tables">
                        {(operation?.selectable ?? []).map((value) => {
                            const stat = tableStats[value];
                            const pct = stat?.total ? (stat.automatic / stat.total) * 100 : 0;
                            const done = stat?.total > 0 && stat.automatic === stat.total;
                            const selected = focus.includes(value);

                            return (
                                <button
                                    key={value}
                                    type="button"
                                    className={`training-table-tile ${selected ? "selected" : ""} ${
                                        done ? "complete" : ""
                                    }`}
                                    aria-pressed={selected}
                                    aria-label={`${value} times table, ${stat?.automatic ?? 0} of ${
                                        stat?.total ?? 0
                                    } automatic`}
                                    onClick={() => toggleFocus(value)}
                                >
                                    {done && (
                                        <i className="bi bi-star-fill training-table-star" aria-hidden="true" />
                                    )}
                                    <span className="training-table-number">{value}</span>
                                    <span className="training-table-count">
                                        {stat?.automatic ?? 0}/{stat?.total ?? 0}
                                    </span>
                                    <span className="training-table-track" aria-hidden="true">
                                        <span
                                            className="training-table-fill"
                                            style={{ width: `${pct}%` }}
                                        />
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="text-muted small mt-2">
                        {focus.length === 0
                            ? "Practising every fact"
                            : `Practising ${focus.join(", ")}`}
                    </div>
                </div>

                <div className="mb-4">
                    <div className="form-label">How do you want to answer?</div>
                    {(options?.modes ?? []).map((m) => (
                        <div className="form-check" key={m.key}>
                            <input
                                className="form-check-input"
                                type="radio"
                                name="training-mode"
                                id={`mode-${m.key}`}
                                checked={mode === m.key}
                                onChange={() => setMode(m.key)}
                            />
                            <label className="form-check-label" htmlFor={`mode-${m.key}`}>
                                {m.name}
                                <span className="text-muted small ms-2">
                                    {m.canReachAutomatic
                                        ? "Worth more XP, and the only way to make a fact Automatic"
                                        : "Easier practice — facts can reach Solid, but not Automatic"}
                                </span>
                            </label>
                        </div>
                    ))}
                </div>

                <div className="d-flex align-items-center gap-3">
                    <button className="btn btn-primary" onClick={startSet} disabled={busy}>
                        {busy ? "Starting..." : `Start ${options?.defaults?.setLength ?? 10} questions`}
                    </button>

                    {today && (
                        <span className="text-muted small">
                            {today.setsRewardableLeft > 0
                                ? `${today.setsRewardableLeft} point-earning ${
                                      today.setsRewardableLeft === 1 ? "set" : "sets"
                                  } left today`
                                : "Daily points earned — practice still gives XP"}
                        </span>
                    )}
                </div>
            </div>

            {grid && (
                <div className="card shadow-sm p-4">
                    <h5 className="mb-3">My progress</h5>
                    <MasteryGrid
                        grid={grid}
                        masteryNames={grid.masteryNames}
                        criteria={grid.masteryCriteria}
                    />
                </div>
            )}
        </>
    );

    const renderDrill = () => {
        const total = session?.length ?? 0;
        const answered = cursor;

        return (
            <>
                <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="text-muted small">
                        Question {Math.min(cursor + 1, total)} of {total}
                    </span>
                    <span className="training-xp-tally">
                        <i className="bi bi-lightning-charge-fill" aria-hidden="true" /> {sessionXp} XP
                    </span>
                </div>

                {/* Pips rather than a bar: the run is readable at a glance --
                    how far in, what was missed, what is still ahead. A bar
                    only shows the first of those. */}
                <div
                    className="training-pips mb-4"
                    role="img"
                    aria-label={`Question ${Math.min(cursor + 1, total)} of ${total}`}
                >
                    {(session?.questions ?? []).map((_, i) => (
                        <span
                            key={i}
                            className={`training-pip ${
                                results[i] === true
                                    ? "pip-correct"
                                    : results[i] === false
                                        ? "pip-wrong"
                                        : i === answered
                                            ? "pip-current"
                                            : ""
                            }`}
                        />
                    ))}
                </div>

                <div className="row g-3 align-items-stretch">
                    <div className="col-12 col-md-8">
                        <div className="card shadow-sm p-4 h-100 training-question-card">
                            {question && (
                            <>
                                <div className="training-ask">
                                    <div className="training-question">
                                        {question.shownA} {symbol} {question.shownB}
                                    </div>
                                    {/* Combo meter. Escalates with the run,
                                        which is what makes a long run feel
                                        like it is building to something. */}
                                    {streak > 0 && (
                                        <div
                                            className={`training-combo tier-${Math.min(
                                                3,
                                                Math.floor(streak / 3)
                                            )}`}
                                        >
                                            <i className="bi bi-fire" aria-hidden="true" />
                                            <span>{streak} in a row</span>
                                        </div>
                                    )}
                                </div>

                                {question.isRetry && !feedback && (
                                    <div className="text-muted small mb-2">You saw this one earlier.</div>
                                )}

                                {mode === "input" ? (
                                    <form
                                        className="d-flex gap-2 training-answer-form"
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            submit(typed);
                                        }}
                                    >
                                        <input
                                            ref={inputRef}
                                            type="text"
                                            inputMode="numeric"
                                            autoComplete="off"
                                            className="form-control training-answer-input"
                                            value={typed}
                                            onChange={onTypedChange}
                                            disabled={Boolean(feedback) || busy}
                                            aria-label="Your answer"
                                        />
                                        <button
                                            className="btn btn-primary"
                                            type="submit"
                                            disabled={typed === "" || Boolean(feedback) || busy}
                                        >
                                            Enter
                                        </button>
                                    </form>
                                ) : (
                                    <div className="training-options">
                                        {question.options.map((opt) => {
                                            // Once answered, the tiles carry the
                                            // result: the right answer fills
                                            // green, a wrong pick goes amber,
                                            // and the rest step back. Before
                                            // that they are all plain.
                                            const done = Boolean(feedback);
                                            const isAnswer = done && feedback.answer === opt;
                                            const isChosen = chosen === opt;

                                            const state = !done
                                                ? "btn-outline-primary"
                                                : isAnswer
                                                    ? "option-answer"
                                                    : isChosen
                                                        ? "option-wrong"
                                                        : "btn-outline-primary option-dim";

                                            return (
                                                <button
                                                    key={opt}
                                                    type="button"
                                                    className={`btn training-option ${state}`}
                                                    onClick={() => submit(opt)}
                                                    disabled={done || busy}
                                                >
                                                    {opt}
                                                    {isAnswer && (
                                                        <i
                                                            className="bi bi-check-lg ms-2"
                                                            aria-hidden="true"
                                                        />
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                {/* Feedback is factual: right, or wrong with the
                                    answer shown. No commentary either way. */}
                                <div className="training-feedback" role="status" aria-live="polite">
                                    {feedback && feedback.correct && (
                                        <div>
                                            <span className="training-correct">
                                                <i className="bi bi-check-lg" aria-hidden="true" /> Correct
                                                {feedback.xpAwarded > 0 && ` • XP +${feedback.xpAwarded}`}
                                            </span>

                                            {feedback.becameAutomatic && (
                                                <div className="training-mastered mt-2">
                                                    <i className="bi bi-star-fill" aria-hidden="true" />
                                                    <span>
                                                        {question.shownA} {symbol} {question.shownB} is now
                                                        automatic
                                                    </span>
                                                    {feedback.itemAwarded && (
                                                        <span className="training-mastered-item">
                                                            {feedback.itemAwarded.imageKey && (
                                                                <img
                                                                    src={feedback.itemAwarded.imageKey}
                                                                    alt=""
                                                                />
                                                            )}
                                                            +1 {feedback.itemAwarded.name}
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {feedback && !feedback.correct && (
                                        <div className="training-wrong">
                                            <div>
                                                {question.shownA} {symbol} {question.shownB} ={" "}
                                                <strong>{feedback.answer}</strong>
                                            </div>
                                            {feedback.requeued && (
                                                <div className="small text-muted">
                                                    This one will come back shortly.
                                                </div>
                                            )}

                                            {/* A fact sliding backwards used to
                                                be silent -- the grid would just
                                                change colour later with no
                                                explanation. */}
                                            {feedback.demoted && (
                                                <div className="training-demoted mt-2">
                                                    {question.shownA} {symbol} {question.shownB} slipped
                                                    from {feedback.levelBeforeName} back to{" "}
                                                    {feedback.levelName}. Get it quick three times in a
                                                    row to win it back.
                                                </div>
                                            )}

                                            {feedback.slipForgiven && feedback.isAutomatic && (
                                                <div className="small text-muted mt-1">
                                                    Still Automatic — one slip doesn't count against you.
                                                </div>
                                            )}
                                            {!feedback.finished && (
                                                <button
                                                    className="btn btn-sm btn-secondary mt-2"
                                                    onClick={goToNext}
                                                    autoFocus
                                                >
                                                    Got it
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </>
                            )}
                        </div>
                    </div>

                    {/* The pet gets its own panel. It was sharing a card with
                        the question, which made the drill read as one crowded
                        block, and it sat on a cropped background image that
                        did it no favours at this size. */}
                    <div className="col-12 col-md-4">
                        <div className="card shadow-sm p-3 h-100 d-flex align-items-center justify-content-center">
                            {renderPet()}
                        </div>
                    </div>
                </div>

                <div className="mt-3">
                    <button className="btn btn-link btn-sm p-0 text-muted" onClick={quit}>
                        Stop for now
                    </button>
                </div>
            </>
        );
    };

    const renderSummary = () => (
        <div className="card shadow-sm p-4">
            <h5 className="mb-3">Set complete</h5>

            {summary ? (
                <>
                    <div className="row g-3 mb-3">
                        <div className="col-6 col-md-3">
                            <div className="training-stat accent-teal">
                                <div className="training-stat-value">
                                    {summary.correctCount}/{summary.total}
                                </div>
                                <div className="training-stat-label">Correct</div>
                            </div>
                        </div>
                        <div className="col-6 col-md-3">
                            <div className="training-stat accent-green">
                                <div className="training-stat-value">+{summary.totalXp}</div>
                                <div className="training-stat-label">XP earned</div>
                            </div>
                        </div>
                        <div className="col-6 col-md-3">
                            <div className="training-stat accent-amber">
                                <div className="training-stat-value">+{summary.pointsAwarded}</div>
                                <div className="training-stat-label">Points</div>
                            </div>
                        </div>
                        <div className="col-6 col-md-3">
                            <div className="training-stat accent-plum">
                                <div className="training-stat-value">{summary.automaticCount}</div>
                                <div className="training-stat-label">Facts automatic</div>
                            </div>
                        </div>
                    </div>

                    {/* The headline result of the set. A count is a number;
                        naming the facts is the thing they actually achieved,
                        and it is what makes the grid filling in feel earned. */}
                    {summary.automaticFacts?.length > 0 && (
                        <div className="training-earned mb-3">
                            <div className="training-earned-title">
                                <i className="bi bi-star-fill" aria-hidden="true" /> Now automatic
                            </div>
                            <div className="d-flex flex-wrap gap-2 mt-2">
                                {summary.automaticFacts.map((f) => (
                                    <span key={`${f.a}:${f.b}`} className="training-earned-fact">
                                        {f.a} {symbol} {f.b} = {f.answer}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}

                    {summary.itemsAwarded > 0 && (
                        <p className="mb-2">
                            {summary.itemsAwarded === 1
                                ? "A snack for your pet is in your inventory."
                                : `${summary.itemsAwarded} snacks for your pet are in your inventory.`}
                        </p>
                    )}

                    {summary.pointsCapped && (
                        <p className="text-muted">
                            You've earned all {options?.rewards?.maxPointsPerDay} training points for
                            today. Practice still earns XP for your pet.
                        </p>
                    )}

                    {summary.perfect && <p className="mb-2">No mistakes in that set.</p>}
                </>
            ) : (
                <p className="text-muted">That set is finished.</p>
            )}

            <div className="d-flex gap-2 mt-2">
                <button className="btn btn-primary" onClick={() => setPhase("setup")}>
                    Practise again
                </button>
                <Link className="btn btn-outline-secondary" to="/student/dashboard">
                    Back to dashboard
                </Link>
            </div>

            {grid && (
                <div className="mt-4">
                    <MasteryGrid
                        grid={grid}
                        masteryNames={grid.masteryNames}
                        criteria={grid.masteryCriteria}
                    />
                </div>
            )}
        </div>
    );

    return (
        <div className="container py-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
                <h2 className="mb-0">Training</h2>
                {phase === "setup" && (
                    <Link className="btn btn-outline-secondary btn-sm" to="/student/dashboard">
                        Back
                    </Link>
                )}
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            {!options && !error && <p>Loading...</p>}

            {options && phase === "setup" && renderSetup()}
            {options && phase === "drill" && renderDrill()}
            {options && phase === "summary" && renderSummary()}
        </div>
    );
};

export default Training;
