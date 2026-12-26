# Economy Design: Real-World Rewards, Farming, and Trading

Status: design sketch. Nothing here is built.

Three related ideas, in the order they are worth building:

1. **Teacher-authored real-world rewards** — teachers add their own store items that pay out off-screen. Specified below in enough detail to implement.
2. **Farming** — seeds earned from training and battles, planted and harvested for food and rewards. Sketched.
3. **A student store** — students sell what they grow. Sketched, with a warning.

---

## Why this matters

Today a point buys pet food. The economy is closed: students earn points from a
teacher, spend them on a pet, and the pet exists to make them want more points.
That loop works, and the pilot shows it works, but everything inside it is
something ClassSaga has to draw, build, and maintain.

A teacher's real lever is not a cosmetic. It is lunch with the teacher, picking
the read-aloud, free seating on Friday, a homework pass, ten minutes of choice
time. Those cost the teacher nothing to stock, are worth more to a child than
any accessory, and are the reason a teacher pays for a classroom incentive
system in the first place. The pet is the engagement; the real-world reward is
the payoff.

There is also a practical argument. All fourteen achievement families have a
null `cosmeticKey` because the art does not exist yet. Teacher-authored rewards
route around the art bottleneck entirely: the teacher supplies the reward.

---

# Part 1: Teacher-authored real-world rewards

## Where the shop stands today

Four facts about the current implementation that shape the design.

**Nothing has ever written a `ShopItem`.** There is no `create`, `insertMany`,
`findOneAndUpdate`, or `new ShopItem` anywhere in `server/`. The catalog is
maintained by hand in Atlas. This feature would be the first write path to that
collection and the first admin UI of any kind in the product.

**`ShopItem` has no owner.** No `teacher` field, no `classroom` field.
`GET /api/shop/items` queries `{ isActive: true, unlockLevel: { $lte: level } }`
and returns everything that matches, so every student in the product sees every
active item. Teacher-authored items cannot exist without a scope field, or one
tutor's "extra ten minutes of Minecraft" appears in every classroom.

**Every field after `cost` is about pets.** `effectType`, `effectValue`,
`xpValue`, `strengthValue`, `speedValue`, `defenseValue`, `petSpecies`,
`equipSlots`, `offsetX`, `offsetY`, `accessoryWidth`, `animationType`. A
homework pass has none of these.

**Purchases complete themselves.** `POST /api/shop/buy` deducts points, writes a
`PointTransaction`, and upserts an `InventoryItem` in one request. There is no
pending state anywhere in the product, because until now nothing needed one.

## The model

Keep real-world rewards in `ShopItem` rather than giving them their own model.
`InventoryItem` already references `ShopItem`, and so do the equipment and
purchase paths; a second model means a second inventory story, a second
purchase route, and a second thing to render in every list. The pet fields
simply stay at their defaults, which is already true of several existing items.

The precedent is the battle token. Its schema comment says a token "is spent,
but not ON the pet -- it is consumed by the battle route, so it must not offer
the inventory's Use button." A real-world reward is the same shape: owned,
spendable, invisible to the pet.

Add to `ShopItem`:

```js
// Who authored this item, and who can see it.
//
// Null means the built-in catalog: pet food, cosmetics, pets, tokens -- the
// items that ship with the product and are visible to every student. A
// classroom id means a teacher wrote it, and only that classroom's roster
// sees it. The shop query returns the union of the two.
classroom: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Classroom",
    default: null,
},

// How many a teacher will honor, across the whole classroom. Null is
// unlimited -- correct for a homework pass, wrong for lunch with the teacher,
// which 25 children cannot all buy for the same Friday.
stock: {
    type: Number,
    default: null,
    min: 0,
},

// How many one student may hold at once. Stops a child spending four weeks of
// points on four homework passes and then coasting.
limitPerStudent: {
    type: Number,
    default: null,
    min: 1,
},
```

And extend the two enums:

- `category`: add `"privilege"`.
- `itemType`: add `"privilege"`.

`itemType: "privilege"` is the flag the inventory UI keys off to suppress the
Use button, exactly as it already does for `"token"`.

`key` stays null on teacher items. It is `unique` and `sparse`, and only items
that *code* looks up need one — no code looks up a homework pass.

