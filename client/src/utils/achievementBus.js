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

// A second channel on the same bus: how many rewards are sitting unclaimed.
//
// The bell needs this from two directions. It goes UP when a tier unlocks,
// which the channel above already announces, so the navbar counts those itself
// rather than asking the server again. It goes DOWN when the student claims,
// which only the achievements page knows about -- hence this.
const pendingListeners = new Set();

export const publishPendingRewards = (count) => {
    if (typeof count !== "number" || count < 0) return;
    pendingListeners.forEach((fn) => fn(count));
};

export const subscribePendingRewards = (fn) => {
    pendingListeners.add(fn);
    return () => pendingListeners.delete(fn);
};
