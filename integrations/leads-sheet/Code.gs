/**
 * Elasticoach — site leads → Google Sheet.
 *
 * Paste this file into the Apps Script editor of the leads Google Sheet
 * (Extensions → Apps Script) and deploy it as a Web app. See README.md.
 *
 * Accepts a POST with a JSON body (or form fields):
 *   { name, contact, message, source, website }
 * `website` is a honeypot: real users never fill it, bots usually do.
 * Appends one row: timestamp | name | contact | message | source.
 * Always answers JSON: { ok: true } or { ok: false, error: "<code>" }.
 */

var SHEET_NAME = 'Leads';
var HEADERS = ['timestamp', 'name', 'contact', 'message', 'source'];
var LIMITS = { name: 100, contact: 100, message: 2000, source: 200 };

var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Digits with optional leading +, spaces, dashes, dots and parentheses; 9–15 digits.
var PHONE_RE = /^\+?[\d\s\-().]+$/;

function doPost(e) {
  try {
    var data = parseBody_(e);

    // Honeypot filled → pretend success so bots don't retry.
    if (clean_(data.website)) return json_({ ok: true });

    var lead = {
      name: clean_(data.name),
      contact: clean_(data.contact),
      message: clean_(data.message),
      source: clean_(data.source) || 'website',
    };

    var error = validateLead_(lead);
    if (error) return json_({ ok: false, error: error });

    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var sheet = getSheet_();
      sheet.appendRow([
        new Date(),
        safeCell_(lead.name),
        safeCell_(lead.contact),
        safeCell_(lead.message),
        safeCell_(lead.source),
      ]);
    } finally {
      lock.releaseLock();
    }
    return json_({ ok: true });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server_error' });
  }
}

/** A GET just confirms the deployment is alive (handy when testing the URL). */
function doGet() {
  return json_({ ok: true, service: 'elasticoach-leads' });
}

function validateLead_(lead) {
  if (!lead.name) return 'name_required';
  if (!lead.contact) return 'contact_required';
  if (!isValidContact_(lead.contact)) return 'contact_invalid';
  for (var key in LIMITS) {
    if (lead[key].length > LIMITS[key]) return key + '_too_long';
  }
  return null;
}

function isValidContact_(value) {
  if (EMAIL_RE.test(value)) return true;
  if (!PHONE_RE.test(value)) return false;
  var digits = value.replace(/\D/g, '').length;
  return digits >= 9 && digits <= 15;
}

function parseBody_(e) {
  if (!e) return {};
  if (e.postData && e.postData.contents) {
    try {
      var parsed = JSON.parse(e.postData.contents);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (ignored) {
      // Not JSON — fall through to form fields.
    }
  }
  return e.parameter || {};
}

function clean_(value) {
  return value == null ? '' : String(value).trim();
}

/** Stop a value like "=HYPERLINK(...)" from running as a formula in the sheet. */
function safeCell_(value) {
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
