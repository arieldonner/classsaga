import { useCallback, useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../../api/api";
import Achievements from "../student/Achievements";
import CollapsibleSection from "../../components/CollapsibleSection";
import MasteryGrid from "../../components/MasteryGrid";

export default function TeacherStudentDetail() {
    const { id, studentId } = useParams();

    // Reported up by the achievements board so the collapsed header can still
    // say how many are unlocked.
    const [achievementSummary, setAchievementSummary] = useState(null);
    const [trainingGrid, setTrainingGrid] = useState(null);
    const handleAchievementSummary = useCallback((counts) => {
        setAchievementSummary(counts);
    }, []);

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [history, setHistory] = useState([]);
    const [historyTotal, setHistoryTotal] = useState(0);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [query, setQuery] = useState("");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");

    const [editingPetId, setEditingPetId] = useState(null);
    const [nameInput, setNameInput] = useState("");
    const [nameError, setNameError] = useState("");

    const [editingProfile, setEditingProfile] = useState(false);
    const [profileName, setProfileName] = useState("");
    const [profileUsername, setProfileUsername] = useState("");
    const [profileError, setProfileError] = useState("");
    const [savingProfile, setSavingProfile] = useState(false);

    const [confirmingReset, setConfirmingReset] = useState(false);
    const [resetting, setResetting] = useState(false);
    const [tempPassword, setTempPassword] = useState("");
    const [copied, setCopied] = useState(false);

    const handleResetPassword = async () => {
        setResetting(true);
        setError("");

        try {
            const res = await api.patch(
                `/api/classrooms/${id}/students/${studentId}/password`
            );

            setTempPassword(res.data.tempPassword);
            setConfirmingReset(false);
            setCopied(false);
        } catch (err) {
            setError(err.response?.data?.message || "Failed to reset password.");
            setConfirmingReset(false);
        } finally {
            setResetting(false);
        }
    };

    // Clipboard access can be blocked or unavailable over plain http, so the
    // password stays on screen to be read out rather than relying on this.
    const copyPassword = async () => {
        try {
            await navigator.clipboard.writeText(tempPassword);
            setCopied(true);
        } catch {
            setCopied(false);
        }
    };

    const modalOpen = confirmingReset || Boolean(tempPassword);

    // Escape closes the confirm step, but never the revealed password: that
    // value cannot be shown again, so it takes a deliberate Done.
    useEffect(() => {
        if (!modalOpen) return;

        const onKeyDown = (e) => {
            if (e.key === "Escape" && confirmingReset && !resetting) setConfirmingReset(false);
        };

        document.addEventListener("keydown", onKeyDown);
        document.body.style.overflow = "hidden";

        return () => {
            document.removeEventListener("keydown", onKeyDown);
            document.body.style.overflow = "";
        };
    }, [modalOpen, confirmingReset, resetting]);

    const fetchStudent = async () => {
        try {
            const res = await api.get(`/api/classrooms/${id}/students/${studentId}`);
            setData(res.data);
        } catch (err) {
            setError(err.response?.data?.message || "Failed to load student.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchStudent();
    }, [id, studentId]);

    // Which operation the grid is showing. Null means "whatever the server
    // defaults to", which is what the first request asks for -- the response
    // then reports the operation it actually used.
    //
    // Declared ABOVE the effect that reads it: a dependency array is evaluated
    // during render, so an effect placed above this line would throw on the
    // first pass.
    const [gridOperation, setGridOperation] = useState(null);

    // The mastery grid. Its own request so a student with no practice yet
    // (a 404 or an empty grid) cannot block the rest of the page.
    useEffect(() => {
        let active = true;

        api.get(`/api/training/student/${studentId}/grid`, {
            params: gridOperation ? { operation: gridOperation } : undefined,
        })
            .then((res) => {
                if (active) setTrainingGrid(res.data);
            })
            .catch(() => {
                if (active) setTrainingGrid(null);
            });

        return () => {
            active = false;
        };
    }, [studentId, gridOperation]);

    const loadHistory = async (skip = 0) => {
        setLoadingHistory(true);

        try {
            const params = new URLSearchParams({ skip: String(skip) });
            if (query.trim()) params.set("q", query.trim());
            if (from) params.set("from", from);
            if (to) params.set("to", to);

            const res = await api.get(
                `/api/classrooms/${id}/students/${studentId}/history?${params}`
            );

            setHistoryTotal(res.data.total);
            setHistory((prev) => (skip === 0 ? res.data.items : [...prev, ...res.data.items]));
        } catch (err) {
            setError(err.response?.data?.message || "Failed to load history.");
        } finally {
            setLoadingHistory(false);
        }
    };

    // debounce so typing in the search box does not fire a request per keystroke
    useEffect(() => {
        const timer = setTimeout(() => loadHistory(0), 300);
        return () => clearTimeout(timer);
    }, [id, studentId, query, from, to]);

    // Neither the text nor the date inputs offer a reliable native clear, so
    // the card provides one rather than making a teacher empty three fields.
    const hasFilters = Boolean(query.trim() || from || to);

    const clearFilters = () => {
        setQuery("");
        setFrom("");
        setTo("");
    };

    const startRename = (pet) => {
        setEditingPetId(pet._id);
        setNameInput(pet.name);
        setNameError("");
    };

    const handleRename = async (petId) => {
        try {
            await api.patch(`/api/pets/${petId}/teacher-rename`, { name: nameInput });
            setEditingPetId(null);
            setNameError("");
            await fetchStudent();
        } catch (err) {
            setNameError(err.response?.data?.message || "Failed to rename pet.");
        }
    };

    const handleToggleLock = async (pet) => {
        try {
            await api.patch(`/api/pets/${pet._id}/rename-lock`, { locked: !pet.renameLocked });
            await fetchStudent();
        } catch (err) {
            setError(err.response?.data?.message || "Failed to update name lock.");
        }
    };

    const statColor = (value) => {
        if (value >= 60) return "#4a9e6b";
        if (value >= 30) return "#c8922a";
        return "#c0392b";
    };

    const openProfileEdit = () => {
        setProfileName(data.student.name);
        setProfileUsername(data.student.username || "");
        setProfileError("");
        setEditingProfile(true);
    };

    const handleProfileSave = async () => {
        setSavingProfile(true);
        setProfileError("");

        try {
            await api.patch(`/api/classrooms/${id}/students/${studentId}/profile`, {
                name: profileName,
                username: profileUsername,
            });

            setEditingProfile(false);
            await fetchStudent();
        } catch (err) {
            setProfileError(err.response?.data?.message || "Failed to update student.");
        } finally {
            setSavingProfile(false);
        }
    };


    if (loading) return <div className="container py-4"><p>Loading student...</p></div>;
    if (!data) return <div className="container py-4"><div className="alert alert-danger">{error}</div></div>;

    const { student, studentLevel, pets, classroom } = data;

    // Below the guards above: `data` is null on the first render.
    const usernameChanged =
        profileUsername.trim().toLowerCase() !== (student.username || "").toLowerCase();

    return (
        <div className="container py-4">
            <div className="d-flex justify-content-between align-items-start mb-4">
                <div>
                    <h2 className="mb-1">{student.name}</h2>
                    <p className="text-muted mb-0">
                        {student.username && <>Username: {student.username} • </>}
                        Points: {student.points ?? 0} • Student Level {studentLevel.level}
                    </p>
                </div>

                <div className="d-flex gap-2 flex-shrink-0">
                    <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={openProfileEdit}
                    >
                        <i className="bi bi-pencil me-1" aria-hidden="true" />
                        Edit Details
                    </button>

                    <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => setConfirmingReset(true)}
                    >
                        <i className="bi bi-key me-1" aria-hidden="true" />
                        Reset Password
                    </button>

                    <Link to={`/teacher/classrooms/${id}/students`} className="btn btn-outline-secondary">
                        Back to {classroom.name}
                    </Link>
                </div>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            {editingProfile && (
                <>
                    <div
                        className="modal fade show d-block"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="edit-student-title"
                        onMouseDown={(e) => {
                            if (e.target === e.currentTarget && !savingProfile) {
                                setEditingProfile(false);
                            }
                        }}
                    >
                        <div className="modal-dialog modal-dialog-centered">
                            <div className="modal-content">
                                <div className="modal-header">
                                    <h5 className="modal-title" id="edit-student-title">
                                        Edit Student Details
                                    </h5>
                                </div>

                                <div className="modal-body">
                                    {profileError && (
                                        <div className="alert alert-danger">{profileError}</div>
                                    )}

                                    <div className="mb-3">
                                        <label className="form-label" htmlFor="student-name">
                                            Name
                                        </label>
                                        <input
                                            id="student-name"
                                            className="form-control"
                                            value={profileName}
                                            onChange={(e) => setProfileName(e.target.value)}
                                            maxLength={40}
                                            aria-describedby="student-name-help"
                                            autoFocus
                                        />
                                        <div id="student-name-help" className="form-text">
                                            First name and last initial, e.g. Ava S.
                                        </div>
                                    </div>

                                    <div className="mb-2">
                                        <label className="form-label" htmlFor="student-username">
                                            Username
                                        </label>
                                        <input
                                            id="student-username"
                                            className="form-control"
                                            value={profileUsername}
                                            onChange={(e) => setProfileUsername(e.target.value)}
                                            maxLength={20}
                                            aria-describedby="student-username-help"
                                        />
                                        <div id="student-username-help" className="form-text">
                                            Letters, numbers, and . _ or - only. Saved in lower case.
                                        </div>
                                    </div>

                                    {/* Changing this changes how the student signs
                                        in, so it cannot be a silent edit. */}
                                    {usernameChanged && (
                                        <div className="alert alert-warning mb-0 py-2 small">
                                            This changes how {student.name} signs in. Tell them
                                            their new username, or they will not be able to log in.
                                        </div>
                                    )}
                                </div>

                                <div className="modal-footer">
                                    <button
                                        type="button"
                                        className="btn btn-outline-secondary"
                                        onClick={() => setEditingProfile(false)}
                                        disabled={savingProfile}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        type="button"
                                        className="btn btn-primary"
                                        onClick={handleProfileSave}
                                        disabled={savingProfile || !profileName.trim()}
                                    >
                                        {savingProfile ? "Saving..." : "Save"}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="modal-backdrop fade show" />
                </>
            )}

            {/* Bootstrap's JS bundle isn't loaded, so the modal is driven by
                state and its CSS classes rather than by Modal.show(). */}
            {modalOpen && (
                <>
                    <div
                        className="modal fade show d-block"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="reset-password-title"
                        onMouseDown={(e) => {
                            // Backdrop click cancels, but only before the password
                            // exists -- a stray click must not discard it.
                            if (e.target === e.currentTarget && confirmingReset && !resetting) {
                                setConfirmingReset(false);
                            }
                        }}
                    >
                        <div className="modal-dialog modal-dialog-centered">
                            <div className="modal-content">
                                {confirmingReset ? (
                                    <>
                                        <div className="modal-header">
                                            <h5 className="modal-title" id="reset-password-title">
                                                Reset password
                                            </h5>
                                        </div>

                                        <div className="modal-body">
                                            <p className="mb-0">
                                                Reset the password for <strong>{student.name}</strong>?
                                                Their current password stops working straight away,
                                                and you will need to give them the new one.
                                            </p>
                                        </div>

                                        <div className="modal-footer">
                                            <button
                                                type="button"
                                                className="btn btn-outline-secondary"
                                                onClick={() => setConfirmingReset(false)}
                                                disabled={resetting}
                                            >
                                                Cancel
                                            </button>

                                            <button
                                                type="button"
                                                className="btn btn-primary"
                                                onClick={handleResetPassword}
                                                disabled={resetting}
                                                autoFocus
                                            >
                                                {resetting ? "Resetting..." : "Reset password"}
                                            </button>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="modal-header">
                                            <h5 className="modal-title" id="reset-password-title">
                                                New password for {student.name}
                                            </h5>
                                        </div>

                                        <div className="modal-body text-center">
                                            <div className="d-flex align-items-center justify-content-center gap-2 mb-3">
                                                <code className="fs-4 px-3 py-2 bg-white border rounded">
                                                    {tempPassword}
                                                </code>

                                                <button
                                                    type="button"
                                                    className="btn btn-outline-secondary"
                                                    onClick={copyPassword}
                                                >
                                                    <i
                                                        className={`bi ${copied ? "bi-check2" : "bi-clipboard"} me-1`}
                                                        aria-hidden="true"
                                                    />
                                                    {copied ? "Copied" : "Copy"}
                                                </button>
                                            </div>

                                            <p className="text-muted small mb-0">
                                                Copy or write this down now — it is not stored
                                                anywhere and cannot be shown again. You can always
                                                reset it a second time.
                                            </p>
                                        </div>

                                        <div className="modal-footer">
                                            <button
                                                type="button"
                                                className="btn btn-primary"
                                                onClick={() => setTempPassword("")}
                                                autoFocus
                                            >
                                                Done
                                            </button>
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="modal-backdrop fade show" />
                </>
            )}

            {/* Both sections default closed: teachers come to this page to
                check points, reset a password or fix a name, so the actions
                belong above the fold. The header carries the summary. */}
            <CollapsibleSection
                title="Pets"
                summary={`${pets.length} ${pets.length === 1 ? "pet" : "pets"}`}
                storageKey="teacher.studentDetail.pets"
            >
            {pets.length === 0 ? (
                <p className="text-muted">This student has no pets yet.</p>
            ) : (
                <div className="row g-3">
                    {pets.map((pet) => (
                        <div className="col-md-6" key={pet._id}>
                            <div className="card shadow-sm p-3 h-100">
                                <div className="d-flex gap-3">
                                    <img
                                        src={`/assets/pets/${pet.species}.png`}
                                        alt={pet.name}
                                        style={{ height: "72px", objectFit: "contain" }}
                                    />

                                    <div className="flex-grow-1">
                                        {editingPetId === pet._id ? (
                                            <div className="mb-2">
                                                <div className="d-flex gap-2">
                                                    <input
                                                        className={`form-control form-control-sm ${nameError ? "is-invalid" : ""}`}
                                                        value={nameInput}
                                                        onChange={(e) => { setNameInput(e.target.value); setNameError(""); }}
                                                        onKeyDown={(e) => e.key === "Enter" && handleRename(pet._id)}
                                                        maxLength={20}
                                                        autoFocus
                                                    />
                                                    <button className="btn btn-sm btn-primary" onClick={() => handleRename(pet._id)}>Save</button>
                                                    <button className="btn btn-sm btn-outline-secondary" onClick={() => setEditingPetId(null)}>Cancel</button>
                                                </div>

                                                {nameError && <div className="text-danger small mt-1">{nameError}</div>}
                                            </div>
                                        ) : (
                                            <div className="d-flex align-items-center gap-2">
                                                <h6 className="mb-0">{pet.name}</h6>

                                                <button
                                                    className="btn btn-sm"
                                                    title="Rename this pet"
                                                    style={{ color: "var(--color-text)", background: "none", border: "none", padding: "0 4px" }}
                                                    onClick={() => startRename(pet)}
                                                >
                                                    <i className="bi bi-pencil-fill" style={{ fontSize: ".8rem" }} />
                                                </button>

                                                {pet.isActive && <span className="badge rounded-pill student-chip">Active</span>}
                                            </div>
                                        )}

                                        <small className="text-muted d-block mb-2">
                                            {pet.species} • Level {pet.level} • {pet.experience} / 100 XP
                                        </small>

                                        {["hunger", "happiness", "cleanliness"].map((stat) => (
                                            <div key={stat} className="d-flex align-items-center gap-2 mb-1">
                                                <small className="text-muted" style={{ width: "84px" }}>
                                                    {stat.charAt(0).toUpperCase() + stat.slice(1)}
                                                </small>
                                                <div className="progress flex-grow-1" style={{ height: "6px" }}>
                                                    <div
                                                        className="progress-bar"
                                                        style={{ width: `${pet[stat]}%`, backgroundColor: statColor(pet[stat]) }}
                                                    />
                                                </div>
                                                <small className="text-muted" style={{ width: "28px" }}>{pet[stat]}</small>
                                            </div>
                                        ))}

                                        <div className="d-flex align-items-center gap-2 mt-3">
                                            <button
                                                className={`btn btn-sm ${pet.renameLocked ? "btn-outline-secondary" : "btn-outline-danger"}`}
                                                onClick={() => handleToggleLock(pet)}
                                            >
                                                <i className={`bi ${pet.renameLocked ? "bi-unlock" : "bi-lock"} me-1`} />
                                                {pet.renameLocked ? "Allow renaming" : "Lock name"}
                                            </button>
                                        </div>

                                        {pet.renameLocked && (
                                            <small className="text-muted d-block mt-1">
                                                Locked
                                                {pet.renameLockedBy?.name && <> by {pet.renameLockedBy.name}</>}
                                                {pet.renameLockedAt && <> on {new Date(pet.renameLockedAt).toLocaleDateString()}</>}
                                            </small>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
            </CollapsibleSection>

            <CollapsibleSection
                title="Math Facts"
                summary={
                    trainingGrid
                        ? `${trainingGrid.name}: ${trainingGrid.automatic} of ${trainingGrid.total} automatic`
                        : null
                }
                storageKey="teacher.studentDetail.training"
            >
                {trainingGrid ? (
                    <>
                        {trainingGrid.operations?.length > 1 && (
                            <div
                                className="btn-group btn-group-sm mb-3 flex-wrap"
                                role="group"
                                aria-label="Operation"
                            >
                                {trainingGrid.operations.map((op) => (
                                    <button
                                        key={op.key}
                                        type="button"
                                        className={`btn ${
                                            trainingGrid.operation === op.key
                                                ? "btn-primary"
                                                : "btn-outline-secondary"
                                        }`}
                                        onClick={() => setGridOperation(op.key)}
                                    >
                                        {op.name}
                                    </button>
                                ))}
                            </div>
                        )}

                        <MasteryGrid
                            grid={trainingGrid}
                            masteryNames={trainingGrid.masteryNames}
                            criteria={trainingGrid.masteryCriteria}
                        />

                        {/* The reason this view is worth more to a teacher than
                            a question count: it names the facts to work on. */}
                        {trainingGrid.weakest?.length > 0 && (
                            <div className="mt-3">
                                <div className="form-label mb-1">Needs work</div>
                                <div className="d-flex flex-wrap gap-2">
                                    {trainingGrid.weakest.map((f) => (
                                        <span key={`${f.a}:${f.b}`} className="mastery-needswork">
                                            {f.question}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}
                    </>
                ) : (
                    <p className="text-muted mb-0">No training practice yet.</p>
                )}
            </CollapsibleSection>

            <CollapsibleSection
                title="Achievements"
                summary={
                    achievementSummary
                        ? `${achievementSummary.earned} of ${achievementSummary.total} unlocked`
                        : null
                }
                storageKey="teacher.studentDetail.achievements"
            >
                {/* Read-only: the teacher endpoint deliberately does not
                    evaluate, so opening this page cannot consume the student's
                    own unlock toasts. */}
                <Achievements
                    studentId={studentId}
                    embedded
                    onSummary={handleAchievementSummary}
                />
            </CollapsibleSection>

            <div className="card shadow-sm p-4 mt-4">
                <h5 className="mb-3 d-flex align-items-center gap-2">
                    <span>Points in {classroom.name}</span>

                    {historyTotal > 0 && (
                        <small className="text-muted fw-normal">
                            showing {history.length} of {historyTotal}
                        </small>
                    )}

                    {hasFilters && (
                        <button
                            type="button"
                            className="btn btn-sm btn-link text-decoration-none p-0 ms-auto"
                            onClick={clearFilters}
                        >
                            <i className="bi bi-x-circle me-1" aria-hidden="true" />
                            Clear filters
                        </button>
                    )}
                </h5>

                <div className="row g-2 mb-3">
                    <div className="col-md-6">
                        <input
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Search reasons..."
                            aria-label="Search award reasons"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                        />
                    </div>

                    {/* A date input ignores placeholder, so the range needs
                        visible labels or neither end is identifiable. */}
                    <div className="col-md-3">
                        <div className="input-group input-group-sm">
                            <span className="input-group-text" id="history-from">From</span>
                            <input
                                type="date"
                                className="form-control"
                                aria-labelledby="history-from"
                                value={from}
                                max={to || undefined}
                                onChange={(e) => setFrom(e.target.value)}
                            />
                        </div>
                    </div>

                    <div className="col-md-3">
                        <div className="input-group input-group-sm">
                            <span className="input-group-text" id="history-to">To</span>
                            <input
                                type="date"
                                className="form-control"
                                aria-labelledby="history-to"
                                value={to}
                                min={from || undefined}
                                onChange={(e) => setTo(e.target.value)}
                            />
                        </div>
                    </div>
                </div>

                {history.length === 0 ? (
                    <p className="text-muted mb-0">
                        {loadingHistory
                            ? "Loading..."
                            : hasFilters
                            ? "No awards match those filters."
                            : "No points awarded to this student in this classroom yet."}
                    </p>
                ) : (
                    <div className="activity-log">
                        {history.map((t) => (
                            <div
                                key={t._id}
                                className={`activity-row activity-${t.amount > 0 ? "reward" : "cost"}`}
                            >
                                <i
                                    className={`bi ${t.amount > 0 ? "bi-arrow-up-circle-fill" : "bi-bag-fill"} me-2`}
                                    aria-hidden="true"
                                />
                                <span className="activity-time">
                                    {new Date(t.createdAt).toLocaleDateString(undefined, {
                                        month: "short",
                                        day: "numeric",
                                    })}
                                </span>
                                <span className="activity-text">
                                    {t.amount > 0 ? `+${t.amount}` : t.amount} pts • {t.reason}
                                </span>
                            </div>
                        ))}
                    </div>
                )}

                {history.length < historyTotal && (
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary mt-3 align-self-start"
                        onClick={() => loadHistory(history.length)}
                        disabled={loadingHistory}
                    >
                        {loadingHistory ? "Loading..." : "Load more"}
                    </button>
                )}
            </div>
        </div>
    );
}