## Fulfillment

This is the genuinely new part, and the reason the feature is bigger than it
looks. Pet food completes itself. "Lunch with the teacher" is a claim on the
teacher's time, on a day that is not today. The purchase needs a lifecycle.

A new `RewardRedemption` model:

```js
{
    student:   { ref: "User",      required: true },
    classroom: { ref: "Classroom", required: true },
    shopItem:  { ref: "ShopItem",  required: true },

    // Denormalized so the record still reads correctly after the teacher
    // renames or deletes the item. A redemption is a receipt; a receipt that
    // changes retroactively is not a receipt.
    itemName:  { type: String, required: true },
    cost:      { type: Number, required: true },

    status: {
        type: String,
        enum: ["requested", "honored", "declined"],
        default: "requested",
    },

    // Free text from the teacher: "Friday at lunch", "bring your book".
    note:       { type: String, default: "" },
    resolvedAt: { type: Date,   default: null },
}
```

Three states, not five. "Approved but not yet delivered" is a distinction a
third grader does not care about and a teacher will not maintain.

### Deduct on purchase, refund on decline

Points come out when the student buys. If the teacher declines, the points go
back and a compensating `PointTransaction` is written.

The alternative — hold the points and deduct on approval — reads as safer and
is worse. A child who has "spent" 200 points but does not know whether they
really spent them cannot decide whether to save for the next thing. Immediate
deduction also matches the conditional-spend pattern already used for battle
tokens, and `PointTransaction` is an append-only ledger, so a refund is a new
row rather than an edit.

Declines should be rare. A teacher who stocks an item has already agreed to
honor it; decline exists for "we are not doing free seating the week of state
testing," not as routine gatekeeping.

### Stock

Decrement on purchase, restore on decline. Use a conditional update as the
lock, the same way the battle token spend does:

```js
ShopItem.findOneAndUpdate(
    { _id: itemId, $or: [{ stock: null }, { stock: { $gt: 0 } }] },
    { $inc: { stock: -1 } },
    { new: true }
)
```

A second simultaneous purchase of the last one matches nothing and is told the
item is gone. `$inc` on a null `stock` would set it to -1, so the `$or` branch
needs to skip the `$inc` for unlimited items — either two code paths or store
unlimited as a large sentinel. Two code paths is clearer.

## Routes

Teacher-side, new:

- `POST   /api/shop/items` — create a privilege item scoped to a classroom
- `PATCH  /api/shop/items/:id` — edit name, description, cost, stock, limit
- `DELETE /api/shop/items/:id` — soft delete via `isActive: false`, never a real
  delete; outstanding redemptions reference it
- `GET    /api/redemptions` — the queue, filterable by status
- `POST   /api/redemptions/:id/honor`
- `POST   /api/redemptions/:id/decline`

Every one of these must verify the classroom belongs to `req.user._id`, not
merely that the caller is a teacher. The existing teacher routes check
`req.user.role !== "teacher"` and then check ownership; follow that.

### The create route must whitelist, not spread

A teacher-authored item is the first untrusted row in the `ShopItem`
collection. Every existing row was curated by hand in Atlas, and
`POST /api/shop/buy` trusts the catalog completely -- it reads `itemType`,
`petSpecies`, `cost`, and `unlockLevel` out of the document and acts on them
directly, because until now a human had vouched for all four.

So the create and edit routes must pick fields explicitly:

- Accept only `name`, `description`, `cost`, `stock`, `limitPerStudent`,
  `unlockLevel`, and the target `classroom`.
- Set `category` and `itemType` to `"privilege"` server-side. Do not read them
  from the body.
- Leave every pet field at its default. Never accept `petSpecies`, `xpValue`,
  `effectType`, `strengthValue`, `speedValue`, `defenseValue`, or `equipSlots`.
- Bound `cost` (non-negative, and a sane ceiling) and trim and length-cap
  `name` and `description`, which are rendered in the student shop.

Spreading `req.body` into `ShopItem.create` would let a teacher token author
`{ itemType: "pet", petSpecies: "babydragon", cost: 0 }` and mint pets through
the ordinary buy route. The enums are a schema guard, not an authorization
guard -- `"pet"` is a legal value, just not a legal value *here*.

