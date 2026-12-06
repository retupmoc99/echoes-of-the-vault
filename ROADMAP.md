# Echoes of the Vault — Roadmap

Written 2026-12-05, from the genre review (what other roguelite deckbuilders and idle games do well and badly). DESIGN.md records what is built; this file records what comes next and why. Nothing here is agreed until its plan is approved. 0.24 to 0.26 have full plans below (written 2026-12-05); 0.27 is still an outline.

**Effort:** Small is one working session, Medium is a few, Large is a release of its own.

## Order at a glance

| Release | What | Effort | Payoff | Status |
|---|---|---|---|---|
| 0.23 | Undo and Speed | Small | High on a phone | Built |
| 0.24 | A kinder start: a parting gift, and an Echo's lesson | Small to Medium | High for new players; unique to this game | Built |
| 0.25 | Two more floor-1 bosses, shown on the map | Medium | High | Built |
| 0.26 | Etchings: card upgrades at Shrines | Medium | High | Built |
| 0.27 | Vows: opt-in difficulty | Medium | High | Next |
| Later | One-use items | Medium | Medium | Undecided |
| Later | A lasting use for Shards | Small to Medium | Medium, long-term | Undecided |
| Not planned | An in-run shop | Large | Low to medium | Set aside |

**Why this order**
- **0.24 first:** testers are losing early, and both parts are cheap. They help the players who are struggling now.
- **Bosses before upgrades:** every loop below Awakening stage 5 ends at the same boss. That is the biggest repetition in the game, and new bosses need no change to player power.
- **Etchings before Vows:** upgrades raise player power and need a balance pass. Vows are a difficulty ladder, so they should be tuned once, on top of the final power level.

## 0.24 — A kinder start (built)

**Built 2026-12-05. What changed from the plan below** (DESIGN.md has the final design):
- The gift is +4 max HP, a relic for −4 max HP, or a removal. The planned +6 max HP and free relic were worth 9 to 10 points each.
- A lent card has Fade and never Echoes. A plain copy was far too strong.
- The lesson costs 15 Stability, not 10.
- Shiftwright, Pilgrim and Tollkeeper cards can't cross Wardens: every one leans on its Warden's resource.
- New item for "Balance, still open": the endless Chorus of Moments loop.

The plan as written:

Two parts, both at the start of a loop. Neither adds a save migration: the new fields are optional.

### Part 1: a parting gift
- **What the player sees:** after a loop that ended in death, the next loop opens on a short event before the map, *What the last one left*. Pick one of three:
  - **Their strength:** +6 max HP.
  - **Their find:** a random common relic.
  - **Their regret:** remove one card of your choice.
- **From:** Slay the Spire's starting boon after a failed run.
- **How it's built:**
  - `startLoop` passes `gift: true` to the run when the newest History row is a death.
  - The run starts in the event screen instead of the map. The event and its three options are data in `events.ts`, using outcomes that already exist (max HP, gain relic, remove a chosen card).
  - The Scout's map preview is unchanged, since the gift doesn't touch the map.
