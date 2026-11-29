import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import api from "../../api/api";

export default function ClassroomSettings() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [classroom, setClassroom] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [saved, setSaved] = useState("");

    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [regenerating, setRegenerating] = useState(false);

    useEffect(() => {
        const fetchClassroom = async () => {
            try {
                const res = await api.get(`/api/classrooms/${id}`);
                setClassroom(res.data);
                setName(res.data.name);
                setDescription(res.data.description || "");
            } catch (err) {
                setError(err.response?.data?.message || "Failed to load classroom.");
            } finally {
                setLoading(false);
            }
        };

        fetchClassroom();
    }, [id]);

    const handleSave = async (e) => {
        e.preventDefault();
        setError("");
        setSaved("");

        if (!name.trim()) {
            setError("Classroom name is required.");
            return;
        }

        try {
            const res = await api.put(`/api/classrooms/${id}`, {
                name: name.trim(),
                description: description.trim(),
            });

            setClassroom(res.data);
            setSaved("Changes saved.");
        } catch (err) {
            setError(err.response?.data?.message || "Failed to update classroom.");
        }
    };

    const handleRegenerateJoinCode = async () => {
        const confirmed = window.confirm(
            "Generate a new join code?\n\n" +
            "The current code stops working immediately. Students already in the " +
            "classroom stay enrolled, but anyone using the old code to join will " +
            "need the new one."
        );

        if (!confirmed) return;

        setError("");
        setRegenerating(true);

        try {
            const res = await api.patch(`/api/classrooms/${id}/join-code`);
            setClassroom((prev) => ({ ...prev, joinCode: res.data.joinCode }));
        } catch (err) {
            setError(err.response?.data?.message || "Failed to regenerate join code.");
        } finally {
            setRegenerating(false);
        }
    };

    const handleUnblockStudent = async (studentId) => {
        try {
            const res = await api.delete(`/api/classrooms/${id}/blocked/${studentId}`);
            setClassroom(res.data);
        } catch (err) {
            setError(err.response?.data?.message || "Failed to unblock student.");
        }
    };

    const handleArchiveClassroom = async () => {
        const confirmed = window.confirm(
            "Archive this classroom? It will no longer appear on your active dashboard."
        );

        if (!confirmed) return;

        try {
            await api.patch(`/api/classrooms/${id}/archive`);
            navigate("/teacher");
        } catch (err) {
            setError(err.response?.data?.message || "Failed to archive classroom.");
        }
    };

    if (loading) return <div className="container py-4"><p>Loading settings...</p></div>;
    if (!classroom) return <div className="container py-4"><div className="alert alert-danger">{error}</div></div>;

    return (
        <div className="container py-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
                <div>
                    <h2 className="mb-1">Classroom Settings</h2>
                    <p className="text-muted mb-0">{classroom.name}</p>
                </div>

                <Link to={`/teacher/classrooms/${id}`} className="btn btn-outline-secondary">
                    Back to Classroom
                </Link>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}
            {saved && <div className="alert alert-success">{saved}</div>}

            <div className="card shadow-sm p-4 mb-4">
                <h5 className="mb-3">Details</h5>

                <form onSubmit={handleSave}>
                    <div className="mb-3">
                        <label className="form-label">Classroom Name</label>
                        <input
                            type="text"
                            className="form-control"
                            value={name}
                            onChange={(e) => { setName(e.target.value); setSaved(""); }}
                        />
                    </div>

                    <div className="mb-3">
                        <label className="form-label">Description</label>
                        <textarea
                            className="form-control"
                            value={description}
                            onChange={(e) => { setDescription(e.target.value); setSaved(""); }}
                            rows={3}
                        />
                    </div>

                    <button type="submit" className="btn btn-primary">Save Changes</button>
                </form>
            </div>

            <div className="card shadow-sm p-4 mb-4">
                <h5 className="mb-3">Join Code</h5>

                <div className="d-flex align-items-center gap-3">
                    <code className="fs-4">{classroom.joinCode}</code>

                    <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        onClick={handleRegenerateJoinCode}
                        disabled={regenerating}
                    >
                        <i className={`bi ${regenerating ? "bi-hourglass-split" : "bi-arrow-repeat"} me-1`} />
                        {regenerating ? "Generating..." : "Generate New Code"}
                    </button>
                </div>

                <small className="text-muted mt-2">
                    The old code stops working right away. Students already enrolled are not affected.
                </small>
            </div>

            <div className="card shadow-sm p-4 mb-4">
                <h5 className="mb-3">
                    Blocked Students{classroom.blockedStudents?.length > 0 && ` (${classroom.blockedStudents.length})`}
                </h5>

                {!classroom.blockedStudents?.length ? (
                    <p className="text-muted mb-0">No students are blocked from this classroom.</p>
                ) : (
                    <>
                        <div className="list-group mb-2">
                            {classroom.blockedStudents.map((student) => (
                                <div
                                    key={student._id}
                                    className="list-group-item d-flex justify-content-between align-items-center"
                                >
                                    <div>
                                        <div className="fw-semibold">{student.name}</div>
                                        {student.username && (
                                            <small className="text-muted">Username: {student.username}</small>
                                        )}
                                    </div>

                                    <button
                                        type="button"
                                        className="btn btn-sm btn-outline-secondary"
                                        onClick={() => handleUnblockStudent(student._id)}
                                    >
                                        Unblock
                                    </button>
                                </div>
                            ))}
                        </div>

                        <small className="text-muted">
                            Blocked students cannot rejoin with the class code. Unblocking lets them join again.
                        </small>
                    </>
                )}
            </div>

            <div className="card shadow-sm p-4">
                <h5 className="mb-3">Archive</h5>

                <p className="text-muted">
                    Archiving removes this classroom from your active dashboard. Student data is kept.
                </p>

                <div>
                    <button
                        type="button"
                        className="btn btn-outline-danger"
                        onClick={handleArchiveClassroom}
                    >
                        Archive Classroom
                    </button>
                </div>
            </div>
        </div>
    );
}
