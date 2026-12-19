# Site leads → Google Sheet

Every submission of the site's lead form becomes a new row in a Google Sheet:

| timestamp | name | contact | message | source |
|---|---|---|---|---|

Two pieces:

- [`Code.gs`](./Code.gs) — a Google Apps Script web app that validates the lead and appends the row.
- [`lead-form.html`](./lead-form.html) — a self-contained form (Hebrew, RTL) to paste into the site
  (WordPress → **Custom HTML** block). No plugins, no third-party scripts.

This is separate from the Next.js app. In-app lead capture (`leads` table, P-EC-18) is a later, optional epic.

## Setup (one time, ~5 minutes)

1. **Create the sheet.** In Google Drive create a Google Sheet (e.g. "Elasticoach leads").
   The script creates a `Leads` tab with headers on the first lead.
2. **Add the script.** In the sheet: **Extensions → Apps Script**. Delete the sample code,
   paste the whole of `Code.gs`, and save.
3. **Deploy.** **Deploy → New deployment** → type **Web app**:
   - *Execute as:* **Me**
   - *Who has access:* **Anyone**
   
   Click **Deploy**, approve the permissions (Google warns because the script is yours and
   unverified: **Advanced → Go to … (unsafe)**), and copy the **Web app URL** (ends in `/exec`).
4. **Check it.** Open the URL in a browser. You should see `{"ok":true,"service":"elasticoach-leads"}`.
5. **Configure the form.** In `lead-form.html` replace `PASTE_YOUR_WEB_APP_URL_HERE` in
   `data-endpoint` with that URL. Optionally set `data-source` (e.g. `homepage`, `instagram-campaign`)
   to know where a lead came from; if empty, the page path is used.
6. **Add to the site.** Paste the whole snippet into a Custom HTML block and publish.
7. **Test.** Submit the form once and check that a row appears in the sheet.

### Updating the script later

Edit the code, then **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**.
This keeps the same URL. (A "New deployment" would create a new URL and the form would need updating.)

## What it validates

Both in the browser (instant feedback) and again in the script (the source of truth):

- **name** — required, up to 100 characters.
- **contact** — required; a valid email, or a phone number with 9–15 digits
  (`+`, spaces, dashes, dots, parentheses allowed). Up to 100 characters.
- **message** — optional, up to 2000 characters.
- **Spam** — a hidden honeypot field; bot submissions are dropped silently.
- **Sheet safety** — values starting with `= + - @` are stored as text, so they can't run as formulas.

The script answers `{ "ok": true }` or `{ "ok": false, "error": "<code>" }`, and the form shows a
Hebrew success or error message for each case (including network errors and an unconfigured URL).

## Privacy

The sheet holds personal data (names, phones, emails). Keep it shared only with people who need it,
and mention lead collection in the site's privacy policy (see EC-5).
