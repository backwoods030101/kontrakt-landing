/* ═══════════════════════════════════════════════════════════════════
   ЛЕНДИНГ «СЛУЖБА ПО КОНТРАКТУ» — логика форм, Метрика, UTM
   ───────────────────────────────────────────────────────────────────
   ЗАМЕНИТЬ перед запуском (две строки ниже):
   1) YM_COUNTER — номер счётчика Яндекс Метрики.
      Пока стоит 0 — счётчик НЕ подключается, страницу в бой не заливать.
   2) GS_WEBHOOK — URL веб-приложения Google Apps Script
      (приём заявок в Telegram + Google-таблицу).
   ═══════════════════════════════════════════════════════════════════ */
var YM_COUNTER = 0;              // ← ЗАМЕНИТЬ: номер счётчика Метрики
var GS_WEBHOOK = '';             // ← ЗАМЕНИТЬ: URL вебхука Apps Script

/* ── Яндекс Метрика (подключается только когда задан номер) ───────── */
if (YM_COUNTER > 0) {
  (function (m, e, t, r, i, k, a) {
    m[i] = m[i] || function () { (m[i].a = m[i].a || []).push(arguments); };
    m[i].l = 1 * new Date();
    k = e.createElement(t); a = e.getElementsByTagName(t)[0];
    k.async = 1; k.src = r; a.parentNode.insertBefore(k, a);
  })(window, document, 'script', 'https://mc.yandex.ru/metrika/tag.js?id=' + YM_COUNTER, 'ym');
  ym(YM_COUNTER, 'init', {
    ssr: true, webvisor: true, clickmap: true,
    accurateTrackBounce: true, trackLinks: true
  });
}

/* Цель срабатывает, только если Метрика реально загрузилась
   (страница не падает при блокировщиках рекламы).
   Идентификаторы целей для интерфейса Метрики:
   - lead_sent      — «Заявка отправлена» (КОНВЕРСИЯ, отметить избранной,
                      привязать счётчик к кампании Директа)
   - form_start     — начало заполнения формы                        */
function ymGoal(id) {
  if (window.ym && YM_COUNTER > 0) {
    try { ym(YM_COUNTER, 'reachGoal', id); } catch (e) { /* блокировщик */ }
  }
}

/* ── UTM-метки: читаем из URL, храним, прикрепляем к заявке ───────── */
var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
var UTM_STORE_KEY = 'kontrakt_utm';

function readUtmFromUrl() {
  var params = new URLSearchParams(window.location.search);
  var found = {};
  var hasAny = false;
  UTM_KEYS.forEach(function (key) {
    var val = '';
    params.forEach(function (v, k) {                 // регистронезависимо
      if (k.toLowerCase() === key && !val) val = v;
    });
    if (val) { found[key] = val; hasAny = true; }
  });
  return hasAny ? found : null;
}

function getUtm() {
  var fromUrl = readUtmFromUrl();
  if (fromUrl) {
    try { localStorage.setItem(UTM_STORE_KEY, JSON.stringify(fromUrl)); } catch (e) {}
    return fromUrl;
  }
  try {
    var saved = localStorage.getItem(UTM_STORE_KEY);
    return saved ? JSON.parse(saved) : {};
  } catch (e) { return {}; }
}

var utm = getUtm(); // вычисляем один раз при загрузке

/* ── Маска телефона: +7 (___) ___-__-__ ────────────────────────────── */
function maskPhone(input) {
  input.addEventListener('input', function () {
    var digits = input.value.replace(/\D/g, '');
    if (digits.startsWith('8')) digits = '7' + digits.slice(1);
    if (!digits.startsWith('7')) digits = '7' + digits;
    digits = digits.slice(0, 11);
    var p1 = digits.slice(1, 4), p2 = digits.slice(4, 7),
        p3 = digits.slice(7, 9), p4 = digits.slice(9, 11);
    var out = '+7';
    if (p1) out += ' (' + p1;
    if (p1.length === 3) out += ')';
    if (p2) out += ' ' + p2;
    if (p3) out += '-' + p3;
    if (p4) out += '-' + p4;
    input.value = out;
  });
}

function validPhone(value) {
  var digits = value.replace(/\D/g, '');
  return digits.length === 11;
}

/* ── Отправка заявки: fetch no-cors + text/plain (без CORS-preflight) ─
   Ответ недоступен в режиме no-cors — успех показываем оптимистично,
   при сетевой ошибке (catch) — alert и разблокировка кнопки.         */
