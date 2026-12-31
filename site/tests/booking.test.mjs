import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { createServer, parseBusinessScript } from '../server.mjs';

const business = {
  timeZone: 'Europe/Moscow', vehicleLabel: 'Марка и модель',
  services: [{ name: 'Диагностика', price: '1 500 ₽', category: 'Сервис' }],
  hours: [['09:00', '20:00'], ['09:00', '20:00'], ['09:00', '20:00'], ['09:00', '20:00'], ['09:00', '20:00'], ['10:00', '18:00'], null],
  exceptions: { '2027-01-02': null },
};
const servers = [];

afterEach(async () => Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve)))));

async function start(options = {}) {
  const server = createServer({ business, now: () => new Date('2026-12-28T12:00:00Z'), ...options });
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

function booking(overrides = {}) {
  return { name: 'Иван', phone: '+7 (999) 123-45-67', vehicle: 'Lada Vesta', service: 'Диагностика', date: '2026-12-29', consent: true, website: '', ...overrides };
}

async function post(base, body = booking(), headers = { 'content-type': 'application/json' }) {
  const response = await fetch(`${base}/api/booking`, { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: response.status, json: await response.json() };
}

test('business.js разбирается как строгий JSON без выполнения кода', () => {
  assert.equal(parseBusinessScript(`window.BUSINESS = ${JSON.stringify(business)};`).timeZone, 'Europe/Moscow');
  assert.throws(() => parseBusinessScript('window.BUSINESS = (() => ({ timeZone: "UTC" }))();'));
});

test('конфигурация показывает демонстрационный режим без обоих секретов', async () => {
  const base = await start({ env: { TELEGRAM_BOT_TOKEN: 'token' } });
  assert.deepEqual(await (await fetch(`${base}/api/config`)).json(), { enabled: false });
  const result = await post(base);
  assert.equal(result.status, 503);
  assert.match(result.json.error, /демонстрационном/);
});

test('валидная заявка отправляется через Telegram и возвращает успех', async () => {
  let call;
  const base = await start({
    env: { TELEGRAM_BOT_TOKEN: 'secret-token', TELEGRAM_CHAT_ID: '-100123' },
    fetchImpl: async (url, options) => {
      call = { url, body: JSON.parse(options.body) };
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
    },
  });
  const result = await post(base);
  assert.deepEqual(result, { status: 200, json: { ok: true } });
  assert.match(call.url, /secret-token\/sendMessage$/);
  assert.equal(call.body.chat_id, '-100123');
  assert.match(call.body.text, /\+79991234567/);
});

test('ошибка Telegram не выдаётся за принятую заявку', async () => {
  const base = await start({
    env: { TELEGRAM_BOT_TOKEN: 'token', TELEGRAM_CHAT_ID: 'chat' },
    fetchImpl: async () => new Response(JSON.stringify({ ok: false }), { status: 400 }),
  });
  const result = await post(base);
  assert.equal(result.status, 502);
  assert.equal(result.json.ok, false);
});

test('проверяет телефон, услугу, согласие и обязательное поле автомобиля', async () => {
  const base = await start({ env: {} });
  for (const [changes, text] of [
    [{ phone: '123' }, /российский номер/],
    [{ service: 'Несуществующая' }, /услугу из списка/],
    [{ consent: false }, /согласие/],
    [{ vehicle: '' }, /Марка и модель/],
  ]) {
    const result = await post(base, booking(changes));
    assert.equal(result.status, 400);
    assert.match(result.json.error, text);
  }
});

test('запрещает прошлую дату, выходной, исключение и запись после закрытия', async () => {
  const lateBase = await start({ env: {}, now: () => new Date('2026-12-28T18:30:00Z') });
  for (const [date, text] of [
    ['2026-12-27', /прошедшую/],
    ['2027-01-03', /не работает/],
    ['2027-01-02', /не работает/],
    ['2026-12-28', /закрылся/],
  ]) {
    const result = await post(lateBase, booking({ date }));
    assert.equal(result.status, 400);
    assert.match(result.json.error, text);
  }
  assert.match((await post(lateBase, booking({ date: '2027-02-30' }))).json.error, /корректную дату/);
});

test('блокирует повтор заявки и ограничивает частоту запросов', async () => {
  const base = await start({ env: { TELEGRAM_BOT_TOKEN: 'token', TELEGRAM_CHAT_ID: 'chat' }, fetchImpl: async () => Response.json({ ok: true }) });
  assert.equal((await post(base)).status, 200);
  assert.equal((await post(base)).status, 409);
  for (let index = 0; index < 3; index += 1) assert.equal((await post(base, booking({ phone: `+7 999 123 4${index} 00` }))).status, 200);
  assert.equal((await post(base, booking({ phone: '+7 999 123 49 99' }))).status, 429);
});

test('одновременные одинаковые запросы не создают две заявки', async () => {
  let telegramCalls = 0;
  const base = await start({
    env: { TELEGRAM_BOT_TOKEN: 'token', TELEGRAM_CHAT_ID: 'chat' },
    fetchImpl: async () => {
      telegramCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return Response.json({ ok: true });
    },
  });
  const results = await Promise.all([post(base), post(base)]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.equal(telegramCalls, 1);
});

test('раздаёт только разрешённые статические файлы и не допускает обход пути', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'booking-site-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  await writeFile(path.join(root, 'index.html'), '<h1>ok</h1>');
  const base = await start({ staticRoot: root, env: {} });
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.equal(await page.text(), '<h1>ok</h1>');
  assert.equal((await fetch(`${base}/server.mjs`)).status, 404);
  assert.equal((await fetch(`${base}/assets/%2e%2e/server.mjs`)).status, 404);
});

test('сжатие текстовых файлов сохраняет исходное содержимое', async () => {
  const base = await start();
  const plain = await fetch(base + '/', {headers: {'Accept-Encoding': 'identity'}});
  const zipped = await fetch(base + '/', {headers: {'Accept-Encoding': 'gzip'}});
  assert.equal(zipped.headers.get('Content-Encoding'), 'gzip');
  assert.ok(+zipped.headers.get('content-length') < +plain.headers.get('content-length'));
  assert.equal(await zipped.text(), await plain.text());
});

test('другой профиль поддерживает число гостей и отсутствие дополнительного поля', async () => {
  for (const vehicleLabel of ['Число гостей', '']) {
    let text;
    const base = await start({
      business: {...business, vehicleLabel},
      env: { TELEGRAM_BOT_TOKEN: 'test', TELEGRAM_CHAT_ID: 'test' },
      fetchImpl: async (url, opts) => {
        text = JSON.parse(opts.body).text;
        return Response.json({ok:true});
      }
    });
    const result = await post(base, booking({vehicle: vehicleLabel ? '2' : 'лишнее поле'}));
    assert.equal(result.status, 200);
    if (vehicleLabel) assert.match(text, /Число гостей: 2/);
    else assert.doesNotMatch(text, /лишнее поле/);
  }
});
