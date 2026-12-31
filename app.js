'use strict';

const B = window.BUSINESS;
const root = document.documentElement;
const asset = file => window.previewAssets?.[file] || 'assets/' + file;
const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
const make = (tag, className = '', text = '') => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};
const icon = (id) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#' + id);
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  svg.append(use);
  return svg;
};
const external = (url, className) => {
  const link = make('a', className);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const appear = (node) => {
  if (!reducedMotion.matches) node.animate([{opacity: .3, transform: 'translateY(4px)'}, {opacity: 1, transform: 'none'}], {duration: 240, easing: 'ease-out'});
};

function identity() {
  root.style.setProperty('--accent', B.accent);
  $('.nav [href="#about"]').textContent = B.labels.about;
  $('.nav [href="#services"]').textContent = $('#service-title').textContent = B.labels.services;
  $('.skip').textContent = B.labels.services;
  for (const label of $$('.book span')) label.textContent = B.labels.book;
  $('#service-label').textContent = B.labels.service;
  $('#request option').textContent = B.labels.choice;
  document.title = B.name + ' · ' + B.title.join(' ');
  $('meta[name=description]').content = B.description + ' ' + B.city + ', ' + B.address + '.';
  for (const brand of $$('.brand')) {
    brand.setAttribute('aria-label', B.name + ', в начало страницы');
    brand.append(make('strong', '', B.brand[0]), make('span', '', B.brand[1]));
  }
  for (const part of B.title) $('#headline').append(make('span', '', part));
  $('.description').textContent = B.description;
  for (const node of $$('[data-address]')) node.textContent = B.address;
  for (const link of $$('[data-phone]')) {
    link.href = 'tel:' + B.phone.replace(/[^\d+]/g, '');
    const number = $('span', link);
    if (number) number.textContent = B.phone;
  }
  $('.city').textContent = B.city;
  $('.landmark').textContent = B.landmark;
  $('#official').href = B.website;
  $('#show-photos span').textContent = B.galleryTitle;
}

function themes() {
  const theme = $('#theme');
  const winter = $('#winter');
  function sync() {
    const light = root.dataset.theme === 'light';
    const festive = root.dataset.winter === 'true';
    theme.setAttribute('aria-pressed', light);
    winter.setAttribute('aria-pressed', festive);
    theme.title = light ? 'Включить тёмную тему' : 'Включить светлую тему';
    winter.title = festive ? 'Отключить новогоднее оформление' : 'Включить новогоднее оформление';
    $('use', theme).setAttribute('href', light ? '#moon' : '#sun');
    $('meta[name=theme-color]').content = light ? '#f6f7f8' : '#101113';
    if (festive && !$('#snowfall').childElementCount) {
      for (let i = 0; i < 68; i++) {
        const flake = make('i');
        flake.style.left = Math.random() * 100 + '%';
        flake.style.top = Math.random() * 100 - 10 + '%';
        flake.style.width = (i % 5 + 2) + 'px';
        flake.style.animationDuration = (3.4 + (i % 8) * .2) + 's';
        $('#snowfall').append(flake);
      }
    }
  }
  const save = (key, value) => {
    root.dataset[key] = value;
    try { localStorage.setItem(key, value); } catch {}
    sync();
  };
  theme.onclick = () => save('theme', root.dataset.theme === 'light' ? 'dark' : 'light');
  winter.onclick = () => save('winter', String(root.dataset.winter !== 'true'));
  sync();
}

function navigation() {
  const menu = $('#menu-toggle');
  const header = $('#top');
  const nav = $('#nav');
  const links = $$('a', nav);
  const sections = links.map(a => $(a.hash));
  function toggle(open) {
    menu.setAttribute('aria-expanded', open);
    header.classList.toggle('open', open);
    $('use', menu).setAttribute('href', open ? '#close' : '#menu');
  }
  menu.onclick = () => {
    const opening = !header.classList.contains('open');
    toggle(opening);
    if (opening) links[0].focus();
  };
  document.addEventListener('click', event => {
    if (!header.contains(event.target) || event.target.closest('a')) toggle(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && header.classList.contains('open')) {
      toggle(false);
      menu.focus();
    }
  });
  header.addEventListener('focusout', event => {
    if (event.relatedTarget && !header.contains(event.relatedTarget)) toggle(false);
  });
  const narrow = matchMedia('(max-width: 1000px)');
  narrow.addEventListener('change', () => toggle(false));
  let active;
  function update() {
    header.classList.toggle('compact', scrollY > 24);
    const bottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 3;
    const index = bottom ? links.length - 1 : sections.findLastIndex(section => section.getBoundingClientRect().top <= innerHeight * .35);
    if (active === index) return;
    active = index;
    links.forEach((link, i) => {
      if (i === index) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll', update, {passive: true});
  window.addEventListener('resize', update);
  update();
}

const localFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: B.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hourCycle: 'h23', hour: '2-digit', minute: '2-digit'
});
function localNow(now = new Date()) {
  const time = Object.fromEntries(localFormat.formatToParts(now).map(p => [p.type, p.value]));
  return {date: [time.year, time.month, time.day].join('-'), time: time.hour + ':' + time.minute};
}
const dayNames = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
const weekdays = ['в понедельник', 'во вторник', 'в среду', 'в четверг', 'в пятницу', 'в субботу', 'в воскресенье'];
const addDays = (date, offset) => new Date(Date.parse(date) + offset * 86400000).toISOString().slice(0, 10);
const dayIndex = date => (new Date(date).getUTCDay() + 6) % 7;
const slot = date => Object.hasOwn(B.exceptions ?? {}, date) ? B.exceptions[date] : B.hours[dayIndex(date)];
function availability(now) {
  const today = slot(now.date);
  if (today && now.time >= today[0] && now.time < today[1]) return {open: true, text: 'Открыто до ' + today[1], next: now.date};
  for (let i = 0; i < 60; i++) {
    const day = addDays(now.date, i);
    const plan = slot(day);
    if (!plan || (!i && now.time >= plan[0])) continue;
    const when = i === 0 ? '' : i === 1 ? 'завтра ' : i < 7 ? weekdays[dayIndex(day)] + ' ' :
      new Date(day).toLocaleDateString('ru-RU', {day: 'numeric', month: 'long', timeZone: 'UTC'}) + ' ';
    return {open: false, text: 'Откроется ' + when + 'в ' + plan[0], next: day};
  }
  return {open: false, text: 'Закрыто', next: ''};
}
function refreshHours() {
  const now = localNow();
  const state = availability(now);
  for (const item of $$('.status')) {
    item.textContent = !state.open && item.closest('.week') && state.next ? 'Сейчас закрыто' : state.text;
    item.classList.toggle('working', state.open);
    item.title = (state.open ? 'Открыто' : 'Закрыто') + ' · ' + B.city + ', ' + now.time;
  }
  $('#request [name=date]').min = state.next || now.date;
  const list = $('.week-list');
  const today = slot(now.date);
  const uniform = B.hours.every(plan => plan && plan.join() === today?.join()) && !Object.keys(B.exceptions ?? {}).length;
  $('#today-hours').textContent = today ? (uniform ? 'Ежедневно ' : 'Сегодня ') + today.join(' – ') : 'Сегодня выходной';
  if (list.dataset.date === now.date) return;
  list.dataset.date = now.date;
  list.replaceChildren();
  for (let i = 0; i < 7; i++) {
    const day = addDays(now.date, i);
    const hours = slot(day);
    const label = i === 0 ? 'Сегодня' : i === 1 ? 'Завтра' : dayNames[dayIndex(day)];
    const short = day.slice(8) + '.' + day.slice(5, 7);
    list.append(make('dt', '', label + ', ' + short), make('dd', '', hours ? hours.join(' – ') : 'Выходной'));
  }
}

function swipe(node, move) {
  let start;
  node.addEventListener('touchstart', event => {start = event.touches[0];}, {passive: true});
  node.addEventListener('touchend', event => {
    if (!start) return;
    const dx = event.changedTouches[0].clientX - start.clientX;
    const dy = event.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) move(dx < 0 ? 1 : -1);
    start = null;
  }, {passive: true});
}
function controls(node, move) {
  $('.next', node).onclick = () => move(1);
  $('.previous', node).onclick = () => move(-1);
  node.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      move(event.key === 'ArrowRight' ? 1 : -1);
    }
  });
  swipe(node, move);
}
function photos() {
  const dialog = $('#gallery');
  const photo = $('img', dialog);
  const total = B.gallery.length;
  let index = 0;
  if (!total) { $('.photos').hidden = true; return; }
  function show(n) {
    index = (n + total) % total;
    const item = B.gallery[index];
    $('#gallery-title').textContent = item.title;
    $('.photo-count').textContent = (index + 1) + ' из ' + total;
    photo.alt = item.alt;
    photo.src = asset(item.file);
    if (!dialog.open) dialog.showModal();
    appear(photo);
  }
  B.gallery.slice(0, 4).forEach((item, i) => {
    const thumb = make('button', 'thumb');
    const img = make('img');
    img.src = asset(item.thumb || item.file);
    img.alt = '';
    img.width = 100;
    img.height = 72;
    img.fetchPriority = 'low';
    thumb.append(img);
    const more = i === 3 && total > 4;
    if (more) thumb.append(make('span', '', '+' + (total - 3)));
    thumb.setAttribute('aria-label', more ? 'Ещё фото, ' + (total - 3) : item.title);
    thumb.onclick = () => show(i);
    $('.thumbs').append(thumb);
  });
  $('#show-photos').onclick = () => show(0);
  if (total === 1) $$('.lightbox-bottom button').forEach(button => button.hidden = true);
  controls(dialog, step => show(index + step));
}

