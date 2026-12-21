import { useEffect, useId, useState } from "react";

// A disclosure section. Bootstrap's own collapse is not available here: the CSS
// is imported but the JS bundle is not, so data-bs-toggle does nothing. Same
// reason the modals on this page are hand-rolled.
//
// Children stay MOUNTED when collapsed and are hidden with d-none, rather than
// being unmounted. That costs one render of content nobody may look at, but it
// is what lets the header carry a live summary ("12 of 21 unlocked") while
// closed -- a collapsed section that shows nothing is just a hidden section.
export default function CollapsibleSection({
    title,
    summary,
    storageKey,
    defaultOpen = false,
    className = "",
    children,
}) {
    const contentId = useId();

    const [open, setOpen] = useState(() => {
        if (!storageKey) return defaultOpen;
        try {
            const stored = localStorage.getItem(storageKey);
            return stored === null ? defaultOpen : stored === "true";
        } catch {
            // Private browsing and blocked site data both throw here.
            return defaultOpen;
        }
    });

    useEffect(() => {
        if (!storageKey) return;
        try {
            localStorage.setItem(storageKey, String(open));
        } catch {
            // A preference that cannot be saved is not worth breaking a page.
        }
    }, [storageKey, open]);

    return (
        <div className={`card shadow-sm p-0 mt-4 overflow-hidden ${className}`.trim()}>
            <button
                type="button"
                className="collapsible-header"
                onClick={() => setOpen((prev) => !prev)}
                aria-expanded={open}
                aria-controls={contentId}
            >
                <i
                    className={`bi bi-chevron-right collapsible-chevron${open ? " is-open" : ""}`}
                    aria-hidden="true"
                />
                <span className="fw-semibold">{title}</span>
                {summary && <span className="text-muted small ms-auto">{summary}</span>}
            </button>

            <div id={contentId} className={open ? "p-4 pt-0" : "d-none"}>
                {children}
            </div>
        </div>
    );
}
