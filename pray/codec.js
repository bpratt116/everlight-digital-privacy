/*
 * Group prayer link, format 1.
 *
 * A list is packed into the part of a web address after "#". Browsers never
 * send that part to a server, so the list only exists in the link itself.
 *
 *   #1<letters and digits>
 *
 * FROZEN: links already sent must open for ever. Any change to DICT, to a
 * constant or to the arithmetic below breaks every old link. Add format 2
 * beside this one instead. PrayerList/Handoff/GroupLinkCodec.swift must match
 * this file bit for bit; web/tests/vectors.json holds both to it.
 *
 * Bytes before packing:
 *   day     two bytes, big end first: days since 2020-01-01
 *   group   UTF-8, then 0xFF
 *   each    name UTF-8, 0xFF, request UTF-8, 0xFF
 *   end     0xFE
 * 0xFE and 0xFF never occur in UTF-8, so no text needs escaping.
 *
 * The bytes are predicted bit by bit from what came before (a small
 * context-mixing model warmed up on DICT) and arithmetic-coded, with a 24-bit
 * check in front, then written in base 62: letters and digits only, because
 * chat apps cut links at punctuation.
 *
 * Plain ES2015 on purpose: this has to run on old phones.
 */
(function (root) {
  'use strict';

  var ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  var MAX_BYTES = 65536;
  var EPOCH = Date.UTC(2020, 0, 1);

  // Made-up sample requests. Common wording here makes real links shorter.
  var DICT =
    'Tuesday Night Group\xffSunday School\xffYouth Group\xffStudent Ministry\xffWomen\'s Bible Study\xffMen\'s Group\xff' +
    'Community Group\xffLife Group\xff9th grade guys\xff10th grade girls\xffmiddle school boys\xffhigh school\xffSmall Group\xff' +
    'Sarah\xffHer grandma is in the hospital. Pray for healing and peace for the family.\xff' +
    'Josh\xffBig test on Thursday, pray for focus and rest.\xff' +
    'Emma\xffStarting a new job on Monday. Pray for wisdom and patience.\xff' +
    'Mike\xffKnee surgery on Friday at 8am, that the doctors would have wisdom and for a quick recovery.\xff' +
    'Grace\xffWisdom about college decisions and scholarships.\xff' +
    'Daniel\xffHis dad lost his job. Pray that God would provide.\xff' +
    'Hannah\xffTraveling this weekend, safe travels.\xff' +
    'Ben\xffStruggling with anxiety and sleep. Pray for peace.\xff' +
    'Olivia\xffA friend at school who doesn\'t know Jesus. Pray for boldness to share the gospel and invite her to church.\xff' +
    'Caleb\xffPraise! His mom\'s scan came back clear. Thank God!\xff' +
    'Abby\xffHer parents\' marriage.\xffNoah\xffFinals week, that he would finish the semester strong.\xff' +
    'Lily\xffHer little brother is sick with the flu.\xffJacob\xffFor strength to fight sin and to be faithful in reading the Bible.\xff' +
    'Anna\xffPregnant and due in March. Pray for a healthy baby and a safe delivery.\xff' +
    'Luke\xffTryouts for the basketball team this week.\xffElla\xffThat she would trust the Lord with her future.\xff' +
    'Matt\xffHis uncle has cancer and starts chemo next week. Pray for comfort for his family.\xff' +
    'Rachel\xffGrieving the loss of her grandfather. The funeral is on Saturday.\xff' +
    'David\xffPray for our pastor and our church leaders.\xffKatie\xffHealing for her back pain, doctor appointment on Wednesday.\xff' +
    'James\xffPatience with the kids and time with my wife.\xffMegan\xffFriendships at her new school.\xff' +
    'Tyler\xffHis relationship with his brother, that they would forgive each other.\xff' +
    'Chris\xffWaiting to hear back about an interview.\xffAshley\xffUpcoming mission trip, for unity and for the team to love one another well.\xff' +
    'Everyone\xffThat we would love God\'s Word and grow in prayer together.\xff' +
    'Unspoken\xffUnspoken request.\xffOur group\xffRetreat next weekend: that students would come to know Christ.\xff' +
    'Maria\xffOren por su salud y por su familia. Gracias a Dios.\xffJuan\xffPor trabajo y por la salud de su mam\u00e1.\xff' +
    'Mom\xffDad\xffmy sister\xffAiden\xffAlex\xffAndrew\xffBella\xffBrooke\xffCarter\xffChloe\xffDylan\xffEli\xffElijah\xffElizabeth\xffEthan\xff' +
    'Evan\xffGabe\xffIsaac\xffIsabella\xffJack\xffJackson\xffJenna\xffJohn\xffJonathan\xffJoseph\xffKayla\xffKevin\xffLauren\xffLeah\xffLevi\xffLogan\xff' +
    'Lucas\xffMadison\xffMary\xffMason\xffMia\xffMicah\xffNatalie\xffNathan\xffNick\xffOwen\xffPaul\xffRebecca\xffRyan\xffSam\xffSamuel\xffSophia\xffStephen\xffTim\xffWill\xffZach\xff' +
    'Please pray for my friend who is going through a hard time right now. ' +
    'Continue to pray for healing, strength, encouragement, guidance, protection and provision. ' +
    'Thankful for answered prayer. She got into the program! He is doing better this week. ';

  // ---- small helpers -------------------------------------------------------

  function utf8(text) {
    var out = [], i, c, d;
    for (i = 0; i < text.length; i++) {
      c = text.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) {
        d = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
        if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
        else { c = 0xfffd; }
      } else if (c >= 0xdc00 && c <= 0xdfff) { c = 0xfffd; }
      if (c < 0x80) { out.push(c); }
      else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 63)); }
      else if (c < 0x10000) { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
      else { out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    }
    return out;
  }

  // Strict: returns null for anything that is not well-formed UTF-8.
  function fromUtf8(bytes) {
    var parts = [], i = 0, b, n, c, min;
    while (i < bytes.length) {
      b = bytes[i++];
      if (b < 0x80) { parts.push(String.fromCharCode(b)); continue; }
      if (b >= 0xc2 && b <= 0xdf) { n = 1; c = b & 31; min = 0x80; }
      else if (b >= 0xe0 && b <= 0xef) { n = 2; c = b & 15; min = 0x800; }
      else if (b >= 0xf0 && b <= 0xf4) { n = 3; c = b & 7; min = 0x10000; }
      else { return null; }
      while (n--) {
        if (i >= bytes.length || (bytes[i] & 0xc0) !== 0x80) { return null; }
        c = (c << 6) | (bytes[i++] & 63);
      }
      if (c < min || c > 0x10ffff || (c >= 0xd800 && c <= 0xdfff)) { return null; }
      if (c >= 0x10000) {
        c -= 0x10000;
        parts.push(String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 1023)));
      } else { parts.push(String.fromCharCode(c)); }
    }
    return parts.join('');
  }

  function crc24(bytes) {
    var crc = 0xffffffff, i, k;
    for (i = 0; i < bytes.length; i++) {
      crc ^= bytes[i];
      for (k = 0; k < 8; k++) { crc = (crc & 1) ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1; }
    }
    return (~crc >>> 0) & 0xffffff;
  }

  // ---- the model -----------------------------------------------------------

  var N = 7;            // contexts: orders 0-4, 6, and the current word
  var BITS = 16;        // slots per context, as a power of two
  var MASK = (1 << BITS) - 1;
  var LIMIT = 30;       // slowest learning rate for a slot

  var SQUASH = [1, 2, 3, 6, 10, 16, 27, 45, 73, 120, 194, 310, 488, 747, 1101, 1546, 2047,
    2549, 2994, 3348, 3607, 3785, 3901, 3975, 4022, 4050, 4068, 4079, 4085, 4089, 4092, 4093, 4094];

  function squash(d) {
    if (d > 2047) { return 4095; }
    if (d < -2047) { return 1; }
    var w = d & 127, i = (d >> 7) + 16;
    return (SQUASH[i] * (128 - w) + SQUASH[i + 1] * w + 64) >> 7;
  }

  var STRETCH = (function () {
    var t = new Int16Array(4096), pi = 0, x, v, i;
    for (x = -2047; x <= 2047; x++) {
      v = squash(x);
      for (i = pi; i <= v; i++) { t[i] = x; }
      pi = v + 1;
    }
    for (i = pi; i < 4096; i++) { t[i] = 2047; }
    return t;
  })();

  function Model() {
    this.prob = new Uint16Array(N << BITS).fill(32768);
    this.seen = new Uint8Array(N << BITS);
    this.weights = new Int32Array(N * 256).fill(20000);
    this.input = new Int32Array(N);
    this.slot = new Int32Array(N);
    this.hash = new Int32Array(N);
    this.c0 = 1;       // bits of the current byte so far, with a leading 1
    this.recent = [0, 0, 0, 0, 0, 0];
    this.word = 0;
    this.p = 2048;
    this.setHashes();
    this.predict();
  }

  Model.prototype.setHashes = function () {
    var r = this.recent, h = this.hash, x = 0, i;
    h[0] = 0;
    for (i = 0; i < 6; i++) {
      x = Math.imul(x + r[i] + 1, 0x2f0b4c47);
      x = x ^ (x >>> 15);
      if (i < 4) { h[i + 1] = x; }
    }
    h[5] = x;
    h[6] = Math.imul(this.word + 0x3d4d51cb, 0x1b873593);
  };

  Model.prototype.predict = function () {
    var dot = 0, base = (this.c0 & 255) * N, i, x;
    for (i = 0; i < N; i++) {
      x = Math.imul(this.hash[i] + Math.imul(this.c0, 0x9e3779b1 | 0), 0x2545f491);
      x = ((x ^ (x >>> 16)) & MASK) + (i << BITS);
      this.slot[i] = x;
      this.input[i] = STRETCH[this.prob[x] >> 4];
      dot += this.input[i] * this.weights[base + i];
    }
    // dot stays below 2^53; floor division matches Swift's arithmetic shift.
    var p = squash(Math.floor(dot / 65536));
    this.p = p < 1 ? 1 : (p > 4094 ? 4094 : p);
  };

  Model.prototype.update = function (bit) {
    var err = ((bit << 12) - this.p) * 10, base = (this.c0 & 255) * N, i, s, n, target;
    for (i = 0; i < N; i++) {
      this.weights[base + i] += (this.input[i] * err + 512) >> 10;
      s = this.slot[i];
      n = this.seen[s];
      target = bit ? 65535 : 0;
      // Trunc toward zero, as Swift's "/" does.
      this.prob[s] += (((target - this.prob[s]) * 2) / (2 * n + 3)) | 0;
      if (n < LIMIT) { this.seen[s] = n + 1; }
    }
    this.c0 = (this.c0 << 1) | bit;
    if (this.c0 >= 256) {
      var c = this.c0 & 255;
      this.recent.pop();
      this.recent.unshift(c);
      var lower = c >= 65 && c <= 90 ? c + 32 : c;
      this.word = (lower >= 97 && lower <= 122) || c >= 128 && c < 254
        ? Math.imul(this.word + lower + 1, 0x2f0b4c47) : 0;
      this.c0 = 1;
      this.setHashes();
    }
    this.predict();
  };

  var warm = null;
  function freshModel() {
    var m, i, k, b, bytes;
    if (!warm) {
      warm = new Model();
      // DICT uses \xff as the separator byte; everything else is UTF-8.
      bytes = [];
      DICT.split('\xff').forEach(function (piece, index, all) {
        bytes = bytes.concat(utf8(piece));
        if (index < all.length - 1) { bytes.push(255); }
      });
      for (i = 0; i < bytes.length; i++) {
        b = bytes[i];
        for (k = 7; k >= 0; k--) { warm.update((b >> k) & 1); }
      }
      // The next bytes are the day, not text: start from a clean context.
      warm.recent = [255, 0, 0, 0, 0, 0];
      warm.word = 0;
      warm.setHashes();
      warm.predict();
    }
    m = Object.create(Model.prototype);
    m.prob = warm.prob.slice(); m.seen = warm.seen.slice(); m.weights = warm.weights.slice();
    m.input = warm.input.slice(); m.slot = warm.slot.slice(); m.hash = warm.hash.slice();
    m.recent = warm.recent.slice(); m.c0 = 1; m.word = 0; m.p = warm.p;
    return m;
  }

  // ---- arithmetic coder ----------------------------------------------------

  function middle(lo, hi, p) {
    var range = hi - lo;
    return lo + Math.floor(range / 4096) * p + Math.floor(((range % 4096) * p) / 4096);
  }

  function pack(bytes) {
    var m = freshModel(), lo = 0, hi = 0xffffffff, out = [], i, k, bit, mid;
    for (i = 0; i < bytes.length; i++) {
      for (k = 7; k >= 0; k--) {
        bit = (bytes[i] >> k) & 1;
        mid = middle(lo, hi, m.p);
        if (bit) { hi = mid; } else { lo = mid + 1; }
        m.update(bit);
        while (((lo ^ hi) >>> 24) === 0) {
          out.push(hi >>> 24);
          lo = (lo << 8) >>> 0;
          hi = ((hi << 8) | 255) >>> 0;
        }
      }
    }
    // Shortest ending: the reader supplies zero bytes after the last one.
    if (lo > 0) {
      for (k = 24; k >= 0; k -= 8) {
        var unit = Math.pow(2, k), v = Math.ceil(lo / unit) * unit;
        if (v <= hi) {
          for (i = 24; i >= k; i -= 8) { out.push(Math.floor(v / Math.pow(2, i)) % 256); }
          break;
        }
      }
    }
    while (out.length && out[out.length - 1] === 0) { out.pop(); }
    return out;
  }

  // Returns the bytes up to and including 0xFE, or null.
  function unpack(data) {
    var m = freshModel(), lo = 0, hi = 0xffffffff, x = 0, at = 0, out = [], i, bit, mid, c;
    for (i = 0; i < 4; i++) { x = x * 256 + (at < data.length ? data[at] : 0); at++; }
    while (out.length < MAX_BYTES) {
      c = 0;
      for (i = 0; i < 8; i++) {
        mid = middle(lo, hi, m.p);
        bit = x <= mid ? 1 : 0;
        if (bit) { hi = mid; } else { lo = mid + 1; }
        m.update(bit);
        c = (c << 1) | bit;
        while (((lo ^ hi) >>> 24) === 0) {
          lo = (lo << 8) >>> 0;
          hi = ((hi << 8) | 255) >>> 0;
          x = ((x << 8) | (at < data.length ? data[at] : 0)) >>> 0;
          at++;
          if (at > data.length + 8) { return null; }
        }
      }
      out.push(c);
      // Bytes 0 and 1 are the day and may hold any value.
      if (c === 254 && out.length > 2) { return out; }
    }
    return null;
  }

  // ---- base 62, 32 bytes at a time -----------------------------------------

  function charsFor(n) { return Math.ceil(n * 8 / 5.954196310386875); }

  function toText(bytes) {
    var out = '', i, j, chunk, digits, rem, v, n;
    for (i = 0; i < bytes.length; i += 32) {
      chunk = bytes.slice(i, i + 32);
      digits = '';
      for (n = charsFor(chunk.length); n > 0; n--) {
        rem = 0;
        for (j = 0; j < chunk.length; j++) {
          v = rem * 256 + chunk[j];
          chunk[j] = Math.floor(v / 62);
          rem = v % 62;
        }
        digits = ALPHABET.charAt(rem) + digits;
      }
      out += digits;
    }
    return out;
  }

  function fromText(text) {
    var out = [], i, j, k, part, n, chunk, carry;
    for (i = 0; i < text.length; i += 43) {
      part = text.slice(i, i + 43);
      n = 0;
      while (n <= 32 && charsFor(n) !== part.length) { n++; }
      if (n > 32) { return null; }
      chunk = [];
      for (j = 0; j < n; j++) { chunk.push(0); }
      for (j = 0; j < part.length; j++) {
        carry = ALPHABET.indexOf(part.charAt(j));
        if (carry < 0) { return null; }
        for (k = n - 1; k >= 0; k--) {
          carry += chunk[k] * 62;
          chunk[k] = carry & 255;
          carry >>= 8;
        }
        if (carry) { return null; }
      }
      out = out.concat(chunk);
    }
    return out;
  }

  // ---- public --------------------------------------------------------------

  /** list = {day: whole days since 2020-01-01, group: '', items: [{name, text}]} */
  function encode(list) {
    var day = Math.max(0, Math.min(65535, list.day | 0));
    var bytes = [day >> 8, day & 255].concat(utf8(list.group || ''), 255);
    list.items.forEach(function (item) {
      bytes = bytes.concat(utf8(item.name || ''), 255, utf8(item.text || ''), 255);
    });
    bytes.push(254);
    if (bytes.length > MAX_BYTES) { throw new Error('too-long'); }
    var crc = crc24(bytes);
    return '1' + toText([crc >> 16, (crc >> 8) & 255, crc & 255].concat(pack(bytes)));
  }

  /**
   * Takes what follows "#", or a whole pasted link. Never throws.
   * Returns {list} or {error: 'empty' | 'newer' | 'damaged'}.
   */
  function decode(raw) {
    var text = String(raw == null ? '' : raw), at = text.lastIndexOf('#');
    if (at >= 0) { text = text.slice(at + 1); }
    // Chat apps sometimes leave a bracket or full stop on the end.
    text = (/^[0-9A-Za-z]*/.exec(text.trim()) || [''])[0];
    if (!text) { return { error: 'empty' }; }
    if (text.length > 100000) { return { error: 'damaged' }; }
    if (text.charAt(0) !== '1') {
      return { error: /[2-9]/.test(text.charAt(0)) ? 'newer' : 'damaged' };
    }
    var data = fromText(text.slice(1));
    if (!data || data.length < 4) { return { error: 'damaged' }; }
    var bytes = unpack(data.slice(3));
    if (!bytes || crc24(bytes) !== ((data[0] << 16) | (data[1] << 8) | data[2])) { return { error: 'damaged' }; }
    var fields = [], start = 2, i, s;
    for (i = 2; i < bytes.length; i++) {
      if (bytes[i] === 255) {
        s = fromUtf8(bytes.slice(start, i));
        if (s === null) { return { error: 'damaged' }; }
        fields.push(s);
        start = i + 1;
      }
    }
    if (start !== bytes.length - 1 || fields.length % 2 !== 1) { return { error: 'damaged' }; }
    var items = [];
    for (i = 1; i < fields.length; i += 2) { items.push({ name: fields[i], text: fields[i + 1] }); }
    return { list: { day: (bytes[0] << 8) | bytes[1], group: fields[0], items: items } };
  }

  /** Whole days since 2020-01-01 for a local calendar date. */
  function dayFrom(date) {
    return Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - EPOCH) / 86400000);
  }
  /** The same calendar date, as a local Date at midday. */
  function dateFrom(day) {
    var d = new Date(EPOCH + day * 86400000);
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12);
  }

  var api = { encode: encode, decode: decode, dayFrom: dayFrom, dateFrom: dateFrom, DICT: DICT };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  root.PrayCodec = api;
})(typeof self !== 'undefined' ? self : this);
