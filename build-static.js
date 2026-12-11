#!/usr/bin/env node
/*
 * Builds a static copy of the site into docs/ for GitHub Pages.
 *   node build-static.js
 * It starts server.js on a spare port, saves every page as HTML, copies public/,
 * and swaps the booking and contact forms for WhatsApp versions (static/js/),
 * because GitHub Pages cannot run the server (no saving, no /admin).
 *
 * BASE_PATH: the folder the site lives under on github.io ('' for a custom domain).
 * SITE_URL:  the full public address.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
const OUT = path.resolve(ROOT, process.env.OUT_DIR || 'docs');
const BASE = (process.env.BASE_PATH ?? '/wellness-clinic-website').replace(/\/$/, '');
const SITE_URL = process.env.SITE_URL || `https://adityaaa-iit-bhu.github.io${BASE}`;
const PORT = 3900 + Math.floor(Math.random() * 90);
const clinic = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/clinic.json'), 'utf8'));

const sleep = ms => new Promise(r => setTimeout(r, ms));

function rewrite(html, route) {
  // root-relative links -> under BASE (leave protocol-relative // alone)
  html = html.replace(/(\s(?:href|src|action|poster)=["'])\/(?!\/)/g, `$1${BASE}/`);
  html = html.replace(/(\ssrcset=["'])([^"']+)/g, (m, a, v) => a + v.replace(/(^|,\s*)\/(?!\/)/g, `$1${BASE}/`));
  html = html.replace('window.CLINIC={', `window.CLINIC={"slotMinutes":${clinic.slotMinutes},`);
  if (route === '/book') {
    html = html
      .replace('>Request Appointment</button>', '>Send request on WhatsApp</button>')
      .replace('This is a request. Your appointment is confirmed once the clinic contacts you.',
        'This opens WhatsApp with your details filled in. Press Send in WhatsApp so the clinic receives it. Your appointment is confirmed once the clinic contacts you.')
      .replace('<h2>Request received</h2>', '<h2>One more step</h2>')
      .replace('Your appointment request is noted.', 'WhatsApp should have opened with your request. Please press <strong>Send</strong> there, or the clinic will not receive it.')
      .replace('The clinic will confirm by call or WhatsApp. You can also speed this up:', 'If WhatsApp did not open, use this button. The clinic will confirm by call or WhatsApp.')
      .replace('[[chat]] Confirm on WhatsApp', '[[chat]] Send on WhatsApp');
  }
  if (route === '/contact') {
    html = html
      .replace('>Send Message</button>', '>Send on WhatsApp</button>')
      .replace('Your message has been received and the clinic will call you back.',
        `WhatsApp should have opened with your message. Please press <strong>Send</strong> there. <a class="wa-link" href="https://wa.me/${clinic.whatsapp}" target="_blank" rel="noopener">Open WhatsApp again</a>`);
  }
  return html;
}

(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-build-'));
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, PORT: String(PORT), SITE_URL, NODE_ENV: 'production', DATA_DIR: dataDir, ADMIN_PASS: '', SMTP_HOST: '' }
  });
  const get = async p => {
    const r = await fetch(`http://127.0.0.1:${PORT}${p}`);
    return { status: r.status, text: await r.text() };
  };
  try {
    for (let i = 0; i < 50; i++) { try { await get('/healthz'); break; } catch (e) { await sleep(100); } }

    fs.rmSync(OUT, { recursive: true, force: true });
    fs.cpSync(path.join(ROOT, 'public'), OUT, { recursive: true });
    fs.cpSync(path.join(ROOT, 'static'), OUT, { recursive: true });

    const sitemap = (await get('/sitemap.xml')).text;
    const routes = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].slice(SITE_URL.length) || '/');
    for (const r of routes) {
      const { status, text } = await get(r);
      if (status !== 200) throw new Error(`${r} returned ${status}`);
      const file = r === '/' ? path.join(OUT, 'index.html') : path.join(OUT, r, 'index.html');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, rewrite(text, r));
      console.log('page', r);
    }
    fs.writeFileSync(path.join(OUT, '404.html'), rewrite((await get('/__not-found__')).text, '/404'));
    fs.writeFileSync(path.join(OUT, 'sitemap.xml'), sitemap);
    fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
    fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
    // the admin page has nothing to show without the server
    fs.rmSync(path.join(OUT, 'js', 'admin.js'), { force: true });
    console.log(`Built ${routes.length} pages into ${path.relative(ROOT, OUT)}/ for ${SITE_URL}`);
  } finally {
    srv.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
