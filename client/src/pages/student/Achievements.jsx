import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api/api";
import AchievementBadge from "../../components/AchievementBadge";
import { useAuth } from "../../context/AuthContext";
import { publishPendingRewards } from "../../utils/achievementBus";

// Kept in step with the navbar's bell. The board is the authoritative answer to
// "how many rewards are waiting", so every time this page receives one it says
// so -- the bell otherwise only ever counts upward from unlock events.
const countClaimable = (board) =>
    board.reduce((n, f) => n + f.tiers.filter((t) => t.claimable).length, 0);

// Everything a tier pays, spelled out. The board sends rewards as a list, so
// nothing here knows which kinds exist -- see describeRewards in
// server/services/achievementEngine.js.
const rewardLabels = (tier) => (tier.rewards ?? []).map((r) => r.label).join(" + ");

const tierTitle = (tier) => {
    const rewards = rewardLabels(tier);
    return `${tier.tierName}: ${tier.description}${rewards ? ` (${rewards})` : ""}`;
};

// Where a student goes to work on a family.
//
// Keyed by family key, and deliberately incomplete. Growing Up, Regular and
// Classroom Star are missing because they have nowhere to send anyone: Growing
// Up is an aggregate of everything, Regular is earned by coming back on another
// day, and Classroom Star is the teacher's to grant. A family with no entry
// simply shows no button, which is also what a family added later does until
// someone adds it here.
//
// Routing paths, so this belongs on the client: the server has no business
// knowing what /student/training is called.
const DESTINATIONS = {
    caretaker: "/student/pet",
    perfectDay: "/student/pet",
    collector: "/student/shop",
    petCollector: "/student/shop",
    monsterHunter: "/student/battle",
    // The one case a link beats the navbar, which is why this was worth doing
    // at all: the drill arrives already set to the facts in question.
    factsAdd: "/student/training?operation=add",
    factsSub: "/student/training?operation=sub",
    factsMul: "/student/training?operation=mul",
    factsDiv: "/student/training?operation=div",
    questionsAnswered: "/student/training",
    perfectSets: "/student/training",
};

const COLLAPSE_KEY = "student.achievements.collapsed";

// Which lanes the student has put away, remembered per browser.
//
// This stores the COLLAPSED lanes rather than the open ones deliberately. A
// lane added in a later build is missing from the stored list either way, and
// missing has to mean OPEN -- storing the open set would make every new lane
// appear already hidden, which is the one state a student would never think to
// go looking in.
const loadCollapsed = () => {
    try {
        const raw = window.localStorage.getItem(COLLAPSE_KEY);
        return new Set(raw ? JSON.parse(raw) : []);
    } catch {
        // Private browsing throws on access, and a malformed value is not worth
        // recovering: an empty set is the default everything-open page.
        return new Set();
    }
};

const saveCollapsed = (keys) => {
    try {
        window.localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...keys]));
    } catch {
        // The page works fine, the choice just is not remembered next time.
    }
};

