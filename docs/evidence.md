# Verification Evidence & Interview Demonstrations

This document records the exact inputs, commands, expected behaviour, observed results, and output files for Repair Desk.

## 1. Automated Verification Matrix

| Claim | Input / Scenario | Command | Expected Behaviour | Observed Result | Output / Artifact |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Seeded 25 tickets + domain examples** | Fresh test DB seeded via `seed_database` | `.\.venv\Scripts\pytest.exe -v` | 25 tickets including projector with intermittent fan, borrowed adapter, tablet awaiting part | `PASSED` (`5 passed in 1.90s`) | [test_api.py](../backend/tests/test_api.py) |
| **Pagination & URL/API filtering** | `page=1..3`, `page_size=10`, `status=awaiting_parts`, `q=Projector` | `.\.venv\Scripts\pytest.exe -v` | Disjoint pages (10, 10, 5), accurate counts and filtered items | `PASSED` | [test_api.py](../backend/tests/test_api.py) |
| **Transition graph & handover note** | `logged -> ready` (invalid), missing tech, missing `handover_note`, `handed_back -> diagnosing` (reopen) | `.\.venv\Scripts\pytest.exe -v` | Invalid transitions return HTTP 422; valid reopen increments version & records history | `PASSED` | [transitions.py](../backend/app/transitions.py) |
| **Atomic versioned update & 409** | Operator A saves `v1 -> v2`; Operator B sends `PATCH` with `version=1` | `.\.venv\Scripts\pytest.exe -v` | HTTP 409 `version_conflict` with `server_ticket` (`v2`); no silent overwrite | `PASSED` | [crud.py](../backend/app/crud.py) |
| **Transaction rollback on failed save** | Patched `Session.commit` raises `RuntimeError` after `UPDATE` + `TicketHistory`/`RepairNote` inserts | `.\.venv\Scripts\pytest.exe -v` | Ticket version/diagnosis and history/note counts remain unchanged | `PASSED` | [test_api.py](../backend/tests/test_api.py) |
| **Alembic schema migration** | Clean SQLite DB (`repairdesk.db` removed) | `.\.venv\Scripts\alembic.exe upgrade head` | Applies `0001_initial_schema` cleanly | Exited `0` (`Running upgrade -> 0001_initial_schema`) | [0001_initial_schema.py](../backend/alembic/versions/0001_initial_schema.py) |
| **TypeScript & production build** | All `src/` files | `npm run lint; npm run build` | Zero TS errors; Vite bundle produced | Exited `0` (`dist/assets/index-C4AnJFYP.js 216.24 kB`) | [vite.config.ts](../frontend/vite.config.ts) |
| **IndexedDB drafts, offline retry & stale fetch guard** | `fake-indexeddb`, mocked `fetch` failure + slow ticket 1 vs fast ticket 2 | `npm run test` | Per-(tech, ticket) drafts isolated; retry recovers; slow ticket 1 does not overwrite ticket 2 | `2 passed (2)` files, `3 passed (3)` tests | [App.test.tsx](../frontend/src/App.test.tsx) |
| **Two-browser conflict, refresh, keyboard create, 360px mobile** | Live FastAPI `:8000` + Vite `:5173`, Chromium Playwright | `npm run test:e2e` | Draft survives reload; 409 focuses `#conflict-heading` & merges; keyboard create works; zero overflow at `360px` & `1280px` | `2 passed (4.4s)` | [desktop-queue.png](../docs/screenshots/desktop-queue.png), [conflict-resolution.png](../docs/screenshots/conflict-resolution.png), [mobile-detail.png](../docs/screenshots/mobile-detail.png) |

### Environment Limitations Observed
- `docker`, `psql`, and `git` were not installed on the test machine, so `docker compose up` and live PostgreSQL 16 execution were not run here; backend tests and demo ran against SQLite (`sqlite:///./repairdesk.db`) with `PRAGMA foreign_keys=ON`.
- `ruff` wheel download stalled on the local network during `pip install`, so `ruff check app tests` remains an unexecuted check (`.\.venv\Scripts\ruff.exe check app tests`).

---

## 2. Repeatable Two-Minute Demonstration
1. Start the app with `.\run-demo.ps1` and open `http://127.0.0.1:5173` in two browser windows (Window A = `Alex Rivera`, Window B = `Priya Nair`).
2. In both windows, search `Projector` and open `RD-2026-001` (*Epson EB-982W Classroom Projector*).
3. In Window B (`Priya Nair`), edit **Diagnosis & Bench Findings**, observe the `Unsaved draft (Priya Nair)` badge, and press `F5` to refresh — the draft is restored from IndexedDB.
4. In Window A (`Alex Rivera`), edit **Diagnosis & Bench Findings** and click **Save Changes** (`v1 -> v2`).
5. In Window B (`Priya Nair`), click **Save Changes** with base `v1`. The server returns HTTP 409; Window B keeps Priya's draft, moves focus to `#conflict-heading`, displays both versions side by side, and resolves via **Merge & Save as v3**.

---

## 3. Internship Interview Walkthroughs

### Frontend Developer Intern — Draft surviving refresh & conflict resolution without losing keyboard focus
- **Code path**: [drafts.ts](../frontend/src/drafts.ts) keys drafts by `${technician}::${ticketId}` in IndexedDB (`repair-desk-drafts`). On ticket load in [App.tsx](../frontend/src/App.tsx), `loadDraft(operator, ticketId)` restores unsaved edits after a browser refresh.
- **Focus & accessibility**: When `updateTicket` throws `ApiConflictError`, [ConflictPanel.tsx](../frontend/src/components/ConflictPanel.tsx) mounts with `role="region"` and `aria-live="assertive"`, and its `useEffect` calls `headingRef.current?.focus()` on `<h3 id="conflict-heading" tabIndex={-1}>` so keyboard and screen-reader users land directly on the conflict explanation and action buttons (`Merge & Save`, `Reload Server Version`, `Discard Draft`).
- **Proof**: Verified in Playwright test `"draft survives refresh and two-browser conflict resolves with focus preserved"` (`expect(conflictHeading).toBeFocused()`) and [conflict-resolution.png](../docs/screenshots/conflict-resolution.png).

### Full Stack Developer Intern — From React form through FastAPI transaction to conflict resolution
- **Client**: [TicketDetailPanel.tsx](../frontend/src/components/TicketDetailPanel.tsx) submits `version: draft.baseVersion` via `PATCH /api/tickets/{id}` in [api.ts](../frontend/src/api.ts), disabling buttons with `isSaving` to prevent duplicate submissions.
- **Server transaction**: [crud.py](../backend/app/crud.py) (`update_ticket_atomic`) validates the transition in [transitions.py](../backend/app/transitions.py), then executes an atomic `UPDATE tickets SET ..., version = version + 1 WHERE id = :id AND version = :expected_version`. In the same SQLAlchemy transaction, it inserts `TicketHistory` and `RepairNote` rows.
- **Conflict**: If `rowcount != 1` (or `current.version != payload.version`), FastAPI returns HTTP 409 with `server_ticket`, which the React UI renders in `ConflictPanel` so the operator can merge onto the new `version`, reload, or discard.
