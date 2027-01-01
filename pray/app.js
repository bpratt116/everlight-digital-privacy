/*
 * The group prayer link pages. One file, no libraries, no requests.
 *
 * Rules this file keeps:
 * - What people wrote is shown with textContent or value only, and never goes
 *   into the title, a path, a query, the console or localStorage.
 * - localStorage holds which rows were tapped, under a hash of the link.
 * - sessionStorage holds unfinished drafts. Where storage is blocked, the
 *   draft lives in the part of the address after "#" instead.
 */
(function () {
  'use strict';

  var PUBLIC_ORIGIN = 'https://everlight-digital.com/pray/';
  var APP_PRIVACY = 'https://everlight-digital.com/prayerlist/privacy.html';
  var CONTACT = 'support@everlight-digital.com';
  var PRIVACY_DATE = 2556;   // the day the privacy page last changed
  // pt is the provider token from App Store Connect; left out until known.
  var APP_STORE = { url: 'https://apps.apple.com/app/id6813986018', ct: 'group-link', pt: '' };
  var MAX_ROWS = 60;
  // Far more than these pages can make. A short hostile link can unpack to
  // 32,000 rows, which would freeze a phone.
  var MOST_READ = 200;
  // Same for line breaks: a 110-letter link can hold 60,000, and a text box
  // that tall freezes the editing pages.
  var MOST_LINES = 1000;
  var LONG_MESSAGE = 1000;
  var KEEP_TICKS_DAYS = 60;

  var codec = window.PrayCodec;
  var body = document.body;
  var page = body.getAttribute('data-page');
  var up = body.getAttribute('data-up') || '';
  var main = document.getElementById('main');
  var foot = document.getElementById('foot');
  // Some hosts do not turn a folder address into its index.html.
  var INDEX = /index\.html$/.test(location.pathname) ? 'index.html' : '';
  var framed = (function () { try { return window.self !== window.top; } catch (e) { return true; } })();

  // ---- phone ---------------------------------------------------------------

  var ua = navigator.userAgent || '';
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var canText = isIOS || /Android|Macintosh/.test(ua);

  function store(kind) {
    try {
      var s = window[kind];
      s.setItem('pray.test', '1');
      s.removeItem('pray.test');
      return s;
    } catch (e) { return null; }
  }
  var local = store('localStorage');
  var session = store('sessionStorage');

  function read(s, key) {
    try { return s ? JSON.parse(s.getItem(key)) : null; } catch (e) { return null; }
  }
  function write(s, key, value) {
    try { s.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  // ---- words ---------------------------------------------------------------

  var LANGS = { en: 'English', es: 'Español', pt: 'Português' };
  var lang, T;
  var chosen = local ? local.getItem('pray.lang') : null;

  function pickLanguage() {
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
    var tag = null, i, two;
    for (i = 0; i < list.length && !tag; i++) {
      two = String(list[i]).slice(0, 2).toLowerCase();
      if (LANGS[two]) { tag = list[i]; }
    }
    if (chosen && LANGS[chosen] && !(tag && tag.slice(0, 2).toLowerCase() === chosen)) { tag = chosen; }
    lang = tag || 'en';
    if (/^pt/i.test(lang)) { lang = 'pt-BR'; }
    T = window.PrayStrings[lang.slice(0, 2).toLowerCase()];
    document.documentElement.lang = lang;
    document.title = T.title;
  }

  function fill(text, values) {
    return text.replace(/\{(\w+)\}/g, function (all, key) { return values[key]; });
  }

  function dateWords(day, year) {
    var d = codec.dateFrom(day), options = { month: 'long', day: 'numeric' };
    if (year || d.getFullYear() !== new Date().getFullYear()) { options.year = 'numeric'; }
    try { return d.toLocaleDateString(lang, options); } catch (e) { return d.toLocaleDateString(); }
  }
  function weekWords(day) { return fill(T.weekOf, { date: dateWords(day) }); }
  function today() { return codec.dayFrom(new Date()); }
  function thisWeek() { return today() - new Date().getDay(); }   // its Sunday

  // ---- building the page ---------------------------------------------------

  function h(tag, props, children) {
    var el = document.createElement(tag), key;
    for (key in props || {}) {
      if (key === 'text') { el.textContent = props[key]; }
      else if (key === 'on') { Object.keys(props.on).forEach(function (n) { el.addEventListener(n, props.on[n]); }); }
      else if (key === 'value' || key === 'checked' || key === 'disabled' || key === 'hidden' || key === 'readOnly') { el[key] = props[key]; }
      else if (props[key] !== null && props[key] !== undefined) { el.setAttribute(key, props[key]); }
    }
    (children || []).forEach(function (c) { if (c) { el.appendChild(c); } });
    return el;
  }
  function p(text, cls) { return h('p', { text: text, 'class': cls || null }); }
  function button(text, cls, click) { return h('button', { type: 'button', 'class': cls, text: text, on: { click: click } }); }
  // dir comes after the text: WebKit does not work it out again otherwise.
  function user(tag, text, cls) { return h(tag, { 'class': 'user' + (cls ? ' ' + cls : ''), text: text, dir: 'auto' }); }
  function show(parts) {
    main.textContent = '';
    parts.forEach(function (c) { if (c) { main.appendChild(c); } });
  }
  function heading(text) { return h('h1', { text: text, tabindex: '-1' }); }
  function focus(el) { if (el) { try { el.focus(); } catch (e) { /* gone */ } } }

  /** Address of one of our own pages. */
  function to(name, code) { return up + (name ? name + '/' : (up || INDEX ? '' : './')) + INDEX + (code ? '#' + code : ''); }
  /** Links that leave the page for another app or site. */
  function outside(a) {
    a.rel = 'noopener noreferrer';
    if (framed) { a.target = '_blank'; }
    return a;
  }

  // Reads our own live region: one per page, outside the parts we redraw.
  var live = h('div', { 'class': 'sr', role: 'status', 'aria-live': 'polite' });
  body.appendChild(live);
  function say(text) {
    live.textContent = '';
    setTimeout(function () { live.textContent = text; }, 60);
  }

  // ---- the link ------------------------------------------------------------

  function tooBig(list) {
    if (list.items.length > MOST_READ) { return true; }
    var breaks = /[\n\v\f\r\u0085\u2028\u2029]/g, lines = (list.group.match(breaks) || []).length, i;
    for (i = 0; i < list.items.length && lines <= MOST_LINES; i++) {
      lines += (list.items[i].name.match(breaks) || []).length + (list.items[i].text.match(breaks) || []).length;
    }
    return lines > MOST_LINES;
  }

  /** Finds a list in an address, or in a whole pasted message. */
  function open(text) {
    text = String(text || '');
    var found = /#(1[0-9A-Za-z]{8,})/.exec(text);
    var tries = [found ? found[1] : text], i, result, first, code;
    // Some mail and chat apps break a long link over several lines.
    if (/\s/.test(text.trim())) { tries.push(text.slice(text.lastIndexOf('#') + 1).replace(/\s+/g, '')); }
    for (i = 0; i < tries.length; i++) {
      result = codec.decode(tries[i]);
      if (result.list && tooBig(result.list)) { result = { error: 'damaged' }; }
      if (result.list) {
        code = tries[i];
        code = code.slice(code.lastIndexOf('#') + 1).trim();
        result.code = /^[0-9A-Za-z]*/.exec(code)[0];
        return result;
      }
      first = first || result;
    }
    return first;
  }
  function fragment() {
    var at = location.href.indexOf('#'), raw = at < 0 ? '' : location.href.slice(at + 1);
    try { return decodeURIComponent(raw); } catch (e) { return raw; }
  }

  // Two 32-bit mixes joined to 53 bits. One way: the link cannot be worked
  // back out of it, and nothing in it is text.
  function hash(text) {
    var a = 0x5072617 ^ 0xdeadbeef, b = 0x5072617 ^ 0x41c6ce57, i, c;
    for (i = 0; i < text.length; i++) {
      c = text.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }

  // ---- ticks ---------------------------------------------------------------

  var TICK = 'pray.t.';
  function pruneTicks() {
    if (!local) { return; }
    try {
      var keys = [], i, key, saved;
      for (i = 0; i < local.length; i++) { keys.push(local.key(i)); }
      for (i = 0; i < keys.length; i++) {
        key = keys[i];
        if (!key || key.indexOf(TICK) !== 0) { continue; }
        saved = read(local, key);
        if (!saved || !(saved.on > today() - KEEP_TICKS_DAYS)) { local.removeItem(key); }
      }
    } catch (e) { /* storage went away */ }
  }
  function loadTicks(code, count) {
    var saved = read(local, TICK + hash(code)), done = {};
    if (saved && Array.isArray(saved.rows)) {
      saved.rows.forEach(function (i) { if (i >= 0 && i < count) { done[i] = true; } });
    }
    return done;
  }
  function saveTicks(code, done) {
    if (!local) { return; }
    var rows = Object.keys(done).map(Number), key = TICK + hash(code);
    if (rows.length) { write(local, key, { on: today(), rows: rows }); }
    else { try { local.removeItem(key); } catch (e) { /* fine */ } }
  }

  // ---- copy, share, text ---------------------------------------------------

  /** Tries the old way first: it needs no permission, even inside a frame. */
  function copy(text, done) {
    var had = document.activeElement, ok = false;
    var box = h('textarea', { 'class': 'sr', readonly: '', 'aria-hidden': 'true', value: text });
    body.appendChild(box);
    try {
      box.focus();
      box.select();
      box.setSelectionRange(0, text.length);
      ok = document.execCommand('copy');
    } catch (e) { ok = false; }
    body.removeChild(box);
    focus(had);
    if (ok) { done(true); return; }
    try {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
    } catch (e) { done(false); }
  }

  function smsLink(text) {
    // iPhone and Mac read "sms:&body=", everything else "sms:?body=".
    return 'sms:' + (isIOS || /Macintosh/.test(ua) ? '&' : '?') + 'body=' + encodeURIComponent(text);
  }

  // ---- pieces used on more than one page -----------------------------------

  function trouble(kind, again) {
    var newer = kind === 'newer';
    show([
      heading(newer ? T.newerTitle : T.damagedTitle),
      p(newer ? T.newerLead : T.damagedLead, 'lead'),
      newer ? button(T.refresh, 'btn main', function () { location.reload(); }) : null,
      pasteLink(again),
      h('p', { 'class': 'next' }, [h('a', { 'class': 'link', href: to('new'), text: T.makeList })])
    ]);
  }

  /** The "Were you sent a list?" box. */
  function pasteLink() {
    var error = h('p', { 'class': 'bad', id: 'link-error', role: 'alert', hidden: true });
    var input = h('input', {
      type: 'text', id: 'link', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off',
      spellcheck: 'false', inputmode: 'url', on: {
        keydown: function (e) { if (e.key === 'Enter') { go(); } },
        input: function () {
          error.hidden = true;
          input.removeAttribute('aria-describedby');
          // A whole list pasted in needs no second tap.
          if (input.value.indexOf('#') >= 0 && open(input.value).list) { go(); }
        }
      }
    });
    function go() {
      var got = open(input.value);
      if (got.list) {
        if (page === 'read') {
          if (fragment() === got.code) { route(); } else { location.hash = got.code; }
        } else { location.href = to('', got.code); }
        return;
      }
      error.textContent = got.error === 'empty' ? T.pasteEmpty : got.error === 'newer' ? T.newerLead : T.pasteDamaged;
      error.hidden = false;
      input.setAttribute('aria-describedby', 'link-error');
      input.focus();
    }
    return h('section', {}, [
      h('h2', { text: T.haveLink }),
      h('div', { 'class': 'field' }, [h('label', { 'class': 'top', 'for': 'link', text: T.pasteLink }), input]),
      error,
      button(T.openList, 'btn', go)
    ]);
  }

  function nameAndRequest(item) {
    // Right-to-left rows leave room for the "Prayed" mark on every line.
    var rtl = /^[^A-Za-z\u00c0-\u058f]*[\u0590-\u08ff\ufb1d-\ufefc]/.test(item.name.trim() || item.text);
    var who = h('span', { 'class': 'who' + (rtl ? ' rtl' : '') });
    var hasName = !!item.name.trim();
    if (hasName) { who.appendChild(user('span', item.name, 'name')); }
    if (item.text.trim()) { who.appendChild(user('span', item.text, 'what' + (hasName ? '' : ' alone'))); }
    return who;
  }
  function groupName(list, tag, cls) {
    return list.group.trim() ? user(tag, list.group, cls) : h(tag, { text: T.noGroup, 'class': cls || null });
  }

  // ---- reading -------------------------------------------------------------

  function start() {
    show([
      heading(T.startTitle),
      p(T.startLead, 'lead'),
      h('ol', { 'class': 'steps' }, [T.step1, T.step2, T.step3].map(function (s) {
        return h('li', {}, [h('span', { text: s })]);
      })),
      h('a', { 'class': 'btn main wide', href: to('new'), text: T.makeList }),
      pasteLink()
    ]);
  }

  var ticks = {};       // by link, so nothing is lost when storage is blocked
  var withLink = false; // never remembered: off each time the page opens

  function reader(list, code) {
    var total = list.items.length, done = ticks[code] || (ticks[code] = loadTicks(code, total));
    var count = h('span', { 'class': 'count', 'aria-hidden': 'true' });
    var bar = h('div', { 'class': 'fill' });
    var finished = p('', 'quiet');
    var texts = [];

    function prayedMessage() { return T.prayedText + (withLink ? '\n' + PUBLIC_ORIGIN + '#' + code : ''); }
    function progress(speak) {
      var n = Object.keys(done).length;
      count.textContent = fill(T.progress, { n: n, total: total });
      bar.style.width = (total ? 100 * n / total : 0) + '%';
      finished.textContent = total && n === total ? T.allDone : '';
      finished.hidden = !finished.textContent;
      option.hidden = !n;
      if (speak) { say(n === total ? T.allDone : fill(T.progressLabel, { n: n, total: total })); }
    }

    var linkBox = h('input', { type: 'checkbox', checked: withLink, on: {
      change: function () {
        withLink = linkBox.checked;
        texts.forEach(function (a) { if (a.href) { a.href = smsLink(prayedMessage()); } });
      }
    } });
    var option = h('label', { 'class': 'check' }, [linkBox, h('span', {}, [
      h('span', { text: T.includeLink }), h('br'), h('span', { 'class': 'quiet', text: T.includeLinkNote })
    ])]);

    var rows = list.items.map(function (item, i) {
      var name = item.name.trim();
      // Short names only: a long one would fill the screen.
      var words = name && name.length <= 24 ? fill(T.textThemName, { name: '\u2068' + name.replace(/\s+/g, ' ') + '\u2069' }) : T.textThem;
      var text = canText
        ? outside(h('a', { 'class': 'link', href: smsLink(prayedMessage()), text: words }))
        : button(words, 'link', function () {
          copy(prayedMessage(), function (ok) {
            text.textContent = ok ? T.textCopied : prayedMessage();
            say(text.textContent);
          });
        });
      texts.push(text);
      var after = h('div', { 'class': 'after', hidden: !done[i] }, [text]);
      var box = h('input', { type: 'checkbox', checked: !!done[i], on: {
        change: function () {
          if (box.checked) { done[i] = true; } else { delete done[i]; }
          after.hidden = !box.checked;
          saveTicks(code, done);
          progress(true);
        }
      } });
      return h('li', {}, [
        h('label', { 'class': 'row' }, [
          box,
          h('span', { 'class': 'dot', 'aria-hidden': 'true' }),
          nameAndRequest(item),
          h('span', { 'class': 'mark', 'aria-hidden': 'true', text: T.prayed })
        ]),
        after
      ]);
    });

    var title = groupName(list, 'h1');
    title.setAttribute('tabindex', '-1');
    show([
      p(weekWords(list.day), 'week'),
      title,
      p(total ? T.hint : T.noPeople),
      p(T.public, 'quiet'),
      list.day + 21 <= today() ? p(T.old, 'note') : null,
      total ? h('div', { 'class': 'meter' }, [h('div', { 'class': 'track', 'aria-hidden': 'true' }, [bar]), count]) : null,
      total ? h('ul', { 'class': 'names', role: 'list' }, rows) : null,
      h('div', { 'class': 'next' }, [
        finished,
        option,
        h('a', { 'class': 'btn main wide', href: to('next', code), text: T.makeNext }),
        h('p', { 'class': 'quiet', style: null, text: T.makeNextNote })
      ]),
      isIOS ? appCard(code) : null
    ]);
    progress(false);
  }

  function appCard(code) {
    var store = APP_STORE.url + '?' + (APP_STORE.pt ? 'pt=' + APP_STORE.pt + '&' : '') + 'ct=' + APP_STORE.ct + '&mt=8';
    var failed = h('p', { 'class': 'quiet', role: 'status', hidden: true, text: T.appFailed });
    return h('section', { 'class': 'app' }, [
      h('div', { 'class': 'app-top' }, [
        h('img', { src: up + 'app-icon.png', alt: '', width: '52', height: '52' }),
        h('div', {}, [
          h('span', { 'class': 'name', text: T.appName }),
          h('p', { 'class': 'quiet', text: T.appNote })
        ])
      ]),
      outside(h('a', { 'class': 'btn wide', href: store, text: T.appGet })),
      outside(h('a', { 'class': 'link', href: 'prayerlist://group#' + code, text: T.appOpen, on: {
        click: function () {
          // Safari shows its own alert when the app is missing; explain it after.
          setTimeout(function () { if (!document.hidden) { failed.hidden = false; } }, 1500);
        }
      } })),
      failed
    ]);
  }

  // ---- writing -------------------------------------------------------------

  var EDIT = '-edit';   // after a link in our own address: "a draft, keep its date"
  var draft = null;     // {key, day, group, paste, rows: [{id, name, text}], dirty}
  var nextId = 1;

  function newRow(name, text) { return { id: nextId++, name: name || '', text: text || '' }; }
  function blank(row) { return !row.name.trim() && !row.text.trim(); }
  function nextWeek(day) {
    // A week on, or this week (same weekday) when that is already over.
    var now = today();
    return day + 7 + 6 >= now ? day + 7 : now - (((now - day) % 7) + 7) % 7;
  }

  function loadDraft() {
    var frag = fragment(), kept = frag.slice(-EDIT.length) === EDIT;
    var got = open(frag), code = got.code || '';
    if (got.error && got.error !== 'empty') { trouble(got.error); return; }
    var key = 'pray.d.' + page + '.' + hash(code), saved = kept ? null : read(session, key);
    if (saved && Array.isArray(saved.rows)) {
      draft = { day: saved.day, group: String(saved.group), paste: String(saved.paste), dirty: true, restored: true,
        rows: saved.rows.map(function (r) { return newRow(String(r[0]), String(r[1])); }) };
    } else {
      draft = { day: thisWeek(), group: '', paste: '', rows: [], dirty: kept, restored: false };
      if (got.list) {
        draft.day = page === 'next' && !kept ? nextWeek(got.list.day) : got.list.day;
        draft.group = got.list.group;
        draft.rows = got.list.items.map(function (r) { return newRow(r.name, r.text); });
      }
    }
    draft.key = key;
    draft.from = !!got.list;
    if (!draft.rows.length) { draft.rows.push(newRow()); }
    editor();
  }

  function finished() {
    return {
      day: draft.day === null ? thisWeek() : draft.day,
      group: draft.group.trim(),
      items: draft.rows.filter(function (r) { return !blank(r); }).map(function (r) {
        return { name: r.name.trim(), text: r.text.trim() };
      })
    };
  }

  var saveTimer = 0;
  function save() {
    draft.dirty = true;
    var kept = session && write(session, draft.key, {
      day: draft.day, group: draft.group, paste: draft.paste,
      rows: draft.rows.map(function (r) { return [r.name, r.text]; })
    });
    if (!kept) {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(keepInAddress, 500);
    }
  }
  function keepInAddress() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    try { history.replaceState(null, '', '#' + codec.encode(finished()) + EDIT); } catch (e) { /* too long or refused */ }
  }
  window.addEventListener('pagehide', function () { if (saveTimer) { keepInAddress(); } });
  window.addEventListener('beforeunload', function (e) {
    if (saveTimer) { keepInAddress(); }
    // Only when there is nowhere to keep the pasted text.
    if (draft && draft.dirty && draft.paste.trim() && !session) { e.preventDefault(); e.returnValue = ''; }
  });

  var undoBar = null, undoTouch = null;
  function closeBar() {
    if (undoBar) { body.removeChild(undoBar); undoBar = null; undoTouch = null; body.className = ''; }
  }
  /** soft: typing anywhere after this takes the offer away. */
  function offerUndo(text, back, soft) {
    closeBar();
    var b = button(T.undo, '', function () { closeBar(); back(); say(T.undone); });
    undoBar = h('div', { 'class': 'bar' }, [h('span', { text: text }), b]);
    undoTouch = soft ? closeBar : null;
    body.appendChild(undoBar);
    body.className = 'has-bar';
    say(text);
    return b;
  }

  function editor() {
    var list, longNote, error, pasteBox, pasteNote, addButton, weekInput, weekNote, lengthTimer = 0;

    function changed() {
      if (undoTouch) { undoTouch(); }
      error.hidden = true;
      save();
      clearTimeout(lengthTimer);
      lengthTimer = setTimeout(measure, 250);
    }
    function measure() {
      var made = finished(), size = 0;
      if (made.items.length) {
        try { size = (PUBLIC_ORIGIN + '#' + codec.encode(made)).length; } catch (e) { size = -1; }
      }
      longNote.textContent = size < 0 ? T.tooLong : T.long;
      longNote.hidden = !(size < 0 || size + T.message.length + 1 > LONG_MESSAGE);
    }

    function grow(area) {
      area.style.height = 'auto';
      area.style.height = Math.max(48, area.scrollHeight + 2) + 'px';
    }

    function drawRow(row) {
      var nameId = 'n' + row.id, textId = 't' + row.id;
      var name = h('input', { type: 'text', id: nameId, dir: 'auto', autocomplete: 'off', value: row.name, on: {
        input: function () { row.name = name.value; changed(); },
        keydown: function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); text.focus(); } }
      } });
      var text = h('textarea', { id: textId, dir: 'auto', rows: '1', value: row.text, on: {
        input: function () { row.text = text.value; grow(text); changed(); }
      } });
      var upButton = h('button', { type: 'button', 'class': 'link arrow', text: '↑', on: { click: function () { move(-1); } } });
      var downButton = h('button', { type: 'button', 'class': 'link arrow', text: '↓', on: { click: function () { move(1); } } });
      var removeButton = button(T.remove, 'link right', remove);
      var el = h('li', { 'class': 'person' }, [
        h('label', { 'for': nameId, text: T.name }), name,
        h('label', { 'for': textId, text: T.request }), text,
        h('div', { 'class': 'tools' }, [upButton, downButton, removeButton])
      ]);
      row.el = el;
      row.name$ = name;
      row.text$ = text;
      row.place = function (i, total) {
        var who = fill(T.person, { n: i + 1 });
        el.setAttribute('aria-label', who);
        name.setAttribute('aria-label', T.name + ', ' + who);
        text.setAttribute('aria-label', T.request + ', ' + who);
        upButton.setAttribute('aria-label', T.up + ', ' + who);
        downButton.setAttribute('aria-label', T.down + ', ' + who);
        removeButton.setAttribute('aria-label', T.remove + ', ' + who);
        upButton.disabled = i === 0;
        downButton.disabled = i === total - 1;
      };

      function move(by) {
        var at = draft.rows.indexOf(row), other = draft.rows[at + by];
        if (!other) { return; }
        draft.rows[at] = other;
        draft.rows[at + by] = row;
        // Move the neighbour, so the pressed button keeps its place and focus.
        if (by < 0) { list.insertBefore(other.el, el.nextSibling); } else { list.insertBefore(other.el, el); }
        number();
        changed();
        var pressed = by < 0 ? upButton : downButton;
        focus(pressed.disabled ? (by < 0 ? downButton : upButton) : pressed);
        if (el.scrollIntoView) { try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* old */ } }
        say(fill(T.moved, { n: at + by + 1, total: draft.rows.length }));
      }
      function remove() {
        var at = draft.rows.indexOf(row), lone = null;
        draft.rows.splice(at, 1);
        list.removeChild(el);
        if (!draft.rows.length) { lone = newRow(); draft.rows.push(lone); list.appendChild(drawRow(lone)); }
        number();
        changed();
        if (blank(row)) { focus((draft.rows[at] || draft.rows[at - 1]).name$); return; }
        focus(offerUndo(T.removed, function () {
          if (lone && blank(lone) && draft.rows.length === 1) { draft.rows = []; list.removeChild(lone.el); }
          at = Math.min(at, draft.rows.length);
          list.insertBefore(el, draft.rows[at] ? draft.rows[at].el : null);
          draft.rows.splice(at, 0, row);
          number();
          changed();
          focus(name);
        }));
      }
      return el;
    }

    function number() {
      draft.rows.forEach(function (r, i) { r.place(i, draft.rows.length); });
      addButton.disabled = draft.rows.length >= MAX_ROWS;
      full.hidden = draft.rows.length < MAX_ROWS;
    }
    function drawRows() {
      list.textContent = '';
      draft.rows.forEach(function (r) { list.appendChild(drawRow(r)); });
      number();
      draft.rows.forEach(function (r) { grow(r.text$); });
      measure();
    }

    function snapshot() {
      return { group: draft.group, day: draft.day, paste: draft.paste,
        rows: draft.rows.map(function (r) { return { id: r.id, name: r.name, text: r.text }; }) };
    }
    function putBack(old) {
      draft.group = old.group; draft.day = old.day; draft.paste = old.paste; draft.rows = old.rows;
      save();
      editor();
    }

    /** For comparing names only; what was typed is never changed. */
    function nameKey(name) {
      var key = name.trim().toLowerCase();
      return key.normalize ? key.normalize('NFC') : key;
    }

    /** Pasted lines to rows. Returns false when there was nothing to add. */
    function addPasted(check) {
      var made = window.PrayParse(draft.paste), pasted = draft.paste, left = [], there = {}, times = {};
      var updated = [], added = [], same = 0, words;
      if (!made.length) { return false; }
      draft.rows = draft.rows.filter(function (r) { return !blank(r); });
      draft.rows.forEach(function (r) { var k = nameKey(r.name); (there[k] = there[k] || []).push(r); });
      made.forEach(function (m) { var k = nameKey(m.name); times[k] = (times[k] || 0) + 1; });
      made.forEach(function (m) {
        var k = nameKey(m.name), row = k && times[k] === 1 && there[k] && there[k].length === 1 ? there[k][0] : null;
        if (row) {
          // One person, already here: a new request takes the old one's place.
          if (!m.text || m.text === row.text.trim()) { same++; return; }
          updated.push({ row: row, old: row.text, text: m.text });
          row.text = m.text;
        } else if (draft.rows.length < MAX_ROWS) {
          row = newRow(m.name, m.text);
          draft.rows.push(row);
          added.push({ row: row, name: m.name, text: m.text });
        } else { left.push(m.name && m.text ? m.name + ': ' + m.text : m.name || m.text); }
      });
      draft.paste = draft.left = pasteBox.value = left.join('\n');
      if (!draft.rows.length) { draft.rows.push(newRow()); }
      drawRows();
      save();
      pasteNote.textContent = left.length ? T.addedSome : '';
      pasteNote.hidden = !left.length;

      words = updated.length && added.length ? T.updatedAdded : updated.length ? T.updated : added.length ? T.added : '';
      words = [fill(words, { u: updated.length, a: added.length })];
      if (same) { words.push(fill(T.already, { n: same })); }
      words.push(left.length ? T.addedSome : check || T.checkBelow);
      offerUndo(words.join(' ').trim(), function () {
        // Puts everything back, except rows changed by hand since then.
        updated.forEach(function (u) { if (u.row.text === u.text) { u.row.text = u.old; } });
        draft.rows = draft.rows.filter(function (r) {
          return !added.some(function (a) { return a.row === r && r.name === a.name && r.text === a.text; });
        });
        if (!draft.rows.length) { draft.rows.push(newRow()); }
        if (draft.paste === left.join('\n')) { draft.paste = pasteBox.value = pasted; pasteNote.hidden = true; }
        drawRows();
        save();
        focus(pasteBox);
      });
      focus(peopleTitle);
      if (peopleTitle.scrollIntoView) { peopleTitle.scrollIntoView(); }
      return true;
    }

    function make() {
      // Pasted text is never left behind, unless we have already said it does not fit.
      if (draft.paste.trim() && draft.paste !== draft.left && addPasted(T.checkMake)) { return; }
      var made = finished(), code, problem = '', where = null;
      if (draft.day === null) {
        weekNote.textContent = T.weekBad;
        weekNote.className = 'bad';
        problem = T.weekBad; where = weekInput;
      } else if (!made.items.length) { problem = T.nothing; where = draft.rows[0].name$; }
      else if (made.items.length > MAX_ROWS) { problem = fill(T.tooMany, { n: made.items.length - MAX_ROWS }); }
      else {
        try { code = codec.encode(made); } catch (e) { problem = T.tooLong; }
      }
      if (problem) {
        error.textContent = problem;
        error.hidden = false;
        focus(where);
        return;
      }
      if (!session) { keepInAddress(); }
      draft.dirty = false;
      location.href = to('ready', code);
    }

    // The page itself
    closeBar();
    var title = heading(page === 'next' && draft.from ? T.nextTitle : draft.from ? T.editTitle : T.newTitle);
    var group = h('input', { type: 'text', id: 'group', dir: 'auto', autocomplete: 'off', value: draft.group, on: {
      input: function () { draft.group = group.value; changed(); }
    } });

    function iso(day) {
      if (day === null) { return ''; }
      var d = codec.dateFrom(day), two = function (n) { return (n < 10 ? '0' : '') + n; };
      return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
    }
    function weekShown() {
      weekNote.className = 'quiet';
      weekNote.textContent = draft.day === null ? '' : weekWords(draft.day);
    }
    weekNote = p('', 'quiet');
    weekNote.id = 'week-note';
    function weekChanged() {
      var m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*$/.exec(weekInput.value), day = null;
      if (m) {
        day = codec.dayFrom(new Date(+m[1], m[2] - 1, +m[3], 12));
        if (!(day >= 0 && day <= 65535)) { day = null; }
      }
      if (day === draft.day) { return; }
      draft.day = day;
      weekShown();
      changed();
    }
    weekInput = h('input', { type: 'date', id: 'week', min: '2020-01-01', 'aria-describedby': 'week-note', on: {
      input: weekChanged, change: weekChanged
    } });
    weekInput.value = iso(draft.day);
    weekShown();

    pasteBox = h('textarea', { id: 'paste', dir: 'auto', rows: page === 'next' ? '3' : '6', value: draft.paste, 'aria-describedby': 'paste-hint', on: {
      input: function () { draft.paste = pasteBox.value; changed(); }
    } });
    pasteNote = p('', 'bad');
    pasteNote.hidden = true;

    list = h('ul', { 'class': 'people', role: 'list' });
    addButton = button(T.add, 'btn wide', function () {
      var row = newRow();
      draft.rows.push(row);
      list.appendChild(drawRow(row));
      number();
      changed();
      row.name$.focus();
    });
    var full = p(T.full, 'quiet');
    var peopleTitle = h('h2', { text: T.people, tabindex: '-1' });
    longNote = p('', 'note');
    error = h('p', { 'class': 'bad', role: 'alert', hidden: true });

    var clear = button(T.clearRequests, 'btn', function () {
      var old = draft.rows.filter(function (r) { return r.text; }).map(function (r) { return { row: r, text: r.text }; });
      if (!old.length) { return; }
      old.forEach(function (o) { o.row.text = ''; o.row.text$.value = ''; grow(o.row.text$); });
      changed();
      offerUndo(T.cleared, function () {
        // Anything written since then stays.
        old.forEach(function (o) {
          if (!o.row.text) { o.row.text = o.text; o.row.text$.value = o.text; grow(o.row.text$); }
        });
        changed();
      });
    });

    var over = draft.restored ? h('div', { 'class': 'note' }, [
      p(T.restored),
      button(T.startOver, 'link', function () {
        var before = snapshot();
        draft.group = ''; draft.paste = ''; draft.day = thisWeek(); draft.rows = [newRow()];
        draft.restored = false; draft.from = false;
        save();
        editor();
        focus(offerUndo(T.startedOver, function () { draft.restored = true; putBack(before); }, true));
      })
    ]) : null;

    show([
      title,
      page === 'next' && draft.from ? p(T.nextLead, 'lead') : null,
      over,
      h('div', { 'class': 'note' }, [h('strong', { text: T.careTitle }), p(T.care)]),
      h('div', { 'class': 'field' }, [
        h('label', { 'class': 'top', 'for': 'group' }, [
          h('span', { text: T.group + ' ' }), h('span', { 'class': 'quiet', text: '(' + T.optional + ')' })
        ]), group
      ]),
      h('div', { 'class': 'field' }, [h('label', { 'class': 'top', 'for': 'week', text: T.week }), weekInput, weekNote]),
      h('div', { 'class': 'field' }, [
        h('label', { 'class': 'top', 'for': 'paste', text: T.paste }),
        h('p', { 'class': 'quiet', id: 'paste-hint', text: T.pasteHint }),
        pasteBox, pasteNote
      ]),
      button(T.pasteButton, 'btn', function () { if (!addPasted()) { focus(pasteBox); } }),
      peopleTitle,
      page === 'next' ? clear : null,
      list,
      h('div', { 'class': 'next stack' }, [
        addButton, full,
        longNote,
        error,
        button(T.make, 'btn main wide', make)
      ])
    ]);
    drawRows();
  }

  // ---- ready ---------------------------------------------------------------

  function ready(list, code) {
    var link = PUBLIC_ORIGIN + '#' + code, message = T.message + '\n' + link;
    var field = h('textarea', { id: 'message', rows: '5', readonly: '', value: message, on: {
      // On click, not focus: Safari drops a selection made before mouse up.
      click: function () { field.select(); field.setSelectionRange(0, field.value.length); }
    } });
    var status = h('p', { role: 'status' });
    function tell(text, bad) { status.textContent = text; status.className = bad ? 'bad' : 'quiet'; }
    function copyThis(text) {
      return function () {
        copy(text, function (ok) {
          tell(ok ? T.copied : T.copyFailed, !ok);
          if (!ok) {
            field.value = text;
            field.focus();
            field.select();
            try { field.setSelectionRange(0, text.length); } catch (e) { /* selected already */ }
          }
        });
      };
    }
    var share = navigator.share ? button(T.share, 'btn main wide', function () {
      function failed(e) { if (!e || e.name !== 'AbortError') { tell(T.shareFailed, true); } }
      try { navigator.share({ text: T.message, url: link }).then(null, failed); } catch (e) { failed(e); }
    }) : null;

    show([
      heading(T.readyTitle),
      p(T.readyCare, 'note'),
      message.length > LONG_MESSAGE ? p(T.long, 'quiet') : null,
      h('div', { 'class': 'field' }, [h('label', { 'class': 'top', 'for': 'message', text: T.messageLabel }), field]),
      status,
      h('div', { 'class': 'stack' }, [
        share,
        button(T.copyMessage, share ? 'btn wide' : 'btn main wide', copyThis(message)),
        canText ? outside(h('a', { 'class': 'btn wide', href: smsLink(message), text: T.textIt })) : null,
        button(T.copyLink, 'btn wide', copyThis(link))
      ]),
      h('h2', { text: T.preview }),
      h('div', { 'class': 'sheet' }, [
        p(weekWords(list.day), 'week'),
        groupName(list, 'p', 'group serif'),
        h('ul', { 'class': 'names', role: 'list' }, list.items.map(function (item) {
          return h('li', {}, [h('div', { 'class': 'row' }, [h('span', { 'class': 'dot', 'aria-hidden': 'true' }), nameAndRequest(item)])]);
        }))
      ]),
      h('div', { 'class': 'stack' }, [
        h('a', { 'class': 'btn wide', href: to('new', code), text: T.change }),
        h('a', { 'class': 'link', href: to('', code), text: T.openPreview })
      ])
    ]);
  }

  // ---- privacy -------------------------------------------------------------

  function privacy() {
    var parts = [
      heading(T.privacyTitle),
      p(fill(T.privacyDate, { date: dateWords(PRIVACY_DATE, true) }), 'quiet'),
      p(T.privacyLead, 'lead')
    ];
    T.privacyParts.forEach(function (part) {
      parts.push(h('h2', { text: part[0] }));
      part.slice(1).forEach(function (text) { parts.push(p(text)); });
    });
    parts.push(
      outside(h('a', { 'class': 'link', href: APP_PRIVACY, text: T.privacyApp })),
      h('h2', { text: T.privacyWho }),
      p(T.privacyContact),
      outside(h('a', { 'class': 'link', href: 'mailto:' + CONTACT, text: CONTACT })),
      h('p', { 'class': 'next' }, [history.length > 1
        ? button(T.back, 'btn', function () { history.back(); })
        : h('a', { 'class': 'btn', href: to(''), text: T.makeList })])
    );
    show(parts);
  }

  // ---- which page ----------------------------------------------------------

  var code = null, list = null;   // what is on show, for a change of language

  function route() {
    closeBar();
    draft = null;
    if (page === 'privacy') { privacy(); return; }
    if (page === 'new' || page === 'next') { loadDraft(); return; }
    var got = open(fragment());
    code = got.code;
    list = got.list;
    draw(got);
  }
  function draw(got) {
    if (list) { (page === 'ready' ? ready : reader)(list, code); }
    else if (got.error === 'empty') { start(); }
    else { trouble(got.error); }
  }

  function footer() {
    foot.textContent = '';
    foot.appendChild(p(T.footer));
    foot.appendChild(h('div', { role: 'group', 'aria-label': T.language }, Object.keys(LANGS).map(function (two) {
      return h('button', { type: 'button', 'class': 'link', lang: two, 'data-lang': two,
        'aria-pressed': String(lang.slice(0, 2) === two), text: LANGS[two], on: {
          click: function () {
            chosen = two;
            if (local) { try { local.setItem('pray.lang', two); } catch (e) { /* this visit only */ } }
            speak();
            focus(foot.querySelector('[data-lang="' + two + '"]'));
          }
        } });
    })));
    if (page !== 'privacy') { foot.appendChild(h('a', { 'class': 'link', href: to('privacy'), text: T.privacy })); }
  }
  /** Redraws in the current language. Everything typed lives in `draft`. */
  function speak() {
    pickLanguage();
    footer();
    if (page === 'privacy') { privacy(); }
    else if (draft) { editor(); } else { draw(open(fragment())); }
  }

  pickLanguage();
  footer();
  pruneTicks();
  route();
  window.addEventListener('hashchange', function () {
    route();
    window.scrollTo(0, 0);
    focus(main.querySelector('h1'));
  });
  window.addEventListener('languagechange', speak);
})();
