# Production readiness tasks

- [x] Check production Socket.IO PostgreSQL readiness after the CA was added. An authenticated connection and an unauthenticated rejection succeeded.
- [x] Verify an authenticated production socket reconnects after a transport interruption.
- [x] Check PostgreSQL adapter delivery across two local server instances using an isolated test room.
- [x] Check a production Firebase session against its matching database profile.
- [x] Check the configured local Google Calendar credentials can read the calendar.
- [x] Reject socket handshakes without credentials before contacting shared infrastructure.
- [x] Run backend TypeScript and frontend production build checks.
- [x] Add inbox sections for assigned trainers, clients, other conversations, and requests.
- [x] Add first-message requests for unassigned contacts; require recipient acceptance before ongoing replies.
- [x] Add trainer-visible member profiles and limit progress history to the assigned trainer.
- [x] Apply the message-request schema migration to the production database before deploying this feature.
- [ ] Verify cross-instance chat delivery on Vercel with independent authenticated clients. The local adapter check does not prove production fan-out.
- [ ] Verify production Calendar credentials and an actual meeting invitation. Reading the local calendar does not prove event creation.
- [ ] Recheck deployment logs for PostgreSQL timeouts. If they recur, configure the Supabase session pooler URL using the exact host supplied by Supabase.
