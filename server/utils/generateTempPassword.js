const crypto = require("crypto");

// Readable aloud and typeable by a young student, who is usually the one
// entering it. Something like "k7Qm2xPz" is more entropy a child cannot type,
// which just puts them back to being locked out.
//
// Short, unambiguous, kid-safe words. No words that read as another word when
// mistyped, and nothing a 3rd grader would snicker at or misspell.
const WORDS = [
    "Acorn", "Amber", "Anchor", "Apple", "Arrow", "Badger", "Bamboo", "Beacon",
    "Birch", "Bison", "Bramble", "Breeze", "Cactus", "Candle", "Canyon", "Cedar",
    "Cherry", "Cinder", "Clover", "Comet", "Copper", "Coral", "Cricket", "Daisy",
    "Dolphin", "Dragon", "Ember", "Falcon", "Fern", "Ginger", "Granite", "Harbor",
    "Hazel", "Heron", "Island", "Jasper", "Juniper", "Kettle", "Lantern", "Lemon",
    "Lotus", "Maple", "Marble", "Meadow", "Mango", "Nutmeg", "Olive", "Orchid",
    "Otter", "Pebble", "Pepper", "Pine", "Poppy", "Puffin", "Quartz", "Raven",
    "River", "Saffron", "Sage", "Sparrow", "Spruce", "Sunset", "Thistle", "Tiger",
    "Topaz", "Tulip", "Velvet", "Walnut", "Willow", "Zinnia",
];

// crypto, not Math.random: Math.random's internal state can be recovered from
// a handful of outputs, so one leaked temp password could predict the rest.
const generateTempPassword = () => {
    const word = WORDS[crypto.randomInt(WORDS.length)];
    const digits = String(crypto.randomInt(1000, 10000)); // always 4 digits

    return `${word}-${digits}`;
};

module.exports = generateTempPassword;
