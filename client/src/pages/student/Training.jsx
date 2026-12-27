import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import api from "../../api/api";
import CollapsibleSection from "../../components/CollapsibleSection";
import { useAuth } from "../../context/AuthContext";
import MasteryGrid from "../../components/MasteryGrid";
import { ACCESSORY_SLOTS, resolveAccessory } from "../../utils/accessories";
import "./Training.css";
import { BATTLE_TOKEN_IMAGE } from "../../utils/items";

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
const OPERATION_STORAGE_KEY = "student.training.operation";

const readStoredOperation = () => {
    try {
        return localStorage.getItem(OPERATION_STORAGE_KEY);
    } catch {
        return null;
    }
};

// ?operation=add, so the achievements page can send a student straight into the
// drill for the facts they were looking at rather than whatever they practiced
// last. An unknown value needs no guarding: `operation` below falls back to the
// default and then to the first operation.
const readRequestedOperation = (params) => params.get("operation");

const Training = () => {
    const { updateUser } = useAuth();

    const [options, setOptions] = useState(null);
    const [phase, setPhase] = useState("setup"); // setup | drill | summary | grid
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    // Setup choices
    const [searchParams] = useSearchParams();

    // The link wins over the remembered choice, but only on arrival: this is a
    // lazy initializer, so switching operations later is never overridden by a
    // param still sitting in the URL.
    const [operationKey, setOperationKey] = useState(
        () => readRequestedOperation(searchParams) || readStoredOperation()
    );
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
    // "" | nodding | tackling | cheering | celebrating -- escalating, so an
    // ordinary right answer stays small and the big reaction still means
    // something. The first two are interchangeable, for variety.
    const [petReaction, setPetReaction] = useState("");
    const [streak, setStreak] = useState(0);
    // Keyed so each gain remounts the floating number and replays it.
    const [xpFloat, setXpFloat] = useState(null);
    // Which way the pet is facing, and whether it is mid-turn. A fourth idle
    // channel on its own clock -- see the turn effect below.
    const [facing, setFacing] = useState(1);
    const [turning, setTurning] = useState(false);

    const [grid, setGrid] = useState(null);
    // What the pet is wearing. The same slot map the pet page uses, so the pet
    // looks here exactly as it does there.
    const [equipment, setEquipment] = useState({});

    // Latency is measured from when the question was painted. For a typed
    // answer we stop at the FIRST KEYSTROKE, not at submit: submit time
    // includes typing a two or three digit number, which measures dexterity
    // rather than recall.
    const shownAtRef = useRef(null);
    const firstKeyAtRef = useRef(null);
    const inputRef = useRef(null);
    // Read by the turn scheduler. A ref rather than the state value so that
    // scheduler does not restart -- and re-randomize its interval -- on every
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

    const loadGrid = useCallback(async (opKey) => {
        if (!opKey) return;

        try {
            const res = await api.get("/api/training/grid", { params: { operation: opKey } });
            setGrid(res.data);
        } catch {
            // The grid is a progress surface, not load-bearing for drilling.
        }
    }, []);

    useEffect(() => {
        loadOptions();

        api.get("/api/pets/my-pet")
            .then((res) => setPet(res.data))
            .catch(() => setPet(null));

        // Accessories are cosmetic: a failure here must leave the plain pet
        // rather than break the page.
        api.get("/api/inventory/equipment")
            .then((res) => setEquipment(res.data || {}))
            .catch(() => setEquipment({}));
    }, [loadOptions]);

    // The pet turns around now and then.
    //
    // Not a mirror flip: snapping to scaleX(-1) reads as a rendering glitch.
    // The sprite squeezes to nothing, the facing swaps at the midpoint, and it
    // expands the other way -- which reads as the pet turning to look around.
    //
    // The interval is re-randomized every time rather than fixed, so the turns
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

    const operation = useMemo(() => {
        const ops = options?.operations ?? [];

        return (
            ops.find((op) => op.key === operationKey) ??
            ops.find((op) => op.key === options?.defaults?.operation) ??
            ops[0]
        );
    }, [options, operationKey]);

    // Fetches on first resolve and on every switch.
    //
    // Must come after `operation` is declared: a dependency array is evaluated
    // during render, so an effect placed above the useMemo reads the const
    // before it is initialized and throws.
    useEffect(() => {
        loadGrid(operation?.key);
    }, [operation?.key, loadGrid]);

    // Per-table mastery, derived from the grid the page already loaded rather
    // than asking the server for a second shape of the same data.
    const tableStats = useMemo(() => {
        if (!grid || !operation) return {};

        const byFact = new Map(grid.cells.map((c) => [`${c.a}:${c.b}`, c]));
        const stats = {};

        operation.selectable.forEach((value) => {
            let automatic = 0;
            let solid = 0;
            let total = 0;

            operation.selectable.forEach((partner) => {
                // Same rule as the grid: a commutative operation stores one
                // record per unordered pair, so the pair is sorted. Division
                // and subtraction store every ordered pair, and the table is
                // the ROW -- "divide by 8" is (8, anything), never (anything,
                // 8). Sorting those would count another table's facts.
                const a = operation.commutative ? Math.min(value, partner) : value;
                const b = operation.commutative ? Math.max(value, partner) : partner;
                const cell = byFact.get(`${a}:${b}`);

                if (!cell) return;

                total += 1;
                if (cell.level >= 3) automatic += 1;
                else if (cell.level === 2) solid += 1;
            });

            // Note these overlap across tiles by design: every fact belongs to
            // TWO tables, so 1x5 counts toward both the 1s and the 5s. The
            // tiles are per-table progress, not a partition of the 78 facts.
            stats[value] = { automatic, solid, total };
        });

        return stats;
    }, [grid, operation]);

    // The three tables with the most ground left, so "where do I even start"
    // is one click instead of a judgment call. Tables already finished are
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

    // Pre-select the weakest tables the first time progress loads, so pressing
    // Start without opening anything practices where the work actually is. A
    // ref, not state, because this must happen once and never fight a choice
    // the student has made.
    const focusTouchedRef = useRef(false);

    useEffect(() => {
        if (focusTouchedRef.current) return;
        if (!weakestTables.length) return;

        focusTouchedRef.current = true;
        setFocus(weakestTables);
    }, [weakestTables]);

    const chooseOperation = (key) => {
        if (key === operation?.key) return;

        setOperationKey(key);

        try {
            localStorage.setItem(OPERATION_STORAGE_KEY, key);
        } catch {
            // A remembered preference is not worth breaking the page over.
        }

        setFocus([]);
        focusTouchedRef.current = false;
        setGrid(null);
    };

    const toggleFocus = (value) => {
        focusTouchedRef.current = true;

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
        setFeedback(null);
        setChosen(null);
        setPetReaction("");
        setCursor((c) => c + 1);
    }, []);

    // Leaving the current question, whichever way it went. The last question
    // of a set leads to the summary instead of to another question.
    const advance = useCallback(() => {
        if (!feedback) return;

        if (feedback.finished) {
            setPhase("summary");
            setFeedback(null);
            setChosen(null);
            setPetReaction("celebrating");
            loadGrid(operation?.key);
            loadOptions();
            return;
        }

        goToNext();
    }, [feedback, goToNext, loadGrid, loadOptions, operation?.key]);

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
            // The run comes from the server now: it decides the streak bonus,
            // so it cannot be a number this component is keeping on its own.
            setStreak(data.streak ?? 0);

            // A tap under the plausible-response floor earns no reaction and
            // no floating XP, because it earned nothing. The pet staying still
            // is part of the message.
            if (data.correct && !data.tooFast) {
                // Reactions escalate, and the ordinary ones VARY. A pet that
                // does the identical nod ten times a set stops registering as
                // a reaction at all, which is most of why it felt boring --
                // not the size of the motion. The tackle is the pet training:
                // it is the same thing it does in a battle, which is the point.
                const big = data.becameAutomatic || data.pet?.leveledUp;
                const reaction = big
                    ? "celebrating"
                    : (data.streak ?? 0) >= 3 && Math.random() < 0.5
                        ? "cheering"
                        : Math.random() < 0.35
                            ? "tackling"
                            : "nodding";

                setPetReaction(reaction);

                if (data.xpAwarded > 0) {
                    setXpFloat({ id: `${cursor}-${Date.now()}`, amount: data.xpAwarded });
                }
            }
            // A miss provokes no sad animation either. A pet looking hurt when
            // a student misses a fact turns practice into something to avoid.

            // The last answer's summary is kept ready; the student decides
            // when to leave the question by pressing Continue.
            if (data.finished) {
                setSummary(data.summary);

                // Points earned here land in the database but not in the
                // navbar, whose copy of the user is seeded from localStorage
                // and only moves when a response updates it.
                if (typeof data.summary?.points === "number") {
                    updateUser({ points: data.summary.points });
                }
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
        loadGrid(operation?.key);
        loadOptions();
    };

    const today = options?.today;
    const symbol = operation?.symbol ?? "x";
    const pointsPerSet = options?.rewards?.pointsPerSet ?? 5;

    const focusLabel =
        focus.length === 0
            ? "Every fact"
            : focus.length === 1
                ? `Your ${focus[0]}s`
                : `Your ${focus.slice(0, -1).join("s, ")}s and ${focus[focus.length - 1]}s`;

    const modeLabel =
        options?.modes?.find((m) => m.key === mode)?.name ?? "";

    const dailyGoalLabel = today
        ? `${today.setsRewarded} of ${today.pointsMax / pointsPerSet} point-earning sets done today`
        : "";


    // -----------------------------------------------------------------------

    // One copy of the pet figure, used by the drill card and by the hero on
    // the setup screen. `overlay` carries the things only the drill needs, so
    // the two cannot drift apart as the animation channels get tuned.
    const renderPet = (overlay = null) => {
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
                                    {/* The breathing wrapper holds the art AND
                                        the accessories, so a hat scales with
                                        the pet instead of drifting against it.
                                        It also establishes the box the
                                        accessory percentages resolve against.
                                        The mirror on an ancestor carries the
                                        accessories with it, so a bow stays on
                                        the same ear when the pet turns. */}
                                    <div className="training-pet-breathe">
                                        <img
                                            className="training-pet-art"
                                            src={`/assets/pets/${pet.species}.png`}
                                            alt={pet.name}
                                        />

                                        {ACCESSORY_SLOTS.map((slot) => {
                                            const item = equipment[slot]?.shopItem;

                                            if (!item?.imageKey) return null;

                                            return (
                                                <img
                                                    key={slot}
                                                    className="training-accessory"
                                                    src={item.imageKey}
                                                    alt=""
                                                    style={resolveAccessory(
                                                        item,
                                                        pet.animationOffsets,
                                                        slot
                                                    )}
                                                />
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {overlay}
                </div>

                <div className="training-pet-name mt-1">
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
            {/* The hero.
             *
             * This screen used to open with two headings, a paragraph list,
             * twelve tiles and a radio group, and the Start button was the
             * LAST thing on it. A student arriving at that reads a form. The
             * pet was not on this page at all -- the one thing he actually
             * cares about appeared only once a set was already running.
             *
             * So: pet, XP, one big button. Everything needed to start is here
             * and nothing has to be read to do it. */}
            <div className="card shadow-sm p-3 training-ops-card">
            {/* The operation picker sits above everything, because it
                changes what the rest of the screen means: the tables, the
                grid and the facts are all per operation. Four big targets
                with the symbol on them -- a student picks "x" faster than
                they read "Multiplication". */}
            <div className="training-ops" role="tablist" aria-label="What to practice">
                {(options?.operations ?? []).map((op) => (
                    <button
                        key={op.key}
                        type="button"
                        role="tab"
                        aria-selected={operation?.key === op.key}
                        className={`training-op ${operation?.key === op.key ? "is-active" : ""}`}
                        onClick={() => chooseOperation(op.key)}
                    >
                        <span className="training-op-symbol">{op.symbol}</span>
                        <span className="training-op-name">{op.name}</span>
                    </button>
                ))}
            </div>
            </div>

            <div className="card shadow-sm p-4 training-hero">
                <div className="row g-4 align-items-center">
                    <div className="col-12 col-sm-5 text-center">{renderPet()}</div>

                    <div className="col-12 col-sm-7">
                        {/* Today's goal, as pips rather than a sentence. */}
                        {today && (
                            <div className="training-daily" aria-label={dailyGoalLabel}>
                                {Array.from({ length: today.pointsMax / pointsPerSet }).map((_, i) => (
                                    <i
                                        key={i}
                                        className={`bi ${
                                            i < today.setsRewarded
                                                ? "bi-star-fill training-daily-done"
                                                : "bi-star training-daily-todo"
                                        }`}
                                        aria-hidden="true"
                                    />
                                ))}
                                <span className="training-daily-text">
                                    {today.setsRewardableLeft > 0
                                        ? `${today.setsRewardableLeft} point ${
                                              today.setsRewardableLeft === 1 ? "set" : "sets"
                                          } left today`
                                        : "All of today's points earned"}
                                </span>
                            </div>
                        )}

                        <button
                            className="btn btn-primary training-start"
                            onClick={startSet}
                            disabled={busy}
                        >
                            {busy ? "Starting..." : "Start training"}
                            <i className="bi bi-arrow-right ms-2" aria-hidden="true" />
                        </button>

                        <div className="training-start-note">
                            {focusLabel} • {modeLabel}
                        </div>
                    </div>
                </div>
            </div>

            {/* Everything configurable is behind this. Pressing Start without
                opening it does the sensible thing. */}
            <CollapsibleSection
                title="Change what I practice"
                summary={focusLabel}
                storageKey="student.training.picker"
                className="training-picker"
            >
                <div className="mb-4">
                    <div className="training-tables">
                        {(operation?.selectable ?? []).map((value) => {
                            const stat = tableStats[value];
                            const total = stat?.total ?? 0;
                            const autoPct = total ? (stat.automatic / total) * 100 : 0;
                            const solidPct = total ? (stat.solid / total) * 100 : 0;
                            const done = total > 0 && stat.automatic === total;
                            const selected = focus.includes(value);

                            return (
                                <button
                                    key={value}
                                    type="button"
                                    className={`training-table-tile ${selected ? "selected" : ""} ${
                                        done ? "complete" : ""
                                    }`}
                                    aria-pressed={selected}
                                    aria-label={`${value} times table, ${
                                        stat?.automatic ?? 0
                                    } of ${total} automatic, ${stat?.solid ?? 0} more solid`}
                                    title={`${stat?.automatic ?? 0} automatic, ${
                                        stat?.solid ?? 0
                                    } solid, out of ${total} facts`}
                                    onClick={() => toggleFocus(value)}
                                >
                                    {done && (
                                        <i className="bi bi-star-fill training-table-star" aria-hidden="true" />
                                    )}
                                    <span className="training-table-number">{value}</span>
                                    {/* No count text: the bar carries it, and
                                        the exact numbers are in the tooltip
                                        and the accessible label. Two segments
                                        -- automatic in full green, solid
                                        continuing in the ramp's mid tone --
                                        because counting only automatic hid 45
                                        facts of real work on the pilot account
                                        and told the student they had done
                                        nothing. */}
                                    <span className="training-table-track" aria-hidden="true">
                                        <span
                                            className="training-table-fill"
                                            style={{ width: `${autoPct}%` }}
                                        />
                                        <span
                                            className="training-table-fill-solid"
                                            style={{ width: `${solidPct}%` }}
                                        />
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="training-quickpicks">
                        {weakestTables.length > 0 && (
                            <button
                                type="button"
                                className="btn btn-outline-primary"
                                onClick={() => {
                                    focusTouchedRef.current = true;
                                    setFocus(weakestTables);
                                }}
                            >
                                <i className="bi bi-bullseye me-2" aria-hidden="true" />
                                My weakest ({weakestTables.join(", ")})
                            </button>
                        )}
                        <button
                            type="button"
                            className="btn btn-outline-secondary"
                            onClick={() => {
                                focusTouchedRef.current = true;
                                setFocus([]);
                            }}
                        >
                            <i className="bi bi-grid-3x3 me-2" aria-hidden="true" />
                            Whole table
                        </button>
                    </div>
                </div>

                {/* Two tappable cards, not radio buttons with a sentence of
                    explanation each. The consequence that matters -- whether a
                    fact can become Automatic -- is stated as a short line, not
                    a caveat. */}
                <div className="training-modes">
                    {(options?.modes ?? []).map((m) => (
                        <button
                            key={m.key}
                            type="button"
                            className={`training-mode-card ${mode === m.key ? "selected" : ""}`}
                            aria-pressed={mode === m.key}
                            onClick={() => setMode(m.key)}
                        >
                            <i
                                className={`bi ${
                                    m.canReachAutomatic ? "bi-keyboard-fill" : "bi-ui-checks-grid"
                                } training-mode-icon`}
                                aria-hidden="true"
                            />
                            <span className="training-mode-name">{m.name}</span>
                            <span className="training-mode-note">
                                {m.canReachAutomatic ? "Can reach Automatic" : "Up to Solid only"}
                            </span>
                        </button>
                    ))}
                </div>
            </CollapsibleSection>

            {/* Reference rather than instructions, so it stays closed by
                default -- but above the grid, not under it. Explaining the
                three levels AFTER the thing that uses them made no sense to
                read top to bottom. */}
            <CollapsibleSection
                title="How training works"
                storageKey="student.training.howto"
                className="training-howto"
            >
                <ul className="training-howto-list mb-3">
                    <li>
                        Pick what to practice and which numbers, then answer{" "}
                        {options?.setLength ?? 10} questions.
                    </li>
                    <li>Every right answer gives your pet XP straight away.</li>
                    <li>
                        Make a fact <strong>Automatic</strong> and you earn a{" "}
                        <strong>battle token</strong> — one extra fight, any day you want it.
                    </li>
                    <li>
                        Finish a whole table and your pet gets a <strong>cake</strong> — +1 to
                        every battle stat.
                    </li>
                    <li>
                        Finish a set for <strong>{pointsPerSet} points</strong> (first{" "}
                        {options?.rewards?.maxRewardedSetsPerDay ?? 2} sets each day).
                    </li>
                    <li>Wrong answers never cost points or XP — the fact just comes back later.</li>
                    <li>No timer. But answering quickly is how a fact becomes Automatic.</li>
                </ul>

                {options?.masteryCriteria?.length > 0 && (
                    <ul className="mastery-criteria small mb-0">
                        {options.masteryCriteria
                            .filter((c) => c.level > 0)
                            .map((c) => (
                                <li key={c.level}>
                                    <span
                                        className={`mastery-key mastery-${
                                            ["none", "learning", "solid", "automatic"][c.level]
                                        }`}
                                        aria-hidden="true"
                                    />
                                    <strong>{c.name}</strong> — {c.how}
                                </li>
                            ))}
                    </ul>
                )}
            </CollapsibleSection>

            {grid && (
                <div className="card shadow-sm p-4 mt-4 training-facts-card">
                    <h5 className="mb-3">My {operation?.name?.toLowerCase() ?? "math"} facts</h5>
                    <MasteryGrid grid={grid} masteryNames={grid.masteryNames} />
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

                                {/* Both answer modes sit in a fixed-height
                                    area. Without it the panel is as tall as
                                    whichever mode is in use -- two rows of
                                    option tiles against a single input row --
                                    so the card, and the pet card stretched
                                    beside it, changed size with the mode. */}
                                <div className="training-answer-area">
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
                                </div>

                                {/* Feedback is factual: right, or wrong with the
                                    answer shown. No commentary either way. */}
                                <div className="training-feedback" role="status" aria-live="polite">
                                    {/* Said out loud rather than silently
                                        dropped. A student who taps through and
                                        sees nothing happen learns nothing; one
                                        who is told why learns the rule. */}
                                    {feedback?.tooFast && (
                                        <div className="training-toofast">
                                            Too quick to count — have a proper look at the question.
                                        </div>
                                    )}

                                    {feedback && feedback.correct && (
                                        <div className="training-feedback-stack">
                                            {/* A stack, not a block of inline
                                                content. The pills below are
                                                inline-level so they used to
                                                ride up onto the "Correct" line
                                                whenever it happened to fit. */}
                                            <div className="training-feedback-row">
                                                <span className="training-correct">
                                                    <i className="bi bi-check-lg" aria-hidden="true" /> Correct
                                                    {feedback.xpAwarded > 0 && ` • XP +${feedback.xpAwarded}`}
                                                </span>

                                                {/* Speed is what separates
                                                    Solid from Automatic, and
                                                    nothing else tells the
                                                    student an answer was
                                                    fast. */}
                                                {feedback.fast && (
                                                    <span className="training-quick">
                                                        <i className="bi bi-lightning-charge-fill" aria-hidden="true" />
                                                        Quick
                                                    </span>
                                                )}

                                                {feedback.streakBonusXp > 0 && (
                                                    <span className="training-streak-bonus">
                                                        <i className="bi bi-fire" aria-hidden="true" />
                                                        {feedback.streak} in a row • XP +
                                                        {feedback.streakBonusXp}
                                                    </span>
                                                )}
                                            </div>

                                            {/* The micro-goal: a fact one
                                                answer from locking in is a far
                                                better hook than a grid that
                                                changes color later. */}
                                            {!feedback.becameAutomatic &&
                                                feedback.remainingForAutomatic === 1 && (
                                                    <div className="training-nearly">
                                                        One more quick answer and {question.shownA}{" "}
                                                        {symbol} {question.shownB} is Automatic
                                                    </div>
                                                )}

                                            {feedback.tablesFinished?.length > 0 && (
                                                <div className="training-table-done">
                                                    <i className="bi bi-trophy-fill" aria-hidden="true" />
                                                    <span>
                                                        Your {feedback.tablesFinished.join("s and ")}s are
                                                        finished!
                                                    </span>
                                                    {feedback.tableAward && (
                                                        <span className="training-mastered-item">
                                                            <img
                                                                src={
                                                                    feedback.tableAward.imageKey ||
                                                                    BATTLE_TOKEN_IMAGE
                                                                }
                                                                alt=""
                                                            />
                                                            +1 {feedback.tableAward.name}
                                                        </span>
                                                    )}
                                                </div>
                                            )}

                                            {feedback.becameAutomatic && (
                                                <div className="training-mastered">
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
                                        <div className="training-wrong training-feedback-stack">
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
                                                change color later with no
                                                explanation. */}
                                            {feedback.demoted && (
                                                <div className="training-demoted">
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
                                        </div>
                                    )}

                                    {/* One continue control for every outcome.
                                        Autofocused, so after typing an answer
                                        and pressing Enter a second Enter moves
                                        on -- the keyboard rhythm stays quick
                                        even though nothing is on a timer. */}
                                    {feedback && (
                                        <button
                                            className="btn btn-primary training-continue"
                                            onClick={advance}
                                            autoFocus
                                        >
                                            {feedback.finished ? "See results" : "Next question"}
                                            <i className="bi bi-arrow-right ms-2" aria-hidden="true" />
                                        </button>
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
                            {renderPet(
                                xpFloat && (
                                    <span
                                        key={xpFloat.id}
                                        className="training-xp-float"
                                        aria-hidden="true"
                                    >
                                        +{xpFloat.amount} XP
                                    </span>
                                )
                            )}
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
            {summary ? (
                <>
                    {/* The screen used to open with a heading and close with
                        four sentences of prose, which a kid reads none of.
                        Everything that was a sentence is a pill now, so the
                        whole result is scannable. */}
                    <div className="row g-4 align-items-center mb-4">
                        <div className="col-12 col-sm-5 text-center">{renderPet()}</div>

                        <div className="col-12 col-sm-7 text-center text-sm-start">
                            <div className="training-summary-score">
                                {summary.correctCount}
                                <span className="training-summary-of">/{summary.total}</span>
                            </div>

                            <div className="training-summary-sub">correct</div>

                            <div className="training-summary-pills">
                                <span className="training-pill pill-green">
                                    <i className="bi bi-lightning-charge-fill" aria-hidden="true" />
                                    +{summary.totalXp} XP
                                </span>

                                {summary.pointsAwarded > 0 && (
                                    <span className="training-pill pill-amber">
                                        <i className="bi bi-coin" aria-hidden="true" />
                                        +{summary.pointsAwarded} points
                                    </span>
                                )}

                                {summary.bestStreak > 2 && (
                                    <span className="training-pill pill-rust">
                                        <i className="bi bi-fire" aria-hidden="true" />
                                        {summary.bestStreak} in a row
                                    </span>
                                )}

                                {/* Suppressed when there is a drop, since the
                                    callout below already leads with it. */}
                                {summary.perfect && !summary.perfectDrop && (
                                    <span className="training-pill pill-green">
                                        <i className="bi bi-check-circle-fill" aria-hidden="true" />
                                        Perfect
                                    </span>
                                )}

                                {summary.pointsCapped && (
                                    <span className="training-pill pill-quiet">
                                        Daily points done
                                    </span>
                                )}

                                {summary.tooFastCount > 0 && (
                                    <span className="training-pill pill-quiet">
                                        {summary.tooFastCount} too quick to count
                                    </span>
                                )}
                            </div>

                        {/* A found item needs saying, not naming. "Green Bacon"
                            in a pill tells a student nothing about what happened
                            or why they got it. */}
                        {summary.perfectDrop && (
                            <div className="training-found mb-3">
                                <div className="training-found-title">
                                    <i className="bi bi-stars" aria-hidden="true" /> Perfect set!
                                </div>
                                <div className="training-found-body">
                                    {summary.perfectDrop.imageKey && (
                                        <img src={summary.perfectDrop.imageKey} alt="" />
                                    )}
                                    <span>
                                        You found a <strong>{summary.perfectDrop.name}</strong> — it's in
                                        your inventory.
                                    </span>
                                </div>
                            </div>
                        )}

                        {/* The payoff: the facts themselves, not a count of them. */}
                        {summary.automaticFacts?.length > 0 && (
                            <div className="training-earned mb-3">
                                <div className="training-earned-head">
                                    <span className="training-earned-title">
                                        <i className="bi bi-star-fill" aria-hidden="true" /> Now
                                        automatic
                                    </span>

                                    {/* A token is earned per fact made
                                        automatic, so the count belongs beside
                                        the facts that earned it -- as a pill it
                                        was a number with nothing to tie it
                                        to. Driven by what was actually
                                        granted, not by the fact count, so a
                                        missing shop item cannot make this
                                        claim a token that was never given. */}
                                    {summary.itemsAwarded > 0 && (
                                        <span className="training-earned-tokens">
                                            <img
                                                className="token-icon"
                                                src={BATTLE_TOKEN_IMAGE}
                                                alt=""
                                            />
                                            +{summary.itemsAwarded} battle token
                                            {summary.itemsAwarded === 1 ? "" : "s"}
                                        </span>
                                    )}
                                </div>
                                <div className="d-flex flex-wrap gap-2 mt-2">
                                    {summary.automaticFacts.map((f) => (
                                        <span key={`${f.a}:${f.b}`} className="training-earned-fact">
                                            {f.shownA} {symbol} {f.shownB} = {f.answer}
                                        </span>
                                    ))}
                                </div>
                            </div>
                            )}
                        </div>
                    </div>
                </>
            ) : (
                <p className="text-muted">That set is finished.</p>
            )}

            <div className="training-summary-actions">
                <button
                    className="btn btn-primary training-bigbtn"
                    onClick={() => setPhase("setup")}
                >
                    <i className="bi bi-arrow-repeat me-2" aria-hidden="true" />
                    Practice again
                </button>
                <Link
                    className="btn btn-outline-secondary training-bigbtn training-bigbtn-quiet"
                    to="/student/dashboard"
                >
                    Back to dashboard
                </Link>
            </div>

            {grid && (
                <div className="mt-4">
                    <MasteryGrid grid={grid} masteryNames={grid.masteryNames} />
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