### Only teacher items are editable, and `classroom` is why

A teacher must be able to edit and remove their own privileges and nothing
else. That guard needs no special-casing, because the scope field already is
it: built-in items carry `classroom: null`, so a route that requires *this
item's classroom belongs to `req.user._id`* can never match one. There is no
classroom to own, so no teacher token can pass the check.

Checking `itemType === "privilege"` as well is cheap and worth keeping, but it
is the redundant guard, not the real one. The same check covers edit and
delete.

Delete is always `isActive: false`. A hard delete leaves `InventoryItem` and
`RewardRedemption` rows pointing at nothing, and the inventory grid
dereferences the populated item without a null guard -- one removed row
crashes the pet page for every student still holding it.

## Pricing: a per-classroom scale, not per-item editing

Teachers will ask to change the price of the built-in items. The request is
legitimate and the obvious implementation is wrong.

**The real problem is that progression is a ratio.** The teacher sets the award
rate; the catalog sets the prices; what a student experiences is the quotient.
A tutor awarding 20 points a session reaches a 500-point pet in 25 sessions. A
classroom awarding 100 a day reaches it in a week. The product is currently
tuned for exactly one award rate, and every teacher whose rate differs gets a
shop that is either trivial or hopeless.

**Per-item editing is the wrong fix.** Mechanically, `ShopItem` rows are
global -- there is no per-classroom copy, so a teacher editing `cost` edits it
for every classroom in the product. Making it per-classroom means an override
collection, a join on every shop read, and an answer to which price applies to a
student enrolled in two classrooms. And by design, the *relative* prices are
the game balance: food cheap, cosmetics mid, pets expensive, tuned against the
level curve and battle difficulty. Per-item editing lets a teacher invert that
ordering, after which "the game is too easy" is a support conversation about
their own configuration.

**Build one multiplier per classroom instead.**

```js
// Scales the built-in catalog to this classroom's award rate. The teacher
// controls how many points a student earns; this controls what those points
// are worth, which is the other half of the same ratio.
//
// Teacher-authored privileges ignore it -- those costs were chosen
// deliberately for this classroom and are already in the right units.
economyScale: {
    type: Number,
    default: 1,
    min: 0.25,
    max: 4,
},
```

Apply it when reading the shop and **recompute it server-side in `/buy`**;
never trust a price sent by the client. Keep the relative ordering intact,
require no per-item work from the teacher, and surface it in
`ClassroomSettings` beside Details and Join Code.

Two cautions. Changing the scale mid-term changes what students are already
saving for, so the UI should say so -- a child who has banked 400 toward a
500-point pet should not find it now costs 1000. And a student in two
classrooms has two scales; take the lowest, which is the most generous and the
least likely to produce a complaint.

Student-side, changed:

- `GET /api/shop/items` — widen the filter to the union:
  ```js
  {
      isActive: true,
      unlockLevel: { $lte: studentLevel },
      $or: [{ classroom: null }, { classroom: { $in: joinedClassroomIds } }],
  }
  ```
  `joinedClassroomIds` comes from `Classroom.find({ students: req.user._id, isArchived: { $ne: true } })`, the same query `student-classrooms` already runs.

- `POST /api/shop/buy` — branch on `itemType === "privilege"`: check
  `limitPerStudent` against outstanding redemptions, take stock conditionally,
  deduct points, write the `PointTransaction`, create the `RewardRedemption`.
  No `InventoryItem` — a privilege is tracked by its redemption, not by
  quantity owned.

- `GET /api/redemptions/mine` — so the student can see "requested, waiting on
  your teacher."

## This is what makes a teacher bell worth building

Nothing in the product currently needs a teacher notification, because
everything teacher-side is teacher-initiated and the passive activity is
already on the classroom page. A redemption queue is the first thing that is
neither: a student acted, and a teacher must act in response, away from the
page they would have opened anyway.

`GET /api/notifications` already returns `{ items: [], unread: 0 }` for
teachers rather than 403, so the endpoint is ready. Adding teacher
notifications is a new branch inside `buildNotifications`, not a new route.