function sendLead(payload) {
  if (!GS_WEBHOOK) {
    // Вебхук ещё не подключён: заявка не теряется — пишем в консоль и
    // показываем успех, но такая страница не для боевого трафика.
    console.warn('[lead] GS_WEBHOOK не задан, заявка не отправлена:', payload);
    return Promise.resolve({ skipped: true });
  }
  return fetch(GS_WEBHOOK, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
}

/* ── Формы заявок (обе на странице работают одинаково) ─────────────── */
var formStarted = false;

document.querySelectorAll('.lead-form').forEach(function (form) {
  var phoneInput = form.querySelector('input[name="phone"]');
  maskPhone(phoneInput);

  form.addEventListener('input', function () {
    if (!formStarted) { formStarted = true; ymGoal('form_start'); }
  }, { once: true });

  form.addEventListener('submit', function (event) {
    event.preventDefault();

    var name = form.name.value.trim();
    var phone = form.phone.value.trim();
    var age = form.age.value.trim();
    var city = form.city.value.trim();
    var specialty = form.specialty ? form.specialty.value.trim() : '';
    var consent = form.consent.checked;

    if (!validPhone(phone)) {
      form.phone.setAttribute('aria-invalid', 'true');
      form.phone.focus();
      return;
    }
    form.phone.removeAttribute('aria-invalid');

    if (!consent) {
      alert('Для отправки заявки нужно согласие на обработку персональных данных.');
      return;
    }

    var btn = form.querySelector('button[type="submit"]');
    var btnOriginalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Отправляем…';

    var tgLines = [
      '🪖 Заявка с лендинга «Служба по контракту»',
      'Имя: ' + (name || '—'),
      'Телефон: ' + phone,
      'Возраст: ' + (age || '—'),
      'Город: ' + (city || '—'),
      'Специальность: ' + (specialty || '—')
    ];
    if (utm.utm_campaign) tgLines.push('Кампания: ' + utm.utm_campaign);
    if (utm.utm_content) tgLines.push('Объявление: ' + utm.utm_content);
    if (utm.utm_term) tgLines.push('Фраза: ' + utm.utm_term);
    if (utm.utm_source) tgLines.push('Источник: ' + utm.utm_source + ' / ' + (utm.utm_medium || '—'));

    var payload = {
      name: name,
      phone: phone,
      age: age,
      city: city,
      specialty: specialty,
      page: window.location.href,
      utm: utm,
      tg_message: tgLines.join('\n'),
      ts: new Date().toISOString()
    };

    sendLead(payload).then(function () {
      ymGoal('lead_sent');
      form.style.display = 'none';
      var ok = form.parentElement.querySelector('.form-ok');
      if (ok) ok.classList.add('is-visible');
    }).catch(function () {
      alert('Не получилось отправить заявку. Проверьте интернет и попробуйте ещё раз.');
      btn.disabled = false;
      btn.textContent = btnOriginalText;
    });
  });
});

/* ── Текущий год в футере ─────────────────────────────────────────── */
var yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = String(new Date().getFullYear());

/* ── Фоновое видео: надёжный запуск на мобильных устройствах ──────────
   Если автоплей заблокирован системой (энергосбережение, экономия
   трафика) или ролик не загрузился — показываем статичный постер-кадр,
   верхний блок не «пустеет».                                        */
(function () {
  var bgVideo = document.querySelector('.hero__bg');
  if (!bgVideo) return;

  function fallbackPoster() {
    var img = document.createElement('img');
    img.className = 'hero__bg';
    img.src = './assets/img/hero-poster.jpg';
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    if (bgVideo.isConnected) bgVideo.replaceWith(img);
  }

  // «Уменьшить движение» в системе — статичный кадр без видео.
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) { fallbackPoster(); return; }

  bgVideo.muted = true; // на части устройств autoplay срабатывает только так
  bgVideo.addEventListener('error', fallbackPoster);
  var src = bgVideo.querySelector('source');
  if (src) src.addEventListener('error', fallbackPoster);
  try {
    var attempt = bgVideo.play();
    if (attempt && typeof attempt.catch === 'function') {
      attempt.catch(fallbackPoster); // автоплей заблокирован — ставим постер
    }
  } catch (e) { fallbackPoster(); }
  // Страховка: если через 3 с ролик так и не заиграл — показываем постер
  setTimeout(function () {
    if (bgVideo.isConnected && bgVideo.paused && bgVideo.readyState < 3) fallbackPoster();
  }, 3000);
})();

/* ── Анимации появления блоков (строгие: один раз, без циклов) ──────
   Элементы с data-reveal появляются при входе в экран: плавный подъём
   на 16px и проявление, внутри одного блока — небольшой каскад 70 мс. */
(function () {
  var items = document.querySelectorAll('[data-reveal]');
  if (!items.length) return;
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || !('IntersectionObserver' in window)) {
    items.forEach(function (el) { el.classList.add('is-in'); });
    return;
  }
  // Каскад: соседние элементы одного родителя появляются с шагом 70 мс
  var counters = new Map();
  items.forEach(function (el) {
    var parent = el.parentElement;
    var index = counters.get(parent) || 0;
    el.style.transitionDelay = (index * 70) + 'ms';
    counters.set(parent, index + 1);
  });
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15 });
  items.forEach(function (el) { io.observe(el); });
})();

/* ── Триколор: при «уменьшить движение» останавливаем колыхание флага ── */
(function () {
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduced) return;
  var flagSvg = document.getElementById('flagWaveDefs');
  if (flagSvg && typeof flagSvg.pauseAnimations === 'function') flagSvg.pauseAnimations();
})();