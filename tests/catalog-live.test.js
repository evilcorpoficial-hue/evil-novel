'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'evil-novel-live-'));
process.env.DATA_DIR = tempDir;
process.env.SESSION_SECRET = 'live-test-secret-with-at-least-32-characters';
const catalog = require('../lib/catalog-provider');
const { db } = require('../lib/db');

test('fonte externa devolve título, autor e URL real verificáveis', { timeout: 70000 }, async (t) => {
  if (process.env.LIVE_API_TESTS !== '1') {
    t.skip('Defina LIVE_API_TESTS=1 para executar a verificação externa.');
    return;
  }
  const result = await catalog.searchWorks({ query: 'Pride and Prejudice', limit: 3 });
  assert.equal(result.ok, true, result.error);
  assert.ok(result.works.length > 0);
  const work = result.works.find(item => item.title === 'Pride and Prejudice') || result.works[0];
  assert.ok(work.title.length > 2);
  assert.ok(work.author.length > 2);
  assert.equal(work.verified, true);
  assert.match(work.source_id, /^(gutenberg|openlibrary):/);
  assert.match(work.source_url, /^https:\/\/(www\.)?(gutenberg\.org|openlibrary\.org)\//);
  console.log(`Fonte usada no teste: ${result.provider}; título: ${work.title}; autor: ${work.author}`);
});

test.after(() => {
  db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});
