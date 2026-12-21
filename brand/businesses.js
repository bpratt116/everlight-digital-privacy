(function () {
  var form = document.getElementById('inquiry-form');
  if (!form) return;

  document.querySelectorAll('a[data-request-type]').forEach(function (link) {
    link.addEventListener('click', function () {
      var type = document.getElementById('inq-type');
      var value = link.getAttribute('data-request-type');
      if (type && value) type.value = value;
    });
  });

  var thanks = document.getElementById('inquiry-thanks');
  var fallback = document.getElementById('inquiry-fallback');
  var status = document.getElementById('inquiry-status');

  function fieldError(name, message) {
    var el = form.querySelector('[data-error-for="' + name + '"]');
    if (el) el.textContent = message || '';
  }

  function clearErrors() {
    form.querySelectorAll('[data-error-for]').forEach(function (el) { el.textContent = ''; });
  }

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function validate() {
    clearErrors();
    var ok = true;
    var name = form.elements.namedItem('name');
    var business = form.elements.namedItem('business');
    var email = form.elements.namedItem('email');
    var message = form.elements.namedItem('message');

    if (!name.value.trim()) { fieldError('name', 'Please enter your name.'); ok = false; }
    if (!business.value.trim()) { fieldError('business', 'Please enter your business name.'); ok = false; }
    if (!email.value.trim()) { fieldError('email', 'Please enter your email.'); ok = false; }
    else if (!validEmail(email.value.trim())) { fieldError('email', 'Please enter a valid email address.'); ok = false; }
    if (!message.value.trim()) { fieldError('message', 'Please add a short message.'); ok = false; }
    return ok;
  }

  function showThanks() {
    form.classList.add('is-hidden');
    if (thanks) {
      thanks.classList.add('is-visible');
      thanks.setAttribute('tabindex', '-1');
      thanks.focus();
    }
  }

  function showFallback() {
    if (status) status.textContent = 'The form could not send just now.';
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
      if (submit) { submit.disabled = false; submit.textContent = 'Send request'; }
    });
  });
})();
