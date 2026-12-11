# Wellness Clinic website

Website for **Wellness Clinic** (Dr. Aaditi Acharya), B-14 Vikas Marg, Laxmi Nagar, Delhi.

Pages: Home, About Doctor, Women's Health articles (PCOD/PCOS, Menopause, Infertility), Cosmetic Gynecology (non-surgical), Book Appointment, Contact, Privacy Policy, Medical Disclaimer, and a password-protected `/admin` dashboard.

It is a small Node.js app with **no database to install** and no build step. Bookings are saved in JSON files.

## 1. Run it on your computer

You need Node.js 18 or newer (https://nodejs.org).

```
cd wellness-clinic
cp .env.example .env        # then open .env and set ADMIN_PASS
node server.js
```

Open http://localhost:3000. Admin dashboard: http://localhost:3000/admin (user `admin` and the password you set in `.env`). If `ADMIN_PASS` is empty, the admin area stays switched off.

Optional email alerts for new bookings: run `npm install` (installs `nodemailer`) and fill the SMTP lines in `.env`.

## 2. Change clinic details

Everything about the clinic (name, phone, address, timings, slot length, reasons for visit) is in **`config/clinic.json`**. Edit and restart the server.

- `slotMinutes`: appointment length (default 15)
- `sessions`: morning and evening hours
- `openDays`: 1 = Monday ... 6 = Saturday (Sunday = 0 is closed)
- `email`: add the clinic email to show it on the Contact page

## 3. Add or edit articles

Articles are Markdown files in `content/articles/`. Copy an existing file, change the top block (title, slug, category, categoryKey, description...) and write the text. Supported: `##` and `###` headings, `-` lists, `1.` lists, `**bold**`, and boxes with `::: takeaways Title` ... `:::` or `::: warn Title` ... `:::`. A section titled `## Frequently asked questions` with `###` questions is also added to Google as FAQ data. `categoryKey` must be `pcos`, `menopause` or `infertility` to appear under the right filter.

## 4. Things still to fill in (search for `TODO` and `PLACEHOLDER`)

- Doctor's photo: replace `public/img/dr-aaditi-acharya.jpg` with an original, unedited photo (same file name). The logo is `public/img/logo.png` (large) and `logo-sm.png` (header)
- Online platforms: in `config/clinic.json` -> `onlinePlatforms`, paste Dr. Aaditi's own Practo and HealthPlix profile links (they currently open the platform home page)
- Laser device name: `config/clinic.json` -> `laserName` (currently HEAGER Sabrina, shown on the Cosmetic Gynecology page). Do not add approval or "best" claims unless documented
- Institution and year of the Diploma in Cosmetic Gynecology (`views/about.html`)
- Confirm the experience entries (`views/about.html`) and the list of procedures (`views/cosmetic.html`)
- Data retention period in `views/privacy.html`
- Clinic email and social links in `config/clinic.json`

## 5. Put it online

Any host that runs Node works (Render, Railway, a VPS). Settings:

- Start command: `node server.js`
- Environment variables: `NODE_ENV=production`, `SITE_URL=https://your-domain`, `ADMIN_USER`, `ADMIN_PASS`, `TRUST_PROXY=1`
- **Important:** bookings are stored in `DATA_DIR` (default `./data`). Many cloud hosts erase files on every deploy, so attach a persistent disk and set `DATA_DIR` to it (for example `/var/data`). Back up `bookings.json` regularly, or use the Export CSV button in `/admin`.
- Run a single instance (the double-booking check is in memory/file based).

## 6. Booking rules built in

- Monday to Saturday only, up to 30 days ahead; Sundays and past dates are blocked
- Slots follow the clinic sessions; times that have already passed today (India time) are hidden
- One patient per slot; the server re-checks at the moment of booking, so double booking is prevented
- Spam protection: hidden honeypot field and rate limit (5 requests per hour per visitor)
- A booking is a *request*; the clinic confirms by call or WhatsApp, and updates the status in `/admin`

## 7. Content rules (Indian medical advertising norms)

No patient testimonials, no before/after photos, no "best" or "guaranteed result" claims, and no price promotions. Please keep it that way when adding content.


## Version 1.2 notes

- **Two designs.** "Classic" (plum and gold) and "Bloom" (soft blush, rose and peach, women-centric). Visitors switch with the Design button (bottom-left); the choice is remembered. To make Bloom the default for everyone, set `"defaultTheme": "bloom"` in `config/clinic.json`.
- **Soft background music (opt-in).** The Music button (bottom-left) is off by default, because browsers do not allow sound to start by itself. The built-in music is generated live in the browser (original, no licence needed). To use your own track instead, put the file in `public/audio/` and set `"musicSrc": "/audio/yourfile.mp3"` in `config/clinic.json`. Only use music you are licensed to use on a public website.
- **Air Doctor** (for international insured travellers) is added to `onlinePlatforms` in `config/clinic.json`.
- Header: no overlap at any width; if the menu links ever do not fit on one line the site switches to the menu button automatically.

## Version 1.3 notes

- Bloom is now the default design (visitors can still switch to Classic).
- Practo and HealthPlix now use Dr. Aaditi's own profile links; VisitHealth is added. **TODO:** replace the VisitHealth link in `config/clinic.json` with her own VisitHealth profile page (it currently opens the VisitHealth home page).

## Version 1.4 notes

- Header menu links are always visible on computers (no hidden menu); on small phones the usual menu button is used. If the links cannot fit beside the logo they move to their own row instead of overlapping.
- Third design "Fresh" (light green with pink highlights). The Design button cycles Classic, Bloom, Fresh. Set the default with `"defaultTheme": "classic" | "bloom" | "mint"` in `config/clinic.json`.

## Version 1.5 notes

- The Book page has two tabs: "Book with the clinic" (own form, shows in /admin) and "Book on HealthPlix" (HealthPlix page shown inside the site, loaded only when the tab is opened). Settings: `embedBooking` in `config/clinic.json` (`enabled`, `url`, `defaultTab` = `clinic` or `embed`). `/book?via=healthplix` opens the HealthPlix tab directly.
- **Check after deploying:** some booking sites forbid being shown inside other websites. If the HealthPlix tab shows a blank box or "refused to connect", HealthPlix does not allow it; ask them for an official booking widget/embed code, or set `enabled` to false. Bookings made on HealthPlix do not appear in /admin.

## Version 1.6 notes

- HealthPlix inside a frame failed (its date picker showed "Please select the future date"; it works when opened directly). The Book page now has a "Book on HealthPlix" button that opens it in a new tab (`embedBooking.mode` = `"link"`). Set `"frame"` to try the in-page version again.

## GitHub Pages version (static)

`docs/` is a static copy of the site served by GitHub Pages at https://adityaaa-iit-bhu.github.io/wellness-clinic-website/.
GitHub Pages cannot run `server.js`, so in this version:

- The booking and contact forms open WhatsApp with the patient's details filled in (the patient must press Send). Nothing is saved on the website and there is no `/admin`.
- Times shown are the clinic's normal slots; the site cannot know which are already taken, so the clinic confirms.

After changing pages, articles or `config/clinic.json`, rebuild and push:

```
node build-static.js
git add -A && git commit -m "Rebuild site" && git push
```

For a custom domain, build with `BASE_PATH= SITE_URL=https://your-domain node build-static.js`.

## Firebase Hosting

Also live at https://wellness-clinic-laxminagar.web.app (site `wellness-clinic-laxminagar` in Firebase project `aditya-board`). Same static version as GitHub Pages, built at the site root:

```
OUT_DIR=public-firebase BASE_PATH= SITE_URL=https://wellness-clinic-laxminagar.web.app node build-static.js
firebase deploy --only hosting:wellness-clinic-laxminagar
```
