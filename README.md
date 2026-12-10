# SuperWordCrush

A polished, mobile-first web puzzle game that fuses **gem matching** with **word finding** in a
**clear-the-board** puzzle. The board mixes candy gems and letter blocks; every tile you clear is gone for good,
and you win by clearing every tile within the move limit. **300 levels in 10 themed worlds**, with a **global leaderboard**.

## Gameplay

- **One gesture, two moves**: drag (or tap) through touching tiles in any of the 8 directions.
  - **Match**: 3+ tiles of the same colour (gems and letter blocks both count). When only 1 or 2 tiles of a
    colour remain, they can be cleared on their own.
  - **Word**: 3+ letter blocks spelling a word, in any colours (~100k-word dictionary). Words also splash all 8
    neighbours: they thaw frozen tiles, break crates, cut vines and lift fog.
- **No refills**: the remaining tiles fall into the gaps and empty columns close up toward the centre. If no move
  is possible the board shuffles for free; a last unclearable handful is swept away (Final Sweep, max 2 stars).
- **Specials**: match 5 / spell 4 → **Rocket**, match 7 / spell 5 → **Bomb**, match 9 / spell 6 → **Prism**
  (clears its colour). Tap a special twice, or include it in a move, to fire it.
- **World Power**: every move charges a meter; when full, a gem becomes the world's signature power tile.
- **Stars** depend on moves left when the board is clear. Leaderboard points = 1000 + 250 × moves left per level.
- **Boosters**: Hammer, Shuffle, Swap and Wild Star (in-game), plus Rockets, Bomb and Head Start (pre-level).
- **Music**: a synthesised home-screen theme and a calmer in-level theme (Web Audio, no audio files).
- **Levels**: each level has a fixed board seed; `tools/build-levels.mjs` plays every board with a human-like bot
  to set the move limit and star thresholds.

| # | World | Twist | World Power |
|---|-------|-------|-------------|
| 1 | Sugarleaf Meadows | Basics: gems, words, first ice | Blossom Burst |
| 2 | Frostfall Peaks | Frozen tiles | Blizzard |
| 3 | Coral Lagoon | Drop Pearls to the floor | Tidal Wave |
| 4 | Ember Forge | Crates | Meteor Shower |
| 5 | Clockwork City | Time Bombs count down | Gear Spin |
| 6 | Moonlit Hollow | Fog hides tiles | Lantern |
| 7 | Emerald Ruins | Vines lock tiles in place | Machete |
| 8 | Sunscorch Dunes | Scarce vowels | Sandstorm |
| 9 | Neon Arcade | Letter-heavy boards, word goals | Laser Grid |
| 10 | Starfall Nebula | Gravity flips + everything returns | Supernova |

## Project layout

```
public/                  static site (Cloudflare Pages output directory)
  index.html, css/, fonts/, icon.svg, manifest.webmanifest
  js/engine.js           pure game engine (no DOM) – rules, specials, blockers, gravity, objectives
  js/board.js            board rendering, drag/tap input, step animations
  js/game.js             game screen: HUD, boosters, tutorials, win/lose flow
  js/map.js              saga map;  js/main.js app shell, shop, daily gift, chests, settings
  js/leaderboard.js      leaderboard client;  js/audio.js synthesized SFX/music;  js/fx.js particles
  data/words.txt         dictionary (SCOWL-derived);  data/common.txt common words (hints)
  data/levels.json       300 calibrated levels
functions/api/[[route]].js   Pages Function: leaderboard API backed by Cloudflare D1
lib/blocklist.json       name filter for leaderboard names
tools/                   dictionary builder, level generator, bot calibrator
```

Levels are generated procedurally (`tools/levelgen.mjs`) and then **calibrated by simulation**:
a human-like bot plays every level many times to choose the move budget, score target and star thresholds so normal,
HARD and SUPER HARD levels land near target win rates. Regenerate with `npm install && npm run build:levels`.

## Run locally

```
npm run serve        # http://localhost:8787  (leaderboard shows "offline" without the API)
npx wrangler pages dev public --d1 DB=local-leaderboard   # full stack incl. leaderboard
```

## Deploy (Cloudflare Pages)

Live at **https://superwordcrush.pages.dev** (D1 database `wordcrush-scores`).

1. Workers & Pages → Create → **Pages** tab → Connect to Git → pick this repo.
2. Production branch `main`; framework preset **None**; build command **empty**; build output directory **`public`**.
3. Leaderboard: create a D1 database (Workers & Pages → D1 → Create, e.g. `wordcrush-leaderboard`), then in the
   Pages project → Settings → Bindings → Add → **D1 database**, variable name **`DB`**, select the database
   (add it for Production and Preview). Redeploy. Tables are created automatically on first request.

### API

- `POST /api/scores` `{ id, token, name, scores: [[level, score, stars], ...] }` – keeps each player's best per level.
  The first request registers the player; later requests must present the same secret token.
- `GET /api/leaderboard?type=global&sort=score|stars&id=…` – top 50 + your rank.
- `GET /api/leaderboard?type=level&level=N&id=…` – per-level top 50 + your rank.

Word list: SCOWL via the `wordlist-english` package (see its copyright notice). Fonts: Fredoka & Nunito (OFL).
