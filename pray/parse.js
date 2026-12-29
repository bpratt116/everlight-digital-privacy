/*
 * Turns pasted lines into rows. Pure text in, rows out; no page, no storage.
 *
 * Rule above all others: nothing typed is lost. When a line could be read two
 * ways, it stays whole in the request, where the person can see and fix it.
 * Only list markers (bullets, "1.") and the "[date] " that WhatsApp puts in
 * front of copied messages are taken off.
 */
(function (root) {
  'use strict';

  var MARK = /^(?:[-*+\u2022\u2023\u25E6\u25AA\u25CF\u25CB\u00B7\u2043\u2013\u2014]\s+|[\u2022\u25CF\u25AA]|\(?\d{1,2}[.)]\s+|\[[ xX]?\]\s+|[\u2610\u2611\u2713\u2714]\s*)+/;
  var STAMP = /^[\u200e\u200f]?\[[^\]]*\d{1,2}[:.]\d{2}[^\]]*\]\s+(?=\S)/;
  var SMALL = /^(?:and|&|y|e|et|de|da|do|dos|das|del|la|van|von)$/i;
  var NOT_NAME = /^(?:pray|prayers?|please|praise|thank|thanks|continue|for|that|also|update|note|re|or(?:a|e|en|ar|em|ação|ación)|por|para|que|gracias|obrigad[oa]|graças|também|tambien|también)$/i;

  function words(s) { return s.split(/\s+/); }

  // Capitalised, or from an alphabet without capitals.
  function capital(word) {
    var c = word.replace(/^["'(\u201c\u2018\u00bf\u00a1~]+/, '').charAt(0);
    return !!c && !/\d/.test(c) && c === c.toUpperCase();
  }
  function cased(s) { return s.toLowerCase() !== s.toUpperCase(); }

  /** Could this be the name in "name: request"? */
  function nameBefore(s, strict) {
    var w = words(s);
    if (!s || s.length > 40 || w.length > 5 || /[!?;,:\d/@]/.test(s.replace(/,(?= )/g, w.length > 4 ? ',' : ''))) { return false; }
    if (/\.$/.test(s) && !/\b(?:[A-Z]|Mr|Mrs|Ms|Dr|Jr|Sr|Sra|Dra)\.$/.test(s)) { return false; }
    if (NOT_NAME.test(w[0])) { return false; }
    if (w.length === 1) { return true; }
    // "big test - thursday" is a request; "Sarah's mom - ..." is a name.
    if (/^(?:my|our|mi|meu|minha)$/i.test(w[0]) && w.length <= 3) { return true; }
    return capital(w[0]) && (!strict || w.every(function (x, i) {
      return capital(x) || SMALL.test(x) || (i > 0 && /['\u2019]s?$/.test(w[i - 1]));
    }));
  }

  /** A line that is only a name, with the request on the lines below. */
  function bareName(s) {
    var w = words(s);
    if (!s || s.length > 30 || w.length > 4 || /[.!?;,:\d/@]/.test(s.replace(/\b(?:[A-Z]|Mr|Mrs|Ms|Dr|Jr|Sr|Sra|Dra)\./g, ''))) { return false; }
    if (NOT_NAME.test(w[0])) { return false; }
    if (!cased(s)) { return w.length === 1 && s.length <= 8; }
    return w.every(function (x, i) { return capital(x) || (i > 0 && SMALL.test(x)); });
  }

  /** {name, text} if the line has both parts, or a name and a colon. */
  function split(s) {
    var re = /[:\uFF1A](?=\s|$)|\uFF1A|\s+[-\u2013\u2014]+\s+|\s*\u2014\s*/g, m, left, dash;
    while ((m = re.exec(s))) {
      left = s.slice(0, m.index).trim();
      dash = !/[:\uFF1A]/.test(m[0]);
      if (nameBefore(left, dash)) { return { name: left, text: s.slice(m.index + m[0].length).trim() }; }
      if (!dash) { return null; }
      if (left.length > 40) { return null; }
    }
    return null;
  }

  function parse(input) {
    var lines = [], gap = true;
    String(input || '').split(/\r\n|\r|\n|\u2028|\u2029/).forEach(function (raw) {
      var s = raw.trim(), body, both;
      if (!s) { gap = true; return; }
      body = s.replace(STAMP, '');
      var stamped = body !== s;
      s = body;
      body = s.replace(MARK, '').trim();
      if (!body) { return; }           // a bullet with nothing after it
      both = split(body);
      lines.push({
        raw: s, body: body, marked: body !== s || stamped, gap: gap, both: both,
        bare: !both && bareName(body)
      });
      gap = false;
    });

    var onlyNames = lines.every(function (l) { return l.bare; });
    // Every line is "name: request" or a name alone: one person per line.
    var onePerLine = lines.every(function (l) { return l.bare || l.both; });
    var rows = [], row = null, i, l, next;

    function start(name, text, line, open) {
      // open: a name still waiting for its request
      row = { name: name, text: text, marked: line.marked, open: open, bullets: false };
      rows.push(row);
    }
    function add(text) {
      row.text = row.text ? row.text + '\n' + text : text;
      row.open = false;
    }

    for (i = 0; i < lines.length; i++) {
      l = lines[i];
      next = lines[i + 1];
      if (l.both) {
        start(l.both.name, l.both.text, l, !l.both.text);
      } else if (onlyNames) {
        start(l.body, '', l, false);
      } else if (row && row.open && l.marked && !row.marked) {
        // A name, then its requests as bullets.
        row.bullets = true;
        add(l.raw);
      } else if (row && row.bullets && l.marked && !l.gap) {
        add(l.raw);
      } else if (row && row.open && !l.marked && !(l.bare && next && !next.bare && !next.both && !next.marked && !next.gap)) {
        add(l.body);
      } else if (l.bare && (l.marked || l.gap || onePerLine || (next && !next.gap && !next.both && !next.bare))) {
        start(l.body, '', l, true);
      } else if (row && row.name && !l.marked && !l.gap) {
        add(l.body);                   // the request runs on
      } else {
        start('', l.body, l, false);
      }
    }
    return rows.map(function (r) { return { name: r.name, text: r.text }; });
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = parse; }
  root.PrayParse = parse;
})(typeof self !== 'undefined' ? self : this);
