import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import api from "../../api/api";
import RewardPopup from "../../components/RewardPopup";

export default function StudentDashboard() {
    const [classrooms, setClassrooms] = useState([]);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);

    const [transactions, setTransactions] = useState([]);
    const [loadingTx, setLoadingTx] = useState(true);

    const [pet, setPet] = useState(null);
    const [loadingPet, setLoadingPet] = useState(true);

    const [loginBonus, setLoginBonus] = useState(null);
    const [ownedPets, setOwnedPets] = useState([]);
    const [greeter, setGreeter] = useState(null);

    const navigate = useNavigate();

    const { updateUser } = useAuth();

    useEffect(() => {
        const fetchClassrooms = async () => {
        try {
            const res = await api.get("/api/classrooms/student-classrooms");
            setClassrooms(res.data);
        } catch (err) {
            setError(err.response?.data?.message || "Failed to load classrooms.");
        } finally {
            setLoading(false);
        }
        };

        fetchClassrooms();
    }, []);

    const fetchTransactions = async () => {
        try {
            const res = await api.get("/api/points/my-transactions?limit=25");
            setTransactions(res.data);
        } catch (err) {
            console.error("Failed to load transactions");
        } finally {
            setLoadingTx(false);
        }
    };

    useEffect(() => {
        fetchTransactions();
    }, []);


    useEffect(() => {
        const fetchPet = async () => {
            try {
                const res = await api.get("/api/pets/my-pet");
                setPet(res.data);
            } catch (err) {
                if (err.response?.status === 404) {
                    navigate("/student/choose-starter");
                } else {
                    console.error("Failed to load pet");
                }
            } finally {
                setLoadingPet(false);
            }
        };

        fetchPet();
    }, []);

    useEffect(() => {
        const fetchOwnedPets = async () => {
            try {
                const res = await api.get("/api/pets/my-pets");
                setOwnedPets(res.data || []);
            } catch (err) {
                console.error("Failed to load pets");
            }
        };

        fetchOwnedPets();
    }, []);

    useEffect(() => {
        const claimLoginBonus = async () => {
            try {
                const res = await api.post("/api/points/daily-login");
                if (res.data.claimed) {
                    setLoginBonus({ points: res.data.pointsAwarded, message: res.data.message });
                    updateUser({ points: res.data.studentPoints });
                    await fetchTransactions();
                }
            } catch (err) {
                console.error("Failed to claim daily login bonus");
            }
        };

        claimLoginBonus();
    }, []);

    const statColor = (value) => {
        if (value >= 60) return "#4a9e6b";
        if (value >= 30) return "#c8922a";
        return "#c0392b";
    };

    useEffect(() => {
        if (!loginBonus || !ownedPets.length) return;

        const pick = ownedPets[Math.floor(Math.random() * ownedPets.length)];
        const show = setTimeout(() => setGreeter(pick), 400);

        return () => clearTimeout(show);
    }, [loginBonus, ownedPets]);

    return (
        <div className="container py-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
                <h2>Student Dashboard</h2>
            </div>

            {pet?.studentLevel && (
                <div className="card shadow-sm p-3 mb-4">
                    <label className="form-label fw-semibold mb-1">
                        Student Level {pet.studentLevel.level}{" "}
                        <span className="text-muted fw-normal">
                            (XP {pet.studentLevel.xpIntoLevel} / {pet.studentLevel.xpForNext})
                        </span>
                    </label>

                    <div className="progress">
                        <div
                            className="progress-bar bg-info"
                            role="progressbar"
                            style={{ width: `${pet.studentLevel.xpIntoLevel}%` }}
                            aria-valuenow={pet.studentLevel.xpIntoLevel}
                            aria-valuemin="0"
                            aria-valuemax="100"
                        >
                            {pet.studentLevel.xpIntoLevel}
                        </div>
                    </div>
                </div>
            )}

            {greeter && loginBonus && (
                <RewardPopup
                    image={`/assets/pets/${greeter.species}.png`}
                    imageAlt={greeter.name}
                    title={`+${loginBonus.points} Points`}
                    subtitle={`${greeter.name} says: ${loginBonus.message}`}
                    hint="Tap anywhere to continue"
                    onClose={() => {
                        setGreeter(null);
                        setLoginBonus(null);
                    }}
                />
            )}

            <div className="row g-4 mb-4">
                <div className="col-6 col-md-4">
                    <Link to="/student/pet" className="card shadow-sm p-4 text-decoration-none text-dark hover-effect h-100">
                        <div className="d-flex flex-column align-items-center text-center">
                            {pet && <img src={`/assets/pets/${pet.species}.png`} alt={pet.name} style={{ height: "80px", objectFit: "contain" }} />}
                            <h5 className="mt-2 mb-1">My Pet</h5>
                            {pet && <p className="text-muted mb-0">{pet.name} • Level {pet.level}</p>}
                        </div>
                    </Link>
                </div>
                <div className="col-6 col-md-4">
                    <Link to="/student/battle" className="card shadow-sm p-4 text-decoration-none text-dark hover-effect h-100">
                        <div className="d-flex flex-column align-items-center text-center">
                            <img src="/assets/monsters/Slime.png" alt="Battle" style={{ height: "80px", objectFit: "contain" }} />
                            <h5 className="mt-2 mb-1">Battle</h5>
                            <p className="text-muted mb-0">Fight monsters and earn rewards!</p>
                        </div>
                    </Link>
                </div>
                <div className="col-6 col-md-4">
                    <Link to="/student/shop" className="card shadow-sm p-4 text-decoration-none text-dark hover-effect h-100">
                        <div className="d-flex flex-column align-items-center text-center">
                            <img src="/assets/items/Quin.png" alt="Shop" style={{ height: "80px", objectFit: "contain" }} />
                            <h5 className="mt-2 mb-1">Shop</h5>
                            <p className="text-muted mb-0">Spend your points on items!</p>
                        </div>
                    </Link>
                </div>
                <div className="col-6 col-md-4">
                    <Link to="/student/training" className="card shadow-sm p-4 text-decoration-none text-dark hover-effect h-100">
                        <div className="d-flex flex-column align-items-center text-center">
                            <div className="d-flex align-items-center justify-content-center" style={{ height: "80px" }}>
                                <i className="bi bi-grid-3x3-gap-fill icon-outlined" style={{ fontSize: "3.25rem", color: "var(--color-green)", "--icon-outline-width": "7px" }} aria-hidden="true" />
                            </div>
                            <h5 className="mt-2 mb-1">Training</h5>
                            <p className="text-muted mb-0">Practise math facts for XP and points!</p>
                        </div>
                    </Link>
                </div>
                <div className="col-6 col-md-4">
                    <Link to="/student/achievements" className="card shadow-sm p-4 text-decoration-none text-dark hover-effect h-100">
                        <div className="d-flex flex-column align-items-center text-center">
                            <div className="d-flex align-items-center justify-content-center" style={{ height: "80px" }}>
                                <i className="bi bi-trophy-fill icon-outlined" style={{ fontSize: "3.25rem", color: "var(--color-amber)", "--icon-outline-width": "7px" }} aria-hidden="true" />
                            </div>
                            <h5 className="mt-2 mb-1">Achievements</h5>
                            <p className="text-muted mb-0">See what you've unlocked!</p>
                        </div>
                    </Link>
                </div>
            </div>

            {loading && <p>Loading classrooms...</p>}

            {error && <div className="alert alert-danger">{error}</div>}

            {!loading && !error && (
                <div className="card shadow-sm p-4">
                    <div className="d-flex justify-content-between align-items-center mb-3">
                        <h4 className="mb-0">My Classrooms</h4>
                        <Link to="/student/classrooms/join" className="btn btn-primary btn-sm">
                            Join Classroom
                        </Link>
                    </div>

                    {classrooms.length === 0 ? (
                        <p className="mb-0">You have not joined any classrooms yet. Join one to start earning points!</p>
                    ) : (
                        <div className="list-group">
                            {classrooms.map((classroom) => (
                                <div
                                key={classroom._id}
                                className="list-group-item"
                                >
                                    <h5 className="mb-1">{classroom.name}</h5>

                                    {classroom.description && (
                                        <p className="mb-1 text-muted">{classroom.description}</p>
                                    )}

                                    {classroom.teacher && (
                                        <small className="text-muted">
                                        Teacher: {classroom.teacher.name}
                                        </small>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
            <div className="card shadow-sm p-4 mt-4">
                <h4 className="mb-3">Recent Activity</h4>
                {loadingTx ? (
                    <p>Loading activity...</p>
                ) : transactions.length === 0 ? (
                    <p className="mb-0">No recent activity yet. Complete actions or receive points to see updates here.</p>
                ) : (
                    <div className="activity-log">
                        {transactions.map((tx) => (
                            <div
                                key={tx._id}
                                className={`activity-row activity-${tx.amount > 0 ? "reward" : "cost"} align-items-start`}
                            >
                                <i
                                    className={`bi ${tx.amount > 0 ? "bi-arrow-up-circle-fill" : "bi-bag-fill"} me-2`}
                                    aria-hidden="true"
                                />

                                <div className="flex-grow-1">
                                    <div>
                                        <span className="activity-text fw-semibold">
                                            {tx.amount > 0 ? `+${tx.amount}` : tx.amount} points
                                        </span>
                                        <span className="ms-2">{tx.reason}</span>
                                    </div>

                                    <small className="activity-meta">
                                        {tx.classroom?.name || "Pet/Shop"} • {tx.teacher?.name || "System"} •{" "}
                                        {new Date(tx.createdAt).toLocaleString(undefined, {
                                            month: "short",
                                            day: "numeric",
                                            hour: "numeric",
                                            minute: "2-digit",
                                        })}
                                    </small>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
                </div>
        </div>
    );
}