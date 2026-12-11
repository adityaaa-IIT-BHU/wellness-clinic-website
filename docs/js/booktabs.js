/* Book page tabs: clinic form / embedded external booking page (loaded only when its tab is opened). */
(function () {
  'use strict';
  var tc = document.getElementById('tab-clinic'), te = document.getElementById('tab-embed');
  var pc = document.getElementById('panel-clinic'), pe = document.getElementById('panel-embed');
  var frame = document.getElementById('embed-frame');
  if (!tc || !te || !pc || !pe) return;
  function show(which, focus) {
    var emb = which === 'embed';
    tc.setAttribute('aria-selected', emb ? 'false' : 'true');
    te.setAttribute('aria-selected', emb ? 'true' : 'false');
    tc.tabIndex = emb ? -1 : 0; te.tabIndex = emb ? 0 : -1;
    pc.hidden = emb; pe.hidden = !emb;
    if (emb && frame && !frame.getAttribute('src')) frame.setAttribute('src', frame.getAttribute('data-src'));
    if (focus) (emb ? te : tc).focus();
    try { history.replaceState(null, '', emb ? '#healthplix' : location.pathname + location.search); } catch (e) {}
  }
  tc.addEventListener('click', function () { show('clinic'); });
  te.addEventListener('click', function () { show('embed'); });
  [tc, te].forEach(function (t) {
    t.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { show(t === tc ? 'embed' : 'clinic', true); e.preventDefault(); }
    });
  });
  var q = new URLSearchParams(location.search).get('via');
  var def = (tc.parentNode.getAttribute('data-default') || 'clinic');
  if (location.hash === '#healthplix' || q === 'healthplix') show('embed');
  else if (def === 'embed' && location.hash !== '#online') show('embed');
  else show('clinic');
})();