function catalog() {
  const categories = $('.categories');
  const list = $('#price-list');
  const select = $('#request select');
  $('#price-source').href = B.priceSource;
  $('#price-source span').textContent = 'Прайс в ' + B.priceProvider;
  $('#price-note').textContent = B.priceNote + ' Прайс от ' + B.priceDate + '.';
  function view(index) {
    [...categories.children].forEach((item, i) => item.setAttribute('aria-pressed', index === i));
    list.replaceChildren();
    for (const item of B.services.filter(s => s.category === index)) {
      const row = make('button', 'price-row');
      row.setAttribute('aria-label', B.labels.book + '. ' + item.name + ', ' + item.price);
      row.append(make('span', '', item.name), make('strong', '', item.price), icon('chevron'));
      row.onclick = () => openBooking(item.name);
      list.append(row);
    }
    if (!list.children.length) list.append(make('p', 'hint', 'Уточните стоимость по телефону сервиса.'));
    appear(list);
  }
  B.categories.forEach((entry, i) => {
    const category = make('button', 'category');
    category.setAttribute('aria-controls', 'price-list');
    const img = make('img');
    img.loading = 'lazy';
    img.alt = '';
    img.width = img.height = 140;
    img.src = asset(entry.image);
    const full = make('span', entry.short ? 'full-name' : '', entry.name);
    category.append(img, full);
    if (entry.short) {
      category.append(make('span', 'short-name', entry.short));
      category.setAttribute('aria-label', entry.name);
    }
    category.append(icon('chevron'));
    category.onclick = () => view(i);
    categories.append(category);
    const group = make('optgroup');
    group.label = entry.name;
    for (const service of B.services.filter(s => s.category === i)) group.append(new Option(service.name + ' · ' + service.price, service.name));
    select.append(group);
  });
  view(0);
}

