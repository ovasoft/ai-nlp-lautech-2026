// ---------------------------------------------------------------------------
// Send the workshop slides to participants (speakers excluded).
// Paste this at the END of the existing script. No redeploy is needed:
// these functions are run by hand from the editor.
// 1. Import the unified attendance sheet (.xlsx downloaded from Claude) as a
//    new tab named "Attendance": File -> Import -> Upload -> Insert new sheet(s),
//    then rename the tab.
// 2. Put the slides in a Google Drive folder shared as "Anyone with the link
//    can view", and paste the folder link into SLIDES_LINK.
// 3. Run previewSlidesRecipients and check the list in the log.
// 4. Run sendSlidesTestToMe and check the email.
// 5. Run sendSlides. People who later register on the attended/ page (the
//    "Post-workshop" tab) are picked up when you run sendSlides again. Sent addresses are logged in the "Slides sent" tab, so a
//    second run skips them (useful if the daily quota runs out).
// ---------------------------------------------------------------------------

var SLIDES_LINK = ''; // Google Drive folder link
var ATTENDED_PAGE = 'https://ovasoft.github.io/ai-nlp-lautech-2026/attended/';

// The tab holding the unified attendance sheet (downloaded from Claude and
// imported into this spreadsheet). Its header row has Name, Mode, Email, Note.
var ATTENDANCE_TAB = 'Attendance';

// Never sent the slides: speakers and organisers, by name as written in the
// Name column. Rows whose Note mentions a speaker, panellist, moderator or
// organiser are skipped too. (Names, not emails, so no address is in the repo.)
var SLIDES_EXCLUDE = ['Akindele Akinyinke Tosin', 'Victor Omolaoye'];
var SLIDES_EXCLUDE_NOTE = /speaker|panellist|moderator|organiser/i;

