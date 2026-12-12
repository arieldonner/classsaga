const mongoose = require("mongoose");

const shopItemSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
        },
        // Stable identifier for items that CODE has to find -- the cake handed
        // out for a completed training set, exclusive achievement cosmetics.
        // Looking those up by `name` means renaming an item in the shop
        // silently breaks the reward that grants it. Sparse: only items the
        // code reaches for need one.
        key: {
            type: String,
            default: null,
            trim: true,
            unique: true,
            sparse: true,
        },
        description: {
            type: String,
            default: "",
            trim: true,
        },
        category: {
            type: String,
            // A "token" buys an extra fight on a day the free battle is
            // spent. Earned in Training, and also sold.
            enum: ["food", "toy", "care", "background", "accessory", "pet", "token"],
            required: true,
        },
        itemType: {
            type: String,
            // A token is spent, but not ON the pet -- it is consumed by the
            // battle route, so it must not offer the inventory's Use button.
            enum: ["consumable", "cosmetic", "pet", "token"],
            required: true,
        },
        cost: {
            type: Number,
            required: true,
            min: 0,
        },
        effectType: {
            type: String,
            enum: ["hunger", "happiness", "cleanliness", "none"],
            default: "none",
        },
        effectValue: {
            type: Number,
            default: 0,
        },
        xpValue: {
            type: Number,
            default: 0,
        },
        strengthValue: {
            type: Number,
            default: 0,
        },
        speedValue: {
            type: Number,
            default: 0,
        },
        defenseValue: {
            type: Number,
            default: 0,
        },
        petSpecies: {
            type: String,
            enum: ["wolfy", "pengu", "snazake", "slimepet", "prickling", "dustbunny", "babydragon", "none"],
            default: "none",
        },
        unlockLevel: {
            type: Number,
            default: 1,
            min: 1,
        },
        isActive: {
            type: Boolean,
            default: true,
        },
        imageKey: {
            type: String,
            default: "",
        },
        animationType: {
            type: String,
            default: "none",
        },
        equipSlots: {
            type: [String],
            default: [],
        },
        offsetX: { 
            type: String, default: "0%"  
        },
        offsetY: { 
            type: String, default: "0%"  
        },
        accessoryWidth: { 
            type: String, default: "50px" 
        },
    },
    { timestamps: true }
);

module.exports = mongoose.model("ShopItem", shopItemSchema);