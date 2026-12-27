import { expect, test } from 'bun:test';
import { createHandler } from './server.js';
import init, { convertUddfToDiveJson, downloadShearwater, shearwaterServiceUuid } from './public/pkg/divecomputer_wasm.js';

await init({ module_or_path: await Bun.file(new URL('./public/pkg/divecomputer_wasm_bg.wasm', import.meta.url)).arrayBuffer() });
const dive = convertUddfToDiveJson('<uddf version="3.2.3"><profiledata><repetitiongroup><dive id="one"><informationbeforedive><datetime>2026-04-19T08:12:00+02:00</datetime></informationbeforedive><informationafterdive><greatestdepth>18.4</greatestdepth></informationafterdive></dive></repetitiongroup></profiledata></uddf>').text;
const config = { url: 'https://log.example/', apiKey: 'test-key' };
const upload = (body = dive, site = 'same-origin', type = 'application/json') => new Request('http://localhost/api/sync', {
  method: 'POST', headers: { 'Content-Type': type, 'Sec-Fetch-Site': site }, body,
});

test('pinned Wasm provides the expected browser bindings', () => {
  expect(shearwaterServiceUuid()).toMatch(/^[a-f0-9-]{36}$/i);
  expect(downloadShearwater).toBeFunction();
  expect(JSON.parse(dive).dives[0].max_depth).toBe(18.4);
});

test('uploads the DiveJSON with server-side credentials and repeats the same key on retry', async () => {
  const keys = [];
  const handler = createHandler({ ...config, send: async (target, options) => {
    expect(target.href).toBe('https://log.example/api/v1/imports?apply=true');
    expect(options.headers.Authorization).toBe('Bearer test-key');
    expect(options.redirect).toBe('error');
    keys.push(options.headers['Idempotency-Key']);
    expect(options.body.get('file').name).toEndWith('.divejson');
    expect(await options.body.get('file').text()).toBe(dive);
    return keys.length === 1 ? new Response('', { status: 503 }) : Response.json({
      dives: [{ outcome: 'new' }], members: [{ refusal: 'One member could not be read' }],
    });
  } });
  expect((await handler(upload())).status).toBe(502);
  expect(await (await handler(upload())).json()).toEqual({ outcomes: { new: 1 }, refused: ['One member could not be read'] });
  expect(keys[0]).toBe(keys[1]);
});

test('loading the page and invalid or cross-origin submissions never import', async () => {
  let upstreamCalls = 0;
  const handler = createHandler({ ...config, send: async () => { upstreamCalls++; } });
  expect((await handler(new Request('http://localhost/'))).status).toBe(200);
  expect((await handler(new Request('http://localhost/pkg/divecomputer_wasm_bg.wasm'))).headers.get('Content-Type')).toBe('application/wasm');
  expect((await handler(upload(dive, 'cross-site'))).status).toBe(403);
  expect((await handler(upload(dive, 'same-origin', 'text/plain'))).status).toBe(415);
  expect((await handler(upload('{"dives":[]}'))).status).toBe(400);
  expect(upstreamCalls).toBe(0);
});
