'use strict';

// Default pack store. Packs are bought at a fixed price after a team wins its problem statement.
// Each problem statement lists the categories it needs; the team must buy at least one pack
// in every required category (they choose which one — e.g. MongoDB OR Supabase OR PostgreSQL).
//
// `contents` is shown before buying so teams can compare. `accessUrl` + `accessInstructions`
// are revealed only to teams that bought the pack: official starter templates / quickstarts and
// concrete setup steps. All links were checked to be live (Dec 2026).
//
// `stock` (null = unlimited) is set only where the organisers pay for or hand out a limited
// resource: LLM credits, the embeddings key, a Google Maps key and AWS S3 buckets.
// Everything else runs on the provider's free tier, so any number of teams can pick it.

const CATEGORIES = ['Tech stack', 'Database', 'Storage & media', 'Auth', 'AI', 'Maps & location', 'Realtime', 'Background jobs', 'Deployment', 'Charts & analytics'];

// Text of the old placeholder, so untouched packs in existing batches can be upgraded.
const LEGACY_PLACEHOLDER = 'Your instructor shares the starter repo link and setup guide here.';

const steps = (...lines) => lines.map((line, i) => `${i + 1}) ${line}`).join('\n');
const SECRETS = 'Keep keys in .env (add .env to .gitignore) and never put secret keys in frontend code.';

