# Economy

How much gold and how many Ledger Marks play earns, and what things cost
against it. Measured with the balance bot, not guessed. To measure again:

```bash
ECONOMY=1 npx vitest run src/game/balance/economy.test.ts --reporter=verbose
```

`RUNS` sets the gates played per row (default 8; the table below used `RUNS=16`).

## Gold from gates

A hunter late in each rank (the last row of that rank in `report.test.ts`),
farming gates of its own rank. "Sharp" and "average" are the bot's reaction
times (0.08 s and 0.2 s). Heat 4 is Sharpened Claws + Teeming (+30 % pay).
Kill gold and loot are averages over cleared gates. Loot is priced at what
selling it pays at that rank. Per gate and per minute count every attempt, so
deaths (nothing kept) pull them down. Per minute adds 30 s in town per gate.

| Rank | Lvl | Player  | Heat | Clear | Time | Kill gold | Loot sold | Per gate | Per minute |
| ---- | --- | ------- | ---- | ----- | ---- | --------- | --------- | -------- | ---------- |
| E    | 5   | sharp   | 0    | 100 % | 60 s | 238       | 302       | 540      | 359        |
| E    | 5   | sharp   | 4    | 100 % | 66 s | 391       | 332       | 723      | 453        |
| E    | 5   | average | 0    | 100 % | 65 s | 244       | 306       | 550      | 348        |
| D    | 12  | sharp   | 0    | 100 % | 91 s | 864       | 609       | 1,473    | 730        |
| D    | 12  | sharp   | 4    | 100 % | 93 s | 1,526     | 611       | 2,138    | 1,042      |
| D    | 12  | average | 0    | 94 %  | 102 s | 879      | 696       | 1,477    | 673        |
| C    | 19  | sharp   | 0    | 94 %  | 121 s | 2,566    | 1,923     | 4,209    | 1,668      |
| C    | 19  | sharp   | 4    | 94 %  | 117 s | 4,202    | 1,720     | 5,552    | 2,263      |
| C    | 19  | average | 0    | 75 %  | 138 s | 2,490    | 1,501     | 2,993    | 1,066      |
| B    | 29  | sharp   | 0    | 100 % | 135 s | 5,754    | 1,570     | 7,325    | 2,668      |
| B    | 29  | sharp   | 4    | 94 %  | 128 s | 9,441    | 2,050     | 10,773   | 4,091      |
| B    | 29  | average | 0    | 100 % | 142 s | 5,781    | 1,918     | 7,699    | 2,691      |
| A    | 41  | sharp   | 0    | 100 % | 164 s | 14,762   | 5,296     | 20,058   | 6,207      |
| A    | 41  | sharp   | 4    | 69 %  | 125 s | 25,195   | 4,822     | 20,637   | 7,995      |
| A    | 41  | average | 0    | 75 %  | 173 s | 15,311   | 3,858     | 14,376   | 4,258      |
| S    | 58  | sharp   | 0    | 81 %  | 156 s | 32,695   | 5,737     | 31,226   | 10,059     |
| S    | 58  | sharp   | 4    | 63 %  | 146 s | 55,319   | 7,886     | 39,503   | 13,497     |
| S    | 58  | average | 0    | 44 %  | 144 s | 33,147   | 8,079     | 18,037   | 6,228      |

New Game+ multiplies kill gold by 1.5, 2 and 2.5 in cycles 1 to 3; Nightmare
doubles it again. Heat adds its share (up to about +150 % with everything on).

## Other gold

Worked out from the tables the game pays from (`xpMult` of the rank).

| Rank | 3 dailies / day | Weekly contract | Daily Rift first clear | Gate break | Key dungeon | Tower boss floor (floor) |
| ---- | --------------- | --------------- | ---------------------- | ---------- | ----------- | ------------------------ |
| E    | 273             | 810             | 300                    | 100        | 150         | 300 (5)                  |
| D    | 715             | 2,252           | 750                    | 250        | 375         | 900 (15)                 |
| C    | 1,482           | 4,486           | 1,500                  | 500        | 750         | 1,500 (25)               |
| B    | 2,954           | 8,792           | 3,000                  | 1,000      | 1,500       | 2,100 (35)               |
| A    | 5,908           | 17,583          | 6,000                  | 2,000      | 3,000       | 2,700 (45)               |
| S    | 11,817          | 35,166          | 12,000                 | 4,000      | 6,000       | 3,300 (55)               |

Each of these is worth less than one gate of its rank a day, so gates stay
the main income and bounties a daily top-up.

## Ledger Marks

Marks come only from bounties and the Daily Rift, the same at every rank.

