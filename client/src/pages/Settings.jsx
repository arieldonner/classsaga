import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/api";
import { useAuth } from "../context/AuthContext";
import Avatar from "../components/Avatar";
import { AVATAR_SPECIES } from "../utils/avatars";

export default function Settings() {
    const { user, updateUser, updateToken } = useAuth();

    const [ownedPets, setOwnedPets] = useState([]);
    const [avatar, setAvatar] = useState(null);
    const [savingAvatar, setSavingAvatar] = useState(false);

    const [profileName, setProfileName] = useState("");
    const [profileEmail, setProfileEmail] = useState("");
    const [profilePassword, setProfilePassword] = useState("");
    const [profileError, setProfileError] = useState("");
    const [profileSuccess, setProfileSuccess] = useState("");
    const [savingProfile, setSavingProfile] = useState(false);
    const [editingDetails, setEditingDetails] = useState(false);
    const [profileAccountType, setProfileAccountType] = useState("teacher");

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
                setProfileName(res.data.name || "");
                setProfileEmail(res.data.email || "");
                setProfileAccountType(res.data.accountType || "teacher");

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

    const emailChanged =
        profileEmail.trim().toLowerCase() !== (profile?.email || "").toLowerCase();

    const profileDirty =
        profileName.trim() !== (profile?.name || "") ||
        profileAccountType !== (profile?.accountType || "teacher") ||
        emailChanged;

    const startDetailsEdit = () => {
        setProfileName(profile?.name || "");
        setProfileEmail(profile?.email || "");
        setProfileAccountType(profile?.accountType || "teacher");
        setProfilePassword("");
        setProfileError("");
        setProfileSuccess("");
        setEditingDetails(true);
    };

    // Discards edits by resetting the fields from the loaded profile, so
    // reopening the form never shows a half-typed value from last time.
    const cancelDetailsEdit = () => {
        setProfileName(profile?.name || "");
        setProfileEmail(profile?.email || "");
        setProfileAccountType(profile?.accountType || "teacher");
        setProfilePassword("");
        setProfileError("");
        setEditingDetails(false);
    };

    const handleProfileSave = async () => {
        setSavingProfile(true);
        setProfileError("");
        setProfileSuccess("");

        try {
            const res = await api.patch("/api/auth/profile", {
                name: profileName,
                email: profileEmail,
                accountType: profileAccountType,
                // Only sent when it is needed, so a name-only edit is frictionless.
                ...(emailChanged ? { currentPassword: profilePassword } : {}),
            });

            setProfile((prev) => ({
                ...prev,
                name: res.data.name,
                email: res.data.email,
                accountType: res.data.accountType,
            }));
            setProfileName(res.data.name);
            setProfileEmail(res.data.email || "");
            setProfileAccountType(res.data.accountType || "teacher");
            setProfilePassword("");
            // Only sent when the email changed, which retires the old token.
            updateToken(res.data.token);
            setProfileSuccess(res.data.message || "Details updated.");
            setEditingDetails(false);
            // Keep the navbar's name in step.
            updateUser({ name: res.data.name });
        } catch (err) {
            setProfileError(err.response?.data?.message || "Failed to update your details.");
        } finally {
            setSavingProfile(false);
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

            // The old token was retired by the change; adopt the new one so
            // this browser stays signed in while other devices do not.
            updateToken(res.data.token);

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
                    {profile?.role === "teacher" ? (
                        editingDetails ? (
                            <>
                                <div className="col-sm-6">
                                    <label className="form-label text-muted small mb-1" htmlFor="profile-name">
                                        Name
                                    </label>
                                    <input
                                        id="profile-name"
                                        className="form-control"
                                        value={profileName}
                                        onChange={(e) => setProfileName(e.target.value)}
                                        maxLength={40}
                                        autoFocus
                                    />
                                </div>

                                <div className="col-sm-6">
                                    <label className="form-label text-muted small mb-1" htmlFor="profile-email">
                                        Email
                                    </label>
                                    <input
                                        id="profile-email"
                                        type="email"
                                        className="form-control"
                                        value={profileEmail}
                                        onChange={(e) => setProfileEmail(e.target.value)}
                                    />
                                </div>

                                <div className="col-12">
                                    <label className="form-label text-muted small mb-1" htmlFor="profile-account-type">
                                        I am a
                                    </label>
                                    <select
                                        id="profile-account-type"
                                        className="form-select"
                                        value={profileAccountType}
                                        onChange={(e) => setProfileAccountType(e.target.value)}
                                        aria-describedby="profile-account-type-help"
                                    >
                                        <option value="teacher">Teacher</option>
                                        <option value="tutor">Tutor</option>
                                        <option value="parent">Parent</option>
                                    </select>
                                    <div id="profile-account-type-help" className="form-text">
                                        Changes the wording around the app. It does not change
                                        what you can do.
                                    </div>
                                </div>

                                {/* Email is a login credential, so changing it asks
                                    for the password. Name alone does not. */}
                                {emailChanged && (
                                    <div className="col-12">
                                        <div className="alert alert-warning py-2 mb-2 small">
                                            You are changing the email you sign in with. Other
                                            devices will be signed out.
                                        </div>

                                        <label className="form-label text-muted small mb-1" htmlFor="profile-confirm">
                                            Current password
                                        </label>
                                        <input
                                            id="profile-confirm"
                                            type="password"
                                            className="form-control"
                                            autoComplete="current-password"
                                            value={profilePassword}
                                            onChange={(e) => setProfilePassword(e.target.value)}
                                        />
                                    </div>
                                )}

                                <div className="col-12">
                                    {profileError && (
                                        <div className="alert alert-danger py-2 mb-2">{profileError}</div>
                                    )}

                                    <div className="d-flex gap-2">
                                        <button
                                            type="button"
                                            className="btn btn-primary"
                                            onClick={handleProfileSave}
                                            disabled={!profileDirty || savingProfile || !profileName.trim()}
                                        >
                                            {savingProfile ? "Saving..." : "Save Details"}
                                        </button>

                                        <button
                                            type="button"
                                            className="btn btn-outline-secondary"
                                            onClick={cancelDetailsEdit}
                                            disabled={savingProfile}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="col-sm-6">
                                    <div className="text-muted small">Name</div>
                                    <div className="fw-semibold">{profile?.name}</div>
                                </div>

                                <div className="col-sm-6">
                                    <div className="text-muted small">Email</div>
                                    <div className="fw-semibold">{profile?.email}</div>
                                </div>

                                <div className="col-12">
                                    <div className="text-muted small">Account Type</div>
                                    <div className="fw-semibold text-capitalize">
                                        {profile?.accountType || "teacher"}
                                    </div>
                                </div>

                                <div className="col-12">
                                    {profileSuccess && (
                                        <div className="alert alert-success py-2 mb-2">{profileSuccess}</div>
                                    )}

                                    <button
                                        type="button"
                                        className="btn btn-outline-secondary btn-sm"
                                        onClick={startDetailsEdit}
                                    >
                                        <i className="bi bi-pencil me-1" aria-hidden="true" />
                                        Edit Details
                                    </button>
                                </div>
                            </>
                        )
                    ) : (
                        <>
                            <div className="col-sm-6">
                                <div className="text-muted small">Name</div>
                                <div className="fw-semibold">{profile?.name}</div>
                            </div>

                            <div className="col-sm-6">
                                <div className="text-muted small">Username</div>
                                <div className="fw-semibold">{profile?.username}</div>
                            </div>

                            <div className="col-12">
                                <p className="text-muted small mb-0">
                                    Your teacher can change your name or username for you.
                                </p>
                            </div>
                        </>
                    )}
                </div>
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
