# Frontend

React + Vite + TypeScript client for the fitness tracker.

## Tech Stack

- React 19
- React Router
- Vite
- TypeScript
- Firebase Authentication

## Setup

Copy the entries from [`.env.example`](.env.example) into the repository root
`.env`. Vite's `envDir` points to that directory. Fill the four
`VITE_FIREBASE_*` settings from the web app registered in the
[backend's Firebase project](../backend/README.md#firebase-authentication).
Only use public web configuration in `VITE_*` variables. Restart Vite after edits.

From `frontend/`, install the dependencies.

```bash
npm install
```

## Run

```bash
npm run dev
```

Other scripts:

- `npm run build`
- `npm run preview`
- `npm run lint`

## API Configuration

`src/services/api.ts` uses `VITE_API_BASE_URL` when set and falls back to
`/api`. For a backend running on port 5000, use the following setting.

```bash
# .env in the repo root
VITE_API_BASE_URL=http://localhost:5000/api
```

When the API and frontend are deployed on the same Vercel project, use
`/api` (or the deployed frontend origin plus `/api`). Socket.IO connects to
the Vercel WebSocket function at `/api/socket/socket.io`; local development
continues to use the backend's `/socket.io` endpoint. See the
[Vercel deployment guide](../backend/README.md#deploying-the-api-and-socketio-on-vercel)
for PostgreSQL realtime and server environment settings.

## Key Features

- Google sign-in, email and password registration, email verification and password reset
- Profile selection for accounts that own multiple user or trainer profiles
- Authenticated role-based routing
- Progress updates and history
- AI-generated plan, diet, and supplement sections
- Chatbot window for AI coaching
- Day-wise workout plan display in the plan section

## Sign in and choose a profile

1. On `/login` or `/register`, select **Continue with Google** and choose an
   account in the popup. First-time users can edit their name and choose
   User or Trainer before creating their profile.
2. For email and password registration, use **Sign up**, follow the verification
   link and return to **Login**. Use **Set or reset password** for recovery.
3. Choose a profile when prompted. Each profile keeps its own role, data and
   conversation history.

The client submits a Firebase ID token to `POST /api/auth/firebase` to load
the account's profiles. Protected requests use `Authorization: Bearer <idToken>`
and `X-Profile-Id: <profileId>`. Socket.IO receives `{ token, profileId }` in
the handshake's `auth` object. See the [API contract](../backend/README.md#authentication-api).

## Notes

- Plan items include a `day` field and are arranged Monday to Sunday in UI.
