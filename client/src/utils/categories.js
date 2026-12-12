// Shop item categories, labelled in one place.
//
// The raw values are what ShopItem.category stores; these are how they are
// written for a student. Pluralised, because they name groups of things rather
// than one thing -- "Toys", not "Toy".
//
// Keep the keys in step with the `category` enum in server/models/ShopItem.js.
const LABELS = {
    food: "Food",
    toy: "Toys",
    care: "Care",
    accessory: "Accessories",
    background: "Backgrounds",
    pet: "Pets",
    token: "Tokens",
};

const withAll = (keys) => [
    { key: "all", label: "All" },
    ...keys.map((key) => ({ key, label: LABELS[key] })),
];

// Battle tokens are sold, but one item type does not earn its own filter --
// they show under All in both lists.
export const SHOP_FILTERS = withAll([
    "food",
    "toy",
    "care",
    "accessory",
    "background",
    "pet",
]);

// Inventory has no Pets filter, and that is not an oversight: buying a pet
// creates a Pet document and returns before any InventoryItem is written
// (see the itemType === "pet" branch in server/routes/shopRoutes.js), so a pet
// can never appear in inventory. A filter for it would always read zero.
// No "Tokens" filter: one item type does not earn a filter of its own, and
// tokens still show under All. If battle items ever become a group, this is
// where a "Battle" filter would go.
export const INVENTORY_FILTERS = withAll([
    "food",
    "toy",
    "care",
    "accessory",
    "background",
]);

export { LABELS as CATEGORY_LABELS };
