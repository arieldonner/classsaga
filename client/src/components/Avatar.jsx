import { avatarImageStyle, initialsFor } from "../utils/avatars";

// Round profile icon: a pet the student owns, or their initials.
export default function Avatar({ species, name, size = 36, className = "" }) {
    const style = {
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        position: "relative",
        flexShrink: 0,
        backgroundColor: "var(--color-panel)",
        border: "2px solid var(--color-border)",
    };

    if (!species) {
        return (
            <div
                className={`d-flex align-items-center justify-content-center ${className}`}
                style={{ ...style, color: "var(--color-text)" }}
                aria-hidden="true"
            >
                <span style={{ fontSize: size * 0.4, fontWeight: 600, lineHeight: 1 }}>
                    {initialsFor(name)}
                </span>
            </div>
        );
    }

    return (
        <div className={className} style={style} aria-hidden="true">
            <img
                src={`/assets/pets/${species}.png`}
                alt=""
                style={avatarImageStyle(species)}
            />
        </div>
    );
}
