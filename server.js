'use strict';

/*
 * server.js — HTTP server + JSON API (ZERO external dependencies).
 * Built on node:http. Serves the static frontend from /public and exposes a
 * small JSON API for auth, random group assignment, assessment, and survey.
 *
 * Run:  npm start   (or: node server.js)
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const db = require('./db.js');
const auth = require('./auth.js');
const questions = require('./questions.js');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

/* --------------------------- group assignment -------------------------- */
/*
 * Random assignment with balancing: to keep the control/test groups roughly
 * equal (important for a valid comparison), we assign to whichever group is
 * currently smaller; ties are broken by a coin flip. This is standard
 * "biased-coin" randomization for A/B experiments — still random, but avoids
 * lopsided groups from pure chance in small samples.
 */
function assignGroup() {
  const snap = db.snapshot();
  let gamified = 0;
  let traditional = 0;
  for (const u of snap.users) {
    if (u.assigned_group === 'gamified') gamified++;
    else traditional++;
  }
  if (gamified < traditional) return 'gamified';
  if (traditional < gamified) return 'traditional';
  return crypto.randomInt(2) === 0 ? 'gamified' : 'traditional';
}

/* ------------------------------ helpers -------------------------------- */

function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json' }, headers));
  res.end(data);
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx > -1) out[pair.slice(0, idx).trim()] = decodeURIComponent(pair.slice(idx + 1).trim());
  });
  return out;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1e6) { reject(new Error('payload too large')); req.destroy(); return; }
      data += chunk;
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch { reject(new Error('invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function currentUser(req) {
  const token = parseCookies(req).session;
  const s = auth.getSession(token);
  if (!s) return null;
  return db.getUserById(s.userId);
}

function publicUser(u) {
  return { id: u.id, email: u.email, full_name: u.full_name, assigned_group: u.assigned_group };
}

const isValidEmail = (e) => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const likert = (v) => Number.isInteger(v) && v >= 1 && v <= 5;

// Admin download key (set ADMIN_KEY in the environment to enable exports).
const ADMIN_KEY = process.env.ADMIN_KEY || '';
function csvCell(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const r of rows) lines.push(r.map(csvCell).join(','));
  return '\uFEFF' + lines.join('\r\n'); // BOM so Excel reads UTF-8
}

/* ------------------------------- routes -------------------------------- */

async function api(req, res, url) {
  const p = url.pathname;

  // --- Register: creates user + assigns group (no user choice) ---
  if (p === '/api/register' && req.method === 'POST') {
    const body = await readBody(req);
    const { email, full_name, password } = body;
    if (!isValidEmail(email)) return send(res, 400, { error: 'A valid email is required.' });
    if (!full_name || String(full_name).trim().length < 2) return send(res, 400, { error: 'Please enter your full name.' });
    if (!password || String(password).length < 6) return send(res, 400, { error: 'Password must be at least 6 characters.' });
    if (db.getUserByEmail(email)) return send(res, 409, { error: 'An account with that email already exists.' });

    const { hash, salt } = auth.hashPassword(String(password));
    const assigned_group = assignGroup(); // <-- random assignment happens here
    const user = db.createUser({
      email, full_name: String(full_name).trim(),
      password_hash: hash, password_salt: salt, assigned_group,
    });
    const token = auth.createSession(user.id);
    db.recordLogin({ user_id: user.id, email: user.email, event: "register" });
    return send(res, 201, { user: publicUser(user) }, {
      'Set-Cookie': `session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=28800`,
    });
  }

  // --- Login ---
  if (p === '/api/login' && req.method === 'POST') {
    const body = await readBody(req);
    const { email, password } = body;
    const user = db.getUserByEmail(email || '');
    if (!user || !auth.verifyPassword(String(password || ''), user.password_salt, user.password_hash)) {
      return send(res, 401, { error: 'Invalid email or password.' });
    }
    const token = auth.createSession(user.id);
    db.recordLogin({ user_id: user.id, email: user.email, event: "login" });
    return send(res, 200, { user: publicUser(user) }, {
      'Set-Cookie': `session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=28800`,
    });
  }

  // --- Logout ---
  if (p === '/api/logout' && req.method === 'POST') {
    const token = parseCookies(req).session;
    auth.destroySession(token);
    return send(res, 200, { ok: true }, {
      'Set-Cookie': 'session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0',
    });
  }

  // --- ADMIN EXPORTS (key-protected; set ADMIN_KEY env var to enable) ---
  // Usage: /api/admin/logins.csv?key=YOUR_KEY  (opens directly in Excel)
  //        /api/admin/users.csv?key=YOUR_KEY
  //        /api/admin/data.json?key=YOUR_KEY   (full backup for export_logins.py / query.js)
  if (p.startsWith('/api/admin/') && req.method === 'GET') {
    if (!ADMIN_KEY) return send(res, 403, { error: 'Exports disabled. Set ADMIN_KEY on the server to enable.' });
    if (url.searchParams.get('key') !== ADMIN_KEY) return send(res, 401, { error: 'Invalid admin key.' });
    const snap = db.snapshot();
    const usersById = new Map(snap.users.map((u) => [u.id, u]));
    const fmtIST = (iso) => {
      if (!iso) return '';
      const d = new Date(iso);
      return new Date(d.getTime() + (5 * 60 + 30) * 60000).toISOString().replace('T', ' ').slice(0, 19);
    };

    if (p === '/api/admin/logins.csv') {
      const rows = (snap.logins || []).slice().sort((a, b) => (a.login_at || '').localeCompare(b.login_at || ''))
        .map((r, i) => {
          const u = usersById.get(r.user_id) || {};
          return [i + 1, r.email || u.email || '', u.full_name || '', u.assigned_group || '', r.event || 'login', fmtIST(r.login_at), r.login_at || ''];
        });
      const csv = toCsv(['#', 'Email', 'Name', 'Group', 'Event', 'Login Time (IST)', 'Login Time (UTC)'], rows);
      return send(res, 200, csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="logins.csv"' });
    }

    if (p === '/api/admin/users.csv') {
      const byUser = {};
      for (const r of (snap.logins || [])) (byUser[r.user_id] = byUser[r.user_id] || []).push(r);
      const rows = snap.users.slice().sort((a, b) => a.id - b.id).map((u, i) => {
        const ev = (byUser[u.id] || []).slice().sort((a, b) => (a.login_at || '').localeCompare(b.login_at || ''));
        return [i + 1, u.email, u.full_name, u.assigned_group, fmtIST(u.created_at), ev.length ? fmtIST(ev[0].login_at) : '', ev.length ? fmtIST(ev[ev.length - 1].login_at) : '', ev.length];
      });
      const csv = toCsv(['#', 'Email', 'Name', 'Group', 'Registered (IST)', 'First Login (IST)', 'Last Login (IST)', 'Total Logins'], rows);
      return send(res, 200, csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="users.csv"' });
    }

    if (p === '/api/admin/data.json') {
      return send(res, 200, JSON.stringify(snap, null, 2), { 'Content-Disposition': 'attachment; filename="data.json"' });
    }

    return send(res, 404, { error: 'Unknown admin export.' });
  }

  // Everything below requires auth.
  const user = currentUser(req);
  if (!user) return send(res, 401, { error: 'Not authenticated.' });

  // --- Who am I (+ progress state) ---
  if (p === '/api/me' && req.method === 'GET') {
    const latest = db.getLatestAttemptForUser(user.id);
    return send(res, 200, {
      user: publicUser(user),
      attempt: latest ? {
        id: latest.id, status: latest.status,
        total_score: latest.total_score, max_score: latest.max_score,
        survey_done: !!db.getSurveyByAttempt(latest.id),
      } : null,
    });
  }

  // --- Fetch assessment (rounds + assigned type). Starts an attempt. ---
  if (p === '/api/assessment' && req.method === 'GET') {
    let attempt = db.getLatestAttemptForUser(user.id);
    if (!attempt || attempt.status === 'completed') {
      attempt = db.createAttempt({ user_id: user.id, assessment_type: user.assigned_group });
    }
    return send(res, 200, {
      attempt_id: attempt.id,
      assessment_type: user.assigned_group,
      total_questions: questions.totalQuestions(),
      rounds: questions.publicRounds(),
    });
  }

  // --- Submit assessment: grade, persist responses + scores + timing ---
  if (p === '/api/assessment/submit' && req.method === 'POST') {
    const body = await readBody(req);
    const { attempt_id, answers, duration_seconds } = body;
    const attempt = db.getAttemptById(Number(attempt_id));
    if (!attempt || attempt.user_id !== user.id) return send(res, 404, { error: 'Attempt not found.' });
    if (attempt.status === 'completed') return send(res, 409, { error: 'Assessment already submitted.' });

    const graded = questions.grade(answers || {});
    db.addResponses(attempt.id, graded.responses);
    const updated = db.completeAttempt(attempt.id, {
      duration_seconds: Number(duration_seconds) || null,
      total_score: graded.total_score,
      max_score: graded.max_score,
      round_scores: graded.round_scores,
    });
    return send(res, 200, {
      attempt_id: updated.id,
      total_score: updated.total_score,
      max_score: updated.max_score,
      round_scores: updated.round_scores,
      redirect: '/survey',
    });
  }

  // --- Leaderboard (for gamified UI). Ranks completed attempts by score. ---
  if (p === '/api/leaderboard' && req.method === 'GET') {
    const snap = db.snapshot();
    const rows = snap.attempts
      .filter((a) => a.status === 'completed')
      .map((a) => {
        const u = snap.users.find((x) => x.id === a.user_id);
        const name = u ? u.full_name : 'Candidate';
        return {
          name: name.split(' ')[0] + (name.split(' ')[1] ? ' ' + name.split(' ')[1][0] + '.' : ''),
          score: a.total_score,
          is_me: a.user_id === user.id,
        };
      })
      .sort((x, y) => y.score - x.score)
      .slice(0, 10);
    return send(res, 200, { leaderboard: rows });
  }

  // --- Submit post-assessment survey ---
  if (p === '/api/survey' && req.method === 'POST') {
    const body = await readBody(req);
    const { attempt_id, engagement, satisfaction, employer_attractiveness, would_recommend, perceived_fairness, comments } = body;
    const attempt = db.getAttemptById(Number(attempt_id));
    if (!attempt || attempt.user_id !== user.id) return send(res, 404, { error: 'Attempt not found.' });
    if (attempt.status !== 'completed') return send(res, 400, { error: 'Finish the assessment before the survey.' });
    if (![engagement, satisfaction, employer_attractiveness].every(likert)) {
      return send(res, 400, { error: 'Engagement, satisfaction and attractiveness ratings (1-5) are required.' });
    }
    const survey = db.createSurvey({
      attempt_id: attempt.id, user_id: user.id,
      engagement, satisfaction, employer_attractiveness,
      would_recommend: likert(would_recommend) ? would_recommend : null,
      perceived_fairness: likert(perceived_fairness) ? perceived_fairness : null,
      comments: typeof comments === 'string' ? comments.slice(0, 2000) : null,
    });
    return send(res, 200, { ok: true, survey_id: survey.id });
  }

  return send(res, 404, { error: 'Unknown API route.' });
}

/* --------------------------- static serving ---------------------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function serveStatic(req, res, url) {
  // Route friendly paths to their HTML files.
  let rel = url.pathname;
  if (rel === '/' || rel === '/login' || rel === '/register') rel = '/index.html';
  else if (rel === '/assessment') rel = '/assessment.html';
  else if (rel === '/survey') rel = '/survey.html';
  else if (rel === '/done' || rel === '/thanks') rel = '/done.html';

  const filePath = path.join(PUBLIC_DIR, path.normalize(rel));
  if (!filePath.startsWith(PUBLIC_DIR)) return send(res, 403, { error: 'Forbidden' });

  fs.readFile(filePath, (err, data) => {
    if (err) return send(res, 404, { error: 'Not found' });
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith('/api/')) {
    api(req, res, url).catch((err) => {
      send(res, 400, { error: err.message || 'Bad request' });
    });
  } else {
    serveStatic(req, res, url);
  }
});

server.listen(PORT, () => {
  console.log(`\n  Marketing Assessment Platform running at http://localhost:${PORT}`);
  console.log(`  Data file: ${db.DB_PATH}\n`);
});

module.exports = { server, assignGroup };
