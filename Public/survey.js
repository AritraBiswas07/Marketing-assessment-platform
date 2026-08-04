// survey.js — post-assessment survey capturing engagement, satisfaction and
// employer attractiveness (plus two supporting measures). Linked server-side
// to the attempt and its scores.
(function () {
  const $ = (id) => document.getElementById(id);
  let attemptId = null;

  const ITEMS = [
    { key: 'engagement', q: 'How engaged did you feel during the assessment?', lo: 'Not at all', hi: 'Extremely' },
    { key: 'satisfaction', q: 'How satisfied are you with the assessment experience?', lo: 'Very unsatisfied', hi: 'Very satisfied' },
    { key: 'employer_attractiveness', q: 'Based on this experience, how attractive is Nimbus Marketing as an employer?', lo: 'Not attractive', hi: 'Very attractive' },
    { key: 'would_recommend', q: 'How likely are you to recommend applying here to a friend?', lo: 'Not likely', hi: 'Very likely' },
    { key: 'perceived_fairness', q: 'How fair did the assessment feel?', lo: 'Very unfair', hi: 'Very fair' },
  ];
  const answers = {};

  // Guard: must have a completed attempt. Also surface score if present.
  fetch('/api/me').then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (!d || !d.user) { location.href = '/'; return; }
    if (!d.attempt || d.attempt.status !== 'completed') { location.href = '/assessment'; return; }
    if (d.attempt.survey_done) { location.href = '/done'; return; }
    attemptId = d.attempt.id;
    const cached = sessionStorage.getItem('lastResult');
    if (cached) {
      try {
        const r = JSON.parse(cached);
        $('result').classList.remove('hidden');
        $('result').innerHTML = `You scored <b>${r.total_score}</b> / ${r.max_score} points. Thanks for completing the ${r.assessment_type === 'gamified' ? 'challenge' : 'assessment'}!`;
      } catch (e) {}
    }
  });

  const form = $('survey');
  ITEMS.forEach((item) => {
    const wrap = document.createElement('div');
    wrap.style.marginTop = '20px';
    let scale = `<label>${item.q}</label><div class="likert" data-key="${item.key}">`;
    for (let n = 1; n <= 5; n++) {
      scale += `<label data-v="${n}"><input type="radio" name="${item.key}" value="${n}">${n}</label>`;
    }
    scale += `</div><div class="scalehint"><span>${item.lo}</span><span>${item.hi}</span></div>`;
    wrap.innerHTML = scale;
    form.appendChild(wrap);
  });
  const cmt = document.createElement('div');
  cmt.style.marginTop = '20px';
  cmt.innerHTML = `<label for="comments">Any additional comments? (optional)</label>
    <textarea id="comments" rows="3" placeholder="Tell us what you thought…"></textarea>`;
  form.appendChild(cmt);

  form.querySelectorAll('.likert').forEach((row) => {
    row.querySelectorAll('label').forEach((lbl) => {
      lbl.onclick = () => {
        row.querySelectorAll('label').forEach((l) => l.classList.remove('on'));
        lbl.classList.add('on');
        answers[row.dataset.key] = Number(lbl.dataset.v);
      };
    });
  });

  $('submit').onclick = async () => {
    const err = $('err');
    err.classList.add('hidden');
    for (const req of ['engagement', 'satisfaction', 'employer_attractiveness']) {
      if (!answers[req]) {
        err.textContent = 'Please answer the engagement, satisfaction and employer questions.';
        err.classList.remove('hidden');
        return;
      }
    }
    $('submit').disabled = true;
    try {
      const res = await fetch('/api/survey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attempt_id: attemptId,
          engagement: answers.engagement,
          satisfaction: answers.satisfaction,
          employer_attractiveness: answers.employer_attractiveness,
          would_recommend: answers.would_recommend,
          perceived_fairness: answers.perceived_fairness,
          comments: $('comments').value,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submit failed');
      sessionStorage.removeItem('lastResult');
      location.href = '/done';
    } catch (e) {
      err.textContent = e.message;
      err.classList.remove('hidden');
      $('submit').disabled = false;
    }
  };
})();
