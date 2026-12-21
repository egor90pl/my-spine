// Odbiór kodu promocyjnego Google Play. Kod wydaje usługa (worker/), tutaj tylko przycisk i wynik.
(function () {
  'use strict';
  var box = document.getElementById('kod');
  if (!box) return;
  var local = ['localhost', '127.0.0.1'].indexOf(location.hostname) >= 0;
  var api = local ? box.dataset.apiTest : box.dataset.api;
  var sitekey = local ? box.dataset.sitekeyTest : box.dataset.sitekey;
  var playUrl = box.dataset.play;
  var KEY = 'mk-kod', ID_KEY = 'mk-kod-id';
  var CODE_RE = /^[A-Za-z0-9]{8,40}$/;

  var startEl = document.getElementById('kod-start');
  var button = document.getElementById('kod-odbierz');
  var result = document.getElementById('kod-wynik');
  var codeEl = document.getElementById('kod-wartosc');
  var copyBtn = document.getElementById('kod-kopiuj');
  var shop = document.getElementById('kod-sklep');
  var info = document.getElementById('kod-info');

  var MESSAGES = {
    exhausted: 'Kody z tej puli już się rozeszły. Aplikację znajdziesz w Sklepie Play.',
    expired: 'Ta promocja już się skończyła. Aplikację znajdziesz w Sklepie Play.',
    daily_limit: 'Na dziś kody się skończyły. Zajrzyj tu jutro.',
    bot: 'Nie udało się sprawdzić połączenia. Odśwież stronę i spróbuj jeszcze raz.',
    ip_used: 'Z tego połączenia z internetem kod został już odebrany. Jeśli to Ty, otwórz tę stronę w tej samej przeglądarce co wcześniej. Jeśli nie, spróbuj przez inną sieć, na przykład dane komórkowe zamiast Wi-Fi.',
    error: 'Coś poszło nie tak. Spróbuj ponownie za chwilę.'
  };

  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* tryb prywatny */ } }
  };

  function campaign() {
    var g = (new URLSearchParams(location.search).get('g') || '').toLowerCase();
    return /^[a-z0-9][a-z0-9-]{0,39}$/.test(g) ? g : '';
  }

  function browserId() {
    var id = store.get(ID_KEY);
    if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) {
      var bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      id = Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      store.set(ID_KEY, id);
    }
    return id;
  }

  var redeemUrl = function (code) { return 'https://play.google.com/redeem?code=' + encodeURIComponent(code); };
  var isAndroid = /Android/i.test(navigator.userAgent);

  function say(text, withShopLink) {
    info.textContent = text || '';
    if (withShopLink) {
      var a = document.createElement('a');
      a.href = playUrl; a.rel = 'noopener'; a.textContent = 'Otwórz Sklep Play';
      info.appendChild(document.createTextNode(' '));
      info.appendChild(a);
    }
  }

  function show(code, note) {
    codeEl.textContent = code;
    shop.href = redeemUrl(code);
    startEl.hidden = true;
    result.hidden = false;
    say(note || '');
  }

  var saved = store.get(KEY);
  if (saved && CODE_RE.test(saved)) show(saved);

  copyBtn.addEventListener('click', function () {
    var done = function () { copyBtn.textContent = 'Skopiowano'; setTimeout(function () { copyBtn.textContent = 'Kopiuj'; }, 2000); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(codeEl.textContent).then(done, select);
    else select();
    function select() { var r = document.createRange(); r.selectNodeContents(codeEl); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  });

  // Turnstile (Cloudflare): sprawdza, że przycisk naciska człowiek, a nie automat.
  var token = '', widget = null, waiting = false, timer = null, interactive = false;
  var TICK = 'Zaznacz pole poniżej, żeby potwierdzić, że nie jesteś robotem.';
  function stopWaiting(message) {
    clearTimeout(timer);
    if (!waiting) return;
    waiting = false; button.disabled = false; say(message);
  }
  window.mkTurnstile = function () {
    if (!window.turnstile || !result.hidden) return;
    widget = window.turnstile.render('#kod-turnstile', {
      sitekey: sitekey, language: 'pl', appearance: 'interaction-only',
      callback: function (t) { token = t; interactive = false; if (waiting) { waiting = false; clearTimeout(timer); claim(); } },
      'expired-callback': function () { token = ''; },
      'before-interactive-callback': function () {
        interactive = true;
        clearTimeout(timer);
        if (waiting) say(TICK);
      },
      'timeout-callback': function () { token = ''; stopWaiting(MESSAGES.bot); },
      'error-callback': function () { token = ''; stopWaiting(MESSAGES.bot); return true; }
    });
  };
  if (window.turnstile) window.mkTurnstile();

  button.addEventListener('click', function () {
    button.disabled = true;
    if (token) return claim();
    if (!window.turnstile) { button.disabled = false; return say(MESSAGES.bot); }
    waiting = true;
    if (interactive) return say(TICK);
    say('Sprawdzamy połączenie, to potrwa chwilę.');
    timer = setTimeout(function () { stopWaiting(MESSAGES.bot); }, 20000);
  });

  function claim() {
    say('Przydzielamy kod.');
    var used = token; token = '';
    fetch(api, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaign: campaign(), browser: browserId(), token: used })
    }).then(function (r) { return r.json(); }).then(function (data) {
      if (data.status === 'ok' && CODE_RE.test(data.code)) {
        store.set(KEY, data.code);
        show(data.code, isAndroid && !data.repeat ? 'Otwieramy Sklep Play.' : '');
        if (isAndroid && !data.repeat) setTimeout(function () { location.href = redeemUrl(data.code); }, 1200);
        return;
      }
      fail(data.status);
    }).catch(function () { fail('error'); });
  }

  function fail(status) {
    var final = status === 'exhausted' || status === 'expired';
    button.disabled = final;
    if (final) button.hidden = true;
    say(MESSAGES[status] || MESSAGES.error, final);
    if (!final && window.turnstile && widget !== null) window.turnstile.reset(widget);
  }
})();
