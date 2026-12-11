/* Appointment booking form: static (GitHub Pages) version.
   There is no server here, so times are worked out in the browser and the
   request is sent to the clinic as a pre-filled WhatsApp message. */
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
  var SLOT = C.slotMinutes || 15;

  function todayIST() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()); }
  function nowMinIST() {
    var p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).split(':');
    return (+p[0]) * 60 + (+p[1]);
  }
  function addDays(s, n) { var d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function toMin(t) { var p = t.split(':'); return (+p[0]) * 60 + (+p[1]); }
  function toHHMM(m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function fmt12(t) { var m = toMin(t), h = Math.floor(m / 60), mm = m % 60; return ((h + 11) % 12 + 1) + ':' + String(mm).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM'); }
  function prettyDate(s) {
    return new Date(s + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  function showError(msg) { errEl.textContent = msg; errEl.hidden = !msg; if (msg) errEl.scrollIntoView({ block: 'center', behavior: 'smooth' }); }

  dateEl.min = todayIST();
  dateEl.max = addDays(todayIST(), C.maxAdvanceDays);

  var TYPES = { gyne: 'Gynecology consultation', pregnancy: 'Pregnancy care', infertility: 'Infertility consultation', pcos: 'PCOD / PCOS', menopause: 'Menopause', cosmetic: 'Cosmetic Gynecology consultation', followup: 'Follow-up' };
  var t = new URLSearchParams(location.search).get('type');
  if (t && TYPES[t]) form.visitType.value = TYPES[t];

  function clearSlots(msg) { slotsBox.innerHTML = ''; timeEl.value = ''; slotsMsg.textContent = msg; }

  function loadSlots() {
    var d = dateEl.value;
    timeEl.value = '';
    if (!d) { clearSlots('Choose a date to see available times.'); return; }
    var today = todayIST();
    if (d < today) { clearSlots('Please choose today or a future date.'); return; }
    if (d > addDays(today, C.maxAdvanceDays)) { clearSlots('Bookings open up to ' + C.maxAdvanceDays + ' days ahead.'); return; }
    var dow = new Date(d + 'T00:00:00Z').getUTCDay();
    if (C.openDays.indexOf(dow) < 0) { clearSlots(dow === 0 ? 'The clinic is closed on Sundays. Please choose Monday to Saturday.' : 'The clinic is closed on this day.'); return; }
    slotsBox.innerHTML = '';
    var now = d === today ? nowMinIST() : -1, any = false;
    C.sessions.forEach(function (s) {
      var list = [];
      for (var m = toMin(s.start); m + SLOT <= toMin(s.end); m += SLOT) if (m > now) list.push(toHHMM(m));
      if (!list.length) return;
      any = true;
      var g = document.createElement('div'); g.className = 'slot-group';
      var h = document.createElement('h3'); h.textContent = s.label; g.appendChild(h);
      var ul = document.createElement('div'); ul.className = 'slot-list';
      list.forEach(function (time) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'slot'; b.textContent = fmt12(time); b.dataset.time = time;
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', function () {
          slotsBox.querySelectorAll('.slot').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
          b.setAttribute('aria-pressed', 'true'); timeEl.value = time; showError('');
        });
        ul.appendChild(b);
      });
      g.appendChild(ul); slotsBox.appendChild(g);
    });
    slotsMsg.textContent = any ? 'Tap a preferred time. The clinic will confirm if it is free.' : 'No more slots are left today. Please pick another day.';
  }
  dateEl.addEventListener('change', loadSlots);

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    showError('');
    var f = form;
    if (f.website && f.website.value) return; // honeypot
    var phoneDigits = f.phone.value.replace(/\D/g, '');
    if (phoneDigits.length === 12 && phoneDigits.indexOf('91') === 0) phoneDigits = phoneDigits.slice(2);
    if (phoneDigits.length === 11 && phoneDigits[0] === '0') phoneDigits = phoneDigits.slice(1);
    if (f.name.value.trim().length < 2) return showError('Please enter your full name.');
    if (!/^[6-9]\d{9}$/.test(phoneDigits)) return showError('Please enter a valid 10-digit mobile number.');
    if (!f.visitType.value) return showError('Please choose a reason for visit.');
    if (!dateEl.value) return showError('Please choose a date.');
    if (!timeEl.value) return showError('Please choose a time slot.');
    if (!f.consent.checked) return showError('Please tick the consent box so the clinic can contact you.');

    var ref = 'WC-' + dateEl.value.replace(/-/g, '').slice(2) + '-' + Math.random().toString(16).slice(2, 6).toUpperCase();
    var lines = [
      'Hello ' + C.name + ', I would like to book an appointment.',
      'Name: ' + f.name.value.trim(),
      'Mobile: ' + phoneDigits,
      f.age.value ? 'Age: ' + f.age.value : '',
      f.email.value.trim() ? 'Email: ' + f.email.value.trim() : '',
      'Reason: ' + f.visitType.value,
      'Preferred: ' + prettyDate(dateEl.value) + ' at ' + fmt12(timeEl.value),
      f.note.value.trim() ? 'Note: ' + f.note.value.trim() : '',
      'Reference: ' + ref
    ].filter(Boolean);
    var wa = 'https://wa.me/' + C.whatsapp + '?text=' + encodeURIComponent(lines.join('\n'));

    document.getElementById('c-name').textContent = f.name.value.trim();
    document.getElementById('c-ref').textContent = ref;
    document.getElementById('c-date').textContent = prettyDate(dateEl.value);
    document.getElementById('c-time').textContent = fmt12(timeEl.value);
    document.getElementById('c-wa').href = wa;
    form.hidden = true;
    var conf = document.getElementById('confirmation');
    conf.hidden = false; conf.focus(); conf.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.open(wa, '_blank', 'noopener');
  });
})();
