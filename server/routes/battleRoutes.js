const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const BattleState = require("../models/BattleState");
const Pet = require("../models/Pet");
const { getMonster } = require("../config/monsters");
const InventoryItem = require("../models/InventoryItem");
const ShopItem = require("../models/ShopItem");
const applyLevelUps = require("../utils/applyLevelUps");
const logActivity = require("../utils/logActivity");

// Chance a winning battle drops a cosmetic rather than a consumable. One rate
// for every battle: a token fight is a continuation of the daily one, not a
// different kind of thing, and a second rate would be a rule to remember for
// no gain.
const COSMETIC_DROP_CHANCE = 0.1;

// Earned in Training (and sold in the shop); spent here for an extra fight.
const BATTLE_TOKEN_KEY = "battleToken";

const PET_BATTLE_HP = 50;

const calculatePetDamage = (pet, monster) => {
    const base = Math.round(pet.strength * 2 * (10 / (10 + monster.defense)));
    const lucky = Math.random() < pet.speed / 100;
    return Math.max(1, lucky ? base * 2 : base);
};

const calculateMonsterDamage = (monster, pet) => {
    return Math.max(1, Math.round(monster.attack * 2 * (10 / (10 + pet.defense))));
};

router.get("/status", protect, async (req, res) => {
    try {
        if (req.user.role !== "student") {
            return res.status(403).json({ message: "Only students can battle." });
        }

        let battleState = await BattleState.findOne({ student: req.user._id });

        if (!battleState) {
            battleState = await BattleState.create({ student: req.user._id });
        }

        const monster = getMonster(battleState.monsterIndex);

        if (battleState.currentMonsterHP === null) {
            battleState.currentMonsterHP = monster.maxHP;
            await battleState.save();
        }

        // Reset daily battle if it's a new day
        const today = new Date().toDateString();
        const lastBattle = battleState.lastBattleDate
            ? new Date(battleState.lastBattleDate).toDateString()
            : null;

        if (lastBattle !== today) {
            battleState.dailyBattleUsed = false;
            await battleState.save();
        }

        const tokenItem = await ShopItem.findOne({ key: BATTLE_TOKEN_KEY });
        const tokensHeld = tokenItem
            ? (await InventoryItem.findOne({ student: req.user._id, shopItem: tokenItem._id }))?.quantity ?? 0
            : 0;

        res.json({
            monster: { ...monster, currentHP: battleState.currentMonsterHP },
            dailyBattleUsed: battleState.dailyBattleUsed,
            // So the screen can offer a token fight instead of just saying
            // the daily battle is spent.
            tokensHeld,
            canBattle: !battleState.dailyBattleUsed || tokensHeld > 0,
            petBattleHP: PET_BATTLE_HP,
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to load battle status." });
    }
});

router.post("/attack", protect, async (req, res) => {
    try {
        if (req.user.role !== "student") {
            return res.status(403).json({ message: "Only students can battle." });
        }

        let battleState = await BattleState.findOne({ student: req.user._id });
        if (!battleState) {
            battleState = await BattleState.create({ student: req.user._id });
        }

        // Reset daily battle if it's a new day
        const today = new Date().toDateString();
        const lastBattle = battleState.lastBattleDate
            ? new Date(battleState.lastBattleDate).toDateString()
            : null;

        if (lastBattle !== today) {
            battleState.dailyBattleUsed = false;
        }

        // A battle token buys a fight on a day the free one is spent. Earned
        // in training, one per math fact made automatic -- so extra battles
        // are normally paid for with practice rather than with points.
        let usedToken = false;

        if (battleState.dailyBattleUsed) {
            const tokenItem = await ShopItem.findOne({ key: BATTLE_TOKEN_KEY });

            const token = tokenItem
                ? await InventoryItem.findOneAndUpdate(
                      { student: req.user._id, shopItem: tokenItem._id, quantity: { $gt: 0 } },
                      { $inc: { quantity: -1 } },
                      { new: true }
                  )
                : null;

            // The decrement IS the claim: filtering on quantity > 0 inside the
            // same update means two requests cannot spend the same token.
            if (!token) {
                return res.status(400).json({
                    message: "You have already battled today, and you have no battle tokens left.",
                });
            }

            usedToken = true;
        }

        const pet = await Pet.findOne({ student: req.user._id, isActive: true });
        if (!pet) {
            return res.status(404).json({ message: "No active pet found." });
        }

        const monster = getMonster(battleState.monsterIndex);

        if (battleState.currentMonsterHP === null) {
            battleState.currentMonsterHP = monster.maxHP;
        }

        let petHP = PET_BATTLE_HP;
        let monsterHP = battleState.currentMonsterHP;
        const rounds = [];
        let round = 1;
        let reward = null;

        while (petHP > 0 && monsterHP > 0) {
            const lines = [];

            // Pet attacks
            const petDamage = calculatePetDamage(pet, monster);
            const lucky = petDamage > Math.max(1, pet.strength - monster.defense) * 2;
            monsterHP = Math.max(0, monsterHP - petDamage);
            lines.push(
                lucky
                    ? `Round ${round}: ${pet.name} landed a lucky hit for ${petDamage} damage!`
                    : `Round ${round}: ${pet.name} dealt ${petDamage} damage.`
            );

            if (monsterHP <= 0) {
                rounds.push({ petHP, monsterHP, lines });
                break;
            }

            // Monster attacks
            const monsterDamage = calculateMonsterDamage(monster, pet);
            petHP = Math.max(0, petHP - monsterDamage);
            lines.push(`Round ${round}: ${monster.name} struck back for ${monsterDamage} damage.`);

            rounds.push({ petHP, monsterHP, lines });
            round++;
        }

        const petWon = monsterHP <= 0;

        battleState.currentMonsterHP = petWon ? null : monsterHP;
        battleState.dailyBattleUsed = true;
        battleState.lastBattleDate = new Date();
        if (petWon) battleState.monsterIndex += 1;

        await battleState.save();

        if (petWon) {
            // XP reward
            pet.experience += 20;
            const prevStats = { strength: pet.strength, speed: pet.speed, defense: pet.defense };
            const leveledUp = applyLevelUps(pet);

            logActivity(pet, `${pet.name} defeated ${monster.name}! +20 XP`, "reward");

            if (leveledUp) {
                logActivity(pet, `Level Up! ${pet.name} reached Level ${pet.level}`, "reward");
                logActivity(
                    pet,
                    `Battle stats increased • STR +${pet.strength - prevStats.strength} • SPD +${pet.speed - prevStats.speed} • DEF +${pet.defense - prevStats.defense}`,
                    "reward"
                );
            }

            await pet.save();

            // Item drop - 70% consumable, 30% cosmetic
            const itemType = Math.random() > COSMETIC_DROP_CHANCE ? "consumable" : "cosmetic";

            let droppableItems;
            if (itemType === "cosmetic") {
                const owned = await InventoryItem.find({ student: req.user._id }).select("shopItem");
                const ownedIds = owned.map(i => i.shopItem.toString());
                droppableItems = await ShopItem.find({ itemType: "cosmetic", isActive: true, _id: { $nin: ownedIds } });
                // Fall back to consumable if student owns all cosmetics
                if (droppableItems.length === 0) {
                    droppableItems = await ShopItem.find({ itemType: "consumable", isActive: true });
                }
            } else {
                droppableItems = await ShopItem.find({ itemType: "consumable", isActive: true });
            }

            const droppedItem = droppableItems.length
                ? droppableItems[Math.floor(Math.random() * droppableItems.length)]
                : null;

            if (droppedItem) {
                await InventoryItem.findOneAndUpdate(
                    { student: req.user._id, shopItem: droppedItem._id },
                    { $inc: { quantity: 1 } },
                    { upsert: true, returnDocument: "after" }
                );
            }

            reward = {
                xp: 20,
                leveledUp,
                itemName: droppedItem.name,
                itemImage: droppedItem.imageKey,
            };

        }

        res.json({
            petWon,
            rounds,
            reward,
            finalMonsterHP: petWon ? 0 : monsterHP,
            finalPetHP: petWon ? petHP : 0,
            petBattleHP: PET_BATTLE_HP,
        });
    } catch (err) {
        res.status(500).json({ message: "Failed to process battle." });
    }
});

module.exports = router;
