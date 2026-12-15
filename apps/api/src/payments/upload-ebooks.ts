import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { storageAuthHeaders } from './storage-auth';

function loadEnv() {
  const file = resolve(process.cwd(), '.env');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)=(.*)$/);
    if (match) process.env[match[1]] ??= match[2].trim();
  }
}

async function main() {
  loadEnv();
  const base = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const headers = storageAuthHeaders();
  if (!base || !headers) throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY (or legacy SUPABASE_SERVICE_ROLE_KEY) are required.');
  const bucket = await fetch(`${base}/storage/v1/bucket/digital-products`, { headers });
  const bucketInfo = await bucket.json() as { public?: boolean; code?: string };
  if ((bucket.status === 400 && bucketInfo.code === 'NoSuchBucket') || bucket.status === 404) {
    const create = await fetch(`${base}/storage/v1/bucket`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'digital-products', name: 'digital-products', public: false }) });
    if (!create.ok) throw new Error(`Could not create private bucket (${create.status}).`);
  } else if (bucket.ok) {
    if (bucketInfo.public !== false) throw new Error('digital-products bucket is public; make it private before uploading.');
  } else throw new Error(`Could not inspect storage bucket (${bucket.status}).`);
  const names = ['formation_decoder.pdf', 'offside_finally_explained.pdf', 'yellow_card_vs_red_card.pdf', 'youre_the_manager_football_challenge.pdf'];
  for (const name of names) {
    const local = resolve(process.cwd(), 'ebooks', name);
    if (!existsSync(local)) throw new Error(`Missing ${local}`);
    const result = await fetch(`${base}/storage/v1/object/digital-products/products/${name}`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/pdf', 'x-upsert': 'true' },
      body: new Uint8Array(readFileSync(local)),
    });
    if (!result.ok) throw new Error(`Could not upload ${name} (${result.status}).`);
    console.log(`Uploaded products/${name}`);
  }
}

void main().catch((error: Error) => { console.error(error.message); process.exitCode = 1; });
