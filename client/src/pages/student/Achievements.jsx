import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api/api";
import AchievementBadge from "../../components/AchievementBadge";

// "+10", plus a gift marker when the tier also carries an exclusive cosmetic.
const rewardText = (tier) => (tier.points > 0 ? `+${tier.points}` : "");

const tierTitle = (tier) => {
    const reward = tier.points > 0 ? ` (+${tier.points} points)` : "";
    return `${tier.tierName}: ${tier.description}${reward}`;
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
function FamilyCard({ family, next }) {
    return (
        <div className="col-12">
            <div className={`achievement-family ${next ? "" : "achievement-done"}`}>
                <div className="d-flex align-items-center gap-3 flex-wrap">
                    <div className="d-flex gap-2">
                        {family.tiers.map((tier) => (
                            <div key={tier.tier} className="d-flex flex-column align-items-center">
                                <AchievementBadge
                                    icon={family.icon}
                                    color={tier.tierColor}
                                    earned={tier.earned}
                                    size={46}
                                    title={tierTitle(tier)}
                                />
                                <div
                                    className="achievement-tier-reward"
                                    data-earned={tier.earned ? "true" : "false"}
                                >
                                    {rewardText(tier)}
                                    {tier.cosmetic && (
                                        <i className="bi bi-gift-fill ms-1" aria-hidden="true" />
                                    )}
                                </div>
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
                            {next
                                ? `${next.description} · +${next.points} points`
                                : "Every tier unlocked!"}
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
    const [board, setBoard] = useState([]);
    const [themes, setThemes] = useState([]);
    const [collapsed, setCollapsed] = useState(loadCollapsed);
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

    // Points banked from achievements, which is otherwise invisible here.
    const pointsEarned = board.reduce(
        (sum, f) => sum + f.tiers.filter((t) => t.earned).reduce((n, t) => n + (t.points ?? 0), 0),
        0
    );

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
                                {almostThere.map(({ family, next }) => (
                                    <div className="achievement-near-card" key={family.key}>
                                        <AchievementBadge
                                            icon={family.icon}
                                            color={next.tierColor}
                                            earned={false}
                                            size={44}
                                            title={`${family.name} — ${next.tierName}`}
                                        />
                                        <div className="achievement-near-body">
                                            <div className="achievement-near-name">{family.name}</div>
                                            <div className="achievement-near-gap">
                                                {Math.max(0, next.threshold - family.value)} to go
                                            </div>
                                        </div>
                                    </div>
                                ))}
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
                                    <FamilyCard family={family} next={next} key={family.key} />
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
                                <FamilyCard family={family} next={next} key={family.key} />
                            ))}
                        </div>
                    </div>
                </section>
            )}
        </>
    );

    return embedded ? content : <div className="container py-4">{content}</div>;
}
