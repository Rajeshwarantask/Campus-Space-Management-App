# Northstar Classroom Operations

Northstar uses a React frontend and Supabase for campus timetables, room search and bookings, directory management, meetings, notes, and reminders. The interface adapts to student, faculty, HOD, and institution admin permissions.

## Local development

Install frontend dependencies with `npm ci --prefix frontend`. Export the public Supabase settings listed in [the environment example](frontend/.env.example), then use the root commands.

```sh
npm start
npm run build
CI=true npm --prefix frontend test -- --watchAll=false
```

The development server defaults to port 3000. The production build goes to `frontend/build`. Vercel uses the root build command and the SPA routing in [vercel.json](vercel.json). Keep service-role keys and database credentials out of frontend configuration.

## Database

Schema and policy changes live in [supabase/migrations](supabase/migrations). The [development seed](supabase/seed/development_seed.sql) is for development databases. The migration tests run against local PGlite.

```sh
npm ci --prefix supabase/tests
npm test --prefix supabase/tests
```

## Project references

- [Product requirements](NORTHSTAR_PRODUCT_REQUIREMENTS.md)
- [Design system](NORTHSTAR_DESIGN_SYSTEM.md)
- [Resource rollout](RESOURCE_ROLLOUT.md)
