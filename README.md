# TechStack Wars — Auction Buildathon

A full-stack team auction platform for the TechStack Wars college buildathon. Built with React + Vite, Express, MongoDB, JWT, and a custom responsive dark/lime UI inspired by modern coding-school sites.

## Product features

- Team leader creates a team and receives an invite code.
- Members join with the invite code; teams support up to five people.
- Every team starts with 100 virtual TechCoins (TC).
- Eight embedded problem statements from the supplied TechStack Wars brief: CivicFix, DocuMind, SkillSwap, StudyPilot, FoodBridge, TrustCert, SafeTrail, and UptimeRadar.
- Technology, resource, and power-up auction catalog.
- Server-side bidding rules: only registered team leaders can bid, bids must use increments of 5 TC, project ideas enforce their minimum stack reserve, and the same team cannot win multiple project ideas.
- Live-feeling auction updates by polling the API every 3.5 seconds.
- Leaderboard, bid history, team wallet, project details, and team invite code.
- Admin control room to close/reopen lots and reset the auction.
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

The API runs on port 10000 by default. Vite requests `/api` from the same origin in production; for local development, configure a Vite proxy if you want the frontend to call the backend without setting `VITE_API_URL`. Add this to `client/vite.config.js` under `server`: `proxy: { '/api': 'http://localhost:10000' }`.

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
   - **Build command:** `npm install && npm --prefix client install && npm --prefix client run build`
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
