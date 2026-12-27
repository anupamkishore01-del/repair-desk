# Repair Desk

A campus workshop repair-counter application built with **React, TypeScript, Vite, FastAPI, SQLAlchemy, Alembic, and PostgreSQL**.

Repair Desk models the counter workflow: log a broken device, assign a technician, record a diagnosis, wait for parts, mark it ready, and hand it back with a required handover note. Its core design problem is **preserving a technician's unsaved draft when another operator saves first**.

## Architecture & Data Flow

```mermaid
flowchart LR
    UI["React + TS UI"] <-->|"Drafts per (tech, ticketId)"| IDB["IndexedDB (repair-desk-drafts)"]
    UI -->|"PATCH /api/tickets/:id (version = N)"| API["FastAPI"]
    API -->|"1. Validate transition graph"| TX["SQLAlchemy Transaction"]
    TX -->|"2. UPDATE ... WHERE id=:id AND version=:N"| DB[("PostgreSQL / SQLite")]
    TX -->|"3. Insert ticket_history & repair_notes"| DB
    DB -->|"rowcount == 0 -> HTTP 409 + server_ticket"| API
    API -->|"409 Conflict"| UI
    UI -->|"Side-by-side Merge / Reload / Discard"| UI
```

### Key Design Choices
1. **Atomic Optimistic Concurrency**: `PATCH /api/tickets/{id}` executes `UPDATE tickets SET ..., version = version + 1 WHERE id = :id AND version = :expected_version` inside the same transaction as `ticket_history` and `repair_notes` inserts. If `rowcount != 1`, the server rolls back and returns **HTTP 409** with the latest `server_ticket`.
2. **Per-(Technician, Ticket) Drafts in IndexedDB**: Unsaved edits are stored locally under `${technician}::${ticketId}` in IndexedDB (`repair-desk-drafts`), restored on refresh, and cleared only on confirmed save or explicit discard.
3. **Explicit Server Transition Graph**: Allowed transitions (`logged -> assigned -> diagnosing <-> awaiting_parts -> ready -> handed_back -> diagnosing`) and business rules (e.g. non-empty `handover_note` before `handed_back`) are enforced in `backend/app/transitions.py`.
4. **Stale Fetch Protection**: Rapidly switching tickets aborts in-flight detail requests (`AbortController`) and checks a monotonic sequence counter so an older response never overwrites a newly opened ticket.

## Worked Example: Resolving a Concurrent Edit
1. **Alex Rivera** and **Priya Nair** both open **RD-2026-001** (*Epson EB-982W Classroom Projector*, `v1`).
2. Priya types a diagnosis and refreshes the browser; her draft is restored from IndexedDB with an **Unsaved draft (Priya Nair)** badge.
3. Alex saves his update first (`v1 -> v2`).
4. Priya clicks **Save Changes** with base `v1`. FastAPI returns **HTTP 409** with Alex's `v2` state.
5. The UI keeps Priya's draft intact, focuses the conflict panel, shows her draft side by side with Alex's server state, and lets her **Merge & Save as v3**, **Reload Server Version**, or **Discard Draft**.

## Setup & Running (Windows PowerShell)

Open PowerShell in the repository root before running each block.

### Option A: Native Development (SQLite fallback or local PostgreSQL)
1. **Backend setup**:
   ```powershell
   Set-Location .\backend
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\alembic.exe upgrade head
   ```
2. **Frontend setup**:
   ```powershell
   Set-Location .\frontend
   npm install
   ```
3. **One-command demo** (starts FastAPI on `:8000` and Vite on `:5173`):
   ```powershell
   # From the repository root
   .\run-demo.ps1
   ```
   Open `http://127.0.0.1:5173` in your browser (API docs at `http://127.0.0.1:8000/docs`).

### Option B: Docker Compose (PostgreSQL 16 + FastAPI + Vite)
```powershell
# From the repository root
Copy-Item .env.example .env
docker compose up --build
```

## Testing Commands

```powershell
# Backend lint + pytest
Set-Location .\backend
.\.venv\Scripts\ruff.exe check app tests
.\.venv\Scripts\pytest.exe -v

# Frontend typecheck, Vitest, build, and Playwright E2E
Set-Location .\frontend
npm run lint
npm run test
npm run build
npm run test:e2e
```

## Screenshots
- Desktop work queue: `docs/screenshots/desktop-queue.png`
- Side-by-side conflict resolution: `docs/screenshots/conflict-resolution.png`
- Mobile `360px` detail view: `docs/screenshots/mobile-detail.png`

## Known Limitations (Identity & Offline)
- **Simulated Operator Identity**: The top-bar technician selector is a local `localStorage` simulation with no authentication, session tokens, or authorization checks. Any operator can act as any technician.
- **No Full Offline Sync Queue**: IndexedDB preserves drafts while disconnected, and the UI surfaces a clear network error with retry, but it does not queue offline mutations for automatic background replay.
- **PostgreSQL in Local Windows Environments**: `docker-compose.yml` targets PostgreSQL 16; when Docker/PostgreSQL is unavailable locally, the backend defaults to SQLite (`repairdesk.db`) with foreign keys enabled.
