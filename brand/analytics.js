/* Everlight Digital: analytics loader and cookie choice.
   ONE place to set the measurement ID. Every page loads this file.

   Google Analytics loads only after a visitor chooses "Allow analytics".
   Until then nothing is requested from Google and no cookie is set.

   - The choice is kept in this browser (localStorage) for 12 months, then we
     ask again. Any "Cookie settings" link reopens the choice.
   - A Global Privacy Control or Do Not Track signal counts as "no". We don't
     ask, and analytics never loads.
   - Pages whose script tag has data-analytics="off" (privacy, terms and
     support pages) never load analytics and never ask. seo-inject.mjs sets it.

   To switch analytics off everywhere, set MEASUREMENT_ID to '' and commit.
   If you change what this file does, update /privacy and /cookies to match. */

(function () {
  var MEASUREMENT_ID = 'G-XE9KXLMT24';
  var KEY = 'el-analytics-choice';
  var MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
  var COOKIE_SECONDS = 365 * 24 * 60 * 60;

  var script = document.currentScript;
  var pageAllows = !(script && script.getAttribute('data-analytics') === 'off');
  var signal = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
  var loaded = false;
  var panel = null;
  var opener = null;

  function readChoice() {
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!saved || (saved.value !== 'yes' && saved.value !== 'no')) return null;
      if (!(Date.now() - saved.at < MAX_AGE_MS)) return null;
      return saved.value;
    } catch (e) { return null; }
  }

  function saveChoice(value) {
    try { localStorage.setItem(KEY, JSON.stringify({ value: value, at: Date.now() })); } catch (e) { /* storage blocked */ }
  }

  function loadAnalytics() {
    if (loaded || signal || !pageAllows || !MEASUREMENT_ID) return;
    loaded = true;
    window['ga-disable-' + MEASUREMENT_ID] = false;
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = gtag;
    gtag('js', new Date());
    gtag('config', MEASUREMENT_ID, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_expires: COOKIE_SECONDS,
      cookie_update: false
    });
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + MEASUREMENT_ID;
    document.head.appendChild(s);
  }

  function stopAnalytics() {
    window['ga-disable-' + MEASUREMENT_ID] = true;
    window.gtag = undefined;
    var host = location.hostname;
    var domains = ['', host, '.' + host, '.' + host.split('.').slice(-2).join('.')];
    document.cookie.split(';').forEach(function (part) {
      var name = part.split('=')[0].trim();
      if (name !== '_ga' && name.indexOf('_ga_') !== 0) return;
      domains.forEach(function (d) {
        document.cookie = name + '=; Max-Age=0; path=/' + (d ? '; domain=' + d : '');
      });
    });
  }

  function reserveSpace() {
    var h = panel ? panel.offsetHeight + 24 : 0;
    document.documentElement.style.scrollPaddingBottom = h ? h + 'px' : '';
    document.body.style.paddingBottom = h ? h + 'px' : '';
  }

  function closePanel() {
    if (!panel) return;
    panel.remove();
    panel = null;
    reserveSpace();
    window.removeEventListener('resize', reserveSpace);
    if (opener) opener.focus();
    opener = null;
  }

  function choose(value) {
    var wasLoaded = loaded;
    saveChoice(value);
    if (value === 'yes') {
      // Turned off and on again on the same page: a reload starts it cleanly.
      if (wasLoaded && !window.gtag) { location.reload(); return; }
      loadAnalytics();
    } else {
      stopAnalytics();
    }
    closePanel();
  }

  function button(label, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'cookie-panel__btn';
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  function openPanel(from) {
    if (panel) { panel.querySelector('button').focus(); return; }
    opener = from || null;
    panel = document.createElement('section');
    panel.className = 'cookie-panel';
    panel.setAttribute('aria-labelledby', 'cookie-panel-title');

    var title = document.createElement('h2');
    title.id = 'cookie-panel-title';
    title.className = 'cookie-panel__title';

    var text = document.createElement('p');
    var link = document.createElement('a');
    link.href = '/cookies';
    link.textContent = 'Cookie Policy';

    var actions = document.createElement('div');
    actions.className = 'cookie-panel__actions';

    if (signal) {
      title.textContent = 'Analytics is off';
      text.textContent = 'Your browser sends a do-not-track or privacy signal, so we never load analytics cookies for you. ';
      actions.appendChild(button('Close', closePanel));
    } else {
      var current = readChoice();
      title.textContent = 'Can we use analytics cookies?';
      text.textContent = 'With your OK, Google Analytics counts visits so we can see which pages help. The site works the same either way. ' +
        (current === 'yes' ? 'Right now it is allowed. ' : current === 'no' ? 'Right now it is off. ' : '');
      actions.appendChild(button('No thanks', function () { choose('no'); }));
      actions.appendChild(button('Allow analytics', function () { choose('yes'); }));
    }

    text.appendChild(link);
    panel.appendChild(title);
    panel.appendChild(text);
    panel.appendChild(actions);

    // First in the tab order after the skip link, though it shows at the bottom.
    var skip = document.querySelector('.skip');
    if (skip && skip.parentNode === document.body) skip.insertAdjacentElement('afterend', panel);
    else document.body.insertBefore(panel, document.body.firstChild);

    reserveSpace();
    window.addEventListener('resize', reserveSpace);
    if (opener) panel.querySelector('button').focus();
  }

  document.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('[data-cookie-settings]');
    if (!link || !MEASUREMENT_ID) return;
    event.preventDefault();
    openPanel(link);
  });

  if (!MEASUREMENT_ID) return;
  // A privacy signal turned on after an earlier "yes" also clears old cookies.
  if (signal) { stopAnalytics(); return; }
  var choice = readChoice();
  if (choice === 'yes') loadAnalytics();
  else if (choice === null && pageAllows) openPanel();
})();