// One family: its three badges, the next tier to chase, and a progress bar.
// Lifted out of the page so the lanes and the ungrouped fallback render the
// same row rather than two copies that drift apart.
//
// Renders flat, not as a card: the LANE is the card now, and a card inside a
// card reads as clutter.
function FamilyCard({ family, next, onClaim, claiming }) {
    // A family can have more than one tier waiting: crossing two thresholds in
    // one action earns both, and both then sit unclaimed.
    const claimable = family.tiers.filter((t) => t.claimable);
    const owed = claimable.reduce((n, t) => n + (t.owedPoints ?? 0), 0);

    return (
        <div className="col-12">
            <div className={`achievement-family ${next ? "" : "achievement-done"}`}>
                <div className="d-flex align-items-center gap-3 flex-wrap">
                    <div className="d-flex gap-2">
                        {/* No reward chip under each badge any more: it said
                            the same thing as the claim column, and said it
                            three times. A tier with something waiting pulses
                            instead, which is the one thing the column cannot
                            say -- WHICH tier the Claim is for. */}
                        {family.tiers.map((tier) => (
                            <div
                                key={tier.tier}
                                className="achievement-tier"
                                data-claimable={tier.claimable ? "true" : "false"}
                            >
                                <AchievementBadge
                                    icon={family.icon}
                                    color={tier.tierColor}
                                    earned={tier.earned}
                                    size={46}
                                    title={tierTitle(tier)}
                                />
                            </div>
                        ))}
                    </div>

                    <div className="flex-grow-1" style={{ minWidth: "12rem" }}>
                        <div className="d-flex justify-content-between align-items-baseline">
                            <h6 className="mb-1">{family.name}</h6>
                            <span className="small text-muted">
                                {next
                                    ? `${Math.min(family.value, next.threshold)} / ${next.threshold}`
                                    : "Complete"}
                            </span>
                        </div>

                        <p className="small text-muted mb-2">
                            {next ? next.description : "Every tier unlocked!"}
                        </p>

                        <div className="progress achievement-progress">
                            <div
                                className="progress-bar"
                                role="progressbar"
                                style={{
                                    width: `${Math.round((next ? next.progress : 1) * 100)}%`,
                                }}
                                aria-valuenow={next ? Math.round(next.progress * 100) : 100}
                                aria-valuemin="0"
                                aria-valuemax="100"
                            />
                        </div>
                    </div>

                    {/* Reserved in EVERY row and filled only when something is
                        waiting. That is the whole point of it: as a column that
                        appeared only on claimable rows it squeezed the middle
                        one, so the right-aligned "150 / 250" sat in a different
                        place than on rows without a button and the counts
                        stopped lining up down the page.
                        What is being claimed sits under the button rather than
                        on it, because the button has to read the same for an
                        item or a title later. */}
                    {onClaim && (
                        <div className="achievement-claim-slot">
                            {claimable.length > 0 ? (
                                <>
                                    <button
                                        type="button"
                                        className="btn achievement-claim"
                                        disabled={claiming}
                                        onClick={() =>
                                            onClaim(
                                                claimable.map((t) => ({
                                                    key: family.key,
                                                    tier: t.tier,
                                                }))
                                            )
                                        }
                                    >
                                        <i
                                            className="bi bi-gift-fill me-1"
                                            aria-hidden="true"
                                        />
                                        Claim
                                    </button>

                                    <span className="achievement-claim-amount">
                                        {owed > 0 ? `+${owed} points` : "Reward"}
                                    </span>
                                </>
                            ) : next ? (
                                /* Nothing waiting, so the column shows what the
                                   next tier pays. An empty slot looked broken,
                                   and a disabled Claim button on every row
                                   would be a page of controls that refuse to do
                                   anything. */
                                <span
                                    className="achievement-claim-amount"
                                    data-upcoming="true"
                                >
                                    {rewardLabels(next)}
                                </span>
                            ) : (
                                /* Nothing left to pay, so neither of the above
                                   applies and the column would otherwise be the
                                   empty one again. */
                                <span
                                    className="achievement-claim-done"
                                    title="Every reward claimed"
                                >
                                    <i
                                        className="bi bi-check-circle-fill"
                                        aria-hidden="true"
                                    />
                                    <span className="visually-hidden">
                                        Every reward claimed
                                    </span>
                                </span>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// Shared by the student's own page and the teacher's read-only view of a
// student. Passing studentId switches to the teacher endpoint, which does NOT
// evaluate -- otherwise a teacher opening this page would create the earn
// records and the student would never see the toast for what they earned.
export default function Achievements({
    studentId = null,
    embedded = false,
    onSummary = null,
}) {
    const { updateUser } = useAuth();

    const [board, setBoard] = useState([]);
    const [themes, setThemes] = useState([]);
    const [collapsed, setCollapsed] = useState(loadCollapsed);
    const [claiming, setClaiming] = useState(false);
    const [justClaimed, setJustClaimed] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    // Written straight through to localStorage rather than from an effect: the
    // click IS the preference, and an effect would also fire on the first
    // render and write back what was just read.
    const toggleLane = (key) => {
        const next = new Set(collapsed);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        setCollapsed(next);
        saveCollapsed(next);
    };

    // Collecting rewards. `targets` is a list of {key, tier}; null claims
    // everything outstanding.
    //
    // The server answers with the rebuilt board, so the page re-renders from
    // what was actually handed over rather than from an optimistic guess. A
    // claim that pays nothing -- a double-click, or a tier someone else's tab
    // already took -- comes back as a board with nothing claimable, which is
    // the correct screen either way.
    const claim = async (targets) => {
        if (claiming) return;

        setClaiming(true);
        setJustClaimed(null);

        try {
            const res = await api.post(
                targets ? "/api/achievements/claim" : "/api/achievements/claim-all",
                targets ? { targets } : {}
            );

            const next = res.data.board ?? [];
            setBoard(next);
            if (res.data.themes) setThemes(res.data.themes);
            publishPendingRewards(countClaimable(next));

            // The navbar's balance lives in AuthContext, which is seeded from
            // localStorage at login and only moves when a response says so.
            // Guarded on the type: a claim that paid nothing answers with null,
            // and writing that into the display would blank the number.
            if (typeof res.data.points === "number") {
                updateUser({ points: res.data.points });
            }

            if (res.data.pointsGranted > 0) {
                setJustClaimed(res.data.pointsGranted);
            }
        } catch (err) {
            setError(err.response?.data?.message || "Failed to claim rewards.");
        } finally {
            setClaiming(false);
        }
    };

    // Held in a ref and called from the load, rather than fired from an effect
    // keyed on the callback itself -- an inline arrow from the parent would
    // otherwise make that effect run every render.
    const onSummaryRef = useRef(onSummary);
    onSummaryRef.current = onSummary;

    useEffect(() => {
        let canceled = false;

        const load = async () => {
            try {
                const url = studentId
                    ? `/api/achievements/student/${studentId}`
                    : "/api/achievements";

                const res = await api.get(url);
                if (canceled) return;

                const next = res.data.board ?? [];
                setBoard(next);
                setThemes(res.data.themes ?? []);
                if (!studentId) publishPendingRewards(countClaimable(next));

                onSummaryRef.current?.({
                    earned: next.reduce(
                        (sum, f) => sum + f.tiers.filter((t) => t.earned).length,
                        0
                    ),
                    total: next.reduce((sum, f) => sum + f.tiers.length, 0),
                });
            } catch (err) {
                if (!canceled) {
                    setError(
                        err.response?.data?.message || "Failed to load achievements."
                    );
                }
            } finally {
                if (!canceled) setLoading(false);
            }
        };

        load();
        return () => {
            canceled = true;
        };
    }, [studentId]);

    const earnedCount = board.reduce(
        (sum, family) => sum + family.tiers.filter((t) => t.earned).length,
        0
    );
    const totalCount = board.reduce((sum, family) => sum + family.tiers.length, 0);

    // How many of each tier are in hand. A single "7 of 42" says nothing about
    // whether those were the easy ones; three tallies do.
    const tierTally = [0, 1, 2].map((i) => ({
        name: board[0]?.tiers?.[i]?.tierName ?? "",
        color: board[0]?.tiers?.[i]?.tierColor ?? "",
        earned: board.filter((f) => f.tiers[i]?.earned).length,
        total: board.length,
    }));

    // Points actually handed over, which is not the same as points earned now
    // that rewards wait to be claimed: an unclaimed tier has been earned but
    // paid nothing, and counting it here would have the page claim to have
    // given a student points they cannot spend.
    const pointsEarned = board.reduce(
        (sum, f) =>
            sum +
            f.tiers
                .filter((t) => t.earned)
                .reduce((n, t) => n + ((t.points ?? 0) - (t.owedPoints ?? 0)), 0),
        0
    );

    // Everything sitting unclaimed, for the banner and Claim all.
    const claimableTiers = board.flatMap((f) => f.tiers.filter((t) => t.claimable));
    const claimablePoints = claimableTiers.reduce((n, t) => n + (t.owedPoints ?? 0), 0);

    // The page used to list families in config order, so a finished one and an
    // untouched one sat side by side with nothing to tell a student where to
    // put their effort. Closest-to-unlocking first, finished last.
    const withNext = board.map((family) => ({
        family,
        next: family.tiers.find((t) => !t.earned) ?? null,
    }));

    const ordered = [...withNext].sort((a, b) => {
        if (!a.next && !b.next) return 0;
        if (!a.next) return 1;
        if (!b.next) return -1;
        return b.next.progress - a.next.progress;
    });

    // The three nearest, and only ones actually started -- "0 of 200" is not a
    // near miss, it is a suggestion, and suggesting four things at once is the
    // same as suggesting none.
    const almostThere = ordered
        .filter(({ next }) => next && next.progress > 0 && next.progress < 1)
        .slice(0, 3);

    // Families grouped into their lanes. `ordered` is already closest-first, so
    // filtering it per theme keeps that order inside each lane for free.
    const lanes = themes
        .map((theme) => {
            const entries = ordered.filter(({ family }) => family.theme === theme.key);
            const tiers = entries.flatMap(({ family }) => family.tiers);

            // The nearest unfinished family in the lane. This is what a folded
            // card says instead of going blank -- a lane that only reports
            // "6/18" is a menu item, not something to aim at.
            const chase = entries.find(({ next }) => next) ?? null;

            return {
                theme,
                entries,
                earned: tiers.filter((t) => t.earned).length,
                total: tiers.length,
                chase: chase && {
                    name: chase.family.name,
                    gap: Math.max(0, chase.next.threshold - chase.family.value),
                },
            };
        })
        .filter((lane) => lane.entries.length > 0);

    // Anything the lanes did not claim -- a family tagged with a theme this
    // build does not know, or every family if the themes list failed to load.
    // Without this the page would silently drop rows rather than look wrong.
    const grouped = new Set(lanes.flatMap((l) => l.entries.map(({ family }) => family.key)));
    const ungrouped = ordered.filter(({ family }) => !grouped.has(family.key));

    if (loading) return <p className={embedded ? "" : "container py-4"}>Loading achievements...</p>;

    if (error) {
        return (
            <div className={embedded ? "" : "container py-4"}>
                <div className="alert alert-danger">{error}</div>
            </div>
        );
    }

    const content = (
        <>
            {!embedded && (
                <>
                    <div className="d-flex justify-content-between align-items-center mb-3">
                        <h2 className="mb-0">Achievements</h2>
                        <Link to="/student" className="btn btn-outline-secondary btn-sm">
                            Back
                        </Link>
                    </div>

                    {/* The whole point of claiming is that the student sees it
                        happen, so the prompt is the first thing on the page --
                        a button buried in a row would leave a kid who does not
                        scroll worse off than when rewards paid themselves. */}
                    {claimableTiers.length > 0 && (
                        <div className="achievement-claim-banner">
                            <span
                                className="achievement-claim-banner-icon"
                                aria-hidden="true"
                            >
                                <i className="bi bi-gift-fill" />
                            </span>

                            <div className="achievement-claim-banner-body">
                                <strong>
                                    {claimableTiers.length} reward
                                    {claimableTiers.length === 1 ? "" : "s"} ready!
                                </strong>
                                {claimablePoints > 0 && (
                                    <span>{claimablePoints} points waiting for you</span>
                                )}
                            </div>

                            <button
                                type="button"
                                className="btn achievement-claim"
                                disabled={claiming}
                                onClick={() => claim(null)}
                            >
                                {claiming ? "Claiming..." : "Claim all"}
                            </button>
                        </div>
                    )}

                    {/* Confirmation once the banner is gone, so the press has a
                        visible result rather than the page simply going quiet. */}
                    {justClaimed > 0 && claimableTiers.length === 0 && (
                        <div className="achievement-claimed-notice" role="status">
                            <i className="bi bi-check-circle-fill" aria-hidden="true" />
                            +{justClaimed} points claimed!
                        </div>
                    )}

                    {/* A collection needs to look like one. The count was a
                        line of grey text above a wall of identical rows; this
                        makes the total the headline and says which tiers it is
                        made of, so a page of bronzes does not read the same as
                        a page of golds. */}
                    <div className="card shadow-sm p-4 mb-4 achievement-summary">
                        <div className="row g-4 align-items-center">
                            <div className="col-12 col-sm-5 text-center text-sm-start">
                                <div className="achievement-count">
                                    {earnedCount}
                                    <span className="achievement-count-of">/{totalCount}</span>
                                </div>
                                <div className="achievement-count-label">unlocked</div>

                                {pointsEarned > 0 && (
                                    <div className="achievement-points">
                                        <i className="bi bi-coin" aria-hidden="true" />
                                        {pointsEarned} points earned
                                    </div>
                                )}
                            </div>

                            <div className="col-12 col-sm-7">
                                <div className="achievement-tally">
                                    {tierTally.map((tier) => (
                                        <div className="achievement-tally-row" key={tier.name}>
                                            <span
                                                className="achievement-tally-dot"
                                                style={{ background: tier.color }}
                                                aria-hidden="true"
                                            />
                                            <span className="achievement-tally-name">{tier.name}</span>
                                            <span className="progress achievement-progress flex-grow-1">
                                                <span
                                                    className="progress-bar"
                                                    style={{
                                                        width: `${(tier.earned / (tier.total || 1)) * 100}%`,
                                                        background: tier.color,
                                                    }}
                                                />
                                            </span>
                                            <span className="achievement-tally-count">
                                                {tier.earned}/{tier.total}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Direction, not just status: the nearest few, so there is
                        always something to go and do. */}
                    {almostThere.length > 0 && (
                        <div className="mb-4">
                            <h5 className="mb-2">Almost there</h5>
                            <div className="achievement-near">
                                {almostThere.map(({ family, next }) => {
                                    const to = DESTINATIONS[family.key];

                                    const body = (
                                        <>
                                            <AchievementBadge
                                                icon={family.icon}
                                                color={next.tierColor}
                                                earned={false}
                                                size={44}
                                                title={`${family.name} — ${next.tierName}`}
                                            />
                                            <div className="achievement-near-body">
                                                <div className="achievement-near-name">
                                                    {family.name}
                                                </div>
                                                <div className="achievement-near-gap">
                                                    {Math.max(
                                                        0,
                                                        next.threshold - family.value
                                                    )}{" "}
                                                    to go
                                                </div>
                                            </div>
                                            {to && (
                                                <span
                                                    className="achievement-near-go"
                                                    aria-hidden="true"
                                                >
                                                    Go
                                                    <i className="bi bi-chevron-right" />
                                                </span>
                                            )}
                                        </>
                                    );

                                    // The whole card is the link, not just the
                                    // word: a chevron-sized tap target is a poor
                                    // one for a child. Families with nowhere to
                                    // go stay plain rather than being dropped
                                    // from the strip -- being close to Regular
                                    // is still worth telling someone about.
                                    return to ? (
                                        <Link
                                            to={to}
                                            key={family.key}
                                            className="achievement-near-card"
                                            data-actionable="true"
                                        >
                                            {body}
                                        </Link>
                                    ) : (
                                        <div
                                            className="achievement-near-card"
                                            key={family.key}
                                        >
                                            {body}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </>
            )}

            {embedded && (
                <p className="text-muted small mb-3">
                    {earnedCount} of {totalCount} unlocked
                </p>
            )}

            {lanes.map((lane) => {
                // Folded lanes are remembered per browser; the teacher's view
                // ignores that entirely and stays open, because scanning a
                // student's record should never cost five clicks.
                const open = embedded || !collapsed.has(lane.theme.key);
                const bodyId = `achievement-lane-${lane.theme.key}`;
                const pct = lane.total
                    ? Math.round((lane.earned / lane.total) * 100)
                    : 0;

                return (
                    <section
                        className="achievement-lane shadow-sm"
                        key={lane.theme.key}
                        style={{
                            "--lane-color": lane.theme.color,
                            "--lane-ink": lane.theme.ink,
                            "--lane-wash": lane.theme.wash,
                        }}
                    >
                        {/* Heading wrapping the button is the accordion pattern
                            screen readers expect: the lane stays navigable as a
                            heading and is still operable as a control. */}
                        <h5 className="achievement-lane-heading">
                            <button
                                type="button"
                                className="achievement-lane-head"
                                aria-expanded={open}
                                aria-controls={bodyId}
                                disabled={embedded}
                                onClick={() => toggleLane(lane.theme.key)}
                            >
                                <span className="achievement-lane-icon" aria-hidden="true">
                                    <i className={`bi ${lane.theme.icon}`} />
                                </span>

                                <span className="achievement-lane-title">
                                    <span className="achievement-lane-name">
                                        {lane.theme.name}
                                    </span>
                                    <span className="achievement-lane-blurb">
                                        {!open && lane.chase
                                            ? `${lane.chase.name} — ${lane.chase.gap} to go`
                                            : lane.theme.blurb}
                                    </span>
                                </span>

                                <span className="achievement-lane-meter" aria-hidden="true">
                                    <span
                                        className="achievement-lane-meter-fill"
                                        style={{ width: `${pct}%` }}
                                    />
                                </span>

                                <span
                                    className="achievement-lane-count"
                                    data-complete={lane.earned === lane.total ? "true" : "false"}
                                >
                                    {lane.earned === lane.total && (
                                        <i
                                            className="bi bi-check-circle-fill me-1"
                                            aria-hidden="true"
                                        />
                                    )}
                                    {lane.earned}/{lane.total}
                                </span>

                                {!embedded && (
                                    <i
                                        className="bi bi-chevron-down achievement-lane-chevron"
                                        aria-hidden="true"
                                    />
                                )}
                            </button>
                        </h5>

                        <div className="achievement-lane-body" id={bodyId} hidden={!open}>
                            <div className="row g-0">
                                {lane.entries.map(({ family, next }) => (
                                    <FamilyCard
                                        family={family}
                                        next={next}
                                        key={family.key}
                                        onClaim={embedded ? null : claim}
                                        claiming={claiming}
                                    />
                                ))}
                            </div>
                        </div>
                    </section>
                );
            })}

            {ungrouped.length > 0 && (
                <section className="achievement-lane shadow-sm">
                    <div className="achievement-lane-body">
                        <div className="row g-0">
                            {ungrouped.map(({ family, next }) => (
                                <FamilyCard
                                        family={family}
                                        next={next}
                                        key={family.key}
                                        onClaim={embedded ? null : claim}
                                        claiming={claiming}
                                    />
                            ))}
                        </div>
                    </div>
                </section>
            )}
        </>
    );

    return embedded ? content : <div className="container py-4">{content}</div>;
}
