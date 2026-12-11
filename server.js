'use strict';
/*
 * Wellness Clinic website server (no framework, no database to install).
 * - Renders pages from /views with shared layout
 * - Articles are Markdown files in /content/articles
 * - Bookings and messages are stored as JSON files in DATA_DIR
 * All clinic details live in config/clinic.json
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;

// ---- tiny .env loader -------------------------------------------------------
try {
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) { /* no .env file, fine */ }

const PROD = process.env.NODE_ENV === 'production';
const PORT = +process.env.PORT || 3000;
const SITE_URL = (process.env.SITE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const DATA_DIR = path.resolve(ROOT, process.env.DATA_DIR || 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const clinic = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'clinic.json'), 'utf8'));
const TZ = 'Asia/Kolkata';
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ---- small helpers ------------------------------------------------------------
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function fmt12(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
const toMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const toHHMM = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

// derived clinic fields used in templates
clinic.hoursText = clinic.sessions.map(s => `${fmt12(s.start)} – ${fmt12(s.end)}`).join(' &nbsp;|&nbsp; ');
clinic.address.oneLine = `${clinic.address.line1}, ${clinic.address.line2}, ${clinic.address.city} - ${clinic.address.pin}`;
clinic.mapQuery = encodeURIComponent(`Wellness Clinic B-14 Vikas Marg Laxmi Nagar Delhi ${clinic.address.pin}`);
const ARROW = '<svg class="icon" aria-hidden="true"><use href="/icons.svg#arrow"/></svg>';
clinic.onlineCards = (clinic.onlinePlatforms || []).map(pl => `<a class="platform" href="${esc(pl.url)}" target="_blank" rel="noopener"><span class="platform-name">${esc(pl.name)}</span>${pl.note && !/^TODO/.test(pl.note) ? `<span class="platform-note">${esc(pl.note)}</span>` : ''}<span class="platform-cta">${esc(pl.cta)} ${ARROW}</span></a>`).join('');
const DOTS = ['#c2287f', '#d4a017', '#7a1f6b', '#1b8a84'];
clinic.onlineList = (clinic.onlinePlatforms || []).map((pl, i) => `<a class="op-link" href="${esc(pl.url)}" target="_blank" rel="noopener" style="--dot:${DOTS[i % 4]}"><span class="op-name">${esc(pl.name)}${pl.note && !/^TODO/.test(pl.note) ? `<small>${esc(pl.note)}</small>` : ''}</span>${ARROW}</a>`).join('');
clinic.emailBlock = clinic.email ? `<p><svg class="icon" aria-hidden="true"><use href="/icons.svg#mail"/></svg> <a href="mailto:${esc(clinic.email)}">${esc(clinic.email)}</a></p>` : '';

function istNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: (+p.hour % 24) * 60 + +p.minute };
}
const dayOfWeek = ds => new Date(ds + 'T00:00:00Z').getUTCDay();
function addDays(ds, n) { const d = new Date(ds + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function validDate(ds) {
  if (typeof ds !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ds)) return false;
  const d = new Date(ds + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === ds;
}

// ---- persistence -------------------------------------------------------------
function loadJson(file, def) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8')); } catch (e) { return def; }
}
function saveJson(file, data) {
  const p = path.join(DATA_DIR, file);
  fs.writeFileSync(p + '.tmp', JSON.stringify(data, null, 2));
  fs.renameSync(p + '.tmp', p);
}
let bookings = loadJson('bookings.json', []);
let messages = loadJson('messages.json', []);

// ---- slots -------------------------------------------------------------------
function slotsForDate(date) {
  if (!validDate(date)) return { ok: false, error: 'Please choose a valid date.' };
  const now = istNow();
  if (date < now.date) return { ok: false, error: 'Please choose today or a future date.' };
  if (date > addDays(now.date, clinic.maxAdvanceDays)) return { ok: false, error: `Bookings open up to ${clinic.maxAdvanceDays} days ahead.` };
  const dow = dayOfWeek(date);
  if (!clinic.openDays.includes(dow)) {
    return { ok: true, open: false, message: dow === 0 ? 'The clinic is closed on Sundays. Please choose Monday to Saturday.' : 'The clinic is closed on this day.', slots: [] };
  }
  const taken = new Set(bookings.filter(b => b.date === date && b.status !== 'Cancelled').map(b => b.time));
  const slots = [];
  for (const s of clinic.sessions) {
    for (let t = toMin(s.start); t + clinic.slotMinutes <= toMin(s.end); t += clinic.slotMinutes) {
      if (date === now.date && t <= now.minutes) continue; // already passed (IST)
      const time = toHHMM(t);
      slots.push({ time, label: fmt12(time), session: s.label, available: !taken.has(time) });
    }
  }
  return { ok: true, open: true, slots, message: slots.length ? '' : 'No more slots are left today. Please pick another day.' };
}

// ---- markdown (small, safe subset) -------------------------------------------
function inline(s) {
  let t = esc(s);
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  t = t.replace(/\[([^\]]+)\]\((\/[^)\s]*)\)/g, '<a href="$2">$1</a>');
  return t;
}
function md(src) {
  const L = src.split('\n');
  const out = [];
  let i = 0;
  while (i < L.length) {
    const line = L[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if ((m = line.match(/^:::\s*(\w+)\s*(.*)$/))) {
      const inner = [];
      i++;
      while (i < L.length && L[i].trim() !== ':::') { inner.push(L[i]); i++; }
      i++;
      out.push(`<aside class="callout callout-${m[1]}">${m[2] ? `<p class="callout-title">${inline(m[2])}</p>` : ''}${md(inner.join('\n'))}</aside>`);
      continue;
    }
    if ((m = line.match(/^(#{2,3})\s+(.*)$/))) {
      const lv = m[1].length;
      out.push(`<h${lv} id="${slugify(m[2])}">${inline(m[2])}</h${lv}>`);
      i++;
      continue;
    }
    if (/^-\s+/.test(line)) {
      const items = [];
      while (i < L.length && /^-\s+/.test(L[i])) { items.push(`<li>${inline(L[i].replace(/^-\s+/, ''))}</li>`); i++; }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (i < L.length && /^\d+\.\s+/.test(L[i])) { items.push(`<li>${inline(L[i].replace(/^\d+\.\s+/, ''))}</li>`); i++; }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }
    const buf = [];
    while (i < L.length && L[i].trim() && !/^(#{2,3}\s|-\s|\d+\.\s|:::)/.test(L[i])) { buf.push(L[i]); i++; }
    out.push(`<p>${inline(buf.join(' '))}</p>`);
  }
  return out.join('\n');
}
function faqFrom(body) {
  const idx = body.search(/^## Frequently asked questions/m);
  if (idx < 0) return [];
  let sec = body.slice(idx).split('\n').slice(1).join('\n');
  sec = sec.split(/^## /m)[0];
  return sec.split(/^### /m).slice(1).map(b => {
    const [q, ...rest] = b.split('\n');
    return { q: q.trim(), a: rest.join(' ').replace(/\s+/g, ' ').trim() };
  }).filter(x => x.q && x.a);
}

// ---- articles ----------------------------------------------------------------
let articleCache = null;
function articles() {
  if (PROD && articleCache) return articleCache;
  const dir = path.join(ROOT, 'content', 'articles');
  const list = fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => {
    const raw = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r/g, '');
    const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    const meta = {};
    if (m) m[1].split('\n').forEach(l => { const k = l.indexOf(':'); if (k > 0) meta[l.slice(0, k).trim()] = l.slice(k + 1).trim(); });
    meta.slug = meta.slug || f.replace(/\.md$/, '');
    return { meta, body: m ? m[2] : raw };
  }).sort((a, b) => (+a.meta.order || 99) - (+b.meta.order || 99));
  articleCache = list;
  return list;
}
function articleCard(a) {
  const m = a.meta;
  return `<article class="card article-card" data-article data-cat="${esc(m.categoryKey)}" data-text="${esc((m.title + ' ' + m.description + ' ' + m.category).toLowerCase())}">
    <span class="pill pill-${esc(m.categoryKey)}">${esc(m.category)}</span>
    <h3><a href="/articles/${esc(m.slug)}">${esc(m.title)}</a></h3>
    <p>${esc(m.description)}</p>
    <p class="meta">${esc(m.readingTime)} read · Updated ${esc(m.updated)}</p>
    <a class="more" href="/articles/${esc(m.slug)}">Read article <svg class="icon" aria-hidden="true"><use href="/icons.svg#arrow"/></svg></a>
  </article>`;
}

// ---- templating --------------------------------------------------------------
const viewCache = {};
function view(name) {
  if (PROD && viewCache[name]) return viewCache[name];
  const s = fs.readFileSync(path.join(ROOT, 'views', name + '.html'), 'utf8');
  if (PROD) viewCache[name] = s;
  return s;
}
function tpl(str, ctx) {
  return str
    .replace(/\[\[(\w+)\]\]/g, (_, n) => `<svg class="icon" aria-hidden="true"><use href="/icons.svg#${n}"/></svg>`)
    .replace(/\{\{([\w.]+)\}\}/g, (_, k) => {
      const v = k.split('.').reduce((o, p) => (o == null ? o : o[p]), ctx);
      return v == null ? '' : String(v);
    });
}
const NAV = [
  ['/', 'Home'],
  ['/about', 'About Doctor'],
  ['/articles', "Women's Health"],
  ['/cosmetic-gynecology', 'Cosmetic Gynecology'],
  ['/contact', 'Contact']
];
function navHtml(current) {
  const items = NAV.map(([href, label]) => {
    const active = href === '/' ? current === '/' : current.startsWith(href);
    return `<li><a href="${href}"${active ? ' aria-current="page"' : ''}>${label}</a></li>`;
  }).join('');
  const bookActive = current.startsWith('/book');
  return `${items}<li><a class="nav-cta" href="/book"${bookActive ? ' aria-current="page"' : ''}>Book Appointment</a></li>`;
}
function clinicJsonLd() {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const g = {
    '@context': 'https://schema.org',
    '@type': 'MedicalClinic',
    name: clinic.name,
    url: SITE_URL,
    telephone: clinic.telHref,
    medicalSpecialty: ['Gynecologic', 'Obstetric'],
    address: {
      '@type': 'PostalAddress',
      streetAddress: `${clinic.address.line1}, ${clinic.address.line2}`,
      addressLocality: 'Laxmi Nagar, Delhi',
      addressRegion: 'Delhi',
      postalCode: clinic.address.pin,
      addressCountry: 'IN'
    },
    openingHoursSpecification: clinic.sessions.map(s => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: days, opens: s.start, closes: s.end })),
    physician: {
      '@type': 'Physician',
      name: clinic.doctor,
      medicalSpecialty: ['Gynecologic', 'Obstetric'],
      description: `${clinic.doctorRole}. ${clinic.doctorQualifications}.`,
      identifier: clinic.registration
    }
  };
  return jsonLdTag(g);
}
const jsonLdTag = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

function renderPage(res, o) {
  const ctx = { clinic, online: tpl(view('_online'), { clinic }), ...(o.ctx || {}) };
  const content = tpl(o.html != null ? o.html : view(o.view), ctx);
  const canonical = SITE_URL + (o.path === '/' ? '' : o.path);
  const html = tpl(view('layout'), {
    clinic,
    title: esc(o.title),
    description: esc(o.description),
    canonical,
    siteUrl: SITE_URL,
    bodyClass: o.bodyClass || '',
    nav: navHtml(o.path),
    jsonld: clinicJsonLd() + (o.jsonld || ''),
    clinicJson: JSON.stringify({
      sessions: clinic.sessions, openDays: clinic.openDays, whatsapp: clinic.whatsapp,
      maxAdvanceDays: clinic.maxAdvanceDays, name: clinic.name, musicSrc: clinic.musicSrc || ''
    }).replace(/</g, '\\u003c'),
    scripts: o.scripts || '',
    noindex: o.noindex ? '<meta name="robots" content="noindex">' : '',
    content
  });
  send(res, o.status || 200, 'text/html; charset=utf-8', html);
}

// ---- http plumbing ------------------------------------------------------------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg'
};
function send(res, status, type, body, extra = {}) {
  res.writeHead(status, {
    'Content-Type': type,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    ...extra
  });
  res.end(body);
}
const sendJson = (res, status, obj) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(obj), { 'Cache-Control': 'no-store' });

function readBody(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('Too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (e) { reject(Object.assign(new Error('Invalid JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}
const clientIp = req => (process.env.TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '') || req.socket.remoteAddress || 'unknown';

const hits = new Map();
function rateLimited(key, max, windowMs, record = true) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= max) { hits.set(key, arr); return true; }
  if (record) arr.push(now);
  hits.set(key, arr);
  return false;
}
const recordHit = key => { const a = hits.get(key) || []; a.push(Date.now()); hits.set(key, a); };
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some(t => now - t < 3600e3)) hits.delete(k); }, 600e3).unref();

