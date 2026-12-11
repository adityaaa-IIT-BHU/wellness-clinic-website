/* Shared behaviour: mobile menu, open/closed status, footer year */
(function () {
  'use strict';
  var btn = document.querySelector('.nav-toggle');
  var nav = document.getElementById('site-nav');
  if (btn && nav) {
    btn.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('open')) { nav.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); btn.focus(); }
    });
  }

  document.querySelectorAll('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });

  var C = window.CLINIC;
  var els = document.querySelectorAll('[data-open-status]');
  if (!C || !els.length) return;

  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var SHORT = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  function mins(s) { var p = s.split(':'); return +p[0] * 60 + +p[1]; }
  function fmt(s) { var p = s.split(':'), h = +p[0]; return ((h + 11) % 12 + 1) + ':' + p[1] + ' ' + (h >= 12 ? 'PM' : 'AM'); }
  function nowIST() {
    var parts = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(new Date()).forEach(function (x) { parts[x.type] = x.value; });
    return { day: SHORT[parts.weekday], m: (+parts.hour % 24) * 60 + +parts.minute };
  }
  function status() {
    var n = nowIST(), i, d, s;
    if (C.openDays.indexOf(n.day) >= 0) {
      for (i = 0; i < C.sessions.length; i++) {
        s = C.sessions[i];
        if (n.m >= mins(s.start) && n.m < mins(s.end)) return { open: true, text: 'Open now · until ' + fmt(s.end) };
      }
    }
    for (d = 0; d <= 7; d++) {
      var day = (n.day + d) % 7;
      if (C.openDays.indexOf(day) < 0) continue;
      for (i = 0; i < C.sessions.length; i++) {
        s = C.sessions[i];
        if (d === 0 && mins(s.start) <= n.m) continue;
        var when = d === 0 ? 'today' : d === 1 ? 'tomorrow' : DAYS[day];
        var closedToday = C.openDays.indexOf(n.day) < 0 ? 'Closed today (' + DAYS[n.day] + ') · ' : 'Closed now · ';
        return { open: false, text: closedToday + 'opens ' + when + ' at ' + fmt(s.start) };
      }
    }
    return { open: false, text: 'Closed now' };
  }
  function paint() {
    var st = status();
    els.forEach(function (el) {
      el.textContent = st.text;
      el.classList.toggle('is-open', st.open);
      el.classList.toggle('is-closed', !st.open);
    });
  }
  paint();
  setInterval(paint, 60000);
})();
