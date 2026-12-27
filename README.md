# Fitness Tracker

This monorepo contains the fitness tracker and its API.

- `frontend` (React + Vite + TypeScript)
- `backend` (Express + Prisma + TypeScript)
- Firebase Authentication with Google and email/password sign-in

## Project Structure

```text
fitness-tracker/
  backend/
  frontend/
```

## Quick Start

Use Node.js 20.19 or a compatible newer release and a PostgreSQL database with pgvector.

1. Enable **Google** and **Email/Password** in Firebase Authentication, authorize `localhost`
   and register a web app. Follow the [Firebase setup guide](backend/README.md#firebase-authentication)
   to configure Firebase Admin for the same project.
2. Combine [backend/.env.example](backend/.env.example) and
   [frontend/.env.example](frontend/.env.example) in **one `.env` file in the
   repository root**. Fill in the database URLs, API keys, Firebase web app
   settings and absolute path to the private service account file.
3. From the repository root, install dependencies and start the API.

```bash
cd backend
npm install
node --env-file=../.env node_modules/prisma/build/index.js generate
node --env-file=../.env node_modules/prisma/build/index.js migrate deploy
npm run dev
```

4. In a second terminal, start the frontend from the repository root.

```bash
cd frontend
npm install
npm run dev
```

Open [Login](http://localhost:5173/login) or [Sign up](http://localhost:5173/register)
and select **Continue with Google**. New users confirm a name and role.
You can also register with an email and password and follow the verification
link. If your login owns multiple profiles, choose the profile you want to open.

For an existing database, see [how legacy accounts are linked](backend/README.md#existing-accounts)
before running any optional profile assignment.

## Frontend API Base

The frontend uses `VITE_API_BASE_URL` when set and defaults to `/api`.
For separate local servers, set the API URL in the root `.env`.

```bash
# .env
VITE_API_BASE_URL=http://localhost:5000/api
```

## Documentation

- [Frontend guide](frontend/README.md)
- [Backend guide](backend/README.md)
- [Deploy the API and Socket.IO on Vercel](backend/README.md#deploying-the-api-and-socketio-on-vercel)
