/* Admin dashboard (the server only serves this page after password check) */
(function () {
  'use strict';
  var rows = document.getElementById('rows');
  var msgRows = document.getElementById('msg-rows');
  var summary = document.getElementById('admin-summary');
  var fDate = document.getElementById('f-date'), fStatus = document.getElementById('f-status'), fAll = document.getElementById('f-all');

  function td(text, cls) { var c = document.createElement('td'); c.textContent = text == null ? '' : text; if (cls) c.className = cls; return c; }
  function fmt12(s) { var p = s.split(':'), h = +p[0]; return ((h + 11) % 12 + 1) + ':' + p[1] + ' ' + (h >= 12 ? 'PM' : 'AM'); }
  function pretty(d) { return new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); }

  function load() {
    var q = new URLSearchParams();
    if (fDate.value) q.set('date', fDate.value);
    if (fStatus.value) q.set('status', fStatus.value);
    if (fAll.checked) q.set('all', '1');
    fetch('/api/admin/bookings?' + q.toString()).then(function (r) { return r.json(); }).then(function (d) {
      rows.innerHTML = '';
      summary.textContent = d.bookings.length + ' appointment' + (d.bookings.length === 1 ? '' : 's') + ' shown';
      d.bookings.forEach(function (b) {
        var tr = document.createElement('tr');
        tr.appendChild(td(pretty(b.date))); tr.appendChild(td(fmt12(b.time))); tr.appendChild(td(b.name + (b.age ? ' (' + b.age + ')' : '')));
        var ph = document.createElement('td'); var a = document.createElement('a'); a.href = 'tel:+91' + b.phone; a.textContent = b.phone; ph.appendChild(a); tr.appendChild(ph);
        tr.appendChild(td(b.visitType)); tr.appendChild(td(b.note)); tr.appendChild(td(b.id));
        var st = document.createElement('td'); var sel = document.createElement('select'); sel.setAttribute('aria-label', 'Status for ' + b.name);
        d.statuses.forEach(function (s) { var o = document.createElement('option'); o.textContent = s; if (s === b.status) o.selected = true; sel.appendChild(o); });
        sel.className = 'st-' + b.status;
        sel.addEventListener('change', function () {
          fetch('/api/admin/bookings/' + encodeURIComponent(b.id) + '/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: sel.value }) })
            .then(function (r) { return r.json(); }).then(function (x) { if (x.ok) { sel.className = 'st-' + x.booking.status; } else { alert(x.error || 'Could not update'); load(); } });
        });
        st.appendChild(sel); tr.appendChild(st);
        rows.appendChild(tr);
      });
    });
    fetch('/api/admin/messages').then(function (r) { return r.json(); }).then(function (d) {
      msgRows.innerHTML = '';
      d.messages.forEach(function (m) {
        var tr = document.createElement('tr');
        tr.appendChild(td(new Date(m.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })));
        tr.appendChild(td(m.name)); tr.appendChild(td(m.phone)); tr.appendChild(td(m.message));
        msgRows.appendChild(tr);
      });
    });
  }
  [fDate, fStatus, fAll].forEach(function (el) { el.addEventListener('change', load); });
  document.getElementById('f-clear').addEventListener('click', function () { fDate.value = ''; fStatus.value = ''; fAll.checked = false; load(); });
  load();
})();