function nearViewport(node, load) {
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    load();
  }, {rootMargin: '350px'});
  observer.observe(node);
}

function reviews() {
  if (B.reviewBackdrop) {
    nearViewport($('#reviews'), () => {
      const backdrop = $('.workshop-bg');
      backdrop.src = asset(B.reviewBackdrop);
      backdrop.hidden = false;
    });
  }
  for (const container of $$('.ratings')) {
    for (const site of B.platforms) {
      const link = external(site.url, 'rating');
      link.title = site.label + ', ' + site.votes + ' на ' + B.reviewDate;
      const mark = make('span', 'platform ' + site.mark);
      mark.setAttribute('aria-hidden', 'true');
      const score = make('strong', '', site.score);
      score.append(icon('star'));
      link.append(mark, score, make('span', 'platform-name', site.label));
      container.append(link);
    }
  }
  $('#review-summary').textContent = B.summary;
  $('#review-asof').textContent = 'Сводка ИИ по отзывам на ' + B.reviewDate;
  let index = 0;
  const wrap = $('.quotes');
  const progress = $('.progress');
  if (!B.reviews.length) {wrap.hidden = true; return;}
  B.reviews.forEach(() => progress.append(make('span')));
  if (B.reviews.length === 1) $('.arrows', wrap).hidden = true;
  function change(step) {
    index = (index + B.reviews.length + step) % B.reviews.length;
    const item = B.reviews[index];
    const site = B.platforms[item.platform];
    const quote = item.quote;
    $('blockquote').textContent = (quote[0].toLowerCase() === quote[0] ? '…' : '') + quote;
    $('.author').textContent = item.author;
    $('#quote-source span').textContent = site.label + (item.date ? ' · ' + item.date : '');
    const target = new URL(site.url);
    if (item.id) target.searchParams.set('reviews[reviewId]', item.id);
    target.hash = ':~:text=' + encodeURIComponent(item.quote);
    $('#quote-source').href = target.href;
    [...progress.children].forEach((dot, i) => dot.classList.toggle('current', i === index));
    appear($('figure', wrap));
  }
  controls(wrap, change);
  change(0);
}

