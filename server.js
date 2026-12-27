import { createHash } from 'node:crypto';

export const MAX_BYTES = 64 * 1024 * 1024;
const assets = new Map([
  ['/', 'index.html'],
  ['/app.js', 'app.js'],
  ['/style.css', 'style.css'],
  ['/pkg/divecomputer_wasm.js', 'pkg/divecomputer_wasm.js'],
  ['/pkg/divecomputer_wasm_bg.wasm', 'pkg/divecomputer_wasm_bg.wasm'],
]);

const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; frame-ancestors 'none'; base-uri 'none'",
  'Permissions-Policy': 'bluetooth=(self)',
  'X-Content-Type-Options': 'nosniff',
};

const json = (body, status = 200) => Response.json(body, { status, headers });

export function createHandler({ url, apiKey, send = fetch }) {
  const endpoint = new URL(`${url.replace(/\/+$/, '')}/api/v1/imports?apply=true`);
  if (!['https:', 'http:'].includes(endpoint.protocol) || endpoint.username || endpoint.password || new URL(url).search || new URL(url).hash) {
    throw new Error('OPENDIVING_URL must be an HTTP(S) base URL without credentials, query or fragment.');
  }
  if (!apiKey?.trim()) throw new Error('Set OPENDIVING_API_KEY.');

  return async request => {
    const path = new URL(request.url).pathname;
    if (path !== '/api/sync') {
      const asset = assets.get(path);
      if (!asset || request.method !== 'GET') return json({ error: 'Not found.' }, 404);
      const file = Bun.file(new URL(`./public/${asset}`, import.meta.url));
      return await file.exists() ? new Response(file, { headers }) : json({ error: 'Missing Wasm assets. Run bun run assets.' }, 503);
    }
    if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
    const site = request.headers.get('Sec-Fetch-Site');
    if (site && site !== 'same-origin') return json({ error: 'Use the sync page on this origin.' }, 403);
    if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
      return json({ error: 'Send a DiveJSON document as application/json.' }, 415);
    }

    let text;
    try {
      text = await request.text();
      if (Buffer.byteLength(text) > MAX_BYTES) return json({ error: 'Download exceeds the 64 MiB import limit.' }, 413);
      const document = JSON.parse(text);
      if (!Array.isArray(document?.dives) || !document.dives.length) throw new Error();
    } catch {
      return json({ error: 'Expected a DiveJSON document with at least one dive.' }, 400);
    }

    const data = new FormData();
    data.append('file', new Blob([text], { type: 'application/json' }), 'divecomputer.divejson');
    try {
      const response = await send(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Idempotency-Key': createHash('sha256').update(text).digest('hex'),
        },
        body: data,
        redirect: 'error',
        signal: AbortSignal.timeout(120_000),
      });
      if (!response.ok) return json({ error: `OpenDiving rejected the import (HTTP ${response.status}).` }, 502);
      const result = await response.json();
      if (!Array.isArray(result.dives) || !Array.isArray(result.members)) throw new Error('Unexpected import response.');
      const outcomes = Object.create(null);
      for (const dive of result.dives) outcomes[dive.outcome] = (outcomes[dive.outcome] ?? 0) + 1;
      const refused = result.members.flatMap(member => member.refusal ? [member.refusal] : []);
      return json({ outcomes, refused });
    } catch {
      return json({ error: 'Could not confirm the import with OpenDiving. You can retry this upload.' }, 502);
    }
  };
}

if (import.meta.main) {
  const server = Bun.serve({
    hostname: process.env.HOST || '127.0.0.1',
    port: Number(process.env.PORT ?? 3000),
    maxRequestBodySize: MAX_BYTES,
    idleTimeout: 150,
    fetch: createHandler({ url: process.env.OPENDIVING_URL ?? '', apiKey: process.env.OPENDIVING_API_KEY }),
  });
  console.log(`Dive computer bridge listening on ${server.url}`);
}
