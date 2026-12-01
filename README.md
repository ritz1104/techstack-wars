# TechStack Wars — Auction Buildathon

A full-stack team auction platform for the TechStack Wars college buildathon. Built with React + Vite, Express, MongoDB, JWT, and a custom responsive dark/lime UI inspired by modern coding-school sites.

## Product features

- Team leader creates a team and receives an invite code.
- Members join with the invite code; teams support up to five people.
- Every team starts with 100 virtual TechCoins (TC).
- Eight embedded problem statements from the supplied TechStack Wars brief: CivicFix, DocuMind, SkillSwap, StudyPilot, FoodBridge, TrustCert, SafeTrail, and UptimeRadar.
- Technology, resource, and power-up auction catalog.
- Server-side bidding rules: only registered team leaders can bid, bids must use increments of 5 TC, project ideas enforce their minimum stack reserve, and the same team cannot win multiple project ideas.
- Real-time auction updates over Socket.IO (instant push after every bid, deadline, or admin action), with a slow polling fallback.
- Leaderboard, bid history, team wallet, project details, and team invite code.
- Admin control room to close/reopen lots and reset the auction.
- Persistent timed auctions with scheduled, active, paused, sold, unsold, and cancelled states.
- Competition lifecycle phases, resource inventory/allocation records, team-owned submissions, judge assignments, and rubric evaluations.
- Mobile-responsive layout.

## Stack

- Frontend: React 18, Vite, Lucide icons, custom CSS
- Backend: Node.js, Express
- Database: MongoDB / Mongoose
- Auth: bcryptjs password hashing and JWT sessions

## Backend architecture

The Express backend is layered so HTTP concerns stay separate from auction and team business rules:

- `server/config`: environment, MongoDB, and CORS configuration
- `server/models`: the existing User, Team, AuctionLot, and Bid schemas
- `server/routes` and `server/controllers`: API composition and HTTP responses
- `server/services`: authentication, teams, auctions, bidding, leaderboard, and admin workflows
- `server/middleware`, `server/validators`, `server/utils`, and `server/constants`: shared cross-cutting concerns
- `server/app.js`: testable Express application; `server/index.js`: database connection and process startup

## Run locally

Requirements: Node.js 20+ and a MongoDB database (MongoDB Atlas is fine).

1. Copy `.env.example` to `.env` and fill in `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
2. Install root dependencies: `npm install`
3. Install frontend dependencies: `npm --prefix client install`
4. Start frontend and backend together: `npm run dev`
5. Open the Vite URL printed in the terminal (normally `http://localhost:5173`).

Run backend unit checks with `npm test`.

### Batch migration

Existing teams, auction lots, and bids are assigned idempotently to the `LEGACY` batch on application startup. The migration also replaces the old globally unique lot-slug index with batch-scoped indexes. To run it explicitly before deployment:

```bash
npm run migrate:batches
```

Back up MongoDB before the first production migration. The migration does not delete collections, users, teams, lots, or bids. To roll back, restore the backup; there is no automatic destructive rollback.

### Batch APIs

Administrative batch endpoints require the existing admin JWT:

- `GET /api/admin/batches`
- `POST /api/admin/batches`
- `GET /api/admin/batches/:batchId`
- `PATCH /api/admin/batches/:batchId`
- `GET /api/admin/batches/:batchId/summary`
- `GET /api/admin/batches/:batchId/lots`
- `POST /api/admin/batches/:batchId/auction/reset`
- `GET /api/admin/batches/:batchId/problem-statements`
- `POST /api/admin/batches/:batchId/problem-statements`
- `PATCH /api/admin/batches/:batchId/problem-statements/:lotId`
- `GET /api/admin/batches/:batchId/problem-statements/template`
- `POST /api/admin/batches/:batchId/problem-statements/import/preview`
- `POST /api/admin/batches/:batchId/problem-statements/import/confirm`

### Timed auctions and competition APIs

Timed auctions are persisted in MongoDB. The server runs a five-second recovery loop on startup and during normal operation, so expired active auctions are finalized without an admin browser remaining open. The stored `deadline` is authoritative; polling countdowns are informational. Finalization uses a conditional state transition and a MongoDB transaction, and is safe to retry.

