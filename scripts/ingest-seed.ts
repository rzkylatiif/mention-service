import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { config } from '../src/config';

const here = dirname(fileURLToPath(import.meta.url));

async function main() {
  const raw = await readFile(join(here, '..', 'db', 'seed_mentions.json'), 'utf8');
  const res = await fetch(
    `http://localhost:${config.port}/internal/mentions/bulk`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: raw,
    },
  );
  console.log('status', res.status);
  console.log(await res.json());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
