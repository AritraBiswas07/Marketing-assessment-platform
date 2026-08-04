# Marketing Assessment Platform (Gamified vs. Traditional A/B)

A production-ready full-stack web app for **MBA graduate marketing-role recruitment**.
Every candidate is **randomly assigned** to one of two assessment experiences that test
the **same competencies at the same difficulty** — only the presentation differs:

- **Gamified (test group):** points/XP, levels, badges, a progress HUD, pop animations,
  and a live leaderboard. One question at a time — it feels like playing a game.
- **Traditional (control group):** a standard multiple-choice questionnaire.

Both versions draw from **one shared question bank** across **3 rounds**:

1. **Round 1 — Managerial Judgement & EQ** 🧭
2. **Round 2 — Marketing Knowledge** 📈
3. **Round 3 — English & Aptitude (IQ)** 🧠

On completion the candidate is automatically redirected to a **survey** measuring
**engagement, satisfaction, and employer attractiveness** (plus would-recommend and
perceived-fairness). Every survey is linked server-side to the candidate's assigned
group and scores, so the control and test groups can be compared later.

---

## Quick start

Requires **Node.js ≥ 22.5** (no other runtime needed). From this folder:

```bash
npm install   # no external dependencies — this is a no-op, included for convention
npm start     # starts the server on http://localhost:3000
```

Then open **http://localhost:3000**, register a candidate, and take the assessment.

Configuration via environment variables (all optional):

```bash
PORT=8080 DB_PATH=./data.json npm start
```

- `PORT` — HTTP port (default `3000`).
- `DB_PATH` — location of the JSON datastore (default `./data.json`, created on first write).

---

## Why zero dependencies

This app uses **only Node.js built-in modules** — `node:http`, `node:crypto`, `node:fs`,
`node:path`. There is nothing to install, so it runs immediately in restricted or
offline environments. `npm install` is intentionally a no-op.

Persistence uses a small **JSON-file-backed datastore** (`db.js`) with a normalized
relational model and atomic writes (temp-file + rename). It behaves like a lightweight
relational DB: auto-increment ids, foreign-key-style links between tables, and a
one-survey-per-attempt uniqueness constraint. Swapping in Postgres/SQLite later only
requires reimplementing the functions exported from `db.js`.

---

## How random assignment works

On registration each user is permanently assigned a group using a **biased coin**:
the server counts existing users per group and assigns the new user to the smaller
group (ties broken with `crypto.randomInt`). This keeps the control/test split balanced
as candidates sign up, while remaining random. **Users never choose** their group.

---

## Data model

`data.json` holds four tables plus auto-increment counters:

- **users** — `id, email, full_name, password_hash, password_salt, assigned_group, created_at`
  (passwords are hashed with `scrypt`; plaintext is never stored).
- **attempts** — `id, user_id, assessment_type, status, started_at, completed_at,
  duration_seconds, total_score, max_score, round_scores`.
- **responses** — one row per answered question:
  `id, attempt_id, round_key, question_id, answer_index, is_correct, points_earned, answered_at`.
- **surveys** — `id, attempt_id (unique), user_id, engagement, satisfaction,
  employer_attractiveness, would_recommend, perceived_fairness, comments, submitted_at`.
- **logins** — one record per login/registration event:
  `id, user_id, email, event (register|login), login_at`.

Everything is linked by id, so a candidate's group, scores, per-question responses,
timing, and survey answers can all be joined for analysis.

---

## Analysing results (control vs. test)

A read-only reporting tool is included:

```bash
node query.js            # human-readable A/B comparison table
node query.js --json     # machine-readable JSON
DB_PATH=./data.json node query.js
```

It reports, per group: registered users, completion rate, average score and score %,
average duration, and average survey ratings (engagement, satisfaction, employer
attractiveness, would-recommend, fairness). It never mutates the datastore, so it's
safe to run against a live deployment.

### Login dataset (email + login time) — Excel

Every registration and login is recorded. Export a formatted spreadsheet with:

```bash
python3 export_logins.py                    # reads ./data.json -> logins.xlsx
python3 export_logins.py data.json out.xlsx # explicit paths
```

The workbook has two sheets: **Login Events** (one row per login/registration
with email, name, group, event type, and time in IST + UTC) and **Users** (each
candidate with first/last login and total login count). Requires Python with
`openpyxl` (`pip install openpyxl`).

---

## Project structure

```
server.js       HTTP server, routing, auth-gated JSON API, static file serving
db.js           JSON-file datastore (relational model, atomic writes)
questions.js    Shared 3-round question bank + grading logic
auth.js         scrypt password hashing + in-memory session tokens
query.js        Offline A/B analysis / reporting tool
export_logins.py Excel export of login events (email + login time)
HOSTING.md      Free hosting / sharing guide
package.json    Zero-dependency; `npm start` runs the server
public/
  index.html    Landing + login/register
  auth.js
  assessment.html / assessment.js   Both gamified and traditional UIs
  survey.html    / survey.js         Post-assessment survey
  done.html      / done.js           Confirmation + leaderboard (gamified)
  styles.css     Dark theme
```

## API overview

Public: `POST /api/register`, `POST /api/login`, `POST /api/logout`.
Auth-gated (session cookie): `GET /api/me`, `GET /api/assessment`,
`POST /api/assessment/submit`, `GET /api/leaderboard`, `POST /api/survey`.

Sessions use an HttpOnly, SameSite=Lax cookie with an 8-hour TTL.

## Security notes

- Passwords are hashed with `scrypt` + per-user random salt; verification uses a
  constant-time comparison. Plaintext passwords are never stored or logged.
- Session tokens are cryptographically random and kept server-side.
- This build serves plain HTTP for local use. **Behind a real deployment, terminate
  TLS at a reverse proxy** (and set the cookie `Secure` flag) before collecting real
  candidate data.
- Sessions are held in memory, so restarting the server logs users out (their data
  persists). Move sessions into the datastore if you need them to survive restarts.

## Notes

- Two zero-byte files (`data.sqlite`, `data.sqlite-journal`) are harmless leftovers
  from an earlier SQLite prototype and can be deleted; they are not used.