- Three dailies: 39.4 Marks a day (63 on a full seven-day streak).
- Weekly contract, all three steps: 117 Marks (188 on a full streak).
- Daily Rift first clear: 5 a day.
- A full week with a full streak: about 660. Most days (5 days, half streak):
  about 430. Casual (4 days, 2 dailies, weekly done): about 240.

## Prices

### Gold: one rule for everything sold in town

Price = base × `ECONOMY.scale[shelf rank]` × (1 + 0.5 × New Game+ cycle).
The shelf rank is the higher of the hunter's rank and the rank their level
suits (the same rule that picks the shop's stock). The scale sits a little
under the measured gold per minute relative to Rank E, so climbing still
feels richer, but late gold keeps its worth:

| Rank          | E   | D   | C   | B   | A    | S    |
| ------------- | --- | --- | --- | --- | ---- | ---- |
| Gold / minute | 1   | 2.0 | 4.6 | 7.4 | 17.3 | 28   |
| Price scale   | 1   | 2   | 4   | 7   | 15   | 25   |
| Sell scale    | 1   | 1.5 | 2   | 2.5 | 3.5  | 4    |

New Game+ scales prices exactly as it scales kill gold, so each cycle costs
the same play as the first. Nightmare's double pay is not priced in: it is
the reward for playing it.

Gear bases (Rank E) and what they cost in gates of the rank they are bought at:

| Rarity    | Base   | Sells for (base) | E gates | C gates | S gates | Target |
| --------- | ------ | ---------------- | ------- | ------- | ------- | ------ |
| common    | 80     | 30               | 0.15    | 0.08    | 0.06    | small change |
| uncommon  | 300    | 80               | 0.56    | 0.29    | 0.24    | under a gate |
| rare      | 900    | 200              | 1.7     | 0.86    | 0.73    | about a gate |
| epic      | 2,500  | 450              | 4.6     | 2.4     | 2.0     | two to four gates |
| legendary | 25,000 | 1,500            | -       | -       | 20      | about an hour (A: 19 gates) |

An epic at Rank E is out of reach on purpose: it rarely appears on that shelf.
A legendary at Rank S in New Game+ 3 costs 1.56 million: more than the
970,000 an owner's late save held, so the hoard has a use.

Supplies keep their old base prices (health potion 40, mana 50, antidote 90,
Return Stone 80, Elixir of Fury 150, greater potion 220), now scaled. A
potion stays under a tenth of a gate at every rank, so a usual restock (two
potions and a mana potion) is about 10-25 % of a gate. The flask upgrades
(500, 1,500, 4,000) and the Blank Page (400) scale the same way.

### Selling

Selling pays the rarity's sell base × the sell scale × (1 + 0.2 per perk).
The sell scale is never above the price scale and every sell base is well
under its price (a legendary with four perks sells for 0.11 of its Rank E
price), so buying to sell back always loses gold, at any rank and cycle
(`economy.test.ts` checks every shop item with its most perks). Loot sold
stays about a quarter to a third of a gate's gold at every rank.

One edge, left on purpose: something bought cheaply at a low rank and kept
until a high one sells for more than it cost. It is a one-off per rank-up,
limited by the six-item shelf and the 40-slot bag, and small beside a gate.

### Stock resets (a gold sink)

The first reset each day stays free. After that each costs 300 × the price
scale, doubling each time (capped at eight times), at most ten resets a day.
At Rank S that is 7,500, 15,000, 30,000, 60,000 then 60,000 each; in New
Game+ 3 two and a half times that. It is the sink a rich hunter chasing a
particular legendary would choose, and nothing else needs it.

### The wandering merchant (Marks)

| Offer                | Old | New | In play                                  |
| -------------------- | --- | --- | ---------------------------------------- |
| Weapon glow, aura    | 40  | 450 | one steady week, two casual ones         |
| Epithet              | 25  | 250 | half a week                              |
| Re-roll token        | 30  | 60  | a day and a half of dailies              |
| Skill book           | 60  | 160 | about four days                          |
| Sealed crate (rare)  | 35  | 50  | a day; by Rank B gates drop as good      |
| Sealed crate (epic)  | 80  | 140 | about three days                         |
| Heat sigil           | 20  | 40  | a day (half again one gate's gold)       |

Before, a day of bounties bought nearly the whole shelf, and every
cosmetic was owned within a month. Now the 24 cosmetics are a half-year
collection and the useful goods are a choice each few days.

### Unchanged

The peddler's cart in gates already scales with the gate's rank (80 × the
rank's pay × 1, 2 or 3): a draught is a tenth of a gate, a parcel a third.
