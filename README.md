# Auction Arena: IPL Auction Game

An interactive IPL mega-auction web application featuring all 809 players in IPL history, built from real Cricsheet ball-by-ball data, live multiplayer rooms, AI-simulated mock auctions, player trading, Best-XI builders, and franchise squad rankings.

## Features

- **Live & AI Mock Auctions**: Create or join 6-letter auction rooms, bid in real time against friends and AI teams (`src/server/aiBidder.ts`), pass on players you don't want, and replay AI mock auctions.
- **Mega or Mini Auction**: Start with empty squads and 120 Cr, or keep ten players per team (our own pick from the latest IPL season, `src/server/retained.ts`) and bid with 40 Cr.
- **All 809 IPL Players Since 2008**: 312 current players rated on recent form and 497 past players rated on their IPL career, on one scale. The host picks all-time or current players.
- **Squad Management & Rules**: Automatic purse tracking, overseas player limits, role balance, and Best-XI selection validation.
- **Post-Auction Trade Window**: Propose, accept, reject, or withdraw player trades with automatic validation and conflict cancellation.
- **Franchise Rankings**: Compare built squads and Best-XI lineups on the leaderboard.
- **Seat Keys**: Each player's phone gets a secret key for its team when it joins, so nobody can bid, chat, trade or run the auction in someone else's name. To play on another phone, tap **Use on another phone** and open that private link there (`src/server/seats.ts`).
- **Auction Sounds & Reactions**: A sweep for each new player, a tick on every rival bid, an alert when you're outbid, a gavel when the hammer falls (with a fanfare when the player is yours), and eight one-tap emoji reactions that float up everyone's screen, with a "🔥 ×5" combo when the room piles on. All sounds are made in the browser, no audio files.
- **Demo Room**: Explore `/room/DMJDLB` with all 10 franchises pre-populated with mock squads.

## Technology Stack

- **Frontend**: React 18, TypeScript, Vite, React Router v6, Tailwind CSS, Lucide Icons
- **Testing**: Vitest (26 test suites, 266 unit tests)
- **Multiplayer Backend (Netlify)**: Netlify Functions (`netlify/functions/rooms.mts`) + Netlify Blobs with optimistic ETag concurrency control
- **Optional Backend Skeleton (`server/`)**: Node.js, Express, Prisma (PostgreSQL)

## Installation

```bash
npm install
```

## Execution

```bash
# Local development (rooms stored in browser localStorage)
npm run dev          # http://localhost:5173

# TypeScript typecheck
npm run typecheck

# Run unit tests (266 tests across 26 files)
npm test

# Production build
npm run build
```

## Multiplayer (Netlify)

Live site: https://auction-arena-ipl.netlify.app

On Netlify, rooms are shared across players: `netlify/functions/rooms.mts` serves `/api/rooms` and stores each room in Netlify Blobs (`src/server/roomsApi.ts`, domain rules in `src/server/roomOps.ts`). Conditional writes (`onlyIfMatch` / `onlyIfNew`) prevent concurrent players from overwriting each other, and open rooms check for changes: every 0.3 s while two or more people bid against each other (up to three checks may overlap), about every 1 s when one person plays AI teams (their bids are worked out on the phone), 1 s between players, 1.5 s in the lobby or when paused, and 4 s once finished (`src/lib/livePolling.ts`). Hidden tabs don't poll.

```bash
npm run dev:netlify   # App + rooms API locally at http://localhost:8888
npm run build:netlify && netlify deploy --prod --dir dist --functions netlify/functions --no-build --site auction-arena-ipl
```

## Multiplayer (Vercel)

The same app and rooms API also run on Vercel (`vercel.json`, `vercel/rooms.ts`, `scripts/build-vercel.mjs`), with the API in Mumbai (`bom1`) and rooms in Upstash Redis (`src/server/redisStore.ts`).

1. Import this repository in Vercel. The build settings come from `vercel.json`.
2. In the project, open **Storage**, add **Upstash for Redis** in the **Mumbai (ap-south-1)** region and connect it. This sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Redeploy once.

Until a database is connected, the Vercel site passes room requests on to the Netlify site (`src/server/roomsProxy.ts`), so both share the same rooms. Once it is connected, the two sites keep separate rooms. In the Vercel database, a room is removed 60 days after its last change.

## Player Data

The players and franchise records come from [Cricsheet](https://cricsheet.org) ball-by-ball data (IPL 2008–2026, ODC-BY 1.0). To refresh after a new season:

1. Download `ipl_json.zip` and `t20s_male_json.zip` from `cricsheet.org/downloads` and `people.csv` and `names.csv` from `cricsheet.org/register` into `data-raw/cricsheet/`. Unzip them into `ipl/` and `t20i/`.
2. Run `npm run data:build` to regenerate `src/data/generated/players.json` (current players) and `src/data/generated/franchises.json`.
3. Retrain the models and add the past players: see `scripts/ml/README.md`. Full names, countries and roles of past players come from the R package [cricketdata](https://github.com/robjhyndman/cricketdata).

Ratings are recency-weighted percentiles. Batting blends strike rate, average, and runs per innings; bowling blends economy, balls per wicket, and wickets per match. Hand-tagged roles, countries, and names live in `scripts/curated-players.json`.

## Project Structure

```text
├── netlify/
│   └── functions/       rooms.mts (Netlify Blobs API handler)
├── public/              favicon.svg, manifest.webmanifest
├── scripts/             build-ipl-data.mjs, curated-players.json, write-redirects.mjs
├── server/              Express + Prisma skeleton (routes return 501 until migrated)
└── src/
    ├── components/      UI components (LiveAuctionPanel, PlayingXIBuilder, TradeWindow, RankingsBoard, etc.)
    ├── data/            Franchise/player datasets, generated JSON, mock auction seed
    ├── hooks/           useAuctionRoom.ts
    ├── layouts/         MainLayout.tsx
    ├── lib/             Pure game logic (auctionSim, ranking, squad, trade, xi, format, sound)
    ├── pages/           HomePage, JoinRoomPage, AuctionRoomPage, NotFoundPage
    ├── server/          Shared room API & live auction state machine (roomOps, roomsApi, liveAuction)
    ├── services/        auctionService.ts (frontend data-access boundary)
    ├── styles/          globals.css
    └── types/           auction.ts, player.ts, team.ts
```

## Moving to a Dedicated Backend

1. `cd server && npm install`, copy `.env.example` to `.env`, and run `npm run prisma:migrate`.
2. Seed from `src/data/*` and implement `server/src/routes/rooms.ts`.
3. Point `src/services/auctionService.ts` at `/api/...` (Vite already proxies `/api` to `http://localhost:4000`).

## Contributors

- **kurapatisrivasyaswanthreddy-png**
