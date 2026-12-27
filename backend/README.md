# Backend (API)

Express + Prisma API for the fitness tracker.

## Tech Stack

- Node.js + TypeScript
- Express
- Prisma (PostgreSQL)
- Firebase Authentication
- Google Generative AI
- Google Calendar API (Google Meet call scheduling)
- Zod validation

## Required Environment Variables

Combine [the API template](.env.example) and [the web app template](../frontend/.env.example)
in a single `.env` file in the repository root. The API loads it through dotenv
in `src/config/env.ts`. Vite reads the same directory.

- Set `DATABASE_URL` for application connections and `DIRECT_URL` for a direct,
  unpooled connection to the same database. These can match for local PostgreSQL.
- Supply `GOOGLE_API_KEY` and `SPOONACULAR_API_KEY` for the AI and food services.
- For local development, use `PORT=5000`, `FRONTEND_URL=http://localhost:5173`
  and `VITE_API_BASE_URL=http://localhost:5000/api`.
- For call scheduling, configure `GOOGLE_CALENDAR_CLIENT_ID`,
  `GOOGLE_CALENDAR_CLIENT_SECRET`, `GOOGLE_CALENDAR_REFRESH_TOKEN` and
  optionally `GOOGLE_CALENDAR_ID=primary`.
- On Vercel, Socket.IO uses PostgreSQL for cross-instance messages. Set
  `DIRECT_URL` to a direct or session-pooled PostgreSQL connection that
  supports LISTEN/NOTIFY. A separate `REALTIME_DATABASE_URL` can override it.
  If the database uses a private CA, provide `REALTIME_DATABASE_CA` as a PEM
  certificate with line breaks encoded as `\n`. Local development uses the
  in-memory adapter unless `REALTIME_DATABASE_URL` is set.

## Firebase Authentication

1. Create a Firebase project and enable **Google** and **Email/Password** under
   **Authentication → Sign-in method**. For Google, select the project's
   support email and save. Keep one Firebase account per email address.
   Under **Authentication → Settings →
   Authorized domains**, include `localhost` for development and the deployed
   web app's hostname for production.
2. Register a web app in that project. Fill the four `VITE_FIREBASE_*` settings
   in the root `.env` with its web configuration. Set `FIREBASE_PROJECT_ID` to
   the same value as `VITE_FIREBASE_PROJECT_ID`.
3. In Firebase Console, open **Project settings → Service accounts → Generate
   new private key**. Store the downloaded JSON file outside the repository.
   Locally, set `GOOGLE_APPLICATION_CREDENTIALS` to its absolute path. On
   Vercel, set `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` from the
   service-account JSON instead; encode private-key line breaks as `\n`.
   Keep private credentials out of all `VITE_*` variables. Firebase Admin
   needs access to read Firebase Auth users and, for optional provisioning,
   create users.
