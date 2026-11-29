/**
 * Registration backend for the AI and NLP workshop at LAUTECH.
 *
 * Setup (once):
 * 1. Create a Google Sheet, then open Extensions -> Apps Script.
 * 2. Replace the editor's contents with this file and save.
 * 3. Deploy -> New deployment -> type "Web app".
 *    Execute as: Me.  Who has access: Anyone.
 * 4. Copy the web-app URL (ends in /exec) into data/workshop.json -> forms.endpoint.
 *
 * Every submission is added to the "Registrations" sheet. Talk submissions are
 * also added to the "Talks" sheet. Both sheets are created on first use.
 */

// The Google Sheet that receives responses. Leave empty if this script was
// created from the Sheet itself (Extensions -> Apps Script).
var SHEET_ID = '1Z0o0HeZgYDTQj6p3w6ynYJeBzoIVQiKzwwfKuJ4wauE';

var EVENT_NAME = 'Advancing African Research in AI and Natural Language Processing';
var EVENT_DATES = '17–18 December 2026';
var EVENT_PLACE = 'LAUTECH, Ogbomoso';

// Set to true to email each person a confirmation from your Google account.
var SEND_CONFIRMATION = false;
var REPLY_TO = ''; // Optional reply-to address for confirmation emails.

var REG_COLUMNS = [
  ['Submitted at', 'submittedAt'], ['ID', 'id'], ['Full name', 'fullName'], ['Email', 'email'],
  ['Phone', 'phone'], ['Institution', 'institution'], ['Country', 'country'], ['Role', 'role'],
  ['Research area', 'field'], ['Days', 'days'], ['Accommodation help', 'accommodation'],
  ['Dietary or access needs', 'needs'], ['Presenting', 'presenting'], ['Talk title', 'talkTitle'],
  ['Consent', 'consent'], ['Updates', 'updates']
];

var TALK_COLUMNS = [
  ['Submitted at', 'submittedAt'], ['ID', 'id'], ['Session', 'session'], ['Talk title', 'talkTitle'],
  ['Presenter', 'fullName'], ['Email', 'email'], ['Institution', 'institution'], ['Stage', 'presenterStatus'],
  ['Supervisor', 'supervisor'], ['Authors', 'authors'], ['Abstract', 'abstract'], ['Abstract words', 'abstractWords'],
  ['Published venue', 'publishedVenue'], ['Paper link', 'paperLink'], ['Target venue', 'targetVenue'],
  ['Feedback wanted', 'feedbackWanted'], ['Status', 'status']
];

var REQUIRED = ['fullName', 'email', 'institution', 'country', 'role', 'field', 'days', 'consent'];
var REQUIRED_TALK = ['session', 'talkTitle', 'authors', 'presenterStatus', 'abstract'];

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (data.website) return json_({ ok: true }); // spam trap

    var missing = REQUIRED.filter(function (k) { return !clean_(data[k]); });
    var presenting = data.presenting === 'Yes';
    if (presenting) missing = missing.concat(REQUIRED_TALK.filter(function (k) { return !clean_(data[k]); }));
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean_(data.email))) missing.push('email');
    if (missing.length) return json_({ ok: false, error: 'Missing or invalid: ' + missing.join(', ') });

    data.submittedAt = new Date();
    data.id = Utilities.getUuid().slice(0, 8).toUpperCase();
    data.status = 'Received';

    var ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
    appendRow_(sheet_(ss, 'Registrations', REG_COLUMNS), REG_COLUMNS, data);
    if (presenting) appendRow_(sheet_(ss, 'Talks', TALK_COLUMNS), TALK_COLUMNS, data);

    if (SEND_CONFIRMATION) sendConfirmation_(data, presenting);
    return json_({ ok: true, id: data.id });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return json_({ ok: true, service: 'workshop registration' });
}

function sheet_(ss, name, columns) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.appendRow(columns.map(function (c) { return c[0]; }));
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, columns.length).setFontWeight('bold');
  }
  return sh;
}

function appendRow_(sh, columns, data) {
  sh.appendRow(columns.map(function (c) {
    var v = data[c[1]];
    return v instanceof Date || typeof v === 'number' ? v : safe_(clean_(v));
  }));
}

function clean_(v) {
  return v == null ? '' : String(v).trim().slice(0, 5000);
}

// Stops spreadsheet formulas being injected through form fields.
function safe_(v) {
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function sendConfirmation_(data, presenting) {
  var lines = [
    'Dear ' + clean_(data.fullName) + ',',
    '',
    'Thank you for registering for ' + EVENT_NAME + ', ' + EVENT_DATES + ', ' + EVENT_PLACE + '.',
    'Days: ' + clean_(data.days) + '.'
  ];
  if (presenting) {
    lines.push('', 'We have also received your talk submission, "' + clean_(data.talkTitle) + '", for the ' +
      clean_(data.session).toLowerCase() + ' session. We will contact you about selection.');
  }
  lines.push('', 'Your reference: ' + data.id, '', 'The organising team');
  var options = { name: 'AI and NLP Workshop @ LAUTECH' };
  if (REPLY_TO) options.replyTo = REPLY_TO;
  MailApp.sendEmail(clean_(data.email), 'Registration received: ' + EVENT_NAME, lines.join('\n'), options);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
