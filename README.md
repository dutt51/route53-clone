# AWS Route 53 Clone

A functional clone of the AWS Route 53 console: hosted zone and DNS record management with a FastAPI backend and SQLite persistence. It recreates the console's look, navigation and workflows; it does **not** implement real DNS.

**Live demo:** _<add your deployed URL here>_
**Demo login:** `admin` / `admin123`

## Tech stack

| Layer    | Technology                          |
|----------|-------------------------------------|
| Frontend | Next.js 14 (App Router), TypeScript |
| Backend  | FastAPI, Pydantic v2                |
| Database | SQLite (stdlib `sqlite3`)           |

## Features

- **Mock authentication:** login, logout, and session persistence (server-side session tokens, stored client-side in localStorage).
- **Hosted zones:** view, search, filter by type (Public/Private), paginate, create, edit (description) and delete.
- **DNS records:** view, search, filter by type, paginate, create, edit and delete for A, AAAA, CNAME, TXT, MX, NS, PTR, SRV and CAA (SOA is created automatically).
- **Route 53 behaviours:** new zones get default NS and SOA records; the default apex NS/SOA records cannot be deleted; a zone with extra records cannot be deleted; CNAME records cannot coexist with other records of the same name; per-type value validation.
- **Console UX:** top bar, sidebar navigation, breadcrumbs, tables with radio selection, modals (including type-to-confirm delete), flash notifications, pagination.
- **Placeholders ("Coming soon"):** Dashboard, Health checks, Traffic policies, Resolver, Profiles.

## Repository structure

```
.
├── backend/
│   ├── requirements.txt
│   └── app/
│       ├── main.py       # FastAPI app, CORS, router registration
│       ├── db.py         # SQLite connection, schema, seed user
│       ├── schemas.py    # Pydantic request models
│       ├── auth.py       # login / logout / me, session dependency
│       ├── zones.py      # hosted zone endpoints
│       └── records.py    # DNS record endpoints + validation
└── frontend/
    ├── app/
    │   ├── login/                  # sign-in page
    │   └── (console)/              # authenticated area (shell layout)
    │       ├── hosted-zones/       # zones list
    │       │   └── [id]/           # zone detail + records
    │       └── health-checks, traffic-policies, resolver, profiles, page.tsx  # placeholders
    ├── components/   # Shell, Modal, Pagination, Flash (notifications), ComingSoon
    └── lib/          # api client, auth context, types, hooks
```

## Setup

### Prerequisites
- Python 3.10+
- Node.js 18+

### 1. Backend
```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload   # http://localhost:8000
```
Interactive API docs: `http://localhost:8000/docs`.
The SQLite file `route53.db` is created automatically on first start, along with the demo user. Set `DB_PATH` to store it elsewhere.

### 2. Frontend
```bash
cd frontend
npm install
cp .env.example .env.local      # NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev                     # http://localhost:3000
```

## Architecture overview

```
 Browser (Next.js, client components)
        │  fetch + "Authorization: Bearer <token>"
        ▼
 FastAPI  ── routers: auth, zones, records
        │      └─ dependency: current_user (validates session token)
        ▼
 SQLite (route53.db): users, sessions, hosted_zones, records
```

- **Frontend:** Next.js App Router. The `(console)` route group wraps all authenticated pages in an `AuthProvider` (checks the token via `/api/auth/me`, redirecting to `/login` on failure), a `FlashProvider` (notifications) and the `Shell` (top bar and sidebar). A small `api()` helper attaches the token and normalises error messages; a 401 clears the session and redirects to login.
- **Backend:** Each resource is its own router. All zone and record routes require a valid session through a shared dependency. Search and pagination happen in SQL (`LIKE`, `LIMIT/OFFSET`), and list endpoints return `{items, total, page, page_size}`.
- **Auth (mocked):** `POST /api/auth/login` checks the seeded user and issues a random token stored in `sessions` with a 7-day expiry. Passwords are SHA-256 hashed, which is adequate for a mock but not production-grade.
- **Persistence:** plain `sqlite3` with parameterised queries and `PRAGMA foreign_keys = ON`, so deleting a zone cascades to its records.

