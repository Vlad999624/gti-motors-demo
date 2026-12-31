import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, access } from 'node:fs/promises';
import { parseBusinessScript } from '../server.mjs';
import { draft, selectEvidence } from '../review-summary.mjs';

const B = parseBusinessScript(await readFile(new URL('../business.js', import.meta.url), 'utf8'));
const env = {OPENAI_API_KEY: 'test', OPENAI_MODEL: 'test-model'};
const evidence = selectEvidence(B.reviews, B.platforms);

test('Данные сайта ссылаются на существующие изображения и категории', async () => {
  const assets = [...B.gallery.flatMap(item => [item.file, item.thumb]), ...B.categories.map(c => c.image)].filter(Boolean);
  for (const file of assets) await access(new URL('../assets/' + file, import.meta.url));
  assert.equal(new Set(B.services.map(s => s.name)).size, B.services.length);
  assert.ok(B.services.every(item => B.categories[item.category] && item.price));
  assert.ok(B.reviews.every(item => item.author && item.quote && B.platforms[item.platform]?.url.startsWith('https://')));
});

test('Для сводки нужны обе площадки, повторы и имена исключаются', () => {
  const copy = [B.reviews[0], B.reviews[0]];
  assert.throws(() => selectEvidence(copy, B.platforms), /обеих/);
  const unique = selectEvidence([...B.reviews, ...copy], B.platforms);
  assert.deepEqual(unique, evidence);
  assert.ok(unique.every(item => Object.keys(item).join() === 'source,text'));
});

test('Черновик собирается из ответа модели, посторонние элементы игнорируются', async () => {
  const text = B.summary;
  const summary = await draft(evidence, env, async (url, opts) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    const data = JSON.parse(opts.body);
    assert.deepEqual(JSON.parse(data.input), evidence);
    assert.equal(data.store, false);
    return Response.json({status: 'completed', output: [{type: 'reasoning'}, {type: 'message', content: [{type: 'output_text', text}]}]});
  });
  assert.equal(summary, text);
});

test('Пустой ответ, недостаток данных и сетевые ошибки не дают ложного успеха', async () => {
  await assert.rejects(draft(evidence, {}), /OPENAI_API_KEY/);
  await assert.rejects(draft(evidence, env, async () => new Response(null, {status: 429})), /429/);
  await assert.rejects(draft(evidence, env, async () => Response.json({status: 'incomplete', output: []})), /сводка/);
  await assert.rejects(draft(evidence, env, async () => Response.json({status: 'completed', output: [{type: 'message',content: [{type: 'output_text',text:'НЕДОСТАТОЧНО'}]}]})), /сводка/);
});