async function notify(subject, text) {
  if (!process.env.SMTP_HOST || !process.env.NOTIFY_TO) return;
  try {
    const nm = require('nodemailer');
    const t = nm.createTransport({
      host: process.env.SMTP_HOST, port: +process.env.SMTP_PORT || 587, secure: +process.env.SMTP_PORT === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
    });
    await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to: process.env.NOTIFY_TO, subject, text });
  } catch (e) { console.error('Email notification failed:', e.message); }
}

// ---- admin auth ----------------------------------------------------------------
const safeEq = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
function checkAdmin(req, res) {
  if (!process.env.ADMIN_PASS) {
    send(res, 503, 'text/plain; charset=utf-8', 'Admin is switched off. Set ADMIN_PASS in your environment (.env) to enable it.');
    return false;
  }
  const ip = clientIp(req);
  const h = req.headers.authorization || '';
  let ok = false;
  if (h.startsWith('Basic ')) {
    const raw = Buffer.from(h.slice(6), 'base64').toString('utf8');
    const k = raw.indexOf(':');
    ok = k >= 0 && safeEq(raw.slice(0, k), process.env.ADMIN_USER || 'admin') && safeEq(raw.slice(k + 1), process.env.ADMIN_PASS);
  }
  if (!ok) {
    const key = 'adminfail:' + ip;
    const blocked = (hits.get(key) || []).filter(t => Date.now() - t < 15 * 60e3).length >= 10;
    if (h) { const arr = hits.get(key) || []; arr.push(Date.now()); hits.set(key, arr); }
    if (blocked) { send(res, 429, 'text/plain; charset=utf-8', 'Too many attempts. Try again later.'); return false; }
    send(res, 401, 'text/plain; charset=utf-8', 'Authentication required.', { 'WWW-Authenticate': 'Basic realm="Wellness Clinic Admin", charset="UTF-8"' });
    return false;
  }
  return true;
}

