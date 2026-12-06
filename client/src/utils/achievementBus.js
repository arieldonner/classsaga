// A tiny pub/sub so the axios response interceptor can hand unlocks to the
// toast component without either importing the other. Keeping this in its own
// module avoids a circular import between api.js and the React tree.
const listeners = new Set();

export const publishAchievements = (unlocked, firstRun = false) => {
    if (!Array.isArray(unlocked) || unlocked.length === 0) return;
    listeners.forEach((fn) => fn(unlocked, firstRun));
};

export const subscribeAchievements = (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
};
