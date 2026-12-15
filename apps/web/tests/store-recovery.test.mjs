import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = (await readFile(new URL('../src/lib/api/store.ts', import.meta.url), 'utf8')).replace("import { apiUrl } from './config';", "const apiUrl = path => 'https://api.example.test' + path;");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const store = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

function storage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

test('recovery keys survive browser-state reloads and completed purchases leave pending checks', () => {
  globalThis.localStorage = storage();
  const token = store.newRecoveryToken();
  assert.match(token, /^[\w-]{43}$/);
  store.savePendingPurchase({ recoveryToken: token, productId: 'formation-decoder' });
  assert.equal(store.pendingPurchases()[0].recoveryToken, token);
  store.savePendingPurchase({ recoveryToken: token, productId: 'formation-decoder', orderId: 'order-1' });
  assert.equal(store.pendingPurchases().length, 1);
  store.completePendingPurchase(token);
  assert.deepEqual(store.pendingPurchases(), []);
});

test('unavailable storage stops checkout preparation instead of silently losing recovery', () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => { throw new Error('Storage unavailable'); } };
  assert.throws(() => store.savePendingPurchase({ recoveryToken: 'a'.repeat(43), productId: 'formation-decoder' }), /Storage unavailable/);
});

test('recovery proof is sent in a POST body and never in the URL', async () => {
  const original = globalThis.fetch;
  const token = 'a'.repeat(43);
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://api.example.test/payments/status');
    assert.equal(init.method, 'POST');
    assert.equal(init.cache, 'no-store');
    assert.deepEqual(JSON.parse(init.body), { recoveryToken: token });
    return new Response(JSON.stringify({ status: 'pending', orderId: 'order-1' }));
  };
  try { assert.equal((await store.getOrderStatus(token)).status, 'pending'); }
  finally { globalThis.fetch = original; }
});
