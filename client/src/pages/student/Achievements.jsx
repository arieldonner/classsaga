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
        let cancelled = false;

        const load = async () => {
            try {
                const url = studentId
                    ? `/api/achievements/student/${studentId}`
                    : "/api/achievements";

                const res = await api.get(url);
                if (cancelled) return;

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
                if (!cancelled) {
                    setError(
                        err.response?.data?.message || "Failed to load achievements."
                    );
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        load();
        return () => {
            cancelled = true;
        };
    }, [studentId]);

    const earnedCount = board.reduce(
        (sum, family) => sum + family.tiers.filter((t) => t.earned).length,
        0
    );
    const totalCount = board.reduce((sum, family) => sum + family.tiers.length, 0);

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
                <div className="d-flex justify-content-between align-items-center mb-4">
                    <div>
                        <h2 className="mb-1">Achievements</h2>
                        <p className="text-muted mb-0">
                            {earnedCount} of {totalCount} unlocked
                        </p>
                    </div>
                    <Link to="/student" className="btn btn-outline-secondary btn-sm">
                        Back
                    </Link>
                </div>
            )}

            {embedded && (
                <p className="text-muted small mb-3">
                    {earnedCount} of {totalCount} unlocked
                </p>
            )}

            <div className="row g-3">
                {board.map((family) => {
                    // Progress always points at the next thing to chase, so the
                    // card never looks finished while something is still open.
                    const next = family.tiers.find((t) => !t.earned);

                    return (
                        <div className="col-12" key={family.key}>
                            <div className="card shadow-sm p-3">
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
