// assessment.js — renders EITHER the gamified or traditional UI over the
// SAME shared questions, tracks answers + timing, submits, and redirects to
// the survey. The assigned group is decided server-side; the client only
// changes presentation.
(function () {
  const $ = (id) => document.getElementById(id);
  let DATA = null;          // { attempt_id, assessment_type, rounds, total_questions }
  let answers = {};          // { roundKey: { qid: index } }
  let flat = [];             // flattened [{round, q}] for gamified step-through
  let cursor = 0;            // current index in gamified mode
  let startTime = null;
  let gamePoints = 0;
  let earnedBadges = new Set();

  const BADGES = [
    { id: 'starter', label: '🚀 Getting Started', at: 1 },
    { id: 'momentum', label: '🔥 On a Roll', at: 5 },
    { id: 'halfway', label: '⭐ Halfway Hero', at: 0.5 },
    { id: 'finisher', label: '🏆 Finisher', at: 1.0 },
  ];

  function logout() {
    fetch('/api/logout', { method: 'POST' }).finally(() => (location.href = '/'));
  }
  $('logout').onclick = logout;

  function pop(text) {
    const el = $('pop');
    el.textContent = text;
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 1100);
  }

  // ---- load assessment ----
  fetch('/api/assessment')
    .then((r) => { if (r.status === 401) { location.href = '/'; throw new Error('auth'); } return r.json(); })
    .then((d) => {
      DATA = d;
      d.rounds.forEach((round) => {
        answers[round.key] = {};
        round.questions.forEach((q) => flat.push({ round, q }));
      });
      renderIntro();
    })
    .catch(() => {});

  function renderIntro() {
    $('loading').classList.add('hidden');
    $('intro').classList.remove('hidden');
    const gam = DATA.assessment_type === 'gamified';
    $('intro-tag').textContent = gam ? '🎮 Challenge Mode' : 'Standard Assessment';
    $('intro-title').textContent = gam
      ? 'The Marketing Gauntlet'
      : 'Marketing Role Assessment';
    $('intro-desc').innerHTML = gam
      ? `Take on <b>3 rounds</b>, earn points and badges, and climb the leaderboard. ${DATA.total_questions} questions in total. Answer fast, think sharp!`
      : `This assessment has <b>3 sections</b> with ${DATA.total_questions} multiple-choice questions in total. Read each question carefully and select the best answer.`;
    const rows = DATA.rounds.map((r, i) =>
      `<div class="opt" style="cursor:default"><span class="title-badge">${r.icon}</span>
        <div><b>${r.title.replace(/^Round \d+ — /, gam ? `Level ${i + 1}: ` : '')}</b>
        <div class="muted small">${r.blurb} · ${r.questions.length} questions</div></div></div>`
    ).join('');
    $('intro-rounds').innerHTML = `<div style="margin-top:16px">${rows}</div>`;
    $('start').textContent = gam ? 'Enter the Gauntlet ▶' : 'Start assessment';
    $('start').onclick = () => {
      startTime = Date.now();
      $('intro').classList.add('hidden');
      $('assess').classList.remove('hidden');
      if (gam) renderGamified(); else renderTraditional();
    };
  }
  // ============ TRADITIONAL ============
  function renderTraditional() {
    const el = $('assess');
    let html = '<span class="tag">Standard Assessment</span>';
    DATA.rounds.forEach((round, ri) => {
      html += `<h2 style="margin-top:${ri ? 28 : 14}px">${round.title}</h2>
               <p class="muted small">${round.blurb}</p>`;
      round.questions.forEach((q, qi) => {
        html += `<div class="q"><div class="prompt">${qi + 1}. ${q.prompt}</div>`;
        q.options.forEach((opt, oi) => {
          html += `<div class="opt" data-round="${round.key}" data-q="${q.id}" data-i="${oi}">
                     <span class="mark">${String.fromCharCode(65 + oi)}</span><span>${opt}</span></div>`;
        });
        html += '</div>';
      });
    });
    html += `<div id="err" class="error hidden"></div>
             <div class="progress" style="margin:16px 0"><i id="bar"></i></div>
             <button id="submit" class="btn block">Submit assessment</button>`;
    el.innerHTML = html;

    el.querySelectorAll('.opt').forEach((node) => {
      node.onclick = () => {
        const { round, q, i } = node.dataset;
        el.querySelectorAll(`.opt[data-q="${q}"]`).forEach((n) => n.classList.remove('sel'));
        node.classList.add('sel');
        answers[round][q] = Number(i);
        updateTradProgress();
      };
    });
    $('submit').onclick = () => submit(false);
  }

  function answeredCount() {
    let n = 0;
    Object.values(answers).forEach((r) => (n += Object.keys(r).length));
    return n;
  }
  function updateTradProgress() {
    const pct = Math.round((answeredCount() / DATA.total_questions) * 100);
    const bar = $('bar'); if (bar) bar.style.width = pct + '%';
  }

  // ============ GAMIFIED ============
  function renderGamified() {
    cursor = 0; gamePoints = 0; earnedBadges = new Set();
    drawGameStep();
    maybeBadge('starter');
  }

  function drawGameStep() {
    const el = $('assess');
    const total = flat.length;
    const { round, q } = flat[cursor];
    const levelNum = DATA.rounds.findIndex((r) => r.key === round.key) + 1;
    const pct = Math.round((cursor / total) * 100);

    const badgesHtml = BADGES.map((b) =>
      `<span class="badge ${earnedBadges.has(b.id) ? '' : 'locked'}">${b.label}</span>`).join('');

    el.innerHTML = `
      <div class="hud">
        <div class="stat"><b id="pts">${gamePoints}</b><span>Points</span></div>
        <div class="stat"><b>${levelNum}/3</b><span>Level</span></div>
        <div class="stat"><b>${cursor + 1}/${total}</b><span>Question</span></div>
      </div>
      <div class="progress"><i style="width:${pct}%"></i></div>
      <div class="badges" style="margin-top:12px">${badgesHtml}</div>
      <h2 style="margin-top:18px">${round.icon} Level ${levelNum}: ${round.title.replace(/^Round \d+ — /, '')}</h2>
      <div class="q" style="margin-top:10px"><div class="prompt">${q.prompt}</div><div id="opts"></div></div>
      <div id="err" class="error hidden"></div>
    `;
    const opts = $('opts');
    q.options.forEach((opt, oi) => {
      const node = document.createElement('div');
      node.className = 'opt';
      node.innerHTML = `<span class="mark">${String.fromCharCode(65 + oi)}</span><span>${opt}</span>`;
      node.onclick = () => chooseGame(round.key, q.id, oi, node);
      opts.appendChild(node);
    });
  }

  let locking = false;
  function chooseGame(roundKey, qid, oi, node) {
    if (locking) return;
    locking = true;
    document.querySelectorAll('#opts .opt').forEach((n) => n.classList.remove('sel'));
    node.classList.add('sel');
    const firstTime = answers[roundKey][qid] === undefined;
    answers[roundKey][qid] = oi;

    // Award points for progressing (not correctness — kept hidden to mirror the
    // traditional test's fairness; correctness is graded server-side).
    if (firstTime) { gamePoints += 100; animatePoints(); }
    pop('+100 XP');

    const total = flat.length;
    setTimeout(() => {
      locking = false;
      if (cursor + 1 >= total) { maybeBadge('finisher'); submit(true); return; }
      cursor++;
      if (cursor === 4) maybeBadge('momentum');
      if (cursor >= Math.floor(total / 2)) maybeBadge('halfway');
      drawGameStep();
    }, 420);
  }

  function animatePoints() {
    const el = $('pts'); if (!el) return;
    el.textContent = gamePoints;
    el.style.transform = 'scale(1.35)';
    el.style.color = 'var(--accent)';
    setTimeout(() => { el.style.transform = 'scale(1)'; el.style.color = ''; }, 220);
  }

  function maybeBadge(id) {
    if (earnedBadges.has(id)) return;
    earnedBadges.add(id);
    const b = BADGES.find((x) => x.id === id);
    if (b && startTime) pop(b.label + ' unlocked!');
  }

  // ============ SUBMIT ============
  async function submit(isGame) {
    const duration = Math.round((Date.now() - startTime) / 1000);
    if (!isGame && answeredCount() < DATA.total_questions) {
      const e = $('err');
      e.textContent = `Please answer all questions (${answeredCount()}/${DATA.total_questions} done).`;
      e.classList.remove('hidden');
      e.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const btn = $('submit'); if (btn) { btn.disabled = true; btn.textContent = 'Submitting…'; }
    try {
      const res = await fetch('/api/assessment/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attempt_id: DATA.attempt_id, answers, duration_seconds: duration }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submit failed');
      sessionStorage.setItem('lastResult', JSON.stringify({ ...data, assessment_type: DATA.assessment_type }));
      location.href = '/survey';
    } catch (e) {
      const el = $('err');
      if (el) { el.textContent = e.message; el.classList.remove('hidden'); }
      if (btn) { btn.disabled = false; btn.textContent = 'Submit assessment'; }
    }
  }
})();