function map() {
  const [lat, lon] = B.coordinates;
  const point = lon + ',' + lat;
  const query = 'll=' + point + '&z=16&pt=' + point + ',pm2rdm&lang=ru_RU';
  $('#directions').href = 'https://yandex.ru/maps/?rtext=~' + lat + ',' + lon + '&rtt=auto';
  $('.map-link').href = 'https://yandex.ru/maps/?' + query;
  const frame = $('#map iframe');
  frame.title = B.name + ', ' + B.address + ' на OpenStreetMap';
  const load = () => {
    const timeout = setTimeout(() => {
      $('.map-message').textContent = 'Карта загружается дольше обычного.';
    }, 8500);
    frame.onload = () => {
      clearTimeout(timeout);
      frame.classList.add('loaded');
    };
    const bounds = [lon - .0074, lat - .0025, lon + .0074, lat + .0025];
    frame.src = 'https://www.openstreetmap.org/export/embed.html?bbox=' + bounds.join(',') + '&layer=mapnik&marker=' + lat + ',' + lon;
  };
  nearViewport($('#map'), load);
}

const booking = $('#booking');
const form = $('#request');
const fields = form.elements;
const submit = $('.submit');
const result = $('.result');
let enabled = false;
let sending = false;
let previewText = '';

async function configureBooking() {
  if (location.protocol !== 'file:' && !window.previewAssets) {
    try {
      const response = await fetch('/api/config', {cache: 'no-store', signal: AbortSignal.timeout(4500)});
      if (response.ok) enabled = (await response.json()).enabled === true;
    } catch { enabled = false; }
  }
  $('.demo-label').hidden = enabled;
  $('.consent').hidden = !enabled;
  fields.consent.required = enabled;
  $('.form-intro').textContent = enabled
    ? B.bookingReply + ' Заявка поступит в закрытый чат сервиса в Telegram.'
    : 'Деморежим. Заявку можно проверить и скопировать. Данные останутся на этом устройстве.';
  $('.policy-mode').textContent = enabled
    ? 'По вашему согласию форма передаёт заполненные поля через сервер в закрытый Telegram-чат сервиса. Сотрудники используют эти данные для согласования визита.'
    : 'В деморежиме поля формы заполняются только в вашем браузере. Сайт не отправляет их в сервис. При копировании текст попадает в буфер обмена вашего устройства.';
  submit.disabled = false;
  submit.textContent = enabled ? 'Отправить заявку' : 'Проверить заявку';
}

function openBooking(service) {
  refreshHours();
  if (service) fields.service.value = service;
  $('#booking-title').textContent = B.bookingTitle;
  result.hidden = true;
  form.hidden = false;
  $('.request-error').textContent = '';
  booking.showModal();
  booking.scrollTop = 0;
  if (matchMedia('(pointer: fine)').matches) fields.name.focus();
}

function checkField(input) {
  const value = input.value.trim();
  let issue = '';
  switch (input.name) {
    case 'name':
    case 'vehicle':
      if (input.required && (!value || value.length > 80 || /[<>]/.test(value) ||
          (input.name === 'name' && !/\p{L}.*\p{L}/u.test(value)))) {
        issue = input.name === 'name' ? 'Укажите имя, минимум две буквы.' : 'Заполните поле «' + B.vehicleLabel + '».';
      }
      break;
    case 'phone':
      if (!/^(?:\+7|7|8)\d{10}$/.test(value.replace(/[\s()-]/g, ''))) issue = 'Укажите номер с +7 или 8 и ещё 10 цифр.';
      break;
    case 'service':
      if (!B.services.some(item => item.name === value)) issue = B.labels.choice + '.';
      break;
    case 'date': {
      const now = localNow();
      if (!value) issue = 'Выберите дату.';
      else if (value < now.date) issue = 'Выберите дату не раньше сегодняшней.';
      else if (!slot(value)) issue = 'В этот день выходной. Выберите другую дату.';
      else if (value === now.date && now.time >= slot(value)[1]) issue = 'Сегодня уже закрыто. Выберите другой день.';
      break;
    }
    case 'consent':
      if (enabled && !input.checked) issue = 'Подтвердите согласие для отправки.';
      break;
    default: return true;
  }
  const small = $('small', input.parentElement);
  small.id = 'error-' + input.name;
  small.textContent = issue;
  input.setAttribute('aria-invalid', Boolean(issue));
  if (issue) input.setAttribute('aria-describedby', small.id);
  else input.removeAttribute('aria-describedby');
  return !issue;
}