- `POST /api/admin/batches/:batchId/timed-auctions`
- `GET /api/admin/batches/:batchId/timed-auctions`
- `POST /api/admin/batches/:batchId/timed-auctions/:auctionId/start`
- `POST /api/admin/batches/:batchId/timed-auctions/:auctionId/pause`
- `POST /api/admin/batches/:batchId/timed-auctions/:auctionId/resume`
- `POST /api/admin/batches/:batchId/timed-auctions/:auctionId/cancel`
- `GET /api/admin/batches/:batchId/lifecycle`
- `POST /api/admin/batches/:batchId/lifecycle/transition`
- `POST /api/admin/batches/:batchId/resources`
- `GET /api/admin/batches/:batchId/resources`
- `GET /api/admin/batches/:batchId/resource-allocations`

### Automated problem-statement sequence

The problem-statement round is configured once per batch and then driven by the backend. `POST /api/batches/:batchId/problem-auction/configure` accepts `durationSeconds`, `transitionDelaySeconds`, `startingBid`, `minimumIncrement`, `repeatUnsold`, `pauseOnException`, `pauseCurrentAuction`, `oneProjectPerTeam`, and an optional ordered `lotOrder`. The order is validated against project lots in the selected batch.

- `GET /api/batches/:batchId/problem-auction` — authenticated admin or team view
- `POST /api/batches/:batchId/problem-auction/configure` — admin configuration
- `POST /api/batches/:batchId/problem-auction/start` — admin-only `START AUCTION`
- `POST /api/batches/:batchId/problem-auction/pause`
- `POST /api/batches/:batchId/problem-auction/resume`
- `POST /api/batches/:batchId/problem-auction/cancel`

Only one sequence exists per batch. A sequence stores its ordered lots, current index, current timed auction, completed sold/unsold results, transition delay, retry policy, and status. The server recovery loop finalizes expired timed auctions and advances a sequence after restart. Team eligibility is recalculated before every lot, so teams with a project allocation are excluded from later project auctions. Sequence bids reference their specific timed auction and cannot be reused by a retry.

Pausing the sequence also pauses the current lot by default and stores remaining milliseconds. Resuming restores that remaining time; completed results are never removed. Cancelling closes only the current/remaining sequence and preserves completed results.

Competition phases are transitioned explicitly by an administrator. Moving into `build_sprint` requires every team to have an official project allocation unless the admin sends the documented `override` flag. Resource inventory is decremented only during finalized auction transactions; mandatory competition requirements should not be modeled as scarce resources.

Team submission endpoints are:

- `GET /api/submissions/mine`
- `PUT /api/submissions/mine/draft`
- `POST /api/submissions/mine/finalize`

Finalization derives the team and winning problem statement from the authenticated team, validates URLs, enforces the batch deadline, and locks the submission. Judges use `GET /api/judge/batches/:batchId/assignments` and `PUT /api/judge/assignments/:assignmentId`; administrators assign judges through `POST /api/admin/batches/:batchId/assignments`.

The current implementation uses one fixed default rubric totaling 100 points. Evaluation revisions, public result publication controls, persistent admin audit records, and multi-instance distributed scheduling remain deployment follow-up work.

CSV/XLSX imports are limited to 500 rows and 5 MB. Uploads are previewed first and require an explicit confirmation token. Required columns are `problemStatementId`, `title`, `description`, `openingBid`, and `minimumBuy`; optional metadata includes `organization`, `sourceUrl`, `sourceEdition`, `category`, `difficulty`, `users`, `mvp`, `flow`, `hardPart`, and `demoScript`. Use `|` to separate list values.

`exceljs` currently has a moderate transitive `uuid` advisory reported by `npm audit`; no forced downgrade was applied because it would be a breaking parser change. Uploaded files are constrained by type, size, row count, and preview validation.

The API runs on port 10000 by default. Vite requests `/api` from the same origin in production; for local development, configure a Vite proxy if you want the frontend to call the backend without setting `VITE_API_URL`. Add this to `client/vite.config.js` under `server`: `proxy: { '/api': 'http://localhost:10000' }`.

## Running a live class (45–50 students)

**Before class (admin):**
1. Admin controls → create a batch (e.g. code `FS36`) → **Activate batch**.
2. Add or import the problem statements for that batch.
3. Configure the problem-auction order, duration and increment. Don't press START yet.
4. Open the site 5 minutes early so the Render instance is warm.

**Students:**
- The team lead picks **Create team** and enters the **batch code** (`FS36`). They then share their team's invite code.
- Up to 4 teammates pick **Join team** and enter that invite code. 50 students means about 10 teams of 5.
- Everyone opens **Live auction** in the sidebar. A "LIVE AUCTION RUNNING" banner also appears on every page once it starts.

