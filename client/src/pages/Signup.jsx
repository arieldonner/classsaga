import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../api/api";
import { useAuth } from "../context/AuthContext";

export default function Signup() {
    const [role, setRole] = useState("student");
    const [accountKind, setAccountKind] = useState("student");
    const [accountType, setAccountType] = useState("teacher");
    const [name, setName] = useState("");
    const [identifier, setIdentifier] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const { login } = useAuth();

    const navigate = useNavigate();

    const handleSignUp = async (e) => {
        e.preventDefault();
        setError("");

        try {
            const payload = 
                role === "teacher"
                    ? { role, name, email: identifier, password, accountType }
                    : { role, name, username: identifier, password};

            const res = await api.post("/api/auth/register", payload);

            login(res.data.user, res.data.token);

            if (res.data.user.role === "teacher") {
                navigate("/teacher");
            } else {
                navigate("/student");
            } 
        } catch (err) {
            setError(err.response?.data?.message || "Signup failed.");
        }
    };

    return (
        <div className="vh-100 d-flex justify-content-center align-items-center">
        <div className="card shadow p-4" style={{ width: 420 }}>
            <div className="text-center mb-4">
                <h2 style={{ color: "var(--color-text)", fontFamily: "'Philosopher', serif", letterSpacing: "1px" }}>
                    ClassSaga
                </h2>
                <p className="text-muted mb-0">Create your account</p>
            </div>


            {/* One question, not two: internally the last three are all
                role "teacher" (identical permissions) with accountType
                recording which, so no authorization check has to change. */}
            <div className="mb-3">
            <label className="form-label fw-bold">I am a:</label>

            {/* A 2x2 grid rather than a dropdown: a parent or tutor has to be
                able to SEE that this product is for them without opening a
                menu first. Four stacked radios is just too tall here. */}
            <div className="row g-2">
            {[
                { value: "student", label: "Student", role: "student", accountType: "teacher" },
                { value: "teacher", label: "Teacher", role: "teacher", accountType: "teacher" },
                { value: "tutor", label: "Tutor", role: "teacher", accountType: "tutor" },
                { value: "parent", label: "Parent", role: "teacher", accountType: "parent" },
            ].map((option) => (
                <div className="col-6" key={option.value}>
                    <div className="form-check">
                        <label className="form-check-label">
                            <input
                            className="form-check-input"
                            type="radio"
                            name="accountKind"
                            value={option.value}
                            checked={accountKind === option.value}
                            onChange={() => {
                                setAccountKind(option.value);
                                setRole(option.role);
                                setAccountType(option.accountType);
                                // The field below changes meaning between a
                                // username and an email, so a half-typed
                                // value would carry into the wrong one.
                                setIdentifier("");
                            }}
                            />
                            {option.label}
                        </label>
                    </div>
                </div>
            ))}
            </div>
            </div>

            <form onSubmit={handleSignUp}>
            <div className="mb-3">
                <input
                className="form-control"
                placeholder={role === "teacher" ? "Full Name" : "First Name and Last Initial"}
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-describedby="signup-name-help"
                required
                />

                {/* Students are asked for an initial rather than a surname:
                    it is enough for a teacher to tell two Avas apart, and it
                    keeps a child's full legal name out of the record. */}
                {role === "student" && (
                    <div id="signup-name-help" className="form-text">
                        For example, Ava S. Your teacher will see this name.
                    </div>
                )}
            </div>

            <div className="mb-3">
                <input
                className="form-control"
                placeholder={role === "teacher" ? "Email" : "Username"}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                aria-describedby="signup-identifier-help"
                required
                />

                {role === "student" && (
                    <div id="signup-identifier-help" className="form-text">
                        This is how you sign in. Letters, numbers, and . _ or - only.
                    </div>
                )}
            </div>

            <div className="mb-3">
                <input
                className="form-control"
                type="password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                />
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <button className="btn btn-primary w-100" type="submit">
                Sign Up
            </button>
            </form>

            <p className="text-center mt-3 mb-0">
            Already have an account? <Link to="/login">Log in</Link>
            </p>
        </div>
        </div>
    )
}