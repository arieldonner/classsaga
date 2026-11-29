// Resolves YYYY-MM-DD filter values into instants, in the app's timezone.
//
// Must not use the Date constructor directly: new Date("2026-11-28") parses as
// UTC midnight, which is 4pm the previous day in Pacific, so a "to 11/28"
// filter would cut off before 11/28 even began. Same reasoning as
// getTodayDateKey, and this belongs on the classroom alongside it once
// schools span timezones.
const APP_TIMEZONE = process.env.APP_TIMEZONE || "America/Los_Angeles";

const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
});

// How far APP_TIMEZONE sits from UTC at a given instant, DST included.
const offsetAt = (utcMs) => {
    const p = {};
    for (const part of parts.formatToParts(new Date(utcMs))) p[part.type] = part.value;

    const base = Math.floor(utcMs / 1000) * 1000;
    const wall = Date.UTC(
        Number(p.year),
        Number(p.month) - 1,
        Number(p.day),
        Number(p.hour) % 24, // some engines render midnight as 24
        Number(p.minute),
        Number(p.second)
    );

    return wall - base;
};

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

// Returns null for anything that is not a date key, so a hand-edited query
// string is ignored rather than becoming an Invalid Date that Mongo rejects.
const resolve = (dateKey, endOfDay) => {
    if (!DATE_KEY.test(dateKey)) return null;

    const [y, m, d] = dateKey.split("-").map(Number);

    const wall = endOfDay
        ? Date.UTC(y, m - 1, d, 23, 59, 59, 999)
        : Date.UTC(y, m - 1, d, 0, 0, 0, 0);

    // Two passes: the first offset is read at the wrong instant on DST days.
    const guess = wall - offsetAt(wall);
    const resolved = new Date(wall - offsetAt(guess));

    return Number.isNaN(resolved.getTime()) ? null : resolved;
};

module.exports = {
    startOfDay: (dateKey) => resolve(dateKey, false),
    endOfDay: (dateKey) => resolve(dateKey, true),
};