// ---- validation -----------------------------------------------------------------
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
function normPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

function csvCell(v) {
  let s = String(v == null ? '' : v);
  if (/^[=+\-@\t]/.test(s)) s = "'" + s; // block spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
}

// ---- API ------------------------------------------------------------------------
const STATUSES = ['Requested', 'Confirmed', 'Completed', 'Cancelled'];

async function handleApi(req, res, url) {
  const p = url.pathname;

  if (req.method === 'GET' && p === '/api/slots') {
    const r = slotsForDate(url.searchParams.get('date'));
    return sendJson(res, r.ok ? 200 : 400, r);
  }

  if (req.method === 'POST' && p === '/api/book') {
    const ip = clientIp(req);
    if (rateLimited('book:' + ip, 5, 3600e3, false)) return sendJson(res, 429, { ok: false, error: 'Too many requests. Please call the clinic to book.' });
    const b = await readBody(req);
    if (clean(b.website, 50)) { recordHit('book:' + ip); return sendJson(res, 200, { ok: true, ref: 'WC-OK' }); } // honeypot: pretend success to bots
    const name = clean(b.name, 80);
    const phone = normPhone(b.phone);
    const email = clean(b.email, 120);
    const age = b.age ? parseInt(b.age, 10) : null;
    const visitType = clean(b.visitType, 60);
    const note = clean(b.note, 300);
    const date = clean(b.date, 10);
    const time = clean(b.time, 5);
    if (name.length < 2) return sendJson(res, 400, { ok: false, error: 'Please enter your full name.' });
    if (!phone) return sendJson(res, 400, { ok: false, error: 'Please enter a valid 10-digit mobile number.' });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendJson(res, 400, { ok: false, error: 'Please check your email address.' });
    if (age !== null && (!(age >= 1 && age <= 120))) return sendJson(res, 400, { ok: false, error: 'Please check the age entered.' });
    if (!clinic.visitTypes.includes(visitType)) return sendJson(res, 400, { ok: false, error: 'Please choose a reason for visit.' });
    if (!b.consent) return sendJson(res, 400, { ok: false, error: 'Please tick the consent box so the clinic can contact you.' });
    const r = slotsForDate(date);
    if (!r.ok) return sendJson(res, 400, { ok: false, error: r.error });
    if (!r.open) return sendJson(res, 400, { ok: false, error: r.message });
    const slot = r.slots.find(s => s.time === time);
    if (!slot) return sendJson(res, 400, { ok: false, error: 'That time is not available. Please choose another slot.' });
    if (!slot.available) return sendJson(res, 409, { ok: false, error: 'Sorry, that slot was just taken. Please choose another.' });
    // re-check right before writing (single process, so this is atomic)
    if (bookings.some(x => x.date === date && x.time === time && x.status !== 'Cancelled')) return sendJson(res, 409, { ok: false, error: 'Sorry, that slot was just taken. Please choose another.' });
    const ref = `WC-${date.replace(/-/g, '').slice(2)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const rec = { id: ref, createdAt: new Date().toISOString(), name, phone, email, age, visitType, date, time, note, status: 'Requested' };
    bookings.push(rec);
    saveJson('bookings.json', bookings);
    recordHit('book:' + ip);
    notify(`New appointment request ${ref}`, `${name} (${phone})\n${visitType}\n${date} at ${fmt12(time)}\nNote: ${note || '-'}\nEmail: ${email || '-'}`);
    return sendJson(res, 200, { ok: true, ref, date, time, label: fmt12(time), name });
  }

  if (req.method === 'POST' && p === '/api/contact') {
    const ip = clientIp(req);
    if (rateLimited('contact:' + ip, 5, 3600e3, false)) return sendJson(res, 429, { ok: false, error: 'Too many messages. Please call the clinic.' });
    const b = await readBody(req);
    if (clean(b.website, 50)) { recordHit('contact:' + ip); return sendJson(res, 200, { ok: true }); }
    const name = clean(b.name, 80), phone = normPhone(b.phone), text = clean(b.message, 600);
    if (name.length < 2) return sendJson(res, 400, { ok: false, error: 'Please enter your name.' });
    if (!phone) return sendJson(res, 400, { ok: false, error: 'Please enter a valid 10-digit mobile number.' });
    if (text.length < 5) return sendJson(res, 400, { ok: false, error: 'Please write a short message.' });
    if (!b.consent) return sendJson(res, 400, { ok: false, error: 'Please tick the consent box.' });
    messages.push({ id: crypto.randomBytes(4).toString('hex'), createdAt: new Date().toISOString(), name, phone, message: text });
    saveJson('messages.json', messages);
    recordHit('contact:' + ip);
    notify('New website message', `${name} (${phone})\n\n${text}`);
    return sendJson(res, 200, { ok: true });
  }

  if (p.startsWith('/api/admin/')) {
    if (!checkAdmin(req, res)) return;
    if (req.method === 'GET' && p === '/api/admin/bookings') {
      const date = url.searchParams.get('date');
      const status = url.searchParams.get('status');
      const all = url.searchParams.get('all') === '1';
      const today = istNow().date;
      let list = bookings.filter(b => (all || b.date >= today) && (!date || b.date === date) && (!status || b.status === status));
      list = list.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
      return sendJson(res, 200, { ok: true, bookings: list, statuses: STATUSES });
    }
    if (req.method === 'GET' && p === '/api/admin/bookings.csv') {
      const head = ['Reference', 'Date', 'Time', 'Name', 'Phone', 'Email', 'Age', 'Reason', 'Note', 'Status', 'Created'];
      const rows = bookings.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
        .map(b => [b.id, b.date, fmt12(b.time), b.name, b.phone, b.email, b.age, b.visitType, b.note, b.status, b.createdAt].map(csvCell).join(','));
      return send(res, 200, 'text/csv; charset=utf-8', '\ufeff' + [head.map(csvCell).join(','), ...rows].join('\r\n'), {
        'Content-Disposition': 'attachment; filename="bookings.csv"', 'Cache-Control': 'no-store'
      });
    }
    if (req.method === 'GET' && p === '/api/admin/messages') {
      return sendJson(res, 200, { ok: true, messages: messages.slice().reverse() });
    }
    const m = p.match(/^\/api\/admin\/bookings\/([A-Za-z0-9-]+)\/status$/);
    if (req.method === 'POST' && m) {
      const b = await readBody(req);
      const rec = bookings.find(x => x.id === m[1]);
      if (!rec) return sendJson(res, 404, { ok: false, error: 'Not found' });
      if (!STATUSES.includes(b.status)) return sendJson(res, 400, { ok: false, error: 'Invalid status' });
      rec.status = b.status;
      saveJson('bookings.json', bookings);
      return sendJson(res, 200, { ok: true, booking: rec });
    }
  }
  return sendJson(res, 404, { ok: false, error: 'Not found' });
}

// Optional: show an external booking page (HealthPlix) inside the Book page as a second tab.
function embedCtx() {
  const e = clinic.embedBooking;
  if (!e || !e.enabled || !/^https:\/\//.test(e.url || '')) return { bookTabs: '', embedPanel: '', embedDefault: 'clinic' };
  const label = esc(e.tabLabel || 'Book online');
  const url = esc(e.url);
  if (e.mode !== 'frame') {
    return { embedDefault: 'clinic', embedPanel: '', bookTabs: `<div class="book-tabs-wrap"><div class="container"><div class="book-tabs" aria-label="Ways to book"><span class="book-tab" aria-current="true" style="cursor:default">Book with the clinic</span><a class="book-tab book-tab-link" href="${url}" target="_blank" rel="noopener">${label} <span aria-hidden="true">&#8599;</span><span class="sr-only"> (opens in a new tab)</span></a></div></div></div>` };
  }
  return {
    embedDefault: e.defaultTab === 'embed' ? 'embed' : 'clinic',
    bookTabs: `<div class="book-tabs-wrap"><div class="container"><div class="book-tabs" role="tablist" aria-label="Choose how to book" data-default="${e.defaultTab === 'embed' ? 'embed' : 'clinic'}"><button type="button" class="book-tab" role="tab" id="tab-clinic" aria-controls="panel-clinic" aria-selected="true">Book with the clinic</button><button type="button" class="book-tab" role="tab" id="tab-embed" aria-controls="panel-embed" aria-selected="false">${label}</button></div></div></div>`,
    embedPanel: `<section class="section embed-section" id="panel-embed" role="tabpanel" aria-labelledby="tab-embed" hidden><div class="container"><p class="embed-note">This booking page is provided by HealthPlix. Choose a date and time below; the confirmation appears here. Details you enter there are handled by HealthPlix under its own privacy policy.</p><div class="embed-frame"><iframe id="embed-frame" title="${label}" data-src="${url}" referrerpolicy="no-referrer-when-downgrade"></iframe></div><p class="help">Booking page not showing? <a href="${url}" target="_blank" rel="noopener">Open it in a new tab</a> or use the clinic's own form.</p></div></section>`
  };
}

