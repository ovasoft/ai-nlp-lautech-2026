// Registration and talk-submission form.
// Settings come from ../data/workshop.json:
//   forms.endpoint             Google Apps Script web-app URL (ends in /exec)
//   forms.talkSubmissionCloses last day to submit talks, YYYY-MM-DD (optional)
//   forms.registrationCloses   last day to register, YYYY-MM-DD (optional)
//   deadlines.talkSubmission   deadline as shown to people
(function () {
  'use strict';

  var MAX_WORDS = 250;
  var form = document.getElementById('reg');
  var talk = document.getElementById('talk');
  var submitBtn = form.querySelector('[data-submit]');
  var formError = document.getElementById('form-error');
  var endpoint = '';
  var registrationClosed = false;

  function get(obj, path) {
    return path.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj);
  }
  function filled(v) { return typeof v === 'string' && v.trim() !== ''; }
  function words(text) { var t = text.trim(); return t ? t.split(/\s+/).length : 0; }

  function applyData(data) {
    document.querySelectorAll('[data-bind]').forEach(function (n) {
      var v = get(data, n.getAttribute('data-bind'));
      if (filled(v)) n.textContent = v;
    });
    document.querySelectorAll('[data-email]').forEach(function (n) {
      var v = get(data, n.getAttribute('data-email'));
      if (filled(v)) { n.href = 'mailto:' + v; n.textContent = v; n.hidden = false; }
    });
    var deadline = get(data, 'deadlines.talkSubmission');
    document.querySelectorAll('[data-deadline="talkSubmission"]').forEach(function (n) {
      n.textContent = filled(deadline) ? deadline : 'To be announced';
    });
    (data.programme || []).forEach(function (day, i) {
      var n = document.querySelector('[data-day="' + i + '"]');
      if (n && filled(day.date)) n.textContent = day.date;
    });

    endpoint = get(data, 'forms.endpoint') || '';
    if (!filled(endpoint)) {
      document.querySelector('[data-closed]').hidden = false;
      submitBtn.disabled = true;
    }

    var regCloses = get(data, 'forms.registrationCloses');
    if (filled(regCloses) && new Date().toISOString().slice(0, 10) > regCloses) {
      registrationClosed = true;
      var note = document.querySelector('[data-closed]');
      var shown = get(data, 'deadlines.registration');
      note.textContent = 'Registration closed' + (filled(shown) ? ' on ' + shown : '') + '. Thank you for your interest.';
      note.hidden = false;
      submitBtn.disabled = true;
    }

    var closes = get(data, 'forms.talkSubmissionCloses');
    if (filled(closes) && new Date().toISOString().slice(0, 10) > closes) {
      var opt = form.querySelector('[data-talk-option]');
      opt.disabled = true;
      opt.closest('.choice').classList.add('is-disabled');
      document.querySelector('[data-talk-closed]').hidden = false;
      form.querySelector('input[name="presenting"][value="No"]').checked = true;
    } else if (new URLSearchParams(location.search).get('type') === 'talk') {
      form.querySelector('[data-talk-option]').checked = true;
    }
    syncTalk();
  }

  // Show the talk section only when presenting, and the right follow-up fields per session.
  function syncTalk() {
    var presenting = form.querySelector('input[name="presenting"]:checked');
    var on = presenting && presenting.value === 'Yes';
    talk.hidden = !on;
    talk.disabled = !on;
    submitBtn.textContent = on ? 'Register and submit talk' : 'Register';

    var session = form.querySelector('input[name="session"]:checked');
    var chosen = session ? session.value : '';
    form.querySelectorAll('[data-show-for]').forEach(function (block) {
      var show = on && block.getAttribute('data-show-for') === chosen;
      block.hidden = !show;
      block.querySelectorAll('input, select').forEach(function (c) { c.disabled = !show; });
    });
    form.publishedVenue.required = on && chosen === 'Published work';
    form.targetVenue.required = on && chosen === 'Work in progress';
  }

  function updateWordCount() {
    var n = words(form.abstract.value);
    document.querySelector('[data-words]').textContent = n;
    form.abstract.setCustomValidity(n > MAX_WORDS ? 'Please keep the abstract to ' + MAX_WORDS + ' words or fewer.' : '');
  }

  function checkDays() {
    var any = form.querySelectorAll('input[name="days"]:checked').length > 0;
    document.getElementById('days-error').hidden = any;
    document.getElementById('days').classList.toggle('is-invalid', !any);
    return any;
  }

  function checkTalkNeedsDay1() {
    var presenting = form.querySelector('input[name="presenting"]:checked').value === 'Yes';
    var day1 = form.querySelector('input[name="days"][value="Day 1"]').checked;
    return !presenting || day1;
  }

  function payload() {
    var fd = new FormData(form);
    var out = {};
    fd.forEach(function (value, key) {
      if (key === 'days') out.days = out.days ? out.days + ', ' + value : value;
      else out[key] = typeof value === 'string' ? value.trim() : value;
    });
    out.abstractWords = out.abstract ? words(out.abstract) : 0;
    out.submittedFrom = location.href;
    return out;
  }

  function showError(msg) {
    formError.textContent = msg;
    formError.hidden = false;
    formError.focus && formError.focus();
  }

  function finish(data) {
    form.hidden = true;
    var done = document.getElementById('done');
    var text;
    if (data.presenting === 'Yes') {
      text = 'We have received your registration and your talk submission, "' + data.talkTitle + '". ' +
        'The organisers will contact you at ' + data.email + ' about selection.';
    } else {
      text = 'We have received your registration. The organisers will contact you at ' + data.email + ' with joining details.';
    }
    document.querySelector('[data-done-text]').textContent = text;
    done.hidden = false;
    done.focus();
    window.scrollTo({ top: done.getBoundingClientRect().top + window.scrollY - 40, behavior: 'smooth' });
  }

  form.addEventListener('change', function (e) {
    if (e.target.name === 'presenting' || e.target.name === 'session') syncTalk();
    if (e.target.name === 'days') checkDays();
  });
  form.abstract.addEventListener('input', updateWordCount);

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    formError.hidden = true;
    updateWordCount();
    var daysOk = checkDays();
    if (!form.checkValidity() || !daysOk) {
      form.reportValidity();
      if (!daysOk) document.getElementById('days').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!checkTalkNeedsDay1()) {
      showError('Oral sessions are on Day 1. Please tick Day 1 if you are submitting a talk.');
      return;
    }
    if (registrationClosed) {
      showError('Registration has closed.');
      return;
    }
    if (!filled(endpoint)) {
      showError('Registration is not open yet.');
      return;
    }
    var data = payload();
    if (data.website) { finish(data); return; } // spam trap

    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending…';
    fetch(endpoint, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(data)
    }).then(function () {
      finish(data);
    }).catch(function () {
      submitBtn.disabled = false;
      syncTalk();
      showError('Your registration could not be sent. Please check your connection and try again.');
    });
  });

  fetch('../data/workshop.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
    .then(applyData)
    .catch(function () {
      document.querySelector('[data-closed]').hidden = false;
      document.querySelector('[data-closed]').textContent = 'The form could not load its settings. Please refresh the page.';
      submitBtn.disabled = true;
      syncTalk();
    });
})();