## Database schema

```sql
CREATE TABLE users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
);

CREATE TABLE sessions (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
);

CREATE TABLE hosted_zones (
    id         TEXT PRIMARY KEY,              -- Route 53-style ID, e.g. Z3X9...
    name       TEXT NOT NULL UNIQUE,          -- domain, no trailing dot
    comment    TEXT NOT NULL DEFAULT '',
    is_private INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE records (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    zone_id        TEXT NOT NULL REFERENCES hosted_zones(id) ON DELETE CASCADE,
    name           TEXT NOT NULL,             -- fully qualified, lowercase
    type           TEXT NOT NULL,
    ttl            INTEGER NOT NULL DEFAULT 300,
    value          TEXT NOT NULL,             -- one value per line
    routing_policy TEXT NOT NULL DEFAULT 'Simple',
    created_at     TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at     TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (zone_id, name, type)
);
CREATE INDEX idx_records_zone ON records(zone_id);
```

```
users 1──* sessions
hosted_zones 1──* records   (ON DELETE CASCADE)
```

Multi-value records (for example several A addresses) are stored newline-separated in `records.value` and exposed as a `values` array in the API. `UNIQUE (zone_id, name, type)` mirrors Route 53's rule of one record set per name and type.

## API overview

All endpoints except login require `Authorization: Bearer <token>`. Errors use `{"detail": "message"}`.

### Auth
| Method | Path                | Description                         |
|--------|---------------------|-------------------------------------|
| POST   | `/api/auth/login`   | Body `{username, password}` → `{token, user}` |
| POST   | `/api/auth/logout`  | Invalidate the current session      |
| GET    | `/api/auth/me`      | Current user (used for session restore) |

### Hosted zones
| Method | Path                    | Description |
|--------|-------------------------|-------------|
| GET    | `/api/zones`            | List. Query: `search`, `type` (`Public`/`Private`), `page`, `page_size` |
| POST   | `/api/zones`            | Create `{name, comment?, is_private?}`; auto-creates NS and SOA records |
| GET    | `/api/zones/{id}`       | Get one zone (includes `record_count`) |
| PATCH  | `/api/zones/{id}`       | Edit description `{comment}` |
| DELETE | `/api/zones/{id}`       | Delete; `409` if non-default records exist unless `?force=true` |

### DNS records
| Method | Path                                  | Description |
|--------|---------------------------------------|-------------|
| GET    | `/api/zones/{id}/records`             | List. Query: `search` (name or value), `type`, `page`, `page_size` |
| POST   | `/api/zones/{id}/records`             | Create `{name, type, ttl, values[]}` (`name` blank or `@` = apex) |
| GET    | `/api/zones/{id}/records/{rid}`       | Get one record |
| PUT    | `/api/zones/{id}/records/{rid}`       | Update `name`, `type`, `ttl`, `values` (all optional) |
| DELETE | `/api/zones/{id}/records/{rid}`       | Delete (default apex NS/SOA are protected) |

Other: `GET /api/health` returns `{"status": "ok"}`.

Status codes: `201` created, `204` deleted, `401` unauthenticated, `404` not found, `409` conflict (duplicate or CNAME clash, non-empty zone), `422` validation error.

## Deployment

- **Backend (Render/Railway/Fly):** root directory `backend`, install `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. On free tiers the SQLite file lives on ephemeral disk, so data resets on redeploy; attach a persistent volume and set `DB_PATH` to keep it.
- **Frontend (Vercel):** root directory `frontend`, set `NEXT_PUBLIC_API_URL` to the backend's public URL.
- Before going live, restrict `allow_origins` in `backend/app/main.py` (currently `*`) to the frontend's URL.

## Assumptions and limitations

- Authentication is mocked: a single seeded user, no registration, and no IAM, Organizations or billing integration.
- Only simple routing is supported (no weighted, latency, failover or alias records).
- Zones can be edited only by description, matching Route 53, which does not allow renaming a hosted zone.
- Bonus features (BIND import/export, dark mode, keyboard shortcuts, bulk operations) are not implemented.