**Importing the catalog (CSV or Excel):** in Admin controls → *Problem statements*, download a template:
- **Excel template (all):** sheets *Problem statements*, *Packs*, *Auction extras* and *Instructions*.
- **CSV:** one per kind (problem statements, packs, auction extras).

They come filled with the built-in catalog. Upload with **Preview import**. Every row is checked and listed as new, update or error; nothing is saved until you confirm. Re-importing a row with the same ID/slug updates it.
- **Problem statements:** `problemStatementId`, `title`, `description` and `openingBid` are required. `requiredCategories` lists the pack categories the winner must buy, e.g. `Tech stack|Database|Storage & media`. `minimumBuy` (credits reserved while bidding) defaults to the cheapest pack in each required category and must be at least that. `techItems` is optional recommended tech.
- **Packs (the store):** `category`, `name` and `price` are required. `contents` (what's inside, separated by `|`) is shown to everyone. `accessUrl` and `accessInstructions` (starter repo, setup guide, keys) are revealed **only to teams that bought the pack**. `stock` is blank for unlimited, or a number to limit how many teams can buy it. `active` = yes/no.
- **Auction extras:** `title`, `type` (technology / resource / powerup) and `openingBid`. These are auctioned. `contents`, `accessUrl` and `accessInstructions` are shown to the winner.

**Pack store and required categories:** every batch starts with the default store (*Load default packs* re-adds any missing):
- Tech stack: MERN, Next.js, Django + React, FastAPI + React
- Database: MongoDB Atlas, Supabase, PostgreSQL (Neon), Firestore
- Storage & media: AWS S3, ImageKit, Cloudinary, Supabase Storage
- Plus Auth, AI, Maps & location, Realtime, Background jobs, Deployment, and Charts & analytics.

Every default pack has an official starter or quickstart link, docs link and step-by-step setup instructions (revealed only to buyers).

**Stock limits** are set only on resources the organisers hand out and pay for:

| Pack | Stock | What you send each buyer privately |
|---|---|---|
| LLM API Credits | 4 | an API key or proxy URL |
| Embeddings + Vector Search | 4 | an embeddings key |
| AWS S3 | 4 | a bucket name, region and IAM key |
| Google Maps | 3 | a restricted Maps key |

Everything else runs on free tiers and is unlimited. The admin store panel marks these packs with 🔑. Change any stock or link via the Packs sheet.

Batches created with older placeholder packs are upgraded automatically on startup (or with **Load default packs**); packs you edited yourself are never overwritten.

**How teams buy:**
- After winning a problem statement, the team lead must buy **at least one pack in every required category**, choosing which one (e.g. Supabase instead of MongoDB). Extra packs in any category can be bought with spare credits.
- A purchase is refused if it would leave the team unable to afford its remaining required categories, and sold-out packs can't be bought.
- The build sprint **cannot start** until every winning team covers its categories. The admin can **Buy missing packs for teams**, which picks the cheapest pack in stock.
- Reopening a won problem statement refunds its packs and returns them to stock. Reset clears all purchases.

**Build with what you bought:** the submission form can fill the tech stack from the team's packs. Locking the final submission requires the lead to confirm the project was built with those packs, and the packs are saved on the submission for judges.

`npm run test:e2e` checks the import and pack-store flow end to end against a throwaway in-memory database.

**During the auction:** the admin presses **START AUCTION**, and can put the same Live auction page on the projector. Every student sees the current problem statement, a countdown synced to the server clock, the highest bid, and the bid tape. Only eligible team leads see the bid buttons. Members see "Only your team lead can bid." The server closes each lot at its deadline and opens the next one by itself.

**After the auction — build sprint:** in Admin controls → *Build sprint*, set the duration (minutes) and a submission grace period, then press **Start build sprint**. It is blocked while the problem auction is still running, and asks you to confirm if any team has no problem statement. Every student is moved to their **Build sprint** workspace, which shows:
- the challenge their team won, with its MVP checklist, suggested technical flow, what judges will probe, and the demo script
- the resources they won and the recommended stack
- a server-synced countdown
- the submission form

Team leads save drafts, and teammates see them live. At the deadline the server closes the sprint by itself, and leads then have the grace period to **lock the final submission**. You can **+15 / +30 min** (which also reopens a closed sprint) or **End sprint now**. The admin panel lists every team's challenge, repo/live links, and draft or locked status.

**Reset auction** (Admin controls → Lot management) resets the *selected* batch back to "ready to start":
- What it clears: bids, lot results, team wallets, timed auctions, the problem-auction sequence (your order and settings are kept), resource allocations, the build-sprint clock, and draft submissions.
- What it keeps: teams, members and problem statements.
- It is safe mid-auction: the running lot will not be awarded afterwards.
- It is refused once any team has locked a final submission.

 after any write, the server sends a small `auction:changed` signal over Socket.IO. Each browser then refetches the REST API. Identical reads are served from a 1–1.5 s in-memory cache that is cleared on every write, so 50 refetches cost about one database query. Bursts of bids are merged into one broadcast. If the socket drops, the browser polls every 4 s until it reconnects.

**Render sizing:**
- Use the **Starter** plan at minimum; **Standard** (1 CPU) gives comfortable headroom for event day. The Free plan sleeps after 15 minutes idle and has very little CPU.
- Keep **one instance** (`numInstances: 1`). The auction clock and the socket broadcasts run inside the process. Scaling to more instances would need a Redis adapter and a leader lock.
- MongoDB Atlas must be a replica set (all Atlas tiers are), because bids use transactions. The free M0 tier is capped at about 100 operations/second; the load test peaks above that during bidding bursts, so use Flex or M10 for the live event.
- `trust proxy` is enabled so rate limits apply per student. A whole class often shares one college IP, which is why the auth limit is sized for a classroom.

Optional tuning env vars: `AUTH_RATE_LIMIT` (default 400 per 15 min per IP), `BID_RATE_LIMIT_PER_USER` (60/min), `BCRYPT_ROUNDS` (10), `AUCTION_TICK_MS` (2000), `LIVE_COALESCE_MS` (500), `READ_CACHE_MS` (1500), `SESSION_CACHE_MS` (30000).

**Load test:** `npm run loadtest` simulates 10 team leads and 40 members (51 browsers, all from one IP). It resets an auction mid-lot and after completion, then runs a full 10-problem-statement auction and a build sprint, against a throwaway in-memory MongoDB. It never uses your `.env` database. It reports request latency, how fast bids reach other screens, MongoDB ops/sec, server CPU/RAM, and checks that every allocation and wallet is consistent. Last local run: 25k requests with no 5xx and no rate-limit blocks; bids visible on all screens in 0.8 s median (1.1 s p95); 93 Mongo ops/s average (437 peak); about 160 MB RAM; no correctness problems.

## Environment variables

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB connection string; required for persistent team and bid data |
| `JWT_SECRET` | Long, random secret for signing sessions |
| `ADMIN_EMAIL` | Email for the seeded admin account |
| `ADMIN_PASSWORD` | Password for the seeded admin account; change before deployment |
| `CLIENT_ORIGIN` | Local frontend origin; e.g. `http://localhost:5173` |
| `PORT` | Port for the Express server; Render provides this automatically |
| `VITE_API_URL` | Optional API base URL if the API is hosted separately |

## Deploy on Render

This repository is designed for a single Render **Web Service** serving the built frontend and API from one Node process.

1. Push this project to a GitHub repository.
2. In Render, create **New → Web Service** and connect the repository.
3. Use these settings:
   - **Runtime:** Node
   - **Build command:** `npm install && npm run build` (a plain `npm install` also works on Render: a postinstall step builds the frontend when the `RENDER` env var is present)
   - **Start command:** `npm start`
4. Add environment variables in Render:
   - `MONGODB_URI`: MongoDB Atlas connection string
   - `JWT_SECRET`: a long random value
   - `ADMIN_EMAIL`: your chosen admin email
   - `ADMIN_PASSWORD`: a strong password
   - `NODE_ENV`: `production`
5. In MongoDB Atlas, allow network access from Render (use the narrowest practical access rule for your setup) and ensure the database user has appropriate permissions.
6. Deploy. The server seeds the eight problem statements and resource lots on first connection. Visit the generated Render URL and create a team to test the flow.

Do not commit `.env` or put API secrets in frontend code. The initial admin is created only if `ADMIN_EMAIL` and `ADMIN_PASSWORD` are configured and that email does not already exist.

## Important pilot notes

- The app uses real persistent multi-user state only when connected to MongoDB.
- Bids are stored as an audit trail. A team's `spent` credits are charged when an admin closes a lot; active high bids and minimum project reserves are included in available-credit calculations.
- Before a live event, test simultaneous bidding, team leader/member permissions, lot closing, reopening, and reset in a separate test database.
- This is a starter implementation. For a high-stakes public event, add rate limiting, email verification, stronger admin provisioning, audit logs for admin actions, and transactional protection for concurrent bids.
