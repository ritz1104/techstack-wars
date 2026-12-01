'use strict';

// Default pack store. Packs are bought at a fixed price after a team wins its problem statement.
// Each problem statement lists the categories it needs; the team must buy at least one pack
// in every required category (they choose which one — e.g. MongoDB OR Supabase OR PostgreSQL).
//
// `contents` is shown before buying, so teams can compare. `accessInstructions` / `accessUrl`
// are revealed only to teams that bought the pack — replace the placeholders with your real
// starter repos, setup guides and credentials before the event (Excel template → Packs sheet).

const CATEGORIES = ['Tech stack', 'Database', 'Storage & media', 'Auth', 'AI', 'Maps & location', 'Realtime', 'Background jobs', 'Deployment', 'Charts & analytics'];

const ACCESS = 'Your instructor shares the starter repo link and setup guide here. Clone it, follow the README, and keep secrets in .env (never commit them).';

const defaultPacks = [
  // Tech stack
  { slug: 'mern-stack', category: 'Tech stack', name: 'MERN Stack Pack', price: 10, description: 'React + Express + Node.js with MongoDB-ready structure.', contents: ['React (Vite) client with routing', 'Express REST API scaffold with error handling', 'JWT-ready auth middleware hook', 'Dev script running client and server together'], docsUrl: 'https://react.dev' },
  { slug: 'nextjs-fullstack', category: 'Tech stack', name: 'Next.js Full-stack Pack', price: 12, description: 'Next.js App Router with API routes in one project.', contents: ['Next.js App Router starter', 'Server actions and API route examples', 'Tailwind CSS set up', 'Deploy-ready config'], docsUrl: 'https://nextjs.org/docs' },
  { slug: 'django-react', category: 'Tech stack', name: 'Django + React Pack', price: 10, description: 'Django REST Framework API with a React front end.', contents: ['Django REST Framework project', 'React (Vite) client wired to the API', 'Admin panel enabled', 'CORS and env config'], docsUrl: 'https://www.django-rest-framework.org' },
  { slug: 'fastapi-react', category: 'Tech stack', name: 'FastAPI + React Pack', price: 10, description: 'Async Python API with a React front end.', contents: ['FastAPI project with routers', 'Pydantic models and validation', 'React (Vite) client', 'Auto-generated API docs at /docs'], docsUrl: 'https://fastapi.tiangolo.com' },
  // Database
  { slug: 'mongodb-atlas', category: 'Database', name: 'MongoDB Atlas Pack', price: 8, description: 'Document database, great for flexible JSON data and geospatial queries.', contents: ['Atlas free-cluster setup guide', 'Mongoose schema examples', 'Indexes incl. 2dsphere geospatial', 'Seed-data script'], docsUrl: 'https://www.mongodb.com/docs/atlas/' },
  { slug: 'supabase', category: 'Database', name: 'Supabase Pack', price: 8, description: 'Hosted PostgreSQL with instant APIs, row-level security and realtime.', contents: ['Supabase project setup guide', 'SQL schema + row-level security examples', 'supabase-js client snippets', 'Realtime subscription example'], docsUrl: 'https://supabase.com/docs' },
  { slug: 'postgres-neon', category: 'Database', name: 'PostgreSQL (Neon) Pack', price: 8, description: 'Serverless Postgres for relational data.', contents: ['Neon database setup guide', 'Prisma schema and migrations', 'Relational modelling examples', 'Connection pooling notes'], docsUrl: 'https://neon.tech/docs' },
  { slug: 'firebase-firestore', category: 'Database', name: 'Firebase Firestore Pack', price: 8, description: 'NoSQL document store with offline sync.', contents: ['Firebase project setup guide', 'Firestore data model examples', 'Security rules starter', 'Client SDK snippets'], docsUrl: 'https://firebase.google.com/docs/firestore' },
  // Storage & media
  { slug: 'aws-s3', category: 'Storage & media', name: 'AWS S3 Pack', price: 6, description: 'Object storage for files, PDFs and videos.', contents: ['Bucket + IAM user setup guide', 'Pre-signed upload URL example', 'File-type and size validation', 'Lifecycle / cost notes'], docsUrl: 'https://docs.aws.amazon.com/s3/' },
  { slug: 'imagekit', category: 'Storage & media', name: 'ImageKit Pack', price: 5, description: 'Image CDN with on-the-fly resizing and optimisation.', contents: ['ImageKit account setup guide', 'Server-side upload auth example', 'URL transformation examples', 'React image component'], docsUrl: 'https://docs.imagekit.io' },
  { slug: 'cloudinary', category: 'Storage & media', name: 'Cloudinary Pack', price: 5, description: 'Image and video upload, transformation and delivery.', contents: ['Cloudinary setup guide', 'Signed upload with Multer', 'Image/video transformation examples', 'Safe server-side credentials'], docsUrl: 'https://cloudinary.com/documentation' },
  { slug: 'supabase-storage', category: 'Storage & media', name: 'Supabase Storage Pack', price: 5, description: 'File buckets with access policies, pairs well with Supabase DB.', contents: ['Bucket + policy setup', 'Upload/download snippets', 'Signed URL example', 'Image transformation notes'], docsUrl: 'https://supabase.com/docs/guides/storage' },
  // Auth
  { slug: 'jwt-rbac', category: 'Auth', name: 'JWT + Role-Based Auth Kit', price: 5, description: 'Roll-your-own login with roles.', contents: ['Register/login endpoints', 'bcrypt password hashing', 'JWT middleware', 'Role-check middleware (admin/user)'], docsUrl: 'https://jwt.io/introduction' },
  { slug: 'clerk', category: 'Auth', name: 'Clerk Auth Pack', price: 6, description: 'Hosted sign-in UI with social logins.', contents: ['Clerk app setup guide', 'Prebuilt sign-in/sign-up components', 'Protected routes example', 'Backend session verification'], docsUrl: 'https://clerk.com/docs' },
  { slug: 'firebase-auth', category: 'Auth', name: 'Firebase Auth Pack', price: 5, description: 'Email, Google and phone sign-in.', contents: ['Firebase Auth setup', 'Google sign-in example', 'ID-token verification on the server', 'Role claims example'], docsUrl: 'https://firebase.google.com/docs/auth' },
  // AI
  { slug: 'llm-credits', category: 'AI', name: 'LLM API Credits Pack', price: 20, description: 'Organizer-approved LLM API access (or a mock endpoint).', contents: ['API key / proxy access instructions', 'Prompt + response examples', 'Streaming response helper', 'Rate-limit and cost guardrails'] },
  { slug: 'vector-search', category: 'AI', name: 'Embeddings + Vector Search Pack', price: 15, description: 'RAG building blocks.', contents: ['Chunking helper', 'Embedding generation example', 'Vector index setup (Atlas Vector / pgvector)', 'Top-k retrieval with citations'] },
  { slug: 'vision-ocr', category: 'AI', name: 'Vision / OCR Pack', price: 15, description: 'Extract text from images and scans.', contents: ['OCR endpoint access', 'Sample OCR response fixture', 'Image pre-processing tips', 'Confidence-score handling'] },
  // Maps & location
  { slug: 'leaflet-geo', category: 'Maps & location', name: 'Leaflet + Geospatial Pack', price: 10, description: 'Free maps with pins, areas and nearby queries.', contents: ['React-Leaflet map component', 'Drop-pin and draw-polygon examples', 'Nearby / within-area queries', 'Browser geolocation helper'], docsUrl: 'https://leafletjs.com' },
  { slug: 'google-maps', category: 'Maps & location', name: 'Google Maps Pack', price: 12, description: 'Google Maps, Places and Directions.', contents: ['API key setup with restrictions', 'Map + markers component', 'Places autocomplete', 'Directions example'], docsUrl: 'https://developers.google.com/maps' },
  // Realtime
  { slug: 'socketio', category: 'Realtime', name: 'Socket.IO Realtime Pack', price: 10, description: 'Live updates between users.', contents: ['Socket.IO server + client setup', 'Rooms and broadcast examples', 'Reconnect handling', 'Auth on socket connect'], docsUrl: 'https://socket.io/docs/v4/' },
  { slug: 'pusher', category: 'Realtime', name: 'Pusher Channels Pack', price: 8, description: 'Hosted realtime channels, no socket server needed.', contents: ['Pusher app setup', 'Publish from the server', 'Subscribe in React', 'Private channel auth'], docsUrl: 'https://pusher.com/docs/channels' },
  // Background jobs
  { slug: 'bullmq-redis', category: 'Background jobs', name: 'BullMQ + Redis Jobs Pack', price: 10, description: 'Queues, retries and scheduled workers.', contents: ['Redis (Upstash) setup', 'BullMQ queue + worker', 'Retry and backoff example', 'Repeatable (cron) jobs'], docsUrl: 'https://docs.bullmq.io' },
  { slug: 'cron-email', category: 'Background jobs', name: 'Cron + Email Pack', price: 8, description: 'Scheduled tasks and transactional email.', contents: ['node-cron scheduler', 'Email provider setup (Resend/Nodemailer)', 'HTML email template', 'Failure logging'] },
  // Deployment
  { slug: 'render-vercel', category: 'Deployment', name: 'Render + Vercel Deploy Pack', price: 5, description: 'Ship the API and the front end on free tiers.', contents: ['Render web service guide', 'Vercel front-end guide', 'Environment variables checklist', 'Custom domain notes'] },
  { slug: 'docker', category: 'Deployment', name: 'Docker Pack', price: 6, description: 'Containerise and run anywhere.', contents: ['Dockerfile for API and client', 'docker-compose with database', 'Multi-stage build', 'Health checks'] },
  // Charts & analytics
  { slug: 'charts-dashboard', category: 'Charts & analytics', name: 'Charts Dashboard Pack', price: 8, description: 'Dashboards and aggregation.', contents: ['Recharts components', 'Aggregation pipeline examples', 'KPI tile components', 'CSV export helper'] }
].map(pack => ({ accessInstructions: ACCESS, accessUrl: '', docsUrl: '', ...pack }));

// Which categories each built-in problem statement needs.
const requiredCategoriesBySlug = {
  civicfix: ['Tech stack', 'Database', 'Storage & media', 'Auth', 'Maps & location'],
  documind: ['Tech stack', 'Database', 'Storage & media', 'AI'],
  skillswap: ['Tech stack', 'Database', 'Auth'],
  studypilot: ['Tech stack', 'Database', 'Storage & media', 'AI'],
  foodbridge: ['Tech stack', 'Database', 'Maps & location', 'Realtime'],
  trustcert: ['Tech stack', 'Database', 'Auth'],
  safetrail: ['Tech stack', 'Database', 'Maps & location', 'Realtime'],
  uptimeradar: ['Tech stack', 'Database', 'Background jobs']
};

// Problem statements created before categories existed fall back to this.
const DEFAULT_REQUIRED = ['Tech stack', 'Database'];

module.exports = { CATEGORIES, defaultPacks, requiredCategoriesBySlug, DEFAULT_REQUIRED };