- **Rules:** not in the Daily Descent. Not after an escape. Not after abandoning a loop (so it can't be farmed by quitting).
- **Sim:** `SIM_GIFT=1` gives every bot loop the gift, to measure how much it's worth. Target: 3 to 6 points of win rate.

### Part 2: an Echo's lesson
- **What the player sees:** each Echo card at the Outpost gains **Teach**. It opens that Echo's final deck; pick one card, and your next loop starts with a copy of it. The Echo loses 10 Stability when the loop starts. One lesson per loop; picking another replaces it.
- **From:** Inscryption's death cards; Hades' keepsakes.
- **Which cards can be taught:**
  - Common or uncommon only. Never a rare, a curse or a starter card.
  - From any Warden, as long as the card works without that Warden's own resource. A card is teachable across Wardens if its effects use only the shared rules (damage, Ward, statuses, draw, Resonance, Delay, Hasten, Rewind). Cards that need Miles, Toll, Aspects, Devour, Calls, Drowse thresholds or mirrored intents stay with their own Warden.
- **How it's built:**
  - `outpost.lesson = { echoId, cardId }` (optional) and a new Outpost action `teach`.
  - `startLoop` adds the card to the starting deck, charges the Stability, and clears the lesson. An Echo that Unravels or is released before the loop starts takes its lesson with it.
  - A `teachable(card, forClassId)` function in the engine, with tests.
- **Rules:** not in the Daily Descent. The lent card is a normal card for that loop (it can be removed, and it appears in the next Echo's snapshot).
- **Sim:** `SIM_LESSON=<card id>` starts every bot loop with that card, to check the strongest teachable cards don't run away.

### Choices for 0.24

| Choice | Recommendation | Alternative |
|---|---|---|
| When the gift appears | After every death | Only after two deaths in a row |
| Gift after abandoning | No | Yes |
| Lessons across Wardens | Yes, for cards that need no Warden resource | Same Warden only (rarely usable with 9 Wardens and 3 Echo slots) |
| Rarity of a lesson | Common or uncommon | Any non-curse card, at a higher Stability price |
| Stability price | 10 (a Call costs 8) | 15 |

### Build steps
1. Engine: the gift flag and start-of-loop event; tests.
2. Engine: `teachable`, the `teach` action, and `startLoop` applying the lesson; tests.
3. UI: Teach on the Echo card (reusing the deck sheet's picker), and a line on the Descend tab naming the lesson.
4. Sim runs with `SIM_GIFT` and `SIM_LESSON`; tune the gift's numbers.
5. Browser check at 320px and wide; hints for both; docs.

**Effort:** Small to Medium. **Payoff:** high for players who are losing; the lesson is unique to this game.

## 0.25 — More bosses (built)

**Built 2026-12-05 as "Three Locks". What changed from the plan below** (DESIGN.md has the final design):
- The Choked Lock doesn't escalate: a growing Fracture made it far too hard. Its pressure is the Smoke.
- A rule change was needed for the Mirrorborn: intent-reading cards count half of an enemy's delayed blow due next turn.
- No new deed, one boss on floor 2, new bosses from the third loop: as recommended.

The plan as written:

- **What the player sees:** each loop has one of three floor-1 bosses. It's rolled when the loop is, and the boss node at the top of the map names it from the first step. Scouting the Shift (1.5 Echo-hours) also names the boss.
- **From:** Slay the Spire (three bosses per act, shown on the map); Balatro (the boss rule shown before you commit).
- **Story fit:** the vault has three Locks. The lore already calls the Lock "a lid"; now there are three lids, and one faces you each loop.

### The bosses
Each asks a different question, using rules the engine already has, so they are data plus art.

| Boss | The question it asks | How it fights |
|---|---|---|
| **The Grieving Lock** (built) | Can you out-race it? | Fracture that never fades: it hits harder every Shatter. |
| **The Patient Lock** (new) | Can you block at the right time? | Mostly waits behind Ward, then lands huge delayed blows you see coming on the timeline. Wasted Ward on quiet turns loses the fight. |
| **The Choked Lock** (new) | Is your deck clean? | Adds Smoke (a do-nothing card) to your discard pile each turn and punishes long fights. Thin, fast decks do best. |
| *A third option:* **The Twin Lock** | Can you split your damage? | Two halves that share one fate, like the Hollow Pilgrims: kill one and the other enrages. |

I'd build the Patient and the Choked Lock: they differ most from the Grieving Lock and from each other.

### How it's built
- **Engine:** the run stores `bossEncounterId`, rolled from the seed at creation, so the Scout preview and the real loop agree (the existing preview test covers it). The boss fight uses it.
- **Awakening:** at stage 5 the Sleeper replaces whichever Lock was rolled. Each new Lock gets its own stage-4 phase, as the Grieving Lock has (phases can already require a stage).
- **Old saves:** a loop in progress without the field keeps the Grieving Lock. No migration.
- **UI:** the map's boss node, the fight label and the victory lines stop assuming "the Lock" and read the boss's name.
- **Art:** two boss portraits through the ComfyUI pipeline. The models are already on disk; I'll ask before any download.
- **Sim:** `SIM_BOSS=<id>` forces a boss. Each new Lock is tuned so every Warden and kit beats it within about 10 points of the Grieving Lock, and no Warden falls below 45% against any of them.

### Choices for 0.25

| Choice | Recommendation | Alternative |
|---|---|---|
| Which two bosses | Patient and Choked | Swap one for the Twin Lock |
| When new bosses appear | From a player's third loop, so the first loops stay simple | From the first loop |
| Floor 2 | Keep one boss for now | A second floor-2 boss in the same release |
| Deeds | No new deed | A deed for breaking all three Locks, tied to a small reward |

### Build steps
1. Engine: `bossEncounterId`, the roll, the Sleeper override, old-save fallback; tests.
2. Data: the two bosses, their stage-4 phases, lore lines.
3. Sim tuning across all Wardens and kits, floor 1 and full loops.
4. Art, then the UI text changes and the Scout line.
5. Browser check; hints; docs.

**Effort:** Medium (most of it is tuning and art). **Payoff:** high.

## 0.26 — Etchings (built)

**Built 2026-12-05. What changed from the plan below** (DESIGN.md has the final design):
- **No enemy balance pass was needed.** An etching turned out to be worth a little less than a rest, so win rates didn't rise.
- Deep also deepens Drowse. Multi-hit attacks get +1 a hit from Keen.
- Cards with hand-written text only get Swift, Lasting or Echoing.

The plan as written:

- **What the player sees:** Shrines gain **Etch**. Pick a card, then choose one of two etchings offered for it. The card keeps the etching for the loop, shows a small mark, and its text shows the new numbers.
- **From:** Slay the Spire's rest-or-upgrade campfire; Monster Train's generic upgrade stones.

### The etchings

| Etching | Effect | Fits |
|---|---|---|
| Keen | Damage +25% (at least +2) | Cards that deal damage |
| Warded | Ward +25% (at least +2) | Cards that give Ward |
| Deep | Statuses it applies to foes +1 | Cards that apply a status |
| Swift | Costs 1 less | Cards that cost 2 or more |
| Lasting | Loses Fade | Cards with Fade |
| Echoing | Gains Echo (a fading copy returns next turn) | Cards that cost 1 or less, without Echo; offered rarely |

- A card holds one etching. Curses can't be etched.
- The two etchings offered are rolled from the loop's seed among those that fit the card, so reloading can't re-roll them.

### How it's built
- **No new deck format and no save migration.** A deck is a list of card ids today, in the loop, in fights, in Echo snapshots and in History. An etched card is a new id, such as `shard-strike~keen`.
- **Etched cards are generated when the game loads.** For each card and each etching that fits it, the content gains a variant with the changed numbers, a `baseId` and an `etch` field. Every place that looks a card up by id then just works, and the generated rules text shows the right numbers. Only two places list all cards, and both already filter to curses.
- **Reward pools are unchanged:** they are explicit lists of base ids, so etched cards can only come from a Shrine.
- **Echoes:** an Echo's snapshot keeps etched cards, so the Echo-Caller's allies play them etched. A lesson (0.24) teaches the base card.
- **UI:** the Etch rite and its two-step picker; an etching mark on the card frame; the Archive's card library shows base cards only.
- **Bot and sim:** the bot learns to Etch (its best card when healthy, Rest when hurt). Without that the sim can't measure the change.

### Risks
- **Player power rises everywhere.** Expect win rates to climb 5 to 10 points. The plan is to take that back from enemy HP on later rows and bosses, keeping the first rows as they are for new players.
- **Shrines get crowded:** up to six rites (Rest, Remove, Etch, plus Search, Purge and Tithe when they apply). The Shrine screen needs a check at 320px.
- **Swift and Echoing are the strong ones.** They are limited by cost and offered less often; the sim decides whether Echoing ships.

### Choices for 0.26

| Choice | Recommendation | Alternative |
|---|---|---|
| Etchings per card | One | Two, at a second Shrine |
| What Etch costs | The Shrine visit (instead of Rest or Remove) | Also a little HP |
| Which Shrines | All of them | Not the last row before the boss |
| How the power is paid for | Enemy HP on later rows and bosses | Leave the game easier and let Vows (0.27) add difficulty |

### Build steps
1. Engine and data: the etching rules, variant generation, tests that every variant has valid text and numbers.
2. Engine: the `shrineEtch` action with seeded offers; tests.
3. Bot: use Etch. Sim: before and after, all Wardens, kits, floor 2 and stage 5.
4. Balance pass on enemies.
5. UI: the rite, the picker, the card mark; browser check at 320px and wide.
6. Hints and docs.

**Effort:** Medium, and the balance pass is the long part. **Payoff:** high: a third real choice at every Shrine.

## 0.27 — Vows (opt-in difficulty)

- **What:** before a loop, the player can take Vows: chosen penalties (built from the Omen rules) that pay extra Shards and count toward a per-Warden record.
- **From:** Hades' Pact of Punishment; Monster Train's Covenant ranks.
- **Why:** the base game can stay winnable for new players while experts set their own challenge. It answers "too hard for people, too easy for the bot".
- **Avoid:** a long linear ladder per Warden (Slay the Spire's 20 levels, Balatro's stakes) turns into a grind. Keep it modular and short.
- **To decide:** how Vows sit beside the Awakening, which already raises difficulty automatically. Whether base difficulty drops when Vows arrive. Wait for tester feedback on 0.21–0.23 before tuning.

## Later, undecided

### One-use items
- **For:** a way out of a bad draw, which helps most at bosses.
- **Against:** players hoard them, and the fight screen is already tight at 320px.
- **Revisit:** after bosses and Etchings, if boss fights still swing on one bad hand.

### A lasting use for Shards
- **For:** the 30 Works cost 2,720 Shards in total; after that Shards only buy Lulls.
- **Safe version:** cosmetic unlocks (card backs, Outpost looks). No grind walls: that is what hurt Loop Hero's late game.
- **Revisit:** when a tester has bought every Work.

## Set aside

- **An in-run shop.** It adds planning, but also a currency, a screen and more taps per loop. Rewards, Caches and Shrines already carry those choices.

## Alongside every release

### Tester feedback
- **Open:** can players now beat the Grieving Lock (0.21.2), the Well (0.21.4) and the Sleeper (0.21.5)?
- **Open on the foldable:** the fight layout with Undo on the wide inner screen, and the first-time Undo hint (0.23).
- **Idea:** History keeps only 20 loops. A longer, exportable run log would give real data to set against the bot.

### Balance, still open
- The Sin-Eater leads on floor 2 (76% against about 55%) while it is the weakest Warden on floor 1. A floor-2-only fix needs a rule change.
- The Face-Thief kit is 8 points over the standard Mirrorborn deck. The cause is starting with Pilfer.
- **An endless loop:** Chorus of Moments with two Loop the Moments replays forever at no net cost. Simplest fix: Loop the Moment gains Fade, or Rewind can't return a card that Rewinds.
- A lesson is worth about 8 points of win rate. Watch whether 15 Stability is enough of a price.

### Code health
- **Tests for the store and UI.** Boot, restore, reset and undo are checked by hand today.
- **One source for repeated facts.** Kit descriptions are written by hand in three places, and max HP lives in two.
- **Low priority:** split the 2,400-line stylesheet; split the single 520 KB script.
