/* Contact form */
(function () {
  'use strict';
  var form = document.getElementById('contact-form');
  if (!form) return;
  var err = document.getElementById('contact-error');
  var done = document.getElementById('contact-done');
  function show(m) { err.textContent = m; err.hidden = !m; }
  form.addEventListener('submit', function (e) {
    e.preventDefault(); show('');
    var f = form, btn = f.querySelector('button[type=submit]');
    if (f.name.value.trim().length < 2) return show('Please enter your name.');
    if (f.phone.value.replace(/\D/g, '').length < 10) return show('Please enter a valid 10-digit mobile number.');
    if (f.message.value.trim().length < 5) return show('Please write a short message.');
    if (!f.consent.checked) return show('Please tick the consent box.');
    btn.disabled = true;
    fetch('/api/contact', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: f.name.value, phone: f.phone.value, message: f.message.value, consent: f.consent.checked, website: f.website.value })
    }).then(function (r) { return r.json(); }).then(function (d) {
      btn.disabled = false;
      if (!d.ok) return show(d.error || 'Something went wrong. Please call the clinic.');
      form.hidden = true; done.hidden = false;
    }).catch(function () { btn.disabled = false; show('Could not send. Please check your connection or call the clinic.'); });
  });
})();
