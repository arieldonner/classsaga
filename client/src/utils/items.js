// Art for items the UI names directly, outside of an inventory tile.
//
// Anywhere an item is rendered FROM data -- the shop grid, an inventory tile,
// a battle drop -- the path comes from ShopItem.imageKey and nothing belongs
// here. These are the few places that talk about a specific item without
// having its document to hand: the battle screen's token count, and the
// training summary's tally of tokens earned.
//
// If the file is ever renamed, this is the one line to change.
export const BATTLE_TOKEN_IMAGE = "/assets/items/tokens/BattleToken.png";
