# Print Color Stock

Print Color Stock manages leftover printing colors for weekly design planning.

## Daily Use

Workers open the hosted app link on a phone or computer, enter the worker password, then use the shared stock list.

Search designs use the base-to-fitter format:

```text
780:40:21:43
```

The app checks whether every color in the design is available.

When adding leftover stock, enter individual colors separated with commas:

```text
780,40,21,43
```

Do not add stock using colon design format.

## Local Test

```bash
node server.js
```

Open `http://localhost:4173`. The default password is `change-this-password`. Change it before online hosting.

## Online Hosting Setup

Recommended setup:

```text
Render or Railway + Supabase + worker password
```

1. Create a Supabase project.
2. Open Supabase SQL Editor.
3. Run the SQL in `supabase-schema.sql`.
4. Create a Render/Railway Node.js web service from this folder.
5. Set the start command:

```bash
npm start
```

6. Add environment variables on the hosting service:

```text
WORKER_PASSWORD=your-department-password
AUTH_TOKEN=long-random-secret-token
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
SUPABASE_TABLE=color_stock
```

7. Deploy the app and give workers the hosted URL.

## Features

- Worker password gate for hosted use
- Shared online stock through Supabase
- Local JSON fallback for testing
- Save multiple stock colors at once using commas
- Locations: Colour Kitchen, RSP 1, RSP 2, RSP 3, RSP 4, RSP 5
- Search one color, such as `780`
- Search a design order, such as `780:40:21:43`
- Show whether a design order is complete or which colors are missing
- Reduce quantity after usage or delete stock
- Export JSON or CSV stock reports
- Import JSON backups
- Sunday reset