4. Apply the [database migrations](#setup) and restart both servers.

### Authentication API

Firebase handles Google sign-in, passwords, email verification and password
resets. Both login methods use the same Firebase ID token flow. The Google
OAuth credentials stay with Firebase and the browser.
The API checks token validity and revocation through Firebase Admin and
requires a verified email. It uses the Firebase ID token directly throughout
the session. Remove any obsolete `JWT_SECRET` from the environment.

- `POST /api/auth/firebase` takes a JSON body with `idToken` and optional
  `name` and `role` fields. It returns `{ profiles }` with each profile's
  `id`, `name`, `email` and `role`. If it returns `{ "requiresRegistration": true }`,
  resubmit with a name and the role `USER` or `TRAINER`. Existing profiles keep
  their original roles.
- Send `Authorization: Bearer <idToken>` and `X-Profile-Id: <profileId>` on
  protected HTTP requests. Use the selected profile's database ID.
- Set the Socket.IO handshake's `auth` to `{ token: idToken, profileId }`.
  The API checks that the profile belongs to the verified identity for
  both HTTP and Socket.IO.
- Join a conversation with `JOIN_CONVERSATION`; the server only joins a room
  after verifying membership. `SEND_MESSAGE` persists the message before
  broadcasting `message_received` and acknowledging success. Presence and
  typing events are scoped to conversations the authenticated profile belongs
  to; clients should reload history after reconnecting.

### Existing accounts

The `20261227160000_firebase_profiles` migration separates Firebase logins
from user and trainer profiles. It preserves profile IDs and their existing
relationships. If two existing addresses differ only by case or surrounding
whitespace, the migration stops so the owners can be resolved separately.

By default, users sign up in Firebase with the email already on their profile
or log in if they already have a Firebase account. The first verified sign-in
links the matching legacy profile and removes its old password hash. A later
verified change to the linked Firebase email updates all profiles on that login.

#### Optional assignment to one login

Use this only when **one owner should control every remaining unlinked legacy
profile**, including trainer profiles. Eligible profiles have a legacy password
hash and no Firebase UID. The owner can open each profile's data and messages.

From `backend/`, replace `owner@example.com` with the destination address and
`N` with the exact number of eligible profiles. First review the dry run.

```bash
npm run firebase:assign-profiles -- --email owner@example.com --expected-count N
```

To apply that assignment, repeat the command with `--apply`.

```bash
npm run firebase:assign-profiles -- --email owner@example.com --expected-count N --apply
```

The script saves each original profile ID, role and email in
`~/.fitness-tracker/backups/`. It reuses an enabled Firebase user or creates
one with a random password, then reassigns the profiles and clears their old
password hashes in a database transaction. It sends no emails. If the database
transaction fails after provisioning, retrying reuses the Firebase user.

For a newly provisioned login, select **Continue with Google** and choose
the Google account with the destination address. To use a password, select
**Set or reset password** and complete email verification if prompted.

## Google Meet call scheduling

Scheduling creates a 60-minute Google Calendar event in the shared account's
calendar, generates a Google Meet link, and emails invitations to both the
trainer and client using their verified Firebase profile emails. Either member
of an active trainer-client assignment can schedule the call. Times are
selected in the scheduler's local time zone. The Meet conference is checked
before the event and link are saved.

1. In Google Cloud Console, enable the Google Calendar API and create a
   **Desktop app** OAuth client. Add the client ID and secret to the repo root
   `.env` (the file is git-ignored):

   ```bash
   GOOGLE_CALENDAR_CLIENT_ID=...
   GOOGLE_CALENDAR_CLIENT_SECRET=...
   GOOGLE_CALENDAR_ID=primary
   ```

2. From the `backend` directory, run `npm run google-calendar:auth` and open
   the printed URL. Sign in with the shared calendar account. Copy the
   resulting `GOOGLE_CALENDAR_REFRESH_TOKEN` into the repo root `.env` and
   your deployment's secret settings. Never commit or share the refresh token.
3. Apply the [database migrations](#setup) from the `backend` directory.
4. Restart the backend.

Until the Calendar OAuth settings are present, call scheduling returns a
configuration error; chat and the rest of the API remain available.

## Deploying the API and Socket.IO on Vercel

Vercel Functions support Socket.IO over WebSockets when the Socket.IO endpoint
exports its HTTP server. This project serves REST under `/api/*` and the
WebSocket transport under `/api/socket/socket.io`. The client uses WebSocket
transport only on Vercel and reconnects after function restarts. Vercel Hobby
limits a function invocation to 300 seconds, so a live connection will be
interrupted and re-established periodically.

Vercel can route a connection to a different function instance after a
reconnect. PostgreSQL stores the message history and distributes chat, typing,
and presence events between instances using LISTEN/NOTIFY. Run migrations before
starting the deployment to create the Socket.IO attachment table. Use a direct
or session-pooled connection for `DIRECT_URL` or `REALTIME_DATABASE_URL`.
Transaction poolers do not support persistent LISTEN subscriptions. Set
`REALTIME_DATABASE_CA` to the database root certificate (downloaded from
Supabase Database settings) to enable certificate and hostname verification.
With only `sslmode=require`, PostgreSQL traffic is encrypted without verifying
the server certificate, matching libpq's `require` behavior.
`REDIS_URL` remains an optional alternative when Redis is available.

Configure the Vercel project with the repository root as its root directory and
the checked-in `vercel.json` build/install settings. Set these server-side
environment variables in each environment that should run the API:

- `DATABASE_URL`, `DIRECT_URL`, `FIREBASE_PROJECT_ID`,
  `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`,
  `GOOGLE_API_KEY` and `SPOONACULAR_API_KEY`
- `FRONTEND_URL` to the exact deployed frontend origin, for example
  `https://strengthly.example`; use `CORS_ORIGINS` for additional exact
  comma-separated origins such as trusted Preview domains
- The `GOOGLE_CALENDAR_*` variables when call scheduling is enabled

Set the public `VITE_FIREBASE_*` values and, if needed,
`VITE_API_BASE_URL=https://<frontend-domain>/api` for the frontend build.
Vercel's deployment URL is also allowed automatically. Never set service
account or database credentials as `VITE_*` variables. For Firebase Preview
sign-in, add the Preview hostname to Firebase Authentication's authorized
domains.

Before promoting to Production, deploy a Preview and verify the health route,
Firebase sign-in, an authenticated WebSocket handshake, messages between two
profiles, reconnect/message-history recovery and presence. Monitor Function
invocation duration and PostgreSQL connection usage; Hobby connections are not permanent.

## Setup

Use Node.js 20.19 or a compatible newer release. From `backend/`, load the
root environment for Prisma and apply the checked-in migrations.

```bash
npm install
node --env-file=../.env node_modules/prisma/build/index.js generate
node --env-file=../.env node_modules/prisma/build/index.js migrate deploy
```

## Run

```bash
npm run dev
```

Other scripts:

- `npm run build`
- `npm run start`
- `npm run prisma:studio`
- `npm run prisma:migrate`

## API Base

All routes are mounted under:

`/api`

Health check:

`GET /api/health`

## Route Groups

- `/api/auth`
- `/api/users`
- `/api/trainers`
- `/api/progress`
- `/api/plans`
- `/api/diet`
- `/api/supplements`
- `/api/messages`
- `/api/calls`
- `/api/ai`
- `/api/rules`

## AI and Embeddings

Embeddings are stored in `DocumentEmbedding`.

Shared embedding access lives in:

`src/services/embeddingStore.service.ts`

Used by plan/diet/supplement/chatbot services to fetch by source (`progress`, `routine`, `diet`, `plan`, `supplement`, and chat session sources).

## Workout plan generation

The [workout prompt](src/docs/prompts/workoutPlan.prompt.ts) uses the user's activity, latest progress and previous routine. Frequency defaults to three days and is limited to one through seven days per week. Missing or nonpositive durations default to 45 minutes.

Gemini returns training sessions only. The backend checks the session count, weekdays, exercise fields and timing before adding rest days. The saved plan and API response contain seven days from Monday through Sunday. A training day looks like this.

```json
{
  "day": "Monday",
  "focus": "Walk and jog",
  "workouts": [
    { "workoutName": "Warm-up walk", "setsReps": "4 min", "notes": "Start at a comfortable pace." },
    { "workoutName": "Jog and walk", "setsReps": "6 x (60 sec + 60 sec)", "notes": "Alternate easy jogging and walking." },
    { "workoutName": "Cooldown walk", "setsReps": "4 min", "notes": "Gradually slow down." }
  ]
}
```

Rest days use `"focus": "Rest"` and an empty `workouts` array. Strength sessions use the same fields for sets, reps, rest and technique cues. Actual lifting time depends on the person's pace.
