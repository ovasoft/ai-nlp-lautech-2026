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
    if (data.kind === 'attended') return attended_(data);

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

// ---- Meeting-link mailer ----
var MEETING_LINK = ''; // Paste the Teams link here in the Apps Script editor only; never commit it.
var PROGRAMME_URL = 'https://ovasoft.github.io/ai-nlp-lautech-2026/';
var VENUE = 'The Assembly, Innovate Hub, adjacent to LAUTECH Main Gate, Ogbomoso–Ilorin Expressway';
var SENT_HEADER = 'Link sent';

function sendMeetingLink() { send_(false); }
function sendTestToMe() { send_(true); }

function send_(testOnly) {
  if (MEETING_LINK.indexOf('http') !== 0) throw new Error('Set MEETING_LINK first.');
  var ss = (typeof SHEET_ID !== 'undefined' && SHEET_ID) ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('Registrations');
  var data = sh.getDataRange().getValues();
  var head = data[0];
  var cName = head.indexOf('Full name'), cEmail = head.indexOf('Email'), cDays = head.indexOf('Days');
  var cSent = head.indexOf(SENT_HEADER);
  if (cSent < 0) { cSent = head.length; sh.getRange(1, cSent + 1).setValue(SENT_HEADER).setFontWeight('bold'); }

  if (testOnly) {
    var me = Session.getActiveUser().getEmail();
    mail_(me, 'Test Name', 'Online');
    Logger.log('Test sent to ' + me);
    return;
  }

  var done = {}, sent = 0;
  for (var r = 1; r < data.length; r++) {
    var email = String(data[r][cEmail] || '').trim().toLowerCase();
    if (!email || data[r][cSent] || done[email]) continue;
    if (MailApp.getRemainingDailyQuota() < 1) { Logger.log('Daily email limit reached. Run again tomorrow.'); break; }
    mail_(email, data[r][cName], String(data[r][cDays] || ''));
    sh.getRange(r + 1, cSent + 1).setValue(new Date());
    done[email] = true; sent++;
  }
  Logger.log('Sent ' + sent + ' emails. Remaining quota today: ' + MailApp.getRemainingDailyQuota());
}

function mail_(to, name, days) {
  var first = String(name || '').trim() || 'participant';
  var inPerson = /in person/i.test(days);
  MailApp.sendEmail({
    to: to,
    subject: 'Joining details: AI and NLP workshop, Thursday 17 December',
    name: 'AI & NLP Workshop @ LAUTECH',
    replyTo: 'vomolaoye@gmail.com',
    body: text_(first, inPerson),
    htmlBody: html_(first, inPerson)
  });
}

