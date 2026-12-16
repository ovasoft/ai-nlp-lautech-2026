// Session notes for the workshop.
// Notes are kept on the participant's device (localStorage). Notes from people
// who consent are also sent to the Google Apps Script in data/workshop.json
// (forms.endpoint), which writes them to the "Notes" tab of the Sheet.
(function () {
  'use strict';

  var KEY = 'lautech-notes-v1';
  var EVENT_DAY = '2026-12-17';
  var WAT_OFFSET_MIN = 60; // West Africa Time is UTC+1, no daylight saving.

  var $ = function (id) { return document.getElementById(id); };
  var sessions = [];
  var endpoint = '';
  var state = load();

  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    s = s || {};
    s.notes = s.notes || [];
    s.email = s.email || '';
    s.consent = !!s.consent;
    s.clientId = s.clientId || uid();
    return s;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }

  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  // Minutes since midnight in West Africa Time, and today's date there.
  function watNow() {
    var d = new Date(Date.now() + WAT_OFFSET_MIN * 60000);
    return { day: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
  }
  function toMin(t) { var p = t.split(':'); return +p[0] * 60 + +p[1]; }

  // The session to show by default: the one running now (during a break, the one just before it).
  function currentIndex() {
    var now = watNow();
    if (now.day < EVENT_DAY) return 0;
    if (now.day > EVENT_DAY) return sessions.length - 1;
    var idx = 0;
    sessions.forEach(function (s, i) { if (toMin(s.time) <= now.min) idx = i; });
    return idx;
  }
  function runningNow(i) {
    var now = watNow();
    if (now.day !== EVENT_DAY) return false;
    var s = sessions[i]; if (!s) return false;
    return toMin(s.time) <= now.min && now.min < s.end;
  }

  function buildSessions(items) {
    items.forEach(function (it, i) {
      var next = items[i + 1];
      var end = next ? toMin(next.time) : toMin(it.time) + 20;
      if (it.type === 'break' || /registration/i.test(it.title)) return;
      sessions.push({ time: it.time, title: it.title, who: it.who || '', end: end });
    });
    sessions.push({ time: '', title: 'General thoughts on the workshop', who: '', end: 0 });
  }

  function label(s) { return (s.time ? s.time + ' · ' : '') + s.title; }

  function fillSelect() {
    var sel = $('session');
    sel.innerHTML = '';
    sessions.forEach(function (s, i) {
      var o = document.createElement('option');
      o.value = i; o.textContent = label(s);
      sel.appendChild(o);
    });
    sel.value = currentIndex();
    showWho();
  }

  function showWho() {
    var i = +$('session').value;
    $('who').textContent = sessions[i] ? sessions[i].who : '';
    $('nowTag').hidden = !runningNow(i);
  }

  // Keep the picker on the live session unless the participant chose another one.
  var userPicked = false;
  setInterval(function () {
    if (!userPicked && sessions.length) { $('session').value = currentIndex(); showWho(); }
    else showWho();
  }, 30000);

  function addNote() {
    var text = $('thought').value.trim();
    if (!text) return;
    var s = sessions[+$('session').value];
    var note = { id: uid(), session: s.title, time: s.time, text: text, at: new Date().toISOString(), synced: false };
    state.notes.push(note);
    save();
    $('thought').value = '';
    $('save').disabled = true;
    render();
    toast('Saved');
    sync();
  }

  function deleteNote(id) {
    var n = state.notes.filter(function (x) { return x.id === id; })[0];
    state.notes = state.notes.filter(function (x) { return x.id !== id; });
    save(); render();
    if (n && n.synced && state.consent) post({ action: 'delete', noteId: id });
  }

  function fmtTime(iso) {
    try {
      return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' }) + ' WAT';
    } catch (e) { return ''; }
  }

  function grouped() {
    var order = sessions.map(function (s) { return s.title; });
    var groups = {};
    state.notes.forEach(function (n) { (groups[n.session] = groups[n.session] || { time: n.time, notes: [] }).notes.push(n); });
    return Object.keys(groups).sort(function (a, b) {
      var ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    }).map(function (k) { return { title: k, time: groups[k].time, notes: groups[k].notes }; });
  }

  function render() {
    var list = $('list');
    list.innerHTML = '';
    var g = grouped();
    var has = g.length > 0;
    ['mail', 'copy', 'download'].forEach(function (id) { $(id).disabled = !has; });
    if (!has) {
      var p = document.createElement('p'); p.className = 'n-empty';
      p.textContent = 'No notes yet. Your thoughts will appear here, grouped by session.';
      list.appendChild(p); return;
    }
    g.forEach(function (grp) {
      var wrap = document.createElement('div'); wrap.className = 'n-group';
      var h = document.createElement('h3');
      if (grp.time) { var sp = document.createElement('span'); sp.textContent = grp.time; h.appendChild(sp); }
      h.appendChild(document.createTextNode(grp.title));
      wrap.appendChild(h);
      grp.notes.forEach(function (n) {
        var row = document.createElement('div'); row.className = 'n-item';
        var p = document.createElement('p'); p.textContent = n.text;
        var tm = document.createElement('time'); tm.dateTime = n.at; tm.textContent = fmtTime(n.at);
        p.appendChild(tm);
        var del = document.createElement('button'); del.className = 'n-del'; del.type = 'button'; del.textContent = 'Delete';
        del.setAttribute('aria-label', 'Delete this note');
        del.onclick = function () { if (confirmDelete()) deleteNote(n.id); };
        row.appendChild(p); row.appendChild(del);
        wrap.appendChild(row);
      });
      list.appendChild(wrap);
    });
  }
  // Two taps instead of a browser dialog: first tap arms, second within 3 s deletes.
  var armed = 0;
  function confirmDelete() {
    if (Date.now() - armed < 3000) { armed = 0; return true; }
    armed = Date.now(); toast('Tap Delete again to remove the note'); return false;
  }

  function asText() {
    var out = ['My notes: Advancing African Research in AI and Natural Language Processing', 'LAUTECH, 17 December 2026', ''];
    grouped().forEach(function (grp) {
      out.push((grp.time ? grp.time + ' · ' : '') + grp.title);
      grp.notes.forEach(function (n) { out.push('- ' + n.text.replace(/\n+/g, ' ') + ' (' + fmtTime(n.at) + ')'); });
      out.push('');
    });
    return out.join('\n');
  }

  // Opens the participant's own email app, addressed to themselves.
  function mailNotes() {
    var to = validEmail(state.email) ? state.email : '';
    var body = asText();
    var limit = 1800;
    if (body.length > limit) {
      copyText(body);
      body = body.slice(0, limit) + '\n\n[Your notes are longer than an email link allows. The full text has been copied: paste it here.]';
    }
    location.href = 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent('My workshop notes, LAUTECH 17 December 2026') + '&body=' + encodeURIComponent(body);
  }

  function copyText(t, msg) {
    var done = function () { if (msg) toast(msg); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, fallback);
    else fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta); done();
    }
  }

  function download() {
    var blob = new Blob([asText()], { type: 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'workshop-notes.txt';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function validEmail(v) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v || ''); }

  // ---- Sending to the shared analysis (only with consent) ----
  function post(extra) {
    if (!endpoint) return Promise.reject(new Error('no endpoint'));
    var payload = Object.assign({ kind: 'note', clientId: state.clientId, email: state.email }, extra);
    return fetch(endpoint, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
  }

  var syncing = false;
  function sync() {
    if (!state.consent || !validEmail(state.email) || !endpoint || syncing) { status(); return; }
    var pending = state.notes.filter(function (n) { return !n.synced; });
    if (!pending.length) { status(); return; }
    syncing = true;
    var chain = Promise.resolve();
    pending.forEach(function (n) {
      chain = chain.then(function () {
        return post({ action: 'add', noteId: n.id, session: n.session, sessionTime: n.time, text: n.text, writtenAt: n.at })
          .then(function () { n.synced = true; save(); });
      });
    });
    chain.then(function () { syncing = false; sync(); }, function () { syncing = false; status(); });
  }

  function status() {
    var el = $('consentStatus');
    if (!state.consent) { el.textContent = 'Your notes are not shared.'; return; }
    if (!validEmail(state.email)) { el.textContent = 'Add your email above so we can send you the analysis.'; return; }
    var waiting = state.notes.filter(function (n) { return !n.synced; }).length;
    el.textContent = waiting ? waiting + ' note(s) waiting to be sent. They will go when you are back online.'
      : 'Your notes are included in the shared analysis.';
  }

  // ---- Wiring ----
  $('thought').addEventListener('input', function () { $('save').disabled = !this.value.trim(); });
  $('thought').addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addNote(); } });
  $('save').addEventListener('click', addNote);
  $('session').addEventListener('change', function () { userPicked = true; showWho(); });
  $('mail').addEventListener('click', mailNotes);
  $('copy').addEventListener('click', function () { copyText(asText(), 'Notes copied'); });
  $('download').addEventListener('click', download);

  $('email').value = state.email;
  $('consent').checked = state.consent;
  $('email').addEventListener('change', function () {
    var v = this.value.trim();
    var changed = v !== state.email;
    state.email = v; save();
    if (changed && state.consent && validEmail(v)) post({ action: 'email' }).catch(function () {});
    sync();
  });
  $('consent').addEventListener('change', function () {
    state.consent = this.checked;
    if (this.checked) {
      if (!validEmail($('email').value.trim())) toast('Add your email so we can send you the analysis');
      state.notes.forEach(function (n) { n.synced = false; });
      save(); sync();
    } else {
      save();
      post({ action: 'withdraw' }).catch(function () {});
      state.notes.forEach(function (n) { n.synced = false; });
      save(); status();
      toast('Your notes are withdrawn from the analysis');
    }
  });
  window.addEventListener('online', sync);

  render();

  fetch('../data/workshop.json', { cache: 'no-cache' })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      endpoint = (data.forms && data.forms.endpoint) || '';
      var items = [];
      (data.programme || []).forEach(function (day) { items = items.concat(day.sessions || []); });
      buildSessions(items);
      fillSelect();
      sync();
    })
    .catch(function () {
      buildSessions([{ time: '09:00', title: 'Opening, goals and where we stand' }]);
      fillSelect();
      status();
    });
})();
