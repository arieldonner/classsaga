import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/api";
import { useAuth } from "../context/AuthContext";
import Avatar from "../components/Avatar";
import { AVATAR_SPECIES } from "../utils/avatars";

export default function Settings() {
    const { user, updateUser } = useAuth();

    const [ownedPets, setOwnedPets] = useState([]);
    const [avatar, setAvatar] = useState(null);
    const [savingAvatar, setSavingAvatar] = useState(false);

    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);

    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPasswords, setShowPasswords] = useState(false);

    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    useEffect(() => {
        const fetchProfile = async () => {
            try {
                const res = await api.get("/api/auth/me");
                setProfile(res.data);
                setAvatar(res.data.avatar);

                // Only students have pets to choose from.
                if (res.data.role === "student") {
                    const pets = await api.get("/api/pets/my-pets");
                    setOwnedPets(pets.data || []);
                }
            } catch (err) {
                setError(err.response?.data?.message || "Failed to load your profile.");
            } finally {
                setLoading(false);
            }
        };

        fetchProfile();
    }, []);

    const chooseAvatar = async (species) => {
        // Clicking the current icon clears it, back to initials.
        const next = species === avatar ? null : species;

        setSavingAvatar(true);
        setError("");

        try {
            const res = await api.patch("/api/auth/avatar", { avatar: next });

            setAvatar(res.data.avatar);
            // Keep the navbar in step without a reload.
            updateUser({ avatar: res.data.avatar });
        } catch (err) {
            setError(err.response?.data?.message || "Failed to update profile icon.");
        } finally {
            setSavingAvatar(false);
        }
    };

    // Students choose from pets they own, deduplicated since they can own two
    // of the same kind. Teachers collect nothing, so they get the full set.
    const avatarChoices =
        profile?.role === "teacher"
            ? AVATAR_SPECIES
            : [...new Set(ownedPets.map((p) => p.species))];

    const minLength = profile?.passwordMinLength ?? 8;
    const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;

    const canSubmit =
        currentPassword.length > 0 &&
        newPassword.length >= minLength &&
        newPassword === confirmPassword &&
        !saving;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSuccess("");
        setSaving(true);

        try {
            const res = await api.patch("/api/auth/password", {
                currentPassword,
                newPassword,
            });

            setSuccess(res.data.message || "Password updated.");
            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");
        } catch (err) {
            setError(err.response?.data?.message || "Failed to update password.");
        } finally {
            setSaving(false);
        }
    };

    const homeLink = user?.role === "teacher" ? "/teacher" : "/student";

    if (loading) return <div className="container py-4"><p>Loading settings...</p></div>;

    return (
        <div className="container py-4" style={{ maxWidth: "720px" }}>
            <div className="d-flex justify-content-between align-items-center mb-4">
                <h2 className="mb-0">Settings</h2>

                <Link to={homeLink} className="btn btn-outline-secondary">
                    Back to Dashboard
                </Link>
            </div>

            <div className="card shadow-sm p-4 mb-4">
                <h5 className="mb-3">Account</h5>

                <div className="d-flex align-items-center gap-3 mb-4">
                    <Avatar species={avatar} name={profile?.name} size={64} />

                    <div>
                        <div className="fw-semibold">Profile Icon</div>
                        <div className="text-muted small">
                            {profile?.role === "student"
                                ? "Pick any pet you own. Collect more to unlock more."
                                : "Pick a pet to show next to your name."}
                        </div>
                    </div>
                </div>

                <div className="mb-4">
                        {avatarChoices.length === 0 ? (
                            <p className="text-muted small mb-0">
                                You do not have any pets yet.
                            </p>
                        ) : (
                            <div className="d-flex flex-wrap gap-2">
                                {avatarChoices.map((species) => (
                                    <button
                                        key={species}
                                        type="button"
                                        className="btn p-1"
                                        onClick={() => chooseAvatar(species)}
                                        disabled={savingAvatar}
                                        aria-pressed={avatar === species}
                                        title={avatar === species ? "Click to remove" : `Use ${species}`}
                                        style={{
                                            borderRadius: "50%",
                                            // The selected pet gets a ring rather than
                                            // a tick, which would cover the art.
                                            outline:
                                                avatar === species
                                                    ? "3px solid var(--color-green)"
                                                    : "3px solid transparent",
                                        }}
                                    >
                                        <Avatar species={species} size={56} />
                                    </button>
                                ))}
                            </div>
                        )}
                </div>

                <div className="row g-3">
                    <div className="col-sm-6">
                        <div className="text-muted small">Name</div>
                        <div className="fw-semibold">{profile?.name}</div>
                    </div>

                    <div className="col-sm-6">
                        <div className="text-muted small">
                            {profile?.role === "teacher" ? "Email" : "Username"}
                        </div>
                        <div className="fw-semibold">
                            {profile?.email || profile?.username}
                        </div>
                    </div>
                </div>

                <p className="text-muted small mb-0 mt-3">
                    {profile?.role === "teacher"
                        ? "Ask support if you need your name or email changed."
                        : "Your teacher can change your name or username for you."}
                </p>
            </div>

            <div className="card shadow-sm p-4">
                <h5 className="mb-3">Change Password</h5>

                {error && <div className="alert alert-danger">{error}</div>}
                {success && <div className="alert alert-success">{success}</div>}

                <form onSubmit={handleSubmit}>
                    <div className="mb-3">
                        <label className="form-label" htmlFor="current-password">
                            Current password
                        </label>
                        <input
                            id="current-password"
                            type={showPasswords ? "text" : "password"}
                            className="form-control"
                            autoComplete="current-password"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                        />
                    </div>

                    <div className="mb-3">
                        <label className="form-label" htmlFor="new-password">
                            New password
                        </label>
                        <input
                            id="new-password"
                            type={showPasswords ? "text" : "password"}
                            className="form-control"
                            autoComplete="new-password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            aria-describedby="new-password-help"
                        />
                        <div id="new-password-help" className="form-text">
                            At least {minLength} characters.
                        </div>
                    </div>

                    <div className="mb-3">
                        <label className="form-label" htmlFor="confirm-password">
                            Type it again
                        </label>
                        <input
                            id="confirm-password"
                            type={showPasswords ? "text" : "password"}
                            className={`form-control ${mismatch ? "is-invalid" : ""}`}
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                        />
                        {mismatch && (
                            <div className="invalid-feedback">
                                These two do not match yet.
                            </div>
                        )}
                    </div>

                    {/* Typing a password blind is a real barrier for a young
                        student, and this page is already behind a login. */}
                    <div className="form-check mb-3">
                        <input
                            id="show-passwords"
                            type="checkbox"
                            className="form-check-input"
                            checked={showPasswords}
                            onChange={(e) => setShowPasswords(e.target.checked)}
                        />
                        <label className="form-check-label" htmlFor="show-passwords">
                            Show passwords
                        </label>
                    </div>

                    <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
                        {saving ? "Saving..." : "Update Password"}
                    </button>
                </form>
            </div>
        </div>
    );
}
