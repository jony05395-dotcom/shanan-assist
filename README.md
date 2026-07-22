# Shanan Assist — standalone

Independent Shanan Assist runtime with a React/Vite frontend, Node/Express API,
PostgreSQL database, private file storage, and optional OpenAI integration.

## Local Docker setup

1. Copy `.env.example` to `.env`.
2. Replace `POSTGRES_PASSWORD` and `JWT_SECRET` with long, unique random values.
3. Run `docker compose up --build`.
4. Open `http://localhost:8080`.

Docker Compose intentionally refuses to start without the two required secrets.
Uploaded protocol files are served only through authenticated API routes. Domain
records are isolated by their owning user or assessment, with administrator access
reserved for explicit admin accounts.

## Verification

```bash
npm ci
npm test
npm run build
cd server
npm ci
npm test
```

This remains a migration-stage system. Do not use real assessment data until the
remaining production-readiness items in `MIGRATION.md` are complete.
