/* Contact form: static (GitHub Pages) version. Sends the message as a pre-filled WhatsApp message. */
(function () {
  'use strict';
  var form = document.getElementById('contact-form');
  if (!form) return;
  var C = window.CLINIC;
  var err = document.getElementById('contact-error');
  var done = document.getElementById('contact-done');
  function show(m) { err.textContent = m; err.hidden = !m; }
  form.addEventListener('submit', function (e) {
    e.preventDefault(); show('');
    var f = form;
    if (f.website && f.website.value) return; // honeypot
    if (f.name.value.trim().length < 2) return show('Please enter your name.');
    if (f.phone.value.replace(/\D/g, '').length < 10) return show('Please enter a valid 10-digit mobile number.');
    if (f.message.value.trim().length < 5) return show('Please write a short message.');
    if (!f.consent.checked) return show('Please tick the consent box.');
    var text = 'Hello ' + C.name + '\nName: ' + f.name.value.trim() + '\nMobile: ' + f.phone.value.trim() + '\n\n' + f.message.value.trim();
    var wa = 'https://wa.me/' + C.whatsapp + '?text=' + encodeURIComponent(text);
    var link = done.querySelector('a.wa-link');
    if (link) link.href = wa;
    form.hidden = true; done.hidden = false;
    window.open(wa, '_blank', 'noopener');
  });
})();