The read model matters and should match the student reward case, not the
teacher award case: **a pending redemption is a to-do, so it stays counted
until it is honored or declined, not until it is seen.** A teacher who glances
at the bell and closes it has not given anyone their homework pass.

## Open decisions

**Does the student pick a date?** No, not in v1. A date picker invites
"tomorrow" from twenty-five children. The teacher writes the when into `note`
when they honor it.

**Can a teacher award a privilege directly, without the student buying it?**
Probably yes eventually, and it is cheap — a redemption created already
`honored` with `cost: 0`. Not v1.

**The multi-classroom wrinkle.** `POST /api/classrooms/join` only blocks
rejoining the *same* classroom, and `student-classrooms` returns a list, so a
student can be enrolled in several. Points are a single balance on `User`.
A student earning points in two classes can therefore spend Ms. A's points on
Mr. B's reward. This is pre-existing and this feature is merely what makes it
visible. Irrelevant to the tutoring pilot — one student, one adult — but a real
question before a school sale, and the answer is probably per-classroom
balances, which is a much larger change. Do not solve it here; just know it is
there.

**Student-facing wording.** "Buy" is wrong for something a teacher must honor.
"Request" is accurate and sets the expectation that it is not instant.

## Phasing

**One branch for the whole loop**, because it does not split cleanly. The
tempting cut -- ship authoring and purchasing first, add the queue later --
does not work: a privilege is tracked by its redemption, not by an
`InventoryItem`, so a buy path that predates `RewardRedemption` either writes
inventory rows that later need converting or drops the purchase on the floor.
The model has to arrive with the buy path.

Within the branch, in order:

1. `classroom`, `stock`, `limitPerStudent` on `ShopItem`; the two enum values;
   the widened shop query. Nothing visible yet, nothing breaks.
2. The `RewardRedemption` model.
3. Teacher authoring routes and UI, with the whitelist rules above.
4. The student buy path for `itemType: "privilege"` -- stock, per-student
   limit, deduct, redemption.
5. The teacher queue: list, honor, decline, refund.
6. The student's own "waiting on your teacher" view.

Steps 1 through 5 are the minimum that behaves correctly. Step 6 can slip a
day; a pilot student will ask their tutor out loud.

**Separate branches afterward**, both genuinely independent:

- The teacher bell. Needs the queue to exist first, touches only
  `buildNotifications`.
- `economyScale`. Touches the shop read and `/buy` and nothing in the
  redemption path. Shippable whenever, including before any of this.

---

# Part 2: Farming

Seeds earned from training sets and battles, planted, grown, harvested for food
and rewards.

## What is good about it

It is a **second earn loop that is not points**. Right now there is exactly one
currency and the teacher is its only meaningful faucet (training and daily
login contribute, but modestly). Seeds would be earned purely by the student's
own effort, which gives a child something to do on a day when they have no
points and the teacher has not awarded any.

It also closes a loop that currently costs points. The pet has `hunger`,
`happiness`, and `cleanliness`, and food items restore them. Grown food feeds
the pet without spending anything — so a student who has saved all their points
for a real-world reward is not thereby neglecting their pet. Those two systems
currently compete for the same currency, and farming decouples them.

And the grant path already exists. `grantRewardItem(studentId, key)` in
`trainingService.js` takes a key and defaults to the cake — it is already
generic. Seeds are `ShopItem`s with `category: "seed"`, granted through that
same function and held as ordinary `InventoryItem`s. Harvests grant food items
the same way.

## The one rule that matters

**Growth must be measured in activity, not in calendar days.**

The standard farming mechanic is wall-clock: plant today, water tomorrow,
harvest Thursday. In this product that is actively harmful. Achievements
deliberately contain no consecutive-day families because some students do not
have a device every day, and a crop that needs three consecutive days of
watering punishes exactly that child — twice, since they also lose the crop
they already paid for.

Instead: a crop needs *three training sets*, or *two battles won*, or *five
facts made automatic*. The child who plays once a week gets the same harvest as
the child who plays daily; it just takes them more sessions. The progression
feels identical and the penalty disappears.

Corollary: **crops never die and never spoil.** A withered plant is a
punishment, and this product does not punish.

## Model sketch

