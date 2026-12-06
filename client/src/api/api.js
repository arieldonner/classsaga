import axios from "axios";
import { publishAchievements } from "../utils/achievementBus";

const api = axios.create({
    baseURL: "/",
});

// Attach JWT
api.interceptors.request.use((config) => {
    const token = localStorage.getItem("token");
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

// A token can stop working mid-session now that a credential change retires
// it, so an expired or retired token has to end the session rather than leave
// every page showing its own generic "failed to load" error.
api.interceptors.response.use(
    (response) => {
        // The server merges achievement unlocks into whatever the endpoint was
        // already returning, so catching them here means care actions, battles,
        // purchases and page loads all raise toasts without a single page
        // having to know about achievements.
        const unlocked = response.data?.achievementsUnlocked;

        if (Array.isArray(unlocked) && unlocked.length) {
            publishAchievements(unlocked, Boolean(response.data?.achievementsFirstRun));
        }

        return response;
    },
    (error) => {
        const status = error.response?.status;
        const path = window.location.pathname;

        // Login and signup report their own failures in the form. Redirecting
        // from them would also loop, since the redirect target is /login.
        const isAuthPage = path === "/login" || path === "/signup";

        if (status === 401 && !isAuthPage) {
            localStorage.removeItem("token");
            localStorage.removeItem("user");

            // Carried through so the login page can say why they are back.
            const reason = error.response?.data?.message;

            window.location.replace(
                `/login${reason ? `?reason=${encodeURIComponent(reason)}` : ""}`
            );
        }

        return Promise.reject(error);
    }
);

export default api;
