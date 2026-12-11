/* Filter + search for the Women's Health articles page */
(function () {
  'use strict';
  var cards = Array.prototype.slice.call(document.querySelectorAll('[data-article]'));
  var pills = Array.prototype.slice.call(document.querySelectorAll('[data-filter]'));
  var search = document.getElementById('article-search');
  var none = document.getElementById('no-results');
  var cat = 'all';

  // allow /articles?topic=menopause
  var q = new URLSearchParams(location.search).get('topic');
  if (q && pills.some(function (p) { return p.dataset.filter === q; })) cat = q;

  function apply() {
    var term = (search.value || '').trim().toLowerCase(), shown = 0;
    cards.forEach(function (c) {
      var ok = (cat === 'all' || c.dataset.cat === cat) && (!term || c.dataset.text.indexOf(term) >= 0);
      c.hidden = !ok;
      if (ok) shown++;
    });
    pills.forEach(function (p) {
      var on = p.dataset.filter === cat;
      p.classList.toggle('is-active', on);
      p.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    none.hidden = shown > 0;
  }
  pills.forEach(function (p) { p.addEventListener('click', function () { cat = p.dataset.filter; apply(); }); });
  search.addEventListener('input', apply);
  apply();
})();
