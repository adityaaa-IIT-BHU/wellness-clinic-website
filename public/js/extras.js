/* Page options: design switch (Classic / Bloom) and optional soft background music.
   Music is OFF by default (browsers do not allow autoplay) and starts only when the visitor presses Music.
   The built-in music is generated live with the Web Audio API, so no audio file or licence is needed. */
(function () {
  'use strict';

  // ---------- design switch ----------
  var themeBtn = document.getElementById('theme-btn');
  var root = document.documentElement;
  var THEMES = ['classic', 'bloom', 'mint'];
  var NAMES = { classic: 'Classic (plum & gold)', bloom: 'Bloom (blush & rose)', mint: 'Fresh (light green & pink)' };
  function setTheme(t) {
    root.setAttribute('data-theme', t);
    try { localStorage.setItem('wc-theme', t); } catch (e) {}
    if (themeBtn) themeBtn.title = 'Design: ' + NAMES[t] + '. Click for the next design.';
  }
  if (themeBtn) {
    var cur = root.getAttribute('data-theme');
    setTheme(THEMES.indexOf(cur) >= 0 ? cur : 'bloom');
    themeBtn.addEventListener('click', function () {
      setTheme(THEMES[(THEMES.indexOf(root.getAttribute('data-theme')) + 1) % THEMES.length]);
    });
  }

  // ---------- music ----------
  var btn = document.getElementById('music-btn');
  if (!btn) return;
  var C = window.CLINIC || {};
  var on = false, ctx = null, master = null, reverbIn = null, timer = null, audioEl = null;

  function store(v) { try { localStorage.setItem('wc-music', v ? 'on' : 'off'); } catch (e) {} }
  function wanted() { try { return localStorage.getItem('wc-music') === 'on'; } catch (e) { return false; } }
  function paint() {
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.classList.toggle('is-on', on);
    btn.title = on ? 'Pause background music' : 'Play soft background music';
    var s = btn.querySelector('span'); if (s) s.textContent = on ? 'Music on' : 'Music';
  }

  function hz(n) { return 440 * Math.pow(2, (n - 69) / 12); } // MIDI note -> Hz
  // Slow, warm progression (Cmaj9 - Am9 - Fmaj9 - G6/9), MIDI notes
  var CHORDS = [[48, 52, 55, 59, 62], [45, 48, 52, 55, 59], [41, 45, 48, 52, 55], [43, 47, 50, 52, 57]];
  var SCALE = [72, 74, 76, 79, 81, 84, 79, 76]; // C major pentatonic, upper register
  var CHORD_SECS = 9;

  function makeReverb(c) {
    var len = c.sampleRate * 3.6, buf = c.createBuffer(2, len, c.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    var conv = c.createConvolver(); conv.buffer = buf; return conv;
  }

  function pad(freq, t, dur) {
    [-5, 5].forEach(function (det) {
      var o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = 'triangle'; o.frequency.value = freq; o.detune.value = det;
      f.type = 'lowpass'; f.frequency.value = 850;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + 3);
      g.gain.setValueAtTime(0.05, t + dur - 3);
      g.gain.linearRampToValueAtTime(0.0001, t + dur + 1.5);
      o.connect(f); f.connect(g); g.connect(master); g.connect(reverbIn);
      o.start(t); o.stop(t + dur + 2);
    });
  }

  function pluck(freq, t) {
    var o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    o2.type = 'sine'; o2.frequency.value = freq * 2.005; // soft bell overtone
    var g2 = ctx.createGain(); g2.gain.value = 0.22;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.075, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
    o.connect(g); o2.connect(g2); g2.connect(g);
    g.connect(master); g.connect(reverbIn);
    o.start(t); o2.start(t); o.stop(t + 3.4); o2.stop(t + 3.4);
  }

  var scheduledChord = -1, noteIdx = 0;
  function tick() {
    if (!on || !ctx) return;
    // chord position follows the clock, so the harmony stays continuous when moving between pages
    var slot = Math.floor(Date.now() / (CHORD_SECS * 1000));
    if (slot !== scheduledChord) {
      scheduledChord = slot;
      var chord = CHORDS[slot % CHORDS.length], t0 = ctx.currentTime + 0.05;
      chord.forEach(function (n, i) { pad(hz(n), t0 + i * 0.25, CHORD_SECS + 1); });
    }
    if (Math.random() < 0.72) {
      noteIdx = (noteIdx + (Math.random() < 0.5 ? 1 : 2) + SCALE.length) % SCALE.length;
      pluck(hz(SCALE[noteIdx]), ctx.currentTime + 0.05);
    }
    timer = setTimeout(tick, 1700 + Math.random() * 2300);
  }

  function startGenerated() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0;
      var comp = ctx.createDynamicsCompressor();
      reverbIn = ctx.createGain(); reverbIn.gain.value = 0.9;
      var rev = makeReverb(ctx), wet = ctx.createGain(); wet.gain.value = 0.7;
      reverbIn.connect(rev); rev.connect(wet); wet.connect(comp);
      master.connect(comp); comp.connect(ctx.destination);
    }
    if (ctx.resume) ctx.resume();
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 2.5); // gentle fade-in
    scheduledChord = -1;
    tick();
    return true;
  }
  function stopGenerated() {
    clearTimeout(timer);
    if (!ctx) return;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 1.2);
    var c = ctx; setTimeout(function () { if (!on && c.suspend) c.suspend(); }, 1500);
  }

  function play() {
    var ok = true;
    if (C.musicSrc) {
      if (!audioEl) { audioEl = new Audio(C.musicSrc); audioEl.loop = true; audioEl.volume = 0.25; }
      var p = audioEl.play(); if (p && p.catch) p.catch(function () { on = false; paint(); });
    } else { ok = startGenerated(); }
    on = ok; store(ok); paint();
  }
  function pause() {
    on = false; store(false); paint();
    if (audioEl) audioEl.pause();
    stopGenerated();
  }

  btn.addEventListener('click', function () { on ? pause() : play(); });
  document.addEventListener('visibilitychange', function () {
    if (!on) return;
    if (document.hidden) { clearTimeout(timer); if (ctx && ctx.suspend) ctx.suspend(); if (audioEl) audioEl.pause(); }
    else { if (ctx && ctx.resume) ctx.resume(); if (audioEl) audioEl.play(); if (!C.musicSrc) { clearTimeout(timer); tick(); } }
  });

  // If the visitor had music on before, resume at their first tap/click/key on this page (browser rule).
  paint();
  if (wanted()) {
    var resume = function (e) {
      document.removeEventListener('pointerdown', resume, true);
      document.removeEventListener('keydown', resume, true);
      if (e.target && btn.contains(e.target)) return; // the button's own click handles it
      if (!on) play();
    };
    document.addEventListener('pointerdown', resume, true);
    document.addEventListener('keydown', resume, true);
    btn.title = 'Music will resume when you tap anywhere';
  }
})();