// ---- pages ------------------------------------------------------------------------
function handlePage(req, res, p) {
  const list = articles();
  switch (p) {
    case '/':
      return renderPage(res, {
        path: p, view: 'home', bodyClass: 'page-home',
        title: `Gynecologist in Laxmi Nagar, Delhi | ${clinic.name} - ${clinic.doctor}`,
        description: `${clinic.doctor} (${clinic.doctorQualifications}) - women's health, PCOD/PCOS, infertility, menopause and non-surgical cosmetic gynecology at ${clinic.name}, Laxmi Nagar, Delhi. Book an appointment online.`,
        ctx: { latestArticles: list.map(articleCard).join('') }
      });
    case '/about':
      return renderPage(res, {
        path: p, view: 'about',
        title: `About ${clinic.doctor} | Gynecologist & Obstetrician, Laxmi Nagar Delhi`,
        description: `Meet ${clinic.doctor}, ${clinic.doctorRole} (${clinic.doctorQualifications}) with ${clinic.experienceYears} years of experience, at ${clinic.name}, Laxmi Nagar, Delhi.`
      });
    case '/articles':
      return renderPage(res, {
        path: p, view: 'articles',
        title: `Women's Health Articles: PCOD/PCOS, Menopause, Infertility | ${clinic.name}`,
        description: `Clear, doctor-reviewed guides on PCOD/PCOS, menopause and infertility from ${clinic.doctor}, ${clinic.name}, Laxmi Nagar, Delhi.`,
        ctx: { articleCards: list.map(articleCard).join('') },
        scripts: '<script src="/js/articles.js" defer></script>'
      });
    case '/cosmetic-gynecology':
      return renderPage(res, {
        path: p, view: 'cosmetic',
        title: `Non-Surgical Cosmetic Gynecology in Delhi | ${clinic.name}, Laxmi Nagar`,
        description: `Private, non-surgical cosmetic gynecology consultations with ${clinic.doctor} (Diploma in Cosmetic Gynecology) at ${clinic.name}, Laxmi Nagar, Delhi.`,
        jsonld: jsonLdTag({
          '@context': 'https://schema.org', '@type': 'FAQPage',
          mainEntity: COSMETIC_FAQ.map(f => ({ '@type': 'Question', name: f[0], acceptedAnswer: { '@type': 'Answer', text: f[1] } }))
        })
      });
    case '/book':
      return renderPage(res, {
        path: p, view: 'book', bodyClass: 'page-book',
        title: `Book an Appointment | ${clinic.name}, Laxmi Nagar, Delhi`,
        description: `Request an appointment with ${clinic.doctor} at ${clinic.name}, Laxmi Nagar. Open Monday to Saturday, ${clinic.sessions.map(s => fmt12(s.start) + ' to ' + fmt12(s.end)).join(' and ')}.`,
        ctx: Object.assign({ visitOptions: clinic.visitTypes.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('') }, embedCtx()),
        scripts: '<script src="/js/book.js" defer></script><script src="/js/booktabs.js" defer></script>'
      });
    case '/contact':
      return renderPage(res, {
        path: p, view: 'contact',
        title: `Contact & Directions | ${clinic.name}, Laxmi Nagar, Delhi`,
        description: `Address, phone, timings and directions for ${clinic.name}, ${clinic.address.oneLine}. Open Monday to Saturday.`,
        scripts: '<script src="/js/contact.js" defer></script>'
      });
    case '/privacy':
      return renderPage(res, { path: p, view: 'privacy', title: `Privacy Policy | ${clinic.name}`, description: `How ${clinic.name} collects, uses and protects the information you share through this website.` });
    case '/disclaimer':
      return renderPage(res, { path: p, view: 'disclaimer', title: `Medical Disclaimer | ${clinic.name}`, description: `Important information about the health content on the ${clinic.name} website.` });
  }
  let m = p.match(/^\/articles\/([a-z0-9-]+)$/);
  if (m) {
    const idx = list.findIndex(a => a.meta.slug === m[1]);
    if (idx >= 0) {
      const a = list[idx], me = a.meta;
      const faq = faqFrom(a.body);
      const related = list.filter((_, i) => i !== idx).map(articleCard).join('');
      return renderPage(res, {
        path: p, view: 'article', bodyClass: 'page-article',
        title: `${me.title} | ${clinic.name}, Delhi`,
        description: me.description,
        ctx: { a: me, body: md(a.body), related },
        jsonld: jsonLdTag({
          '@context': 'https://schema.org', '@type': 'MedicalWebPage', name: me.title, description: me.description,
          dateModified: me.updatedISO, inLanguage: 'en-IN', url: SITE_URL + p,
          reviewedBy: { '@type': 'Physician', name: clinic.doctor }
        }) + (faq.length ? jsonLdTag({
          '@context': 'https://schema.org', '@type': 'FAQPage',
          mainEntity: faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
        }) : '')
      });
    }
  }
  return null;
}
const COSMETIC_FAQ = [
  ['Is cosmetic gynecology surgery?', 'No. The treatments here are non-surgical: no cuts, no stitches. Suitability is decided only after a private consultation.'],
  ['Is a result guaranteed?', 'No. Results vary from person to person, and no responsible clinic can promise a guaranteed outcome. Your doctor will explain what is realistic for you.'],
  ['Who should avoid these treatments?', 'Treatment is generally postponed during pregnancy, with an active genital infection, or with unexplained abnormal bleeding. These need to be assessed first.']
];

