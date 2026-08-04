'use strict';

/*
 * db.js — Persistence layer (ZERO external dependencies).
 *
 * Backed by a single JSON file written atomically (temp file + rename) so the
 * app runs immediately on any Node >= 18 with no `npm install` and no native
 * modules. The data model is normalized exactly like a relational schema so
 * control (traditional) vs test (gamified) groups can be compared later:
 *
 *   users     — one record per candidate (credentials + assigned group)
 *   attempts  — one record per assessment attempt (type, timing, scores)
 *   responses — one record per answered question (links to attempt)
 *   surveys   — one record per post-assessment survey (links to attempt/user)
 *
 * Every table has an auto-incrementing integer id and foreign-key-style
 * references (user_id, attempt_id) so the data can be joined/queried offline
 * (see query.js). All writes go through save(), which persists atomically.
 */

const fs = require('node:fs');
const path = require('node:path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data.json');

const EMPTY = {
  meta: { version: 1 },
  seq: { users: 0, attempts: 0, responses: 0, surveys: 0, logins: 0 },
  users: [],
  attempts: [],
  responses: [],
  surveys: [],
  logins: [], // one record per login/registration event (email + timestamp)
};

function load() {
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    if (!raw.trim()) return structuredClone(EMPTY);
    const parsed = JSON.parse(raw);
    // Backfill any missing tables/counters if the file predates a field.
    return Object.assign(structuredClone(EMPTY), parsed, {
      seq: Object.assign({}, EMPTY.seq, parsed.seq),
    });
  } catch (err) {
    if (err.code === 'ENOENT') return structuredClone(EMPTY);
    throw err;
  }
}

let state = load();

function save() {
  const tmp = DB_PATH + '.tmp.' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, DB_PATH); // atomic on POSIX
}

function nextId(table) {
  state.seq[table] += 1;
  return state.seq[table];
}

function nowISO() {
  return new Date().toISOString();
}

/* ------------------------------- users -------------------------------- */

function createUser({ email, full_name, password_hash, password_salt, assigned_group }) {
  const user = {
    id: nextId('users'),
    email: email.toLowerCase(),
    full_name,
    password_hash,
    password_salt,
    assigned_group, // 'gamified' | 'traditional'
    created_at: nowISO(),
  };
  state.users.push(user);
  save();
  return user;
}

function getUserByEmail(email) {
  const e = String(email || '').toLowerCase();
  return state.users.find((u) => u.email === e) || null;
}

function getUserById(id) {
  return state.users.find((u) => u.id === id) || null;
}

function countUsers() {
  return state.users.length;
}

/* ------------------------------ attempts ------------------------------ */

function createAttempt({ user_id, assessment_type }) {
  const attempt = {
    id: nextId('attempts'),
    user_id,
    assessment_type, // mirrors the user's assigned_group
    status: 'in_progress',
    started_at: nowISO(),
    completed_at: null,
    duration_seconds: null,
    total_score: 0,
    max_score: 0,
    round_scores: null, // {managerial:{score,max}, marketing:{...}, aptitude:{...}}
  };
  state.attempts.push(attempt);
  save();
  return attempt;
}

function getAttemptById(id) {
  return state.attempts.find((a) => a.id === id) || null;
}

function getLatestAttemptForUser(user_id) {
  const list = state.attempts.filter((a) => a.user_id === user_id);
  return list.length ? list[list.length - 1] : null;
}

function completeAttempt(id, { duration_seconds, total_score, max_score, round_scores }) {
  const a = getAttemptById(id);
  if (!a) return null;
  a.status = 'completed';
  a.completed_at = nowISO();
  a.duration_seconds = duration_seconds;
  a.total_score = total_score;
  a.max_score = max_score;
  a.round_scores = round_scores;
  save();
  return a;
}

/* ----------------------------- responses ------------------------------ */

function addResponses(attempt_id, rows) {
  for (const r of rows) {
    state.responses.push({
      id: nextId('responses'),
      attempt_id,
      round_key: r.round_key,
      question_id: r.question_id,
      answer_index: r.answer_index,
      is_correct: r.is_correct ? 1 : 0,
      points_earned: r.points_earned || 0,
      answered_at: nowISO(),
    });
  }
  save();
}

/* ------------------------------ surveys ------------------------------- */

function createSurvey({ attempt_id, user_id, engagement, satisfaction, employer_attractiveness, would_recommend, perceived_fairness, comments }) {
  // Enforce one survey per attempt (UNIQUE constraint equivalent).
  const existing = state.surveys.find((s) => s.attempt_id === attempt_id);
  if (existing) return existing;
  const survey = {
    id: nextId('surveys'),
    attempt_id,
    user_id,
    engagement,
    satisfaction,
    employer_attractiveness,
    would_recommend: would_recommend ?? null,
    perceived_fairness: perceived_fairness ?? null,
    comments: comments || null,
    submitted_at: nowISO(),
  };
  state.surveys.push(survey);
  save();
  return survey;
}

function getSurveyByAttempt(attempt_id) {
  return state.surveys.find((s) => s.attempt_id === attempt_id) || null;
}

/* ------------------------- analysis / querying ------------------------ */

// Returns raw snapshot (used by query.js for offline analysis).
function snapshot() {
  return structuredClone(state);
}

/* ------------------------------- logins ------------------------------- */

// Records a login (or registration) event so we can report who signed in and when.
function recordLogin({ user_id, email, event }) {
  const rec = {
    id: nextId("logins"),
    user_id,
    email: String(email || "").toLowerCase(),
    event: event || "login", // "register" | "login"
    login_at: nowISO(),
  };
  state.logins.push(rec);
  save();
  return rec;
}

function getLogins() {
  return state.logins.slice();
}

module.exports = {
  DB_PATH,
  recordLogin,
  getLogins,
  createUser,
  getUserByEmail,
  getUserById,
  countUsers,
  createAttempt,
  getAttemptById,
  getLatestAttemptForUser,
  completeAttempt,
  addResponses,
  createSurvey,
  getSurveyByAttempt,
  snapshot,
};