const defaultPacks = [
  // ---------- Tech stack ----------
  { slug: 'mern-stack', category: 'Tech stack', name: 'MERN Stack Pack', price: 10, description: 'React + Express + Node.js, ready for MongoDB.', contents: ['React (Vite) client with routing', 'Express REST API scaffold with error handling', 'JWT-ready auth middleware hook', 'Dev script running client and server together'],
    accessUrl: 'https://github.com/vitejs/vite/tree/main/packages/create-vite', docsUrl: 'https://react.dev/learn',
    accessInstructions: steps('Client: npm create vite@latest client -- --template react, then npm install.', 'Server: mkdir server && cd server && npm init -y && npm install express cors dotenv mongoose.', 'Follow the Express hello-world: https://expressjs.com/en/starter/installing/', 'Add a Vite proxy for /api to your Express port so the client can call the API.', SECRETS) },
  { slug: 'nextjs-fullstack', category: 'Tech stack', name: 'Next.js Full-stack Pack', price: 12, description: 'Next.js App Router with API routes in one project.', contents: ['Next.js App Router starter', 'Server actions and API route examples', 'Tailwind CSS set up', 'Deploy-ready config'],
    accessUrl: 'https://nextjs.org/docs/app/getting-started/installation', docsUrl: 'https://nextjs.org/docs',
    accessInstructions: steps('Run: npx create-next-app@latest (choose App Router, Tailwind, ESLint).', 'Put API code in app/api/<name>/route.js — no separate server needed.', 'Browse working examples: https://github.com/vercel/next.js/tree/canary/examples', 'Deploys to Vercel in one click.', SECRETS) },
  { slug: 'django-react', category: 'Tech stack', name: 'Django + React Pack', price: 10, description: 'Django REST Framework API with a React front end.', contents: ['Django REST Framework project', 'React (Vite) client wired to the API', 'Admin panel enabled', 'CORS and env config'],
    accessUrl: 'https://www.django-rest-framework.org/tutorial/quickstart/', docsUrl: 'https://www.django-rest-framework.org',
    accessInstructions: steps('python -m venv venv, activate it, then pip install django djangorestframework django-cors-headers.', 'Follow the DRF quickstart to create your first API.', 'Client: npm create vite@latest client -- --template react.', 'Enable django-cors-headers for http://localhost:5173.', 'Use python manage.py createsuperuser to get the admin panel.') },
  { slug: 'fastapi-react', category: 'Tech stack', name: 'FastAPI + React Pack', price: 10, description: 'Async Python API with a React front end.', contents: ['FastAPI project with routers', 'Pydantic models and validation', 'React (Vite) client', 'Auto-generated API docs at /docs'],
    accessUrl: 'https://github.com/fastapi/full-stack-fastapi-template', docsUrl: 'https://fastapi.tiangolo.com/tutorial/',
    accessInstructions: steps('Fastest path: use the official full-stack template (FastAPI + React) linked above.', 'Or minimal: pip install "fastapi[standard]" and run fastapi dev main.py.', 'Open http://127.0.0.1:8000/docs to test every endpoint.', 'Client: npm create vite@latest client -- --template react.', SECRETS) },

  // ---------- Database ----------
  { slug: 'mongodb-atlas', category: 'Database', name: 'MongoDB Atlas Pack', price: 8, description: 'Document database, great for flexible JSON data and geospatial queries.', contents: ['Atlas free-cluster setup guide', 'Mongoose schema examples', 'Indexes incl. 2dsphere geospatial', 'Seed-data script'],
    accessUrl: 'https://www.mongodb.com/docs/atlas/getting-started/', docsUrl: 'https://mongoosejs.com/docs/index.html',
    accessInstructions: steps('Create a free M0 cluster on MongoDB Atlas (one per team).', 'Database Access: add a user. Network Access: allow your IP (and Render\'s for deployment).', 'Copy the mongodb+srv connection string into .env as MONGODB_URI.', 'npm install mongoose and define your schemas; add a 2dsphere index for map queries.', SECRETS) },
  { slug: 'supabase', category: 'Database', name: 'Supabase Pack', price: 8, description: 'Hosted PostgreSQL with instant APIs, row-level security and realtime.', contents: ['Supabase project setup guide', 'SQL schema + row-level security examples', 'supabase-js client snippets', 'Realtime subscription example'],
    accessUrl: 'https://supabase.com/docs/guides/getting-started/quickstarts/reactjs', docsUrl: 'https://supabase.com/docs/guides/getting-started',
    accessInstructions: steps('Create a free project at supabase.com (one per team).', 'Build tables in the Table Editor or SQL editor; turn on Row Level Security.', 'npm install @supabase/supabase-js and use the project URL + anon key in the client.', 'Use the service-role key only on your server, never in the browser.', 'More examples: https://github.com/supabase/supabase/tree/master/examples') },
  { slug: 'postgres-neon', category: 'Database', name: 'PostgreSQL (Neon) Pack', price: 8, description: 'Serverless Postgres for relational data.', contents: ['Neon database setup guide', 'Prisma schema and migrations', 'Relational modelling examples', 'Connection pooling notes'],
    accessUrl: 'https://neon.com/docs/get-started/signing-up', docsUrl: 'https://www.prisma.io/docs/getting-started',
    accessInstructions: steps('Sign up for Neon and create a project; copy the pooled connection string.', 'npm install prisma @prisma/client, then npx prisma init.', 'Put the string in .env as DATABASE_URL, model your tables in schema.prisma.', 'Run npx prisma migrate dev to create tables.', SECRETS) },
  { slug: 'firebase-firestore', category: 'Database', name: 'Firebase Firestore Pack', price: 8, description: 'NoSQL document store with offline sync.', contents: ['Firebase project setup guide', 'Firestore data model examples', 'Security rules starter', 'Client SDK snippets'],
    accessUrl: 'https://firebase.google.com/docs/firestore/quickstart', docsUrl: 'https://firebase.google.com/docs/firestore',
    accessInstructions: steps('Create a Firebase project and add a Web app to get its config.', 'Create a Firestore database (start in test mode, then write security rules).', 'npm install firebase and initialise it with the web config.', 'Sample apps: https://github.com/firebase/quickstart-js', 'Tighten security rules before your demo.') },

  // ---------- Storage & media ----------
  { slug: 'aws-s3', category: 'Storage & media', name: 'AWS S3 Pack', price: 6, stock: 4, description: 'Object storage for files, PDFs and videos (organiser-provided bucket).', contents: ['A bucket + IAM user from the organisers', 'Pre-signed upload URL example', 'File-type and size validation', 'Lifecycle / cost notes'],
    accessUrl: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html', docsUrl: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/GetStartedWithS3.html',
    accessInstructions: steps('Your instructor sends your team lead a bucket name, region and IAM access key privately (limited stock because each needs an AWS account).', 'npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner.', 'Upload from the browser with a pre-signed URL created on your server.', 'Validate file type and size on the server before signing.', SECRETS) },
  { slug: 'imagekit', category: 'Storage & media', name: 'ImageKit Pack', price: 5, description: 'Image CDN with on-the-fly resizing and optimisation.', contents: ['ImageKit account setup guide', 'Server-side upload auth example', 'URL transformation examples', 'React image component'],
    accessUrl: 'https://github.com/imagekit-developer/imagekit-react', docsUrl: 'https://imagekit.io/docs/integration/react',
    accessInstructions: steps('Create a free ImageKit account; copy the URL endpoint, public key and private key.', 'npm install imagekitio-react (client) and imagekit (server).', 'Add a server route that returns upload authentication parameters; keep the private key on the server.', 'Use URL transformations (e.g. tr=w-400) for thumbnails.', SECRETS) },
  { slug: 'cloudinary', category: 'Storage & media', name: 'Cloudinary Pack', price: 5, description: 'Image and video upload, transformation and delivery.', contents: ['Cloudinary setup guide', 'Signed upload with Multer', 'Image/video transformation examples', 'Safe server-side credentials'],
    accessUrl: 'https://cloudinary.com/documentation/node_integration', docsUrl: 'https://cloudinary.com/documentation',
    accessInstructions: steps('Create a free Cloudinary account; copy cloud name, API key and API secret.', 'npm install cloudinary multer.', 'Receive the file with Multer on your server, then upload it with cloudinary.uploader.upload.', 'Store only the returned secure_url in your database.', SECRETS) },
  { slug: 'supabase-storage', category: 'Storage & media', name: 'Supabase Storage Pack', price: 5, description: 'File buckets with access policies, pairs well with Supabase DB.', contents: ['Bucket + policy setup', 'Upload/download snippets', 'Signed URL example', 'Image transformation notes'],
    accessUrl: 'https://supabase.com/docs/guides/storage', docsUrl: 'https://supabase.com/docs/guides/storage',
    accessInstructions: steps('In your Supabase project open Storage and create a bucket.', 'Add storage policies so only signed-in users can upload.', 'Upload with supabase.storage.from(bucket).upload(path, file).', 'Use createSignedUrl for private files.') },

  // ---------- Auth ----------
  { slug: 'jwt-rbac', category: 'Auth', name: 'JWT + Role-Based Auth Kit', price: 5, description: 'Roll-your-own login with roles.', contents: ['Register/login endpoints', 'bcrypt password hashing', 'JWT middleware', 'Role-check middleware (admin/user)'],
    accessUrl: 'https://www.npmjs.com/package/jsonwebtoken', docsUrl: 'https://www.jwt.io/introduction',
    accessInstructions: steps('npm install jsonwebtoken bcryptjs.', 'Hash passwords with bcrypt on register; never store plain passwords.', 'On login, sign a JWT with a long random JWT_SECRET from .env (expiresIn: "7d").', 'Write a middleware that verifies the Bearer token and another that checks req.user.role.', SECRETS) },
  { slug: 'clerk', category: 'Auth', name: 'Clerk Auth Pack', price: 6, description: 'Hosted sign-in UI with social logins.', contents: ['Clerk app setup guide', 'Prebuilt sign-in/sign-up components', 'Protected routes example', 'Backend session verification'],
    accessUrl: 'https://clerk.com/docs/quickstarts/react', docsUrl: 'https://clerk.com/docs',
    accessInstructions: steps('Create a free Clerk application and choose your sign-in methods.', 'npm install @clerk/clerk-react and wrap your app in <ClerkProvider>.', 'Use <SignIn/>, <SignedIn/> and <SignedOut/> to protect pages.', 'Verify the session token on your backend before trusting a user.', SECRETS) },
  { slug: 'firebase-auth', category: 'Auth', name: 'Firebase Auth Pack', price: 5, description: 'Email, Google and phone sign-in.', contents: ['Firebase Auth setup', 'Google sign-in example', 'ID-token verification on the server', 'Role claims example'],
    accessUrl: 'https://firebase.google.com/docs/auth/web/start', docsUrl: 'https://firebase.google.com/docs/auth',
    accessInstructions: steps('In your Firebase project enable Email/Password and Google sign-in.', 'npm install firebase; use signInWithPopup for Google.', 'Send the ID token to your server and verify it with the firebase-admin SDK.', 'Store roles as custom claims or in your database.') },

  // ---------- AI ----------
  { slug: 'llm-credits', category: 'AI', name: 'LLM API Credits Pack', price: 20, stock: 4, description: 'Organiser-funded LLM API access for this event (limited).', contents: ['API key or proxy URL from the organisers', 'Prompt + response examples', 'Streaming response helper', 'Rate-limit and cost guardrails'],
    accessUrl: '', docsUrl: '',
    accessInstructions: steps('Your instructor sends your team lead an API key or proxy URL privately for this event (limited stock: the organisers pay for usage).', 'Put it in your SERVER .env as LLM_API_KEY. Call the model only from your backend, never from the browser.', 'Add a per-user rate limit and a max-tokens cap so you do not burn the team budget.', 'Have a fallback message when the API fails, so your demo never breaks.') },
  { slug: 'vector-search', category: 'AI', name: 'Embeddings + Vector Search Pack', price: 15, stock: 4, description: 'RAG building blocks (uses the organisers\' embeddings key).', contents: ['Chunking helper', 'Embedding generation example', 'Vector index setup (Atlas Vector / pgvector)', 'Top-k retrieval with citations'],
    accessUrl: 'https://www.mongodb.com/docs/atlas/atlas-vector-search/vector-search-overview/', docsUrl: 'https://github.com/pgvector/pgvector',
    accessInstructions: steps('Your instructor sends your team lead an embeddings API key privately (limited stock).', 'Split documents into ~500-token chunks with overlap and keep page numbers.', 'Store vectors in MongoDB Atlas Vector Search or Postgres pgvector (both linked).', 'Retrieve the top 3-5 chunks and show them as citations next to each answer.', SECRETS) },
  { slug: 'vision-ocr', category: 'AI', name: 'Vision / OCR Pack', price: 15, description: 'Extract text from images and scans with Tesseract.js (free, runs locally).', contents: ['Tesseract.js setup', 'Sample OCR response handling', 'Image pre-processing tips', 'Confidence-score handling'],
    accessUrl: 'https://github.com/naptha/tesseract.js', docsUrl: 'https://github.com/naptha/tesseract.js',
    accessInstructions: steps('npm install tesseract.js (works in Node and in the browser, no API key needed).', 'Run recognition on the uploaded image and read data.text and data.confidence.', 'Let users correct low-confidence text before saving it.', 'Pre-process photos (grayscale, higher contrast) for better accuracy.') },

  // ---------- Maps & location ----------
  { slug: 'leaflet-geo', category: 'Maps & location', name: 'Leaflet + Geospatial Pack', price: 10, description: 'Free maps with pins, areas and nearby queries.', contents: ['React-Leaflet map component', 'Drop-pin and draw-polygon examples', 'Nearby / within-area queries', 'Browser geolocation helper'],
    accessUrl: 'https://react-leaflet.js.org/docs/start-introduction/', docsUrl: 'https://leafletjs.com/examples/quick-start/',
    accessInstructions: steps('npm install leaflet react-leaflet and import leaflet/dist/leaflet.css.', 'Use OpenStreetMap tiles (free, keep the attribution).', 'Get the user\'s position with navigator.geolocation.getCurrentPosition.', 'Store points as GeoJSON and query "nearby" with MongoDB $near or PostGIS.') },
  { slug: 'google-maps', category: 'Maps & location', name: 'Google Maps Pack', price: 12, stock: 3, description: 'Google Maps, Places and Directions (organiser-provided key, limited).', contents: ['Restricted API key from the organisers', 'Map + markers component', 'Places autocomplete', 'Directions example'],
    accessUrl: 'https://developers.google.com/maps/documentation/javascript/overview', docsUrl: 'https://developers.google.com/maps/documentation',
    accessInstructions: steps('Your instructor sends your team lead a Google Maps API key privately (limited stock: it needs a billing account).', 'The key is restricted to your domains: tell the instructor your localhost and deploy URLs.', 'Load the Maps JavaScript API and add markers; use Places Autocomplete for addresses.', 'Never commit the key to GitHub.') },

  // ---------- Realtime ----------
  { slug: 'socketio', category: 'Realtime', name: 'Socket.IO Realtime Pack', price: 10, description: 'Live updates between users.', contents: ['Socket.IO server + client setup', 'Rooms and broadcast examples', 'Reconnect handling', 'Auth on socket connect'],
    accessUrl: 'https://github.com/socketio/chat-example', docsUrl: 'https://github.com/socketio/socket.io/tree/main/examples',
    accessInstructions: steps('Start from the official chat example linked above.', 'npm install socket.io (server) and socket.io-client (client).', 'Attach Socket.IO to your Express HTTP server; use rooms per item/user.', 'Send the JWT in the connection auth and verify it on connect.', 'On Render keep a single instance, or add the Redis adapter to scale.') },
  { slug: 'pusher', category: 'Realtime', name: 'Pusher Channels Pack', price: 8, description: 'Hosted realtime channels, no socket server needed.', contents: ['Pusher app setup', 'Publish from the server', 'Subscribe in React', 'Private channel auth'],
    accessUrl: 'https://pusher.com/docs/channels/getting_started/javascript/', docsUrl: 'https://pusher.com/docs/channels/',
    accessInstructions: steps('Create a free Pusher Channels app; copy app id, key, secret and cluster.', 'npm install pusher (server) and pusher-js (client).', 'Trigger events from your server after each change; subscribe in the client.', 'Use private channels with an auth endpoint for per-user data.', SECRETS) },

  // ---------- Background jobs ----------
  { slug: 'bullmq-redis', category: 'Background jobs', name: 'BullMQ + Redis Jobs Pack', price: 10, description: 'Queues, retries and scheduled workers.', contents: ['Redis (Upstash) setup', 'BullMQ queue + worker', 'Retry and backoff example', 'Repeatable (cron) jobs'],
    accessUrl: 'https://docs.bullmq.io', docsUrl: 'https://upstash.com/docs/redis/overall/getstarted',
    accessInstructions: steps('Create a free Redis database on Upstash; copy the rediss:// URL into .env.', 'npm install bullmq ioredis.', 'Create a Queue in your API and a Worker process that handles jobs.', 'Use attempts + backoff for retries, and repeatable jobs for scheduled checks.', 'Examples: https://github.com/upstash/examples') },
  { slug: 'cron-email', category: 'Background jobs', name: 'Cron + Email Pack', price: 8, description: 'Scheduled tasks and transactional email.', contents: ['node-cron scheduler', 'Email provider setup (Resend)', 'HTML email template', 'Failure logging'],
    accessUrl: 'https://resend.com/docs/send-with-nodejs', docsUrl: 'https://www.npmjs.com/package/node-cron',
    accessInstructions: steps('npm install node-cron resend.', 'Create a free Resend account and API key; send test emails to your own address.', 'Schedule jobs with cron.schedule("*/5 * * * *", fn).', 'Log failures and retry; on Render free plans the server sleeps, so prefer a paid instance or a cron service for demos.', SECRETS) },

  // ---------- Deployment ----------
  { slug: 'render-vercel', category: 'Deployment', name: 'Render + Vercel Deploy Pack', price: 5, description: 'Ship the API and the front end on free tiers.', contents: ['Render web service guide', 'Vercel front-end guide', 'Environment variables checklist', 'Custom domain notes'],
    accessUrl: 'https://render.com/docs/deploy-node-express-app', docsUrl: 'https://vercel.com/docs/frameworks/vite',
    accessInstructions: steps('Push your code to GitHub.', 'API: create a Render Web Service, set build/start commands and all .env values in Environment.', 'Front end: import the repo on Vercel and set VITE_API_URL to your Render URL.', 'Allow your Vercel domain in the API\'s CORS settings.', 'Open both URLs before the demo: free services sleep when idle.') },
  { slug: 'docker', category: 'Deployment', name: 'Docker Pack', price: 6, description: 'Containerise and run anywhere.', contents: ['Dockerfile for API and client', 'docker-compose with database', 'Multi-stage build', 'Health checks'],
    accessUrl: 'https://docs.docker.com/get-started/', docsUrl: 'https://docs.docker.com',
    accessInstructions: steps('Install Docker Desktop.', 'Write a multi-stage Dockerfile: build the client, then run the API with node.', 'Add docker-compose.yml with your API and database services.', 'docker compose up --build, then deploy the image to Render or any container host.') },

  // ---------- Charts & analytics ----------
  { slug: 'charts-dashboard', category: 'Charts & analytics', name: 'Charts Dashboard Pack', price: 8, description: 'Dashboards and aggregation.', contents: ['Recharts components', 'Aggregation pipeline examples', 'KPI tile components', 'CSV export helper'],
    accessUrl: 'https://recharts.github.io/en-US/guide/', docsUrl: 'https://github.com/recharts/recharts',
    accessInstructions: steps('npm install recharts.', 'Compute totals on the server (MongoDB aggregate / SQL GROUP BY), not in the browser.', 'Render BarChart / LineChart inside a ResponsiveContainer.', 'Add KPI tiles for the 3-4 numbers judges care about.') }
].map(pack => ({ stock: null, docsUrl: '', accessUrl: '', ...pack }));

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

module.exports = { CATEGORIES, defaultPacks, requiredCategoriesBySlug, DEFAULT_REQUIRED, LEGACY_PLACEHOLDER };