function esc_(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function html_(name, inPerson) {
  var intro = inPerson
    ? 'You registered to attend <b>in person</b>. Registration opens at <b>08:30 West Africa Time</b>. If you cannot travel on the day, you can join online with the button below.'
    : 'You registered to join <b>online</b>. Please join from <b>08:50 West Africa Time</b> so we can start on time at 09:00.';
  var row = function (k, v) {
    return '<tr><td style="padding:8px 12px 8px 0;color:#5a625d;font-size:14px;vertical-align:top;white-space:nowrap">' + k +
      '</td><td style="padding:8px 0;font-size:15px;color:#1e2622">' + v + '</td></tr>';
  };
  return '' +
  '<div style="margin:0;padding:24px 12px;background:#f4f2ec">' +
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;font-family:Arial,Helvetica,sans-serif">' +
    '<tr><td style="background:#10291f;padding:28px 28px 24px">' +
      '<div style="color:#e8b04b;font-size:13px;font-weight:bold;letter-spacing:.5px">THURSDAY 17 DECEMBER 2026 · LAUTECH AND ONLINE</div>' +
      '<div style="color:#f4f1e8;font-size:24px;font-weight:bold;line-height:1.25;margin-top:8px">Advancing African Research in AI and Natural Language Processing</div>' +
    '</td></tr>' +
    '<tr><td style="padding:28px">' +
      '<p style="margin:0 0 14px;font-size:16px;color:#1e2622">Dear ' + esc_(name) + ',</p>' +
      '<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#1e2622">Thank you for registering for the workshop. ' + intro + '</p>' +
      '<p style="margin:24px 0"><a href="' + esc_(MEETING_LINK) + '" style="display:inline-block;background:#e8b04b;color:#10291f;font-weight:bold;font-size:16px;text-decoration:none;padding:14px 26px;border-radius:999px">Join online (Microsoft Teams)</a></p>' +
      '<p style="margin:0 0 20px;font-size:13px;color:#5a625d">You can join from a web browser; no Teams account is needed. If the button does not work, copy this link:<br>' +
        '<a href="' + esc_(MEETING_LINK) + '" style="color:#1f5c46;word-break:break-all">' + esc_(MEETING_LINK) + '</a></p>' +
      '<table role="presentation" cellpadding="0" cellspacing="0" style="border-top:1px solid #e2ded3;width:100%">' +
        row('Date', 'Thursday 17 December 2026') +
        row('Time', '08:30 to 16:40 West Africa Time (WAT, UTC+1)') +
        row('Venue', esc_(VENUE)) +
        row('Keynote', '09:20 WAT · <b>What a main-track paper requires</b><br>Sarvnaz Karimi and Giovanni Da San Martino, Editors-in-Chief, ACL Rolling Review') +
        row('Programme', '<a href="' + PROGRAMME_URL + '" style="color:#1f5c46">See the full programme</a>') +
      '</table>' +
      '<p style="margin:22px 0 0;font-size:14px;color:#5a625d">Please do not share the meeting link publicly.</p>' +
      '<p style="margin:22px 0 0;font-size:16px;color:#1e2622">See you on Thursday,<br><b>Victor A. Omolaoye</b><br><span style="color:#5a625d;font-size:14px">On behalf of the organisers</span></p>' +
    '</td></tr>' +
  '</table></div>';
}

function text_(name, inPerson) {
  return [
    'Dear ' + name + ',', '',
    'Thank you for registering for "Advancing African Research in AI and Natural Language Processing" on Thursday 17 December 2026.', '',
    inPerson
      ? 'You registered to attend in person at ' + VENUE + '. Registration opens at 08:30 West Africa Time. If you cannot travel, join online with the link below.'
      : 'You registered to join online. Please join from 08:50 West Africa Time (WAT, UTC+1) so we can start on time at 09:00.', '',
    'Online link (Microsoft Teams): ' + MEETING_LINK,
    'You can join from a web browser; no Teams account is needed.', '',
    'Keynote at 09:20 WAT: "What a main-track paper requires", by Sarvnaz Karimi and Giovanni Da San Martino, Editors-in-Chief of ACL Rolling Review.',
    'Full programme: ' + PROGRAMME_URL, '',
    'Please do not share this link publicly.', '',
    'See you on Thursday,', 'Victor A. Omolaoye, on behalf of the organisers'
  ].join('\n');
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

// ---------------------------------------------------------------------------
// Post-workshop attendance (attended/ page): people who attended without
// registering, e.g. invited by a participant. Rows go to "Post-workshop".
// ---------------------------------------------------------------------------

var ATTENDED_COLUMNS = [
  ['Submitted at', 'submittedAt'], ['Full name', 'fullName'], ['Email', 'email'], ['Institution', 'institution'],
  ['Role', 'role'], ['Attended', 'attendance'], ['Invited by', 'invitedBy'], ['Name in meeting', 'nameInMeeting'],
  ['Consent', 'consent']
];

function attended_(data) {
  var missing = ['fullName', 'institution', 'attendance', 'consent'].filter(function (k) { return !clean_(data[k]); });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean_(data.email))) missing.push('email');
  if (missing.length) return json_({ ok: false, error: 'Missing or invalid: ' + missing.join(', ') });
  data.submittedAt = new Date();
  var ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  appendRow_(sheet_(ss, 'Post-workshop', ATTENDED_COLUMNS), ATTENDED_COLUMNS, data);
  return json_({ ok: true });
}

