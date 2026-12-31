import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const compress = promisify(gzip);
const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};
const STATIC_FILES = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/business.js', ['business.js', 'text/javascript; charset=utf-8']],
]);
const ASSET_MIME = new Map([
  ['.avif', 'image/avif'], ['.webp', 'image/webp'], ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.svg', 'image/svg+xml'],
  ['.ico', 'image/x-icon'], ['.woff2', 'font/woff2'], ['.glb', 'model/gltf-binary'],
]);
const MAX_BODY_BYTES = 16_384;

export function parseBusinessScript(source) {
  const match = source.match(/^\s*window\.BUSINESS\s*=\s*({[\s\S]*})\s*;?\s*$/);
  if (!match) throw new Error('business.js должен содержать только window.BUSINESS = {...};');
  const business = JSON.parse(match[1]);
  validateBusiness(business);
  return business;
}

function validateBusiness(business) {
  if (!business || typeof business !== 'object') throw new Error('Некорректные данные сервиса');
  try { new Intl.DateTimeFormat('ru-RU', { timeZone: business.timeZone }).format(); }
  catch { throw new Error('Некорректный часовой пояс сервиса'); }
  if (!Array.isArray(business.hours) || business.hours.length !== 7 ||
      business.hours.some((slot) => !validSlot(slot))) {
    throw new Error('Некорректный график работы');
  }
  if (!Array.isArray(business.services) || business.services.some((item) =>
    !item || typeof item.name !== 'string' || !item.name.trim())) {
    throw new Error('Некорректный список услуг');
  }
  if (business.exceptions && (typeof business.exceptions !== 'object' ||
      Object.entries(business.exceptions).some(([date, slot]) => !/^\d{4}-\d{2}-\d{2}$/.test(date) || !validSlot(slot)))) {
    throw new Error('Некорректные исключения графика');
  }
}

function validSlot(slot) {
  return slot === null || (Array.isArray(slot) && slot.length === 2 && slot.every(validTime) && slot[0] < slot[1]);
}

function validTime(value) {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function localNow(date, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(date).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function dateIndex(date) {
  return (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
}

function normalizePhone(value) {
  if (typeof value !== 'string') return null;
  const compact = value.replace(/[\s()-]/g, '');
  if (!/^(?:\+7|7|8)\d{10}$/.test(compact)) return null;
  return `+7${compact.slice(-10)}`;
}

function cleanText(value, min, max) {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/\s+/g, ' ');
  return cleaned.length >= min && cleaned.length <= max && !/[<>\u0000-\u001f]/.test(cleaned) ? cleaned : null;
}

function validateBooking(body, business, now) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Проверьте данные формы.';
  if (body.website) return 'Не удалось отправить заявку.';
  const name = cleanText(body.name, 2, 80);
  const phone = normalizePhone(body.phone);
  const vehicleRequired = Boolean(business.vehicleLabel?.trim());
  const vehicle = vehicleRequired && body.vehicle ? cleanText(body.vehicle, 1, 80) : '';
  const service = typeof body.service === 'string' ? body.service.trim() : '';
  if (!name || !/\p{L}.*\p{L}/u.test(name)) return 'Укажите имя от 2 до 80 символов.';
  if (!phone) return 'Укажите российский номер телефона.';
  if (vehicleRequired && !vehicle) return `Заполните поле «${business.vehicleLabel}».`;
  if (!business.services.some((item) => item.name === service)) return business.labels?.choice || 'Выберите услугу из списка.';
  if (body.consent !== true) return 'Подтвердите согласие на обработку данных.';
  if (!validDate(body.date)) return 'Выберите корректную дату.';

  const current = localNow(now, business.timeZone);
  if (body.date < current.date) return 'Нельзя записаться на прошедшую дату.';
  const slot = Object.hasOwn(business.exceptions ?? {}, body.date)
    ? business.exceptions[body.date]
    : business.hours[dateIndex(body.date)];
  if (slot === null) return 'В выбранный день сервис не работает.';
  if (body.date === current.date && current.time >= slot[1]) return 'Сегодня сервис уже закрылся. Выберите другую дату.';
  return { name, phone, vehicle, service, date: body.date };
}

function jsonResponse(response, status, value, extraHeaders = {}) {
  response.writeHead(status, { ...JSON_HEADERS, ...extraHeaders });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  if (!(request.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) {
    throw Object.assign(new Error('Отправьте форму в формате JSON.'), { status: 415 });
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error('Форма слишком большая.'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error('Проверьте данные формы.'), { status: 400 }); }
}

function safeTelegramText(booking, business) {
  const service = business.services.find((item) => item.name === booking.service);
  return [
    'Новая заявка с сайта',
    `Имя: ${booking.name}`,
    `Телефон: ${booking.phone}`,
    ...(booking.vehicle ? [`${business.vehicleLabel}: ${booking.vehicle}`] : []),
    `${business.labels?.service || 'Услуга'}: ${booking.service}${service?.price ? ` (${service.price})` : ''}`,
    `Желаемая дата: ${booking.date}`,
  ].join('\n');
}

async function sendTelegram(booking, business, token, chatId, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const result = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: controller.signal,
      body: JSON.stringify({ chat_id: chatId, text: safeTelegramText(booking, business), link_preview_options: { is_disabled: true } }),
    });
    const payload = await result.json().catch(() => null);
    return result.ok && payload?.ok === true;
  } finally { clearTimeout(timeout); }
}

