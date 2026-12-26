import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import api from "../api/api";
import {
    subscribeAchievements,
    subscribePendingRewards,
} from "../utils/achievementBus";

// The bell and its list, in the header beside the avatar.
//
// It is here rather than as a badge on the Achievements nav link because that
// link lives in .nav-links, which collapses behind the hamburger below md -- a
// count there is only visible once the student has already opened the menu to
// go where it was pointing. The header block sits outside the collapse.
//
// Its own component, with its own ref and its own outside-click handling: the
// navbar's existing handlers are scoped to the whole <nav>, so reusing them
// would leave this panel open when the student clicked elsewhere in the header.

// How often to re-read while the tab is open. A teacher awarding points in
// class is the moment this whole thing exists for, and nothing pushes that to
// the browser, so it has to be asked for. One request a minute against two
// indexed queries is cheap next to a child staring at a stale bell.
const POLL_MS = 60000;

// Short and plain. "3 days ago" is for adults; a child reading this wants to
// know whether it happened today.
const relativeTime = (value) => {
    if (!value) return "";

    const then = new Date(value).getTime();
    if (Number.isNaN(then)) return "";

    const minutes = Math.round((Date.now() - then) / 60000);

    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes}m ago`;

    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h ago`;

    const days = Math.round(hours / 24);
    if (days === 1) return "yesterday";
    if (days < 7) return `${days} days ago`;

    return new Date(value).toLocaleDateString();
};

export default function NotificationBell() {
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState([]);
    const [unread, setUnread] = useState(0);
    const [loading, setLoading] = useState(false);

    const rootRef = useRef(null);

    // Read inside the poll without making it a dependency, which would restart
    // the interval every time the panel is toggled.
    const openRef = useRef(false);
    openRef.current = open;

    const { pathname } = useLocation();

    const load = useCallback(async (markSeen = false) => {
        setLoading(true);

        try {
            // Opening the list is what marks a teacher's awards as seen, so the
            // same request both reads and acknowledges. Rewards are untouched
            // by it and keep counting until they are claimed.
            const res = markSeen
                ? await api.post("/api/notifications/seen")
                : await api.get("/api/notifications");

            setItems(res.data?.items ?? []);
            setUnread(res.data?.unread ?? 0);
        } catch {
            // A header that cannot count notifications still has to be a header.
        } finally {
            setLoading(false);
        }
    }, []);

    // Navbar lives outside <Routes>, so this component mounts once for the whole
    // session -- without re-reading on navigation it would show whatever was
    // true when the tab was opened and nothing after.
    useEffect(() => {
        load(false);
    }, [load, pathname]);

    // And for a student parked on one page: a poll while the tab is visible,
    // plus an immediate read when they switch back to it. Never while the panel
    // is open, since replacing the list under a cursor is its own bug.
    useEffect(() => {
        const tick = () => {
            if (document.visibilityState !== "visible") return;
            if (openRef.current) return;
            load(false);
        };

        const id = setInterval(tick, POLL_MS);
        document.addEventListener("visibilitychange", tick);

        return () => {
            clearInterval(id);
            document.removeEventListener("visibilitychange", tick);
        };
    }, [load]);

    // Up when something unlocks, from the same event that fires the toast: a
    // tier just earned is always a reward not yet claimed, so this needs no
    // second request. Down when the achievements page reports a claim.
    useEffect(() => {
        const stopUnlocks = subscribeAchievements((unlocked) =>
            setUnread((n) => n + unlocked.length)
        );

        const stopPending = subscribePendingRewards(() => {
            // A claim changes which items exist, not just how many, so this
            // refetches rather than adjusting the number in place.
            load(false);
        });

        return () => {
            stopUnlocks();
            stopPending();
        };
    }, [load]);

    // Escape, and a tap anywhere outside the bell. Same behavior as the nav
    // menu, scoped to this component.
    useEffect(() => {
        if (!open) return undefined;

        const onKeyDown = (e) => {
            if (e.key === "Escape") setOpen(false);
        };

        const onPointerDown = (e) => {
            if (!rootRef.current?.contains(e.target)) setOpen(false);
        };

        document.addEventListener("keydown", onKeyDown);
        document.addEventListener("pointerdown", onPointerDown);

        return () => {
            document.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("pointerdown", onPointerDown);
        };
    }, [open]);

    const toggle = () => {
        const next = !open;
        setOpen(next);
        if (next) load(true);
    };

    const label =
        unread > 0
            ? `Notifications, ${unread} new`
            : "Notifications, nothing new";

    return (
        <div className="nav-bell-wrap" ref={rootRef}>
            <button
                type="button"
                className="nav-bell"
                data-waiting={unread > 0 ? "true" : "false"}
                aria-expanded={open}
                aria-haspopup="true"
                aria-label={label}
                title={label}
                onClick={toggle}
            >
                <i className="bi bi-bell-fill" aria-hidden="true" />
                {unread > 0 && (
                    <span className="nav-bell-count" aria-hidden="true">
                        {unread > 9 ? "9+" : unread}
                    </span>
                )}
            </button>

            {open && (
                <div className="nav-bell-panel" role="dialog" aria-label="Notifications">
                    <div className="nav-bell-head">Notifications</div>

                    {loading && items.length === 0 ? (
                        <p className="nav-bell-empty">Loading...</p>
                    ) : items.length === 0 ? (
                        <p className="nav-bell-empty">
                            Nothing new. Achievement rewards and points from
                            your teacher will show up here.
                        </p>
                    ) : (
                        <ul className="nav-bell-list">
                            {items.map((item) => (
                                <li key={item.id}>
                                    <Link
                                        to={item.to}
                                        className="nav-bell-item"
                                        data-unread={item.unread ? "true" : "false"}
                                        onClick={() => setOpen(false)}
                                    >
                                        <span
                                            className="nav-bell-item-icon"
                                            style={{ color: item.color }}
                                            aria-hidden="true"
                                        >
                                            <i className={`bi ${item.icon}`} />
                                        </span>

                                        <span className="nav-bell-item-body">
                                            <span className="nav-bell-item-title">
                                                {item.title}
                                            </span>
                                            {item.detail && (
                                                <span className="nav-bell-item-detail">
                                                    {item.detail}
                                                </span>
                                            )}
                                        </span>

                                        <span className="nav-bell-item-time">
                                            {relativeTime(item.at)}
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </div>
    );
}
