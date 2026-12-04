// Framing for pet sprites inside a round avatar.
//
// The sprites are full-body with uneven transparent padding, so letterboxing
// one into a 32px circle leaves a tiny, unrecognisable pet. Instead the image
// is zoomed and shifted so the pet's head lands in the circle.
//
// `focus` is the point on the sprite that should sit at the middle of the
// circle, as a percentage of the sprite box. Seeded from each pet's tuned
// `headTop` anchor nudged downward onto the face. `zoom` is a multiple of the
// circle's width.
//
// Tune these per pet the same way accessory overrides are tuned -- the art is
// not cropped, only framed.
//
// The zooms differ because the canvases do: pengu's art is 291x334 inside a
// 750x750 file while snazake's is 405x465 inside 500x500, so the same zoom
// renders them at wildly different sizes. Each value below was measured from
// the sprite's alpha bounding box, sized so the pet's longest side fills
// about 82% of the circle.
const AVATAR_FRAMING = {
    wolfy:      { focus: { x: 50.0, y: 48.3 }, zoom: 1.19 },
    pengu:      { focus: { x: 49.5, y: 53.2 }, zoom: 1.84 },
    snazake:    { focus: { x: 50.1, y: 49.7 }, zoom: 0.88 },
    slimepet:   { focus: { x: 50.0, y: 45.8 }, zoom: 1.02 },
    prickling:  { focus: { x: 51.5, y: 54.2 }, zoom: 1.02 },
    dustbunny:  { focus: { x: 50.0, y: 50.1 }, zoom: 1.02 },
    babydragon: { focus: { x: 50.9, y: 53.1 }, zoom: 1.03 },
};

// One knob to zoom every pet together: below 1 pulls them all back, above 1
// pushes them all in. Use this before touching individual pets.
const AVATAR_SCALE = 1;

const FALLBACK = { focus: { x: 50, y: 50 }, zoom: 1.0 };

// Returns inline styles placing `focus` at the centre of the circle.
export const avatarImageStyle = (species) => {
    const framing = AVATAR_FRAMING[species] || FALLBACK;
    const { focus } = framing;
    const zoom = framing.zoom * AVATAR_SCALE;
    const size = zoom * 100;

    return {
        position: "absolute",
        width: `${size}%`,
        height: "auto",
        // Offset so the focal point lands at 50%/50% of the circle.
        left: `${50 - focus.x * zoom}%`,
        top: `${50 - focus.y * zoom}%`,
        pointerEvents: "none",
    };
};

// Up to two letters, so a long name does not overflow a small circle.
export const initialsFor = (name = "") =>
    name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0] || "")
        .join("")
        .toUpperCase() || "?";

export const AVATAR_SPECIES = Object.keys(AVATAR_FRAMING);