```js
// A planting. One document per crop in the ground.
{
    student:   { ref: "User",     required: true },
    seedItem:  { ref: "ShopItem", required: true },

    // Progress toward harvest, in whatever unit the seed defines.
    progress:  { type: Number, default: 0 },
    required:  { type: Number, required: true },

    plot:      { type: Number, required: true },  // which slot, 0..n
    harvested: { type: Boolean, default: false },
}
```

Plot count is the natural progression gate — start with three, unlock more by
student level, which `getStudentLevel` already computes.

Advancing growth is one `updateMany` wherever the activity completes, which
keeps it out of the hot path of the activity itself:

```js
Planting.updateMany(
    { student: studentId, harvested: false },
    { $inc: { progress: 1 } }
)
```

All crops advance together. Do not make the student choose which plant to
water — that is a chore, not a game.

## Economy risk

Seeds arrive free and harvests have value, so farming is a faucet. If harvested
goods convert to points, the conversion rate is the entire design and a bad
rate turns training into a points printer that bypasses the teacher. The
safest v1 is that **harvests produce items only, never points** — food for the
pet, occasionally a cosmetic. Barter, not currency.

## Where it fits

Farming is a real feature, not a weekend. It needs art — seeds, three or four
growth stages per crop, harvested goods — and art is already the constraint on
the achievement cosmetics. Build it after the training loop has proven it holds
the pilot student's interest, and after real-world rewards, which cost far less
art per unit of motivation.

---

# Part 3: A student store

"Students sell what they grow" is two completely different features sharing a
name, and they are worth separating before deciding anything.

## Selling to the shop

A fixed sell-back price on harvested goods. The shop buys a pumpkin for 5
points, always, from everyone.

This is safe and straightforward. It is also just the points faucet from Part 2
wearing a hat, so everything in "Economy risk" applies: the sell price has to be
low enough that farming is not a better points-per-minute rate than whatever the
teacher is rewarding, or you have quietly made the teacher irrelevant to their
own incentive system. A low rate — selling is for clearing surplus, not for
earning — is the only version I would ship.

## Selling to other students

A real marketplace: students list goods, other students buy them.

This is not a feature, it is a different product, and I would not build it
without deciding deliberately that ClassSaga is a social app. Specifically:

- **It is a social surface in a children's app.** Even with no free text,
  a trading system between minors is a moderation and safety responsibility.
  Listing names, prices, and who-traded-with-whom all become things a school
  will ask about.
- **Third graders get talked out of things.** Any peer economy produces a child
  who traded their rare item for nothing because an older or more confident
  classmate asked them to. That is a support ticket with a parent attached, and
  it is the teacher's problem before it is yours.
- **It inverts the incentive.** The current design pays for academic effort. A
  market pays for trading well, which is a different skill and not the one the
  teacher bought the product to encourage.
- **Price discovery needs scale.** A classroom of twenty-five has nothing like
  the liquidity to make a market interesting; it will mostly be empty, which is
  its own kind of failure.

If peer trading ever happens, the shape that survives contact with a school is:
teacher-gated per classroom, off by default, fixed prices rather than
negotiation, no direct student-to-student messaging, and a teacher-visible log
of every trade. That is a lot of machinery before anyone has any fun.

**Recommendation:** fixed-price sell-back to the shop, if anything. Treat peer
trading as a deliberate product decision for much later, not as the natural
extension of farming that it looks like.

---

# How the three fit together

The unifying idea, and the reason to think of these as one system:

**Farming produces goods. Goods sell for points. Points buy the teacher's
real-world rewards.** A student who cannot earn teacher points today — because
it is Saturday, because they were absent, because the teacher is busy — still
has a path to the thing they actually want. The pet economy stops being a
closed circle and becomes the on-ramp to a reward that exists in the real
world.

That is a stronger product than any of the three alone, and it is worth keeping
in view even while building only the first one.

# Sequencing

1. **Real-world rewards.** Highest value per unit of work, no art required,
   directly serves the commercial pitch, and it is what makes a teacher bell
   meaningful.
2. **Farming.** A genuine second earn loop, but art-hungry. Build after the
   training loop has proven itself with a real student.
3. **Sell-back.** Trivial once farming exists; tune the rate carefully.
4. **Peer trading.** A product decision, not a feature. Probably never.
