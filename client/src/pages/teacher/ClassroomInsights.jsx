import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../../api/api";

const RANGES = [
    { days: 7, label: "7 days" },
    { days: 30, label: "30 days" },
    { days: 90, label: "90 days" },
];

export default function ClassroomInsights() {
    const { id } = useParams();

    const [data, setData] = useState(null);
    const [days, setDays] = useState(30);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [openReason, setOpenReason] = useState(null);
    const [awards, setAwards] = useState([]);
    const [awardTotal, setAwardTotal] = useState(0);
    const [loadingAwards, setLoadingAwards] = useState(false);

    useEffect(() => {
        const fetchInsights = async () => {
            setLoading(true);

            try {
                const res = await api.get(`/api/classrooms/${id}/insights?days=${days}`);
                setData(res.data);
            } catch (err) {
                setError(err.response?.data?.message || "Failed to load insights.");
            } finally {
                setLoading(false);
            }
        };

        fetchInsights();
        setOpenReason(null);
    }, [id, days]);

    const loadAwards = async (reason, skip = 0) => {
        setLoadingAwards(true);

        try {
            const res = await api.get(
                `/api/classrooms/${id}/insights/awards` +
                `?days=${days}&reason=${encodeURIComponent(reason)}&skip=${skip}`
            );

            setAwardTotal(res.data.total);
            setAwards((prev) => (skip === 0 ? res.data.awards : [...prev, ...res.data.awards]));
        } catch (err) {
            setError(err.response?.data?.message || "Failed to load awards.");
        } finally {
            setLoadingAwards(false);
        }
    };

    const toggleReason = (reason) => {
        if (openReason === reason) {
            setOpenReason(null);
            return;
        }

        setOpenReason(reason);
        setAwards([]);
        setAwardTotal(0);
        loadAwards(reason, 0);
    };

    if (loading && !data) return <div className="container py-4"><p>Loading insights...</p></div>;
    if (!data) return <div className="container py-4"><div className="alert alert-danger">{error}</div></div>;

    const { summary, byReason, byWeek, classroom } = data;
    const maxReason = Math.max(...byReason.map((r) => r.count), 1);
    const maxWeek = Math.max(...byWeek.map((w) => w.count), 1);
    const notRecognised = summary.studentsTotal - summary.studentsRecognised;

    return (
        <div className="container py-4">
            <div className="d-flex justify-content-between align-items-start mb-4">
                <div>
                    <h2 className="mb-1">Insights</h2>
                    <p className="text-muted mb-0">{classroom.name}</p>
                </div>

                <Link to={`/teacher/classrooms/${id}`} className="btn btn-outline-secondary">
                    Back to Classroom
                </Link>
            </div>

            <div className="btn-group btn-group-sm mb-4">
                {RANGES.map((r) => (
                    <button
                        key={r.days}
                        className={`btn ${days === r.days ? "btn-primary" : "btn-outline-secondary"}`}
                        onClick={() => setDays(r.days)}
                    >
                        Last {r.label}
                    </button>
                ))}
            </div>

            <div className="row g-3 mb-4">
                {[
                    { label: "Awards given", value: summary.awards },
                    { label: "Points awarded", value: summary.points },
                    { label: "Students recognised", value: `${summary.studentsRecognised} of ${summary.studentsTotal}` },
                ].map((card) => (
                    <div className="col-md-4" key={card.label}>
                        <div className="card shadow-sm p-3 h-100">
                            <div className="text-muted small">{card.label}</div>
                            <div className="fs-4 fw-bold">{card.value}</div>
                        </div>
                    </div>
                ))}
            </div>

            {notRecognised > 0 && (
                <div className="alert alert-warning">
                    {notRecognised} {notRecognised === 1 ? "student has" : "students have"} not received
                    points in this period. Sort by <strong>Least Recently Recognised</strong> in the{" "}
                    <Link to={`/teacher/classrooms/${id}/students`}>student overview</Link> to see who.
                </div>
            )}

            <div className="card shadow-sm p-4 mb-4">
                <h5 className="mb-3">What you're rewarding</h5>

                {byReason.length === 0 ? (
                    <p className="text-muted mb-0">No points awarded in this period.</p>
                ) : (
                    byReason.map((r) => (
                        <div key={r.reason} className="mb-2">
                            <button
                                type="button"
                                className="btn btn-link p-0 w-100 text-start text-decoration-none"
                                onClick={() => toggleReason(r.reason)}
                                style={{ color: "inherit" }}
                            >
                                <div className="d-flex justify-content-between small">
                                    <span>
                                        <i
                                            className={`bi ${openReason === r.reason ? "bi-chevron-down" : "bi-chevron-right"} me-1`}
                                            style={{ fontSize: ".7rem" }}
                                        />
                                        {r.reason}
                                    </span>
                                    <span className="text-muted">
                                        {r.count} {r.count === 1 ? "award" : "awards"} • {r.points} pts
                                    </span>
                                </div>

                                <div className="progress" style={{ height: "8px" }}>
                                    <div
                                        className="progress-bar"
                                        style={{
                                            width: `${(r.count / maxReason) * 100}%`,
                                            backgroundColor: "var(--color-green)",
                                        }}
                                    />
                                </div>
                            </button>

                            {openReason === r.reason && (
                                <div className="mt-2 mb-3 ps-3 border-start">
                                    {awards.length === 0 && loadingAwards ? (
                                        <small className="text-muted">Loading...</small>
                                    ) : awards.length === 0 ? (
                                        <small className="text-muted">No awards found.</small>
                                    ) : (
                                        <>
                                            <div style={{ maxHeight: "320px", overflowY: "auto" }}>
                                                {awards.map((a) => (
                                                    <div
                                                        key={a._id}
                                                        className="d-flex justify-content-between small py-1"
                                                    >
                                                        <span>{a.student?.name || "Unknown student"}</span>
                                                        <span className="text-muted">
                                                            +{a.amount} pts •{" "}
                                                            {new Date(a.createdAt).toLocaleDateString(undefined, {
                                                                month: "short",
                                                                day: "numeric",
                                                            })}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>

                                            <div className="d-flex align-items-center gap-2 mt-2">
                                                <small className="text-muted">
                                                    Showing {awards.length} of {awardTotal}
                                                </small>

                                                {awards.length < awardTotal && (
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-secondary"
                                                        onClick={() => loadAwards(r.reason, awards.length)}
                                                        disabled={loadingAwards}
                                                    >
                                                        {loadingAwards ? "Loading..." : "Load more"}
                                                    </button>
                                                )}
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                    ))
                )}
            </div>

            <div className="card shadow-sm p-4">
                <h5 className="mb-3">Awards per week</h5>

                {byWeek.length === 0 ? (
                    <p className="text-muted mb-0">No points awarded in this period.</p>
                ) : (
                    <div className="d-flex align-items-end gap-3" style={{ height: "160px" }}>
                        {byWeek.map((w) => (
                            <div
                                key={w.weekStart}
                                className="text-center flex-grow-1 d-flex flex-column justify-content-end"
                            >
                                <div className="fw-semibold" style={{ fontSize: ".85rem" }}>
                                    {w.count}
                                </div>
                                <small className="text-muted" style={{ fontSize: ".7rem" }}>
                                    {w.points} pts
                                </small>

                                <div
                                    title={`${w.count} awards • ${w.points} points`}
                                    style={{
                                        height: `${(w.count / maxWeek) * 110}px`,
                                        backgroundColor: "var(--color-amber)",
                                        borderRadius: ".25rem .25rem 0 0",
                                        minHeight: "4px",
                                    }}
                                />

                                <small className="text-muted d-block mt-1">
                                    {new Date(w.weekStart).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                                </small>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