// ---- request handler -----------------------------------------------------------------
async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let p;
  try { p = decodeURIComponent(url.pathname); } catch (e) { return send(res, 400, 'text/plain', 'Bad request'); }
  if (p.length > 1) p = p.replace(/\/+$/, '');

  if (p.startsWith('/api/')) return handleApi(req, res, url);
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain', 'Method not allowed');

  if (p === '/healthz') return send(res, 200, 'text/plain', 'ok');
  if (p === '/admin') {
    if (!checkAdmin(req, res)) return;
    return send(res, 200, 'text/html; charset=utf-8', tpl(view('admin'), { clinic }), { 'Cache-Control': 'no-store' });
  }
  if (p === '/robots.txt') {
    return send(res, 200, 'text/plain; charset=utf-8', `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
  }
  if (p === '/sitemap.xml') {
    const urls = ['/', '/about', '/articles', '/cosmetic-gynecology', '/book', '/contact', '/privacy', '/disclaimer', ...articles().map(a => '/articles/' + a.meta.slug)];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${SITE_URL}${u === '/' ? '' : u}</loc></url>`).join('\n')}\n</urlset>\n`;
    return send(res, 200, 'application/xml; charset=utf-8', xml);
  }

  const handled = handlePage(req, res, p);
  if (handled !== null && handled !== undefined) return;
  if (res.headersSent) return;

  // static files
  if (p !== '/') {
    const file = path.normalize(path.join(ROOT, 'public', p));
    if (file.startsWith(path.join(ROOT, 'public') + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      const ext = path.extname(file).toLowerCase();
      return send(res, 200, MIME[ext] || 'application/octet-stream', fs.readFileSync(file), { 'Cache-Control': PROD ? 'public, max-age=86400' : 'no-cache' });
    }
  }
  return renderPage(res, { path: '/404', view: '404', status: 404, noindex: true, title: `Page not found | ${clinic.name}`, description: 'Page not found.' });
}

http.createServer((req, res) => {
  handle(req, res).catch(e => {
    console.error(e);
    if (!res.headersSent) {
      if (req.url && req.url.startsWith('/api/')) return sendJson(res, e.status || 500, { ok: false, error: e.status === 413 ? 'Request too large.' : e.status === 400 ? 'Invalid request.' : 'Something went wrong. Please call the clinic.' });
      send(res, 500, 'text/plain; charset=utf-8', 'Something went wrong. Please try again.');
    }
  });
}).listen(PORT, () => console.log(`Wellness Clinic site running at http://localhost:${PORT}`));
