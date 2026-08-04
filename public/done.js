// done.js — confirmation page. Shows the leaderboard for gamified candidates.
(function () {
  const $ = (id) => document.getElementById(id);
  $('logout').onclick = () => fetch('/api/logout', { method: 'POST' }).finally(() => (location.href = '/'));

  fetch('/api/me').then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (!d || !d.user) { location.href = '/'; return; }
    if (d.user.assigned_group === 'gamified') loadLeaderboard();
  });

  function loadLeaderboard() {
    fetch('/api/leaderboard').then((r) => r.json()).then((d) => {
      if (!d.leaderboard || !d.leaderboard.length) return;
      $('lb-wrap').classList.remove('hidden');
      $('lb').innerHTML = d.leaderboard.map((row, i) =>
        `<li class="${row.is_me ? 'me' : ''}"><span><span class="rank">#${i + 1}</span> ${row.name}${row.is_me ? ' (you)' : ''}</span><b>${row.score}</b></li>`
      ).join('');
    });
  }
})();
