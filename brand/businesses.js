(function () {
  var form = document.getElementById('inquiry-form');
  var typeSelect = document.getElementById('inq-type');

  function setRequestType(value) {
    if (!typeSelect || !value) return;
    typeSelect.value = value;
  }

  document.querySelectorAll('[data-request-type]').forEach(function (el) {
    el.addEventListener('click', function () {
      setRequestType(el.getAttribute('data-request-type'));
    });
  });

  if (!form) return;

  // This script writes clearer messages. Without it, the browser's own checks run.
  form.noValidate = true;

  var thanks = document.getElementById('inquiry-thanks');
  var fallback = document.getElementById('inquiry-fallback');
  var status = document.getElementById('inquiry-status');

  // Each message sits in the field's aria-describedby target, so a screen
  // reader reads it with the field.
  function fieldError(name, message) {
    var el = form.querySelector('[data-error-for="' + name + '"]');
    if (el) el.textContent = message || '';
    var input = form.elements.namedItem(name);
    if (!input) return;
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function errorFor(name) {
    var input = form.elements.namedItem(name);
    var value = input.value.trim();
    if (name === 'name') return value ? '' : 'Please enter your name.';
    if (name === 'business') return value ? '' : 'Please enter your business name.';
    if (name === 'email') {
      if (!value) return 'Please enter your email.';
      return validEmail(value) ? '' : 'Please enter a full email address, like name@example.com.';
    }
    if (name === 'consent') return input.checked ? '' : 'Please tick the box so we may use your details to reply.';
    return '';
  }

  var REQUIRED = ['name', 'business', 'email', 'consent'];

  function validate() {
    var first = null;
    REQUIRED.forEach(function (name) {
      var message = errorFor(name);
      fieldError(name, message);
      if (message && !first) first = form.elements.namedItem(name);
    });
    // Keyboard and screen reader users land on the first field to fix.
    if (first) first.focus();
    return !first;
  }

  // Once a field is marked wrong, clear the mark as soon as it is fixed.
  REQUIRED.forEach(function (name) {
    var input = form.elements.namedItem(name);
    if (!input) return;
    input.addEventListener(name === 'consent' ? 'change' : 'input', function () {
      if (input.hasAttribute('aria-invalid') && !errorFor(name)) fieldError(name, '');
    });
  });

  function showThanks() {
    form.classList.add('is-hidden');
    if (thanks) {
      thanks.classList.add('is-visible');
      thanks.setAttribute('tabindex', '-1');
      thanks.focus();
    }
  }

  function showFallback() {
    if (status) status.textContent = 'Your request did not go through.';
    if (fallback) fallback.classList.add('is-visible');
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (fallback) fallback.classList.remove('is-visible');
    if (status) status.textContent = '';
    if (!validate()) return;

    var submit = form.querySelector('[type="submit"]');
    if (submit) { submit.disabled = true; submit.textContent = 'Sending...'; }

    fetch(form.getAttribute('action') || '/businesses/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(new FormData(form)).toString()
    }).then(function (res) {
      if (!res.ok) throw new Error('send failed');
      showThanks();
      if (window.gtag) window.gtag('event', 'generate_lead', { form_name: 'businesses-inquiry' });
    }).catch(function () {
      showFallback();
      if (submit) { submit.disabled = false; submit.textContent = 'Send my request'; }
    });
  });
})();
