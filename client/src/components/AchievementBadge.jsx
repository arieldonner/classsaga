// One achievement badge: a Bootstrap icon in a ring whose colour carries the
// tier. Unearned badges are the SAME art desaturated rather than a padlock or a
// question mark, so a student can see exactly what they are working toward.
export default function AchievementBadge({
    icon,
    color,
    earned = true,
    size = 48,
    title,
    outlined = false,
}) {
    return (
        <div
            className="achievement-badge"
            data-earned={earned ? "true" : "false"}
            style={{
                width: size,
                height: size,
                borderColor: color,
                color,
                fontSize: size * 0.45,
            }}
            title={title}
        >
            <i
                className={`bi ${icon}${outlined ? " icon-outlined" : ""}`}
                // Scaled to the glyph: a fixed width that suits a large tile
                // icon swamps a small one.
                style={outlined ? { "--icon-outline-width": `${Math.max(1, Math.round(size / 14))}px` } : undefined}
                aria-hidden="true"
            />
        </div>
    );
}
