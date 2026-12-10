# SuperWordCrush

A polished, mobile-first web puzzle game that fuses **gem matching** with **word finding**. The board mixes candy
gems and letter blocks: drag through same-colour tiles to match them, or through letter blocks to spell a word.
Clear each level's board goals across **300 levels in 10 themed worlds**, with a **global leaderboard**.

## Gameplay

- **One gesture, two moves** — drag (or tap) through 3+ touching tiles in any of the 8 directions.
  - **Match**: every tile the same colour (gems and letter blocks both count).
  - **Word**: letter blocks spelling a word, in any colours (~100k-word dictionary). Words splash all 8 neighbours
    (cracking ice, damaging crates, cutting vines), and **4+ letter words don't cost a move**.
- **Specials** — match 5 / spell 4 → **Rocket** (row or column), match 7 / spell 5 → **Bomb**, match 9 / spell 6 →
  **Prism** (clears every tile of its colour). Include a special in a move to fire it; blasts chain.
- **World Power** — every move charges a meter; when full, the world's signature power tile appears.
- **Board-clearing goals** — collect gems of a colour, spell N words, break all the ice, smash crates, cool lava,
  drop Pearls, defuse Time Bombs, collect gold. **Stars depend on moves left** when you finish; spare moves become
  rockets in the end-of-level bonus frenzy. Leaderboard points = 1000 + 250 × moves left per level.
- **Boosters** — Hammer, Shuffle, Swap, Wild Star (in-game) and Rockets, Bomb, Head Start (pre-level). Earned from
  wins, every-5th-level gifts, world completion, 7-day daily gifts and Star Chests (every 30 stars), or bought with coins.
- **Music** — synthesised home-screen theme and a calmer in-level theme (Web Audio, no audio files).

| # | World | Twist | World Power |
|---|-------|-------|-------------|
| 1 | Sugarleaf Meadows | Basics: gems, words, first ice | Blossom Burst |
| 2 | Frostfall Peaks | Double-layered ice | Blizzard |
| 3 | Coral Lagoon | Drop Pearls to the floor | Tidal Wave |
| 4 | Ember Forge | Iron crates & spreading lava | Meteor Shower |
| 5 | Clockwork City | Time Bombs count down | Gear Spin |
| 6 | Moonlit Hollow | Fog hides tiles | Lantern |
| 7 | Emerald Ruins | Vines lock tiles in place | Machete |
| 8 | Sunscorch Dunes | Scarce vowels, golden tiles | Sandstorm |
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