function requestIp(request) {
  return request.socket.remoteAddress || 'local';
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function createApp(options = {}) {
  const staticRoot = path.resolve(options.staticRoot ?? SERVER_DIR);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? (() => new Date());
  const env = options.env ?? process.env;
  const businessOverride = options.business;
  const attempts = new Map();
  const duplicates = new Map();
  let nextCleanup = 0;

  async function getBusiness() {
    if (businessOverride) { validateBusiness(businessOverride); return businessOverride; }
    return parseBusinessScript(await readFile(path.join(staticRoot, 'business.js'), 'utf8'));
  }

  return async function handler(request, response) {
    response.setHeader('referrer-policy', 'no-referrer');
    response.setHeader('x-frame-options', 'SAMEORIGIN');
    let url;
    try { url = new URL(request.url, 'http://localhost'); }
    catch { jsonResponse(response, 400, { ok: false, error: 'Некорректный адрес запроса.' }); return; }

    if (request.method === 'GET' && url.pathname === '/api/config') {
      jsonResponse(response, 200, { enabled: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) });
      return;
    }

    if (request.method === 'POST' && url.pathname === '/api/booking') {
      try {
        const business = await getBusiness();
        const body = await readJson(request);
        const valid = validateBooking(body, business, now());
        if (typeof valid === 'string') { jsonResponse(response, 400, { ok: false, error: valid }); return; }
        if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
          jsonResponse(response, 503, { ok: false, error: 'Онлайн-запись пока работает в демонстрационном режиме. Позвоните в сервис.' });
          return;
        }

        const timestamp = Date.now();
        if (timestamp >= nextCleanup) {
          for (const [key, history] of attempts) if (history.at(-1) <= timestamp - 600000) attempts.delete(key);
          for (const [key, created] of duplicates) if (created <= timestamp - 120000) duplicates.delete(key);
          nextCleanup = timestamp + 60000;
        }
        const ipKey = digest(requestIp(request));
        const recent = (attempts.get(ipKey) ?? []).filter((item) => timestamp - item < 10 * 60_000);
        if (recent.length >= 5) { jsonResponse(response, 429, { ok: false, error: 'Слишком много попыток. Попробуйте через несколько минут.' }); return; }
        recent.push(timestamp);
        attempts.set(ipKey, recent);
        const fingerprint = digest(`${valid.phone}|${valid.service}|${valid.date}`);
        if (timestamp - (duplicates.get(fingerprint) ?? 0) < 2 * 60_000) {
          jsonResponse(response, 409, { ok: false, error: 'Такую заявку уже отправляли. Проверьте результат первой отправки.' }); return;
        }

        duplicates.set(fingerprint, timestamp);
        let sent;
        try {
          sent = await sendTelegram(valid, business, env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_CHAT_ID, fetchImpl);
        } catch (error) {
          duplicates.delete(fingerprint);
          throw error;
        }
        if (!sent) {
          duplicates.delete(fingerprint);
          throw new Error('Telegram rejected the request');
        }
        jsonResponse(response, 200, { ok: true });
      } catch (error) {
        const status = error.status ?? 502;
        if (status >= 500) console.error('Ошибка доставки заявки', status);
        jsonResponse(response, status, { ok: false, error: status < 500 ? error.message : 'Не удалось отправить заявку. Позвоните в сервис или попробуйте позже.' });
      }
      return;
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      jsonResponse(response, 405, { ok: false, error: 'Метод не поддерживается.' }, { allow: 'GET, HEAD' });
      return;
    }

    let relative;
    let mime;
    const fixed = STATIC_FILES.get(url.pathname);
    if (fixed) [relative, mime] = fixed;
    else if (url.pathname.startsWith('/assets/') && !url.pathname.includes('..')) {
      try { relative = decodeURIComponent(url.pathname.slice(1)); } catch { relative = null; }
      const extension = relative ? path.extname(relative).toLowerCase() : '';
      mime = ASSET_MIME.get(extension);
    }
    if (!relative || !mime || relative.includes('\\') || relative.split('/').includes('..')) {
      jsonResponse(response, 404, { ok: false, error: 'Страница не найдена.' }); return;
    }
    const file = path.resolve(staticRoot, relative);
    if (!file.startsWith(`${staticRoot}${path.sep}`)) {
      jsonResponse(response, 404, { ok: false, error: 'Страница не найдена.' }); return;
    }
    try {
      const data = await readFile(file);
      const compressible = mime.startsWith('text/') && data.length > 700;
      const accepts = (request.headers['accept-encoding'] ?? '').split(',').map(s => s.trim());
      const useGzip = compressible && accepts.includes('gzip');
      const body = useGzip ? await compress(data) : data;
      if (relative === 'index.html') {
        response.setHeader('link', ['cyrillic', 'latin'].map(part =>
          `</assets/onest-${part}.woff2>; rel=preload; as=font; type="font/woff2"; crossorigin`));
      }
      response.writeHead(200, {
        'content-type': mime, 'content-length': body.length, 'x-content-type-options': 'nosniff',
        ...(compressible ? {vary: 'Accept-Encoding'} : {}),
        ...(useGzip ? {'content-encoding': 'gzip'} : {}),
        'cache-control': relative.startsWith('assets/') ? 'public, max-age=86400' : 'no-cache',
      });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch { jsonResponse(response, 404, { ok: false, error: 'Страница не найдена.' }); }
  };
}

export function createServer(options) {
  const handler = createApp(options);
  return createHttpServer((request, response) => void handler(request, response));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number.parseInt(process.env.PORT || '4173', 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT должен быть числом от 1 до 65535');
  createServer().listen(port, host, () => console.log(`Сайт доступен по адресу http://${host}:${port}`));
}
