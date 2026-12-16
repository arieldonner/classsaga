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
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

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

            <div className="row g-3">
                {ordered.map(({ family, next }) => {
                    return (
                        <div className="col-12" key={family.key}>
                            <div className={`card shadow-sm p-3 ${next ? "" : "achievement-done"}`}>
                                <div className="d-flex align-items-center gap-3 flex-wrap">
                                    <div className="d-flex gap-2">
                                        {family.tiers.map((tier) => (
                                            <div
                                                key={tier.tier}
                                                className="d-flex flex-column align-items-center"
                                            >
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
                                                        <i
                                                            className="bi bi-gift-fill ms-1"
                                                            aria-hidden="true"
                                                        />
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
                })}
            </div>
        </>
    );

    return embedded ? content : <div className="container py-4">{content}</div>;
}
