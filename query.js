#!/usr/bin/env node
// query.js — offline analysis / reporting tool (zero dependencies).
//
// Reads the JSON datastore (same file the server writes) and prints an
// A/B comparison between the two groups:
//   control = traditional assessment
//   test    = gamified assessment
//
// Usage:
//   node query.js                 # human-readable report
//   node query.js --json          # machine-readable JSON dump
//   DB_PATH=/path/data.json node query.js
//
// This is intentionally read-only: it never mutates the datastore, so it is
// safe to run against a live deployment.

const db = require('./db');

function mean(xs) {
  if (!xs.length) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
function round(x, d = 1) {
  if (x == null) return null;
  const f = Math.pow(10, d);
  return Math.round(x * f) / f;
}
function fmt(x) {
  return x == null ? '—' : String(x);
}

function analyze() {
  const s = db.snapshot();
  const usersById = new Map(s.users.map((u) => [u.id, u]));

  // Only completed attempts count toward score/time comparisons.
  const completed = s.attempts.filter((a) => a.status === 'completed');
  const surveysByAttempt = new Map(s.surveys.map((v) => [v.attempt_id, v]));

  const groups = {
    traditional: { label: 'Control (traditional)', users: 0, attempts: [], surveys: [] },
    gamified: { label: 'Test (gamified)', users: 0, attempts: [], surveys: [] },
  };

  for (const u of s.users) {
    if (groups[u.assigned_group]) groups[u.assigned_group].users += 1;
  }
  for (const a of completed) {
    const g = groups[a.assessment_type];
    if (g) g.attempts.push(a);
  }
  for (const v of s.surveys) {
    const a = s.attempts.find((x) => x.id === v.attempt_id);
    if (a && groups[a.assessment_type]) groups[a.assessment_type].surveys.push(v);
  }

  const summary = {};
  for (const key of Object.keys(groups)) {
    const g = groups[key];
    const scores = g.attempts.map((a) => a.total_score);
    const pcts = g.attempts.map((a) => (a.max_score ? (a.total_score / a.max_score) * 100 : 0));
    const times = g.attempts.map((a) => a.duration_seconds).filter((x) => x != null);
    summary[key] = {
      label: g.label,
      registered_users: g.users,
      completed_attempts: g.attempts.length,
      surveys_submitted: g.surveys.length,
      completion_rate: g.users ? round((g.attempts.length / g.users) * 100) : null,
      avg_score: round(mean(scores)),
      avg_score_pct: round(mean(pcts)),
      avg_duration_sec: round(mean(times)),
      // Survey means (1–5 Likert).
      avg_engagement: round(mean(g.surveys.map((v) => v.engagement))),
      avg_satisfaction: round(mean(g.surveys.map((v) => v.satisfaction))),
      avg_employer_attractiveness: round(mean(g.surveys.map((v) => v.employer_attractiveness))),
      avg_would_recommend: round(mean(g.surveys.map((v) => v.would_recommend).filter((x) => x != null))),
      avg_perceived_fairness: round(mean(g.surveys.map((v) => v.perceived_fairness).filter((x) => x != null))),
    };
  }

  return {
    generated_at: new Date().toISOString(),
    totals: {
      users: s.users.length,
      attempts: s.attempts.length,
      completed_attempts: completed.length,
      surveys: s.surveys.length,
    },
    groups: summary,
  };
}

function printReport(report) {
  const rows = [
    ['Registered users', 'registered_users'],
    ['Completed attempts', 'completed_attempts'],
    ['Completion rate %', 'completion_rate'],
    ['Surveys submitted', 'surveys_submitted'],
    ['Avg score', 'avg_score'],
    ['Avg score %', 'avg_score_pct'],
    ['Avg duration (s)', 'avg_duration_sec'],
    ['Avg engagement (1-5)', 'avg_engagement'],
    ['Avg satisfaction (1-5)', 'avg_satisfaction'],
    ['Avg employer appeal (1-5)', 'avg_employer_attractiveness'],
    ['Avg would-recommend (1-5)', 'avg_would_recommend'],
    ['Avg perceived fairness (1-5)', 'avg_perceived_fairness'],
  ];
  const g = report.groups;
  const label = (k) => (g[k] ? g[k].label : k);
  const w = 30;
  const col = (s2, n = 26) => String(s2).padEnd(n);

  console.log('\n=== Marketing Assessment — A/B Comparison ===');
  console.log('Generated:', report.generated_at);
  console.log('Totals:', JSON.stringify(report.totals));
  console.log('');
  console.log(col('Metric', w) + col(label('traditional')) + col(label('gamified')));
  console.log('-'.repeat(w + 52));
  for (const [name, key] of rows) {
    console.log(col(name, w) + col(fmt(g.traditional && g.traditional[key])) + col(fmt(g.gamified && g.gamified[key])));
  }
  console.log('');
}

if (require.main === module) {
  const report = analyze();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printReport(report);
  }
}

module.exports = { analyze };