function slidesRecipients_(ss) {
  var sh = ss.getSheetByName(ATTENDANCE_TAB);
  if (!sh) throw new Error('No tab named "' + ATTENDANCE_TAB + '". Import the attendance sheet and name the tab so.');
  var data = sh.getDataRange().getValues();
  var h = -1;
  for (var i = 0; i < Math.min(data.length, 15); i++) {
    if (data[i].map(String).indexOf('Email') >= 0) { h = i; break; }
  }
  if (h < 0) throw new Error('No "Email" header found in the first 15 rows of ' + ATTENDANCE_TAB + '.');
  var head = data[h].map(String);
  var cName = head.indexOf('Name'), cEmail = head.indexOf('Email'), cNote = head.indexOf('Note');
  var out = [], seen = {}, skipped = [];
  for (var r = h + 1; r < data.length; r++) {
    var name = String(data[r][cName] || '').trim();
    var email = String(data[r][cEmail] || '').trim().replace('@lutech.', '@lautech.');
    var note = cNote >= 0 ? String(data[r][cNote] || '') : '';
    if (!name) continue;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { skipped.push(name + ' (no email)'); continue; }
    var key = email.toLowerCase();
    if (SLIDES_EXCLUDE.indexOf(name) >= 0 || SLIDES_EXCLUDE_NOTE.test(note)) { skipped.push(name + ' (speaker or organiser)'); continue; }
    if (seen[key]) continue;
    seen[key] = true;
    out.push([name, email]);
  }
  // People who registered after the workshop on the attended/ page.
  var post = ss.getSheetByName('Post-workshop');
  if (post && post.getLastRow() > 1) {
    var pd = post.getDataRange().getValues(), ph = pd[0].map(String);
    var pn = ph.indexOf('Full name'), pe = ph.indexOf('Email');
    for (var q = 1; q < pd.length; q++) {
      var pName = String(pd[q][pn] || '').trim(), pEmail = String(pd[q][pe] || '').trim().replace(/^'/, '');
      if (!pName || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(pEmail) || seen[pEmail.toLowerCase()]) continue;
      if (SLIDES_EXCLUDE.indexOf(pName) >= 0) continue;
      seen[pEmail.toLowerCase()] = true;
      out.push([pName, pEmail]);
    }
  }
  return { list: out, skipped: skipped };
}

// Shows who would get the email, without sending anything.
function previewSlidesRecipients() {
  var ss = (typeof SHEET_ID !== 'undefined' && SHEET_ID) ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  var r = slidesRecipients_(ss);
  Logger.log(r.list.length + ' recipients:\n' + r.list.map(function (p) { return p[0] + ' <' + p[1] + '>'; }).join('\n'));
  Logger.log('Skipped ' + r.skipped.length + ':\n' + r.skipped.join('\n'));
}

function sendSlidesTestToMe() {
  slidesMail_(Session.getActiveUser().getEmail(), 'Test Name');
  Logger.log('Test sent to ' + Session.getActiveUser().getEmail());
}

function sendSlides() {
  var ss = (typeof SHEET_ID !== 'undefined' && SHEET_ID) ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  var log = ss.getSheetByName('Slides sent') || ss.insertSheet('Slides sent');
  if (log.getLastRow() === 0) log.appendRow(['Name', 'Email', 'Sent at']);
  var done = {};
  if (log.getLastRow() > 1) log.getRange(2, 2, log.getLastRow() - 1, 1).getValues()
    .forEach(function (r) { done[String(r[0]).trim().toLowerCase()] = true; });

  var sent = 0, left = 0;
  slidesRecipients_(ss).list.forEach(function (p) {
    var email = p[1].trim().toLowerCase();
    if (done[email]) return;
    if (MailApp.getRemainingDailyQuota() < 1) { left++; return; }
    slidesMail_(p[1].trim(), p[0]);
    log.appendRow([p[0], p[1].trim(), new Date()]);
    done[email] = true; sent++;
  });
  Logger.log('Sent ' + sent + '. Not yet sent (quota): ' + left + '. Remaining quota today: ' + MailApp.getRemainingDailyQuota());
}

function slidesMail_(to, name) {
  if (SLIDES_LINK.indexOf('http') !== 0) throw new Error('Set SLIDES_LINK first.');
  var first = String(name || '').trim() || 'participant';
  var html =
  '<div style="margin:0;padding:24px 12px;background:#f4f2ec">' +
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;font-family:Arial,Helvetica,sans-serif">' +
    '<tr><td style="background:#10291f;padding:28px 28px 24px">' +
      '<div style="color:#e8b04b;font-size:13px;font-weight:bold;letter-spacing:.5px">THURSDAY 17 DECEMBER 2026 · LAUTECH AND ONLINE</div>' +
      '<div style="color:#f4f1e8;font-size:24px;font-weight:bold;line-height:1.25;margin-top:8px">Advancing African Research in AI and Natural Language Processing</div>' +
    '</td></tr>' +
    '<tr><td style="padding:28px">' +
      '<p style="margin:0 0 14px;font-size:16px;color:#1e2622">Dear ' + esc_(first) + ',</p>' +
      '<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#1e2622">Thank you for taking part in the workshop. As promised, the slides from the sessions are now available.</p>' +
      '<p style="margin:24px 0"><a href="' + esc_(SLIDES_LINK) + '" style="display:inline-block;background:#e8b04b;color:#10291f;font-weight:bold;font-size:16px;text-decoration:none;padding:14px 26px;border-radius:999px">Open the slides</a></p>' +
      '<p style="margin:0 0 20px;font-size:13px;color:#5a625d">If the button does not work, copy this link:<br>' +
        '<a href="' + esc_(SLIDES_LINK) + '" style="color:#1f5c46;word-break:break-all">' + esc_(SLIDES_LINK) + '</a></p>' +
      '<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#1e2622">The slides are shared for your own learning. Please ask the speakers before reusing their material elsewhere.</p>' +
      '<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#1e2622"><b>Did you invite someone?</b> If a colleague or student attended at your invitation, please ask them to leave their details on our <a href="' + ATTENDED_PAGE + '" style="color:#1f5c46">post-workshop attendance page</a>, so they also receive the slides and future updates from us.</p>' +
      '<p style="margin:22px 0 0;font-size:16px;color:#1e2622">With thanks,<br><b>Victor A. Omolaoye</b><br><span style="color:#5a625d;font-size:14px">On behalf of the organisers</span></p>' +
    '</td></tr>' +
  '</table></div>';
  var text = [
    'Dear ' + first + ',', '',
    'Thank you for taking part in "Advancing African Research in AI and Natural Language Processing" on Thursday 17 December 2026.', '',
    'The slides from the sessions are now available: ' + SLIDES_LINK, '',
    'The slides are shared for your own learning. Please ask the speakers before reusing their material elsewhere.', '',
    'Did you invite someone? If a colleague or student attended at your invitation, please ask them to leave their details on our post-workshop attendance page, so they also receive the slides and future updates from us: ' + ATTENDED_PAGE, '',
    'With thanks,', 'Victor A. Omolaoye, on behalf of the organisers'
  ].join('\n');
  MailApp.sendEmail({
    to: to,
    subject: 'Slides from the AI and NLP workshop, 17 December',
    name: 'AI & NLP Workshop @ LAUTECH',
    replyTo: 'vomolaoye@gmail.com',
    body: text,
    htmlBody: html
  });
}
