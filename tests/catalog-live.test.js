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
const discovery = require('../lib/discovery');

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
  assert.match(work.source_id, /^(gutenberg|openlibrary|anilist|mangadex|wattpad):/);
  const domainsBySource = {
    gutenberg: /^https:\/\/(www\.)?gutenberg\.org\//,
    openlibrary: /^https:\/\/(www\.)?openlibrary\.org\//,
    anilist: /^https:\/\/anilist\.co\//,
    mangadex: /^https:\/\/mangadex\.org\//,
    wattpad: /^https:\/\/(www\.)?wattpad\.com\//,
  };
  const sourcePrefix = work.source_id.split(':')[0];
  assert.match(work.source_url, domainsBySource[sourcePrefix]);
  console.log(`Fonte usada no teste: ${result.provider}; título: ${work.title}; autor: ${work.author}`);
});

test('texto público real é carregado e dividido sem gerar conteúdo', { timeout: 70000 }, async (t) => {
  if (process.env.LIVE_API_TESTS !== '1') {
    t.skip('Defina LIVE_API_TESTS=1 para executar a verificação externa.');
    return;
  }
  discovery.importWork({
    title: 'Pride and Prejudice', altTitle: '', author: 'Jane Austen', description: '', coverUrl: '', genres: ['Romance'],
    isAdult: false, sourceId: 'gutenberg:1342', sourceUrl: 'https://www.gutenberg.org/ebooks/1342',
    contentUrl: 'https://www.gutenberg.org/ebooks/1342.txt.utf-8', sourceDownloads: 208430,
    language: 'en', status: 'Completed', type: 'Novel', chapters: [],
  });
  const novel = db.prepare("SELECT id FROM novels WHERE slug = 'pride-and-prejudice'").get();
  const result = await discovery.ensureChapters(novel.id);
  assert.equal(result.ok, true, result.error);
  assert.ok(result.chapters > 10);
  const first = db.prepare('SELECT content FROM chapters WHERE novel_id = ? AND number = 1').get(novel.id);
  assert.ok(first.content.length > 1000);
  assert.ok(!first.content.includes('*** END OF THE PROJECT GUTENBERG'));
  console.log(`Leitura pública validada: ${result.chapters} capítulos reais importados.`);
});

test.after(() => {
  db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});
