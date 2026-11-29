import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api/api";

export default function TeacherDashboard() {
    const [classrooms, setClassrooms] = useState([]);
    const [archived, setArchived] = useState([]);
    const [showArchived, setShowArchived] = useState(false);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchClassrooms = async () => {
            try {
                const [active, archivedRes] = await Promise.all([
                    api.get("/api/classrooms/my-classrooms"),
                    api.get("/api/classrooms/archived"),
                ]);

                setClassrooms(active.data);
                setArchived(archivedRes.data);
            } catch (err) {
                setError(err.response?.data?.message || "Failed to load classrooms.");
            } finally {
                setLoading(false);
            }
        };

        fetchClassrooms();
    }, []);

    const handleRestore = async (classroomId) => {
        try {
            const res = await api.patch(`/api/classrooms/${classroomId}/unarchive`);
            setArchived((prev) => prev.filter((c) => c._id !== classroomId));
            setClassrooms((prev) => [res.data, ...prev]);
        } catch (err) {
            setError(err.response?.data?.message || "Failed to restore classroom.");
        }
    };

    return (
        <div className="container py-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
                <h2>Teacher Dashboard</h2>

                <Link to="/teacher/classrooms/new" className="btn btn-primary">
                Create Classroom
                </Link>
            </div>

            {loading && <p>Loading classrooms...</p>}

            {error && <div className="alert alert-danger">{error}</div>}

            {!loading && !error && (
                <div className="card shadow-sm p-4">
                    <h4 className="mb-3">My Classrooms</h4>

                    {classrooms.length === 0 ? (
                        <p className="mb-0">You have not created any classrooms yet.</p>
                    ) : (
                        <div className="list-group">
                            {classrooms.map((classroom) => (
                               <Link
                                    key={classroom._id}
                                    to={`/teacher/classrooms/${classroom._id}`}
                                    className="list-group-item list-group-item-action d-flex justify-content-between align-items-start"
                                >
                                    <div>
                                        <h5 className="mb-1">{classroom.name}</h5>
                                        {classroom.description && (
                                        <p className="mb-1 text-muted">{classroom.description}</p>
                                        )}
                                    </div>

                                    <span className="badge align-self-center" style={{ backgroundColor: "var(--color-amber)", color: "white" }}>
                                        Code: {classroom.joinCode}
                                    </span>
                                </Link>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {!loading && archived.length > 0 && (
                <div className="mt-3">
                    <button
                        type="button"
                        className="btn btn-sm btn-link text-muted px-0"
                        onClick={() => setShowArchived((v) => !v)}
                    >
                        <i className={`bi ${showArchived ? "bi-chevron-down" : "bi-chevron-right"} me-1`} />
                        Archived classrooms ({archived.length})
                    </button>

                    {showArchived && (
                        <div className="list-group mt-2">
                            {archived.map((classroom) => (
                                <div
                                    key={classroom._id}
                                    className="list-group-item d-flex justify-content-between align-items-center"
                                >
                                    <div>
                                        <div className="fw-semibold">{classroom.name}</div>
                                        {classroom.description && (
                                            <small className="text-muted">{classroom.description}</small>
                                        )}
                                    </div>

                                    <button
                                        type="button"
                                        className="btn btn-sm btn-outline-secondary"
                                        onClick={() => handleRestore(classroom._id)}
                                    >
                                        Restore
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}