function showResult(data) {
  form.hidden = true;
  result.hidden = false;
  $('#booking-title').textContent = enabled ? 'Заявка отправлена' : 'Проверьте заявку';
  $('.result-text').textContent = enabled ? B.bookingReply : 'Заявка не отправлена. Скопируйте её для сообщения мастеру или позвоните в сервис.';
  const rows = [
    ['Имя', data.name], ['Телефон', data.phone],
    ...(B.vehicleLabel ? [[B.vehicleLabel, data.vehicle]] : []),
    [B.labels.service, data.service], ['Желаемая дата', data.date.split('-').reverse().join('.')]
  ];
  const details = $('.result-details');
  details.replaceChildren();
  for (const [label, value] of rows) details.append(make('dt', '', label), make('dd', '', value));
  previewText = rows.map(([key, value]) => key + ': ' + value).join('\n');
  $('#edit').hidden = $('#copy').hidden = enabled;
  $('#done').hidden = !enabled;
  $('#copy span').textContent = 'Скопировать';
  booking.scrollTop = 0;
  $(enabled ? '#done' : '#copy').focus();
}

async function sendBooking(event) {
  event.preventDefault();
  if (sending || submit.disabled) return;
  const invalid = [...fields].filter(input => !checkField(input));
  if (invalid.length) {invalid[0].focus(); return;}
  const data = Object.fromEntries(new FormData(form));
  data.consent = fields.consent.checked;
  if (!enabled) {showResult(data); return;}
  const error = $('.request-error');
  error.textContent = '';
  sending = true;
  submit.textContent = 'Отправляем…';
  for (const item of [...fields, $('.dismiss', booking)]) item.disabled = true;
  try {
    const response = await fetch('/api/booking', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(data), signal: AbortSignal.timeout(15000)
    });
    const reply = await response.json();
    if (response.ok && reply.ok === true) showResult(data);
    else error.textContent = reply.error || 'Сервис не подтвердил получение заявки. Уточните по телефону.';
  } catch {
    error.textContent = 'Не удалось проверить доставку. Позвоните в сервис, прежде чем отправлять повторно.';
  } finally {
    for (const item of [...fields, $('.dismiss', booking)]) item.disabled = false;
    submit.textContent = 'Отправить заявку';
    sending = false;
  }
}

function dialogs() {
  for (const dialog of $$('dialog')) {
    for (const close of $$('.dismiss', dialog)) close.onclick = () => dialog.close();
    dialog.addEventListener('click', event => {
      const bounds = dialog.getBoundingClientRect();
      const outside = event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom;
      if (event.target === dialog && outside && !sending) dialog.close();
    });
  }
  $('#privacy').onclick = () => $('#data-policy').showModal();
  for (const button of $$('.book')) button.onclick = () => openBooking();
  $('#vehicle').hidden = !B.vehicleLabel;
  $('#vehicle span').textContent = B.vehicleLabel;
  fields.vehicle.required = Boolean(B.vehicleLabel);
  fields.vehicle.placeholder = B.vehicleExample || '';
  form.onsubmit = sendBooking;
  form.oninput = event => {
    if (event.target.getAttribute('aria-invalid') === 'true') checkField(event.target);
    $('.request-error').textContent = '';
  };
  booking.addEventListener('cancel', event => {if (sending) event.preventDefault();});
  booking.onclose = () => {
    form.reset();
    previewText = '';
    $('.result-details').replaceChildren();
    for (const node of $$('small', form)) node.textContent = '';
    for (const node of fields) {
      node.removeAttribute('aria-invalid');
      node.removeAttribute('aria-describedby');
    }
  };
  $('#edit').onclick = () => {
    $('#booking-title').textContent = B.bookingTitle;
    result.hidden = true;
    form.hidden = false;
    fields.name.focus();
  };
  $('#copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(previewText);
      $('#copy span').textContent = 'Скопировано';
    } catch {
      const range = document.createRange();
      range.selectNodeContents($('.result-details'));
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      $('.result-text').textContent = 'Текст выделен. Выберите «Копировать» в меню устройства.';
    }
  };
}

identity();
themes();
refreshHours();
setInterval(refreshHours, 30000);
document.addEventListener('visibilitychange', () => {if (!document.hidden) refreshHours();});
photos();
catalog();
reviews();
map();
dialogs();
navigation();
configureBooking();
