/* Appointment booking form */
(function () {
  'use strict';
  var form = document.getElementById('booking-form');
  if (!form) return;
  var C = window.CLINIC;
  var dateEl = document.getElementById('date');
  var timeEl = document.getElementById('time');
  var slotsBox = document.getElementById('slots');
  var slotsMsg = document.getElementById('slots-msg');
  var errEl = document.getElementById('form-error');
  var btn = document.getElementById('submit-btn');

  function todayIST() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()); }
  function addDays(s, n) { var d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function prettyDate(s) {
    return new Date(s + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  function showError(msg) { errEl.textContent = msg; errEl.hidden = !msg; if (msg) errEl.scrollIntoView({ block: 'center', behavior: 'smooth' }); }

  dateEl.min = todayIST();
  dateEl.max = addDays(todayIST(), C.maxAdvanceDays);

  // preselect reason from ?type=
  var TYPES = { gyne: 'Gynecology consultation', pregnancy: 'Pregnancy care', infertility: 'Infertility consultation', pcos: 'PCOD / PCOS', menopause: 'Menopause', cosmetic: 'Cosmetic Gynecology consultation', followup: 'Follow-up' };
  var t = new URLSearchParams(location.search).get('type');
  if (t && TYPES[t]) form.visitType.value = TYPES[t];

  function clearSlots(msg) { slotsBox.innerHTML = ''; timeEl.value = ''; slotsMsg.textContent = msg; }

  function loadSlots() {
    var d = dateEl.value;
    timeEl.value = '';
    if (!d) { clearSlots('Choose a date to see available times.'); return; }
    if (new Date(d + 'T00:00:00Z').getUTCDay() === 0) { clearSlots('The clinic is closed on Sundays. Please choose Monday to Saturday.'); return; }
    clearSlots('Loading times…');
    fetch('/api/slots?date=' + encodeURIComponent(d), { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (dateEl.value !== d) return; // user changed date meanwhile
        if (!data.ok) { clearSlots(data.error || 'Could not load times.'); return; }
        if (!data.open || !data.slots.length) { clearSlots(data.message || 'No times available on this day.'); return; }
        slotsMsg.textContent = 'Tap a time to select it. Struck-through times are already booked.';
        ['Morning', 'Evening'].forEach(function (name) {
          var list = data.slots.filter(function (s) { return s.session === name; });
          if (!list.length) return;
          var g = document.createElement('div'); g.className = 'slot-group';
          var h = document.createElement('h3'); h.textContent = name; g.appendChild(h);
          var ul = document.createElement('div'); ul.className = 'slot-list';
          list.forEach(function (s) {
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'slot'; b.textContent = s.label; b.dataset.time = s.time;
            b.setAttribute('aria-pressed', 'false');
            if (!s.available) { b.disabled = true; b.title = 'Already booked'; }
            b.addEventListener('click', function () {
              slotsBox.querySelectorAll('.slot').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
              b.setAttribute('aria-pressed', 'true'); timeEl.value = s.time; showError('');
            });
            ul.appendChild(b);
          });
          g.appendChild(ul); slotsBox.appendChild(g);
        });
      })
      .catch(function () { clearSlots('Could not load times. Please check your connection or call the clinic.'); });
  }
  dateEl.addEventListener('change', loadSlots);

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    showError('');
    var f = form;
    var phoneDigits = f.phone.value.replace(/\D/g, '');
    if (phoneDigits.length === 12 && phoneDigits.indexOf('91') === 0) phoneDigits = phoneDigits.slice(2);
    if (phoneDigits.length === 11 && phoneDigits[0] === '0') phoneDigits = phoneDigits.slice(1);
    if (f.name.value.trim().length < 2) return showError('Please enter your full name.');
    if (!/^[6-9]\d{9}$/.test(phoneDigits)) return showError('Please enter a valid 10-digit mobile number.');
    if (!f.visitType.value) return showError('Please choose a reason for visit.');
    if (!dateEl.value) return showError('Please choose a date.');
    if (new Date(dateEl.value + 'T00:00:00Z').getUTCDay() === 0) return showError('The clinic is closed on Sundays. Please choose Monday to Saturday.');
    if (!timeEl.value) return showError('Please choose a time slot.');
    if (!f.consent.checked) return showError('Please tick the consent box so the clinic can contact you.');

    btn.disabled = true; btn.textContent = 'Sending…';
    fetch('/api/book', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: f.name.value, phone: phoneDigits, email: f.email.value, age: f.age.value,
        visitType: f.visitType.value, date: dateEl.value, time: timeEl.value, note: f.note.value,
        consent: f.consent.checked, website: f.website.value
      })
    }).then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }); })
      .then(function (res) {
        btn.disabled = false; btn.textContent = 'Request Appointment';
        if (!res.d.ok) { showError(res.d.error || 'Something went wrong. Please call the clinic.'); if (res.status === 409) loadSlots(); return; }
        var d = res.d;
        document.getElementById('c-name').textContent = d.name || f.name.value;
        document.getElementById('c-ref').textContent = d.ref;
        document.getElementById('c-date').textContent = prettyDate(dateEl.value);
        document.getElementById('c-time').textContent = d.label || timeEl.value;
        var msg = 'Hello ' + C.name + ', I requested an appointment on ' + prettyDate(dateEl.value) + ' at ' + (d.label || timeEl.value) +
          '. Name: ' + f.name.value.trim() + '. Reference: ' + d.ref + '. Please confirm.';
        document.getElementById('c-wa').href = 'https://wa.me/' + C.whatsapp + '?text=' + encodeURIComponent(msg);
        form.hidden = true;
        var conf = document.getElementById('confirmation');
        conf.hidden = false; conf.focus(); conf.scrollIntoView({ behavior: 'smooth', block: 'start' });
      })
      .catch(function () {
        btn.disabled = false; btn.textContent = 'Request Appointment';
        showError('Could not send your request. Please check your connection or call the clinic.');
      });
  });
})();
