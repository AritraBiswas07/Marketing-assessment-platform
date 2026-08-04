// Landing page: handles sign-in / registration and redirects to the assessment.
(function () {
  let mode = 'login';
  const $ = (id) => document.getElementById(id);
  const err = $('err');

  function setMode(m) {
    mode = m;
    $('tab-login').classList.toggle('active', m === 'login');
    $('tab-register').classList.toggle('active', m === 'register');
    $('name-field').classList.toggle('hidden', m !== 'register');
    $('submit').textContent = m === 'login' ? 'Sign in' : 'Create account & start';
    $('password').autocomplete = m === 'login' ? 'current-password' : 'new-password';
    err.classList.add('hidden');
  }
  $('tab-login').onclick = () => setMode('login');
  $('tab-register').onclick = () => setMode('register');

  function showErr(msg) { err.textContent = msg; err.classList.remove('hidden'); }

  // If already logged in, skip straight ahead.
  fetch('/api/me').then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (d && d.user) location.href = '/assessment';
  }).catch(() => {});

  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    err.classList.add('hidden');
    const payload = {
      email: $('email').value.trim(),
      password: $('password').value,
    };
    if (mode === 'register') payload.full_name = $('full_name').value.trim();
    $('submit').disabled = true;
    try {
      const res = await fetch('/api/' + mode, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) { showErr(data.error || 'Something went wrong.'); $('submit').disabled = false; return; }
      location.href = '/assessment';
    } catch (e) {
      showErr('Network error. Please try again.');
      $('submit').disabled = false;
    }
  });
})();
