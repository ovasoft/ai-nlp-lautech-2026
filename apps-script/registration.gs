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
 * also added to the "Talks" sheet. Session notes from participants who consent
 * go to the "Notes" sheet. Sheets are created on first use.
 *
 * After changing this file: Deploy -> Manage deployments -> pencil (Edit) ->
 * Version: New version -> Deploy. The web-app URL stays the same.
 */

// The Google Sheet that receives responses. Leave empty if this script was
// created from the Sheet itself (Extensions -> Apps Script).
var SHEET_ID = '1Z0o0HeZgYDTQj6p3w6ynYJeBzoIVQiKzwwfKuJ4wauE';

var EVENT_NAME = 'Advancing African Research in AI and Natural Language Processing';
var EVENT_DATES = '17 December 2026';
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
    if (data.kind === 'note') return note_(data);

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


// ---------------------------------------------------------------------------
// Session notes (notes/ page). Only notes from participants who consented
// reach this script. Each note has one row; deleting or withdrawing changes
// its Status rather than removing the row.
// ---------------------------------------------------------------------------

var NOTE_COLUMNS = ['Received at', 'Note ID', 'Participant', 'Email', 'Session time', 'Session', 'Note', 'Written at', 'Status'];

function note_(data) {
  var ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('Notes') || ss.insertSheet('Notes');
  if (sh.getLastRow() === 0) {
    sh.appendRow(NOTE_COLUMNS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, NOTE_COLUMNS.length).setFontWeight('bold');
  }
  var client = clean_(data.clientId).slice(0, 40);
  if (!client) return json_({ ok: false, error: 'Missing participant' });
  var email = clean_(data.email).slice(0, 200);
  var rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, NOTE_COLUMNS.length).getValues() : [];

  if (data.action === 'withdraw' || data.action === 'email') {
    rows.forEach(function (r, i) {
      if (r[2] !== client) return;
      if (data.action === 'withdraw' && r[8] === 'Active') sh.getRange(i + 2, 9).setValue('Withdrawn');
      if (data.action === 'email') sh.getRange(i + 2, 4).setValue(safe_(email));
    });
    return json_({ ok: true });
  }

  var noteId = clean_(data.noteId).slice(0, 40);
  if (!noteId) return json_({ ok: false, error: 'Missing note' });
  var at = -1;
  rows.forEach(function (r, i) { if (r[1] === noteId && r[2] === client) at = i; });

  if (data.action === 'delete') {
    if (at >= 0) sh.getRange(at + 2, 9).setValue('Deleted');
    return json_({ ok: true });
  }

  var text = clean_(data.text).slice(0, 3000);
  if (!text) return json_({ ok: false, error: 'Empty note' });
  if (at >= 0) { // sent again, e.g. after consenting again
    sh.getRange(at + 2, 4).setValue(safe_(email));
    sh.getRange(at + 2, 9).setValue('Active');
    return json_({ ok: true });
  }
  sh.appendRow([new Date(), noteId, client, safe_(email), safe_(clean_(data.sessionTime).slice(0, 10)),
    safe_(clean_(data.session).slice(0, 200)), safe_(text), safe_(clean_(data.writtenAt).slice(0, 40)), 'Active']);
  return json_({ ok: true });
}

// ---------------------------------------------------------------------------
// Sending the analysis to everyone who consented.
// 1. Put the analysis in a Google Doc. Paste its URL below.
// 2. Run sendAnalysisTestToMe, check the email, then run sendAnalysis.
//    It skips addresses already sent (logged in the "Analysis sent" sheet) and
//    stops when the daily email quota runs out: run it again the next day.
// ---------------------------------------------------------------------------

var ANALYSIS_DOC_URL = '';
var ANALYSIS_SUBJECT = 'What participants said: ' + EVENT_NAME;

function sendAnalysisTestToMe() {
  sendAnalysisTo_(Session.getActiveUser().getEmail());
  Logger.log('Test sent to ' + Session.getActiveUser().getEmail());
}

function sendAnalysis() {
  var ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  var notes = ss.getSheetByName('Notes');
  if (!notes || notes.getLastRow() < 2) { Logger.log('No notes yet.'); return; }
  var log = ss.getSheetByName('Analysis sent') || ss.insertSheet('Analysis sent');
  if (log.getLastRow() === 0) log.appendRow(['Email', 'Sent at']);
  var sent = {};
  if (log.getLastRow() > 1) log.getRange(2, 1, log.getLastRow() - 1, 1).getValues().forEach(function (r) { sent[String(r[0]).toLowerCase()] = true; });

  var emails = {};
  notes.getRange(2, 1, notes.getLastRow() - 1, NOTE_COLUMNS.length).getValues().forEach(function (r) {
    var e = String(r[3]).replace(/^'/, '').trim().toLowerCase();
    if (r[8] === 'Active' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) emails[e] = true;
  });

  var count = 0;
  Object.keys(emails).forEach(function (e) {
    if (sent[e] || MailApp.getRemainingDailyQuota() < 1) return;
    sendAnalysisTo_(e);
    log.appendRow([e, new Date()]);
    count++;
  });
  var left = Object.keys(emails).filter(function (e) { return !sent[e]; }).length - count;
  Logger.log('Sent ' + count + '. Still to send: ' + left + '. Remaining quota today: ' + MailApp.getRemainingDailyQuota());
}

function sendAnalysisTo_(to) {
  if (!ANALYSIS_DOC_URL) throw new Error('Set ANALYSIS_DOC_URL first.');
  var doc = DocumentApp.openByUrl(ANALYSIS_DOC_URL);
  var text = doc.getBody().getText();
  var html = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#1E2622;max-width:640px">' +
    '<p>Thank you for sharing your notes at <b>' + EVENT_NAME + '</b>, LAUTECH, ' + EVENT_DATES + '.</p>' +
    '<p>Here is what participants noted, analysed anonymously across all sessions.</p>' +
    text.split(/\n\s*\n/).map(function (p) {
      return '<p>' + p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>') + '</p>';
    }).join('') +
    '<p style="color:#5A625D;font-size:13px">You receive this because you agreed to the analysis of your notes.</p></div>';
  var options = { name: 'AI and NLP Workshop @ LAUTECH', htmlBody: html };
  if (REPLY_TO) options.replyTo = REPLY_TO;
  MailApp.sendEmail(to, ANALYSIS_SUBJECT, text, options);
}
