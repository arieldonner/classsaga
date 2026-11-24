import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../../api/api";

export default function TeacherStudentDetail() {
    const { id, studentId } = useParams();

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [editingPetId, setEditingPetId] = useState(null);
    const [nameInput, setNameInput] = useState("");
    const [nameError, setNameError] = useState("");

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

    if (loading) return <div className="container py-4"><p>Loading student...</p></div>;
    if (!data) return <div className="container py-4"><div className="alert alert-danger">{error}</div></div>;

    const { student, studentLevel, pets, classroom } = data;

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

                <Link to={`/teacher/classrooms/${id}/students`} className="btn btn-outline-secondary">
                    Back to {classroom.name}
                </Link>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <h5 className="mb-3">Pets ({pets.length})</h5>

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
        </div>
    );
}
