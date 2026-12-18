import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import AchievementBadge from "./AchievementBadge";
import { subscribeAchievements } from "../utils/achievementBus";

const TOAST_MS = 5000;

// Toasts do not block input, so there is no need to ration them for time. The
// only real limit is vertical space: on a classroom Chromebook more than about
// four at once would cover the screen the student is trying to play on.
const MAX_VISIBLE = 4;

// A student who predates achievements unlocks everything their history already
// justifies the first time this runs. That is a backfill, not something they
// just did, so it gets one invitation to the new page instead of a screenful.
const FIRST_RUN_SUMMARY_FROM = 3;

let nextId = 0;

export default function AchievementToasts() {
    const [toasts, setToasts] = useState([]);
    const timers = useRef(new Map());

    const dismiss = useCallback((id) => {
        setToasts((prev) => prev.filter((t) => t.id !== id));

        const timer = timers.current.get(id);
        if (timer) {
            clearTimeout(timer);
            timers.current.delete(id);
        }
    }, []);

    useEffect(() => {
        const unsubscribe = subscribeAchievements((unlocked, firstRun) => {
            let incoming;

            if (firstRun && unlocked.length >= FIRST_RUN_SUMMARY_FROM) {
                incoming = [{ summary: true, count: unlocked.length }];
            } else if (unlocked.length > MAX_VISIBLE) {
                incoming = [
                    ...unlocked.slice(0, MAX_VISIBLE - 1),
                    { summary: true, count: unlocked.length - (MAX_VISIBLE - 1) },
                ];
            } else {
                incoming = unlocked;
            }

            const built = incoming.map((item) => ({ ...item, id: nextId++ }));

            setToasts((prev) => [...prev, ...built]);

            built.forEach((toast) => {
                timers.current.set(
                    toast.id,
                    setTimeout(() => dismiss(toast.id), TOAST_MS)
                );
            });
        });

        return unsubscribe;
    }, [dismiss]);

    // Clear any timers still pending when the tree unmounts (logout, reload).
    useEffect(() => {
        const pending = timers.current;
        return () => {
            pending.forEach(clearTimeout);
            pending.clear();
        };
    }, []);

    if (toasts.length === 0) return null;

    return (
        // One persistent container. When accessibility work comes round, this
        // is the element that becomes the live region -- one attribute rather
        // than a refactor.
        <div className="achievement-toasts">
            {toasts.map((toast) =>
                toast.summary ? (
                    <Link
                        key={toast.id}
                        to="/student/achievements"
                        className="achievement-toast achievement-toast-summary"
                        onClick={() => dismiss(toast.id)}
                    >
                        <AchievementBadge
                            icon="bi-trophy-fill"
                            color="var(--color-amber)"
                            size={58}
                            outlined
                        />
                        <div className="achievement-toast-body">
                            <div className="achievement-toast-title">
                                {toast.count} achievements unlocked!
                            </div>
                            <div className="achievement-toast-sub">
                                Tap to see them all
                            </div>
                        </div>
                    </Link>
                ) : (
                    // A link rather than a dismiss button: the reward is not
                    // paid until the student collects it, so the toast's job
                    // is to take them somewhere, not to be swatted away.
                    <Link
                        key={toast.id}
                        to="/student/achievements"
                        className="achievement-toast"
                        onClick={() => dismiss(toast.id)}
                    >
                        <AchievementBadge
                            icon={toast.icon}
                            color={toast.tierColor}
                            size={58}
                        />
                        <div className="achievement-toast-body">
                            <div className="achievement-toast-title">
                                {toast.name}
                            </div>
                            <div className="achievement-toast-sub">
                                {toast.tierName}
                                {toast.points > 0
                                    ? ` • tap to claim ${toast.points} points`
                                    : " • tap to claim"}
                            </div>
                        </div>
                    </Link>
                )
            )}
        </div>
    );
}
