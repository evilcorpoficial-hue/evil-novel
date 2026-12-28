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
  assert.match(work.source_id, /^(gutenberg|openlibrary|anilist|mangadex|wattpad|squidgeworld|portkey|mediaminer|novelping):/);
  const domainsBySource = {
    gutenberg: /^https:\/\/(www\.)?gutenberg\.org\//,
    openlibrary: /^https:\/\/(www\.)?openlibrary\.org\//,
    anilist: /^https:\/\/anilist\.co\//,
    mangadex: /^https:\/\/mangadex\.org\//,
    wattpad: /^https:\/\/(www\.)?wattpad\.com\//,
    squidgeworld: /^https:\/\/squidgeworld\.org\/works\/\d+$/,
    portkey: /^https:\/\/portkey-archive\.org\/story\/\d+\/$/,
    mediaminer: /^https:\/\/www\.mediaminer\.org\/fanfic\/s\/.+\/\d+$/,
    novelping: /^https:\/\/novelping\.com\/book\/[a-z0-9-]+$/,
  };
  const sourcePrefix = work.source_id.split(':')[0];
  assert.match(work.source_url, domainsBySource[sourcePrefix]);
  console.log(`Fonte usada no teste: ${result.provider}; título: ${work.title}; autor: ${work.author}`);
});

test('fontes underground (SquidgeWorld e Portkey) devolvem metadados verificáveis', { timeout: 90000 }, async (t) => {
  if (process.env.LIVE_API_TESTS !== '1') {
    t.skip('Defina LIVE_API_TESTS=1 para executar a verificação externa.');
    return;
  }
  const result = await catalog.searchWorks({ query: 'Naruto', types: ['Fanfic'], sources: ['squidgeworld'], limit: 4 });
  assert.equal(result.ok, true, result.error);
  assert.ok(result.works.length > 0, 'SquidgeWorld Archive não retornou obras');
  assert.ok(result.providers.includes('SquidgeWorld Archive'));
  for (const work of result.works) {
    assert.equal(work.verified, true);
    assert.equal(work.type, 'Fanfic');
    assert.equal(work.provider, 'SquidgeWorld Archive');
    assert.match(work.source_id, /^squidgeworld:\d+$/);
    assert.match(work.source_url, /^https:\/\/squidgeworld\.org\/works\/\d+$/);
  }
  const adult = await catalog.searchWorks({ query: 'Naruto', types: ['Fanfic'], sources: ['squidgeworld'], adultOnly: true, limit: 4 });
  assert.equal(adult.ok, true, adult.error);
  assert.ok(adult.works.length > 0, 'SquidgeWorld Archive não retornou obras +18');
  assert.ok(adult.works.every(work => work.is_adult === true));

  const meta = await catalog.getWorkDetails('portkey:9168');
  assert.equal(meta.ok, true);
  assert.ok(meta.work && meta.work.title.length > 2);
  assert.equal(meta.work.source_id, 'portkey:9168');
  assert.equal(meta.work.provider, 'Portkey Archive');
  assert.match(meta.work.source_url, /^https:\/\/portkey-archive\.org\/story\/9168\/$/);
  console.log(`Fontes underground validadas: ${result.works.length} fanfics SquidgeWorld + Portkey "${meta.work.title}".`);
});

test('MediaMiner devolve metadados verificáveis de fanfics multi-fandom e respeita +18', { timeout: 90000 }, async (t) => {
  if (process.env.LIVE_API_TESTS !== '1') {
    t.skip('Defina LIVE_API_TESTS=1 para executar a verificação externa.');
    return;
  }
  const result = await catalog.searchWorks({ query: 'Naruto', types: ['Fanfic'], sources: ['mediaminer'], limit: 4 });
  assert.equal(result.ok, true, result.error);
  assert.ok(result.works.length > 0, 'MediaMiner não retornou obras');
  assert.ok(result.providers.includes('MediaMiner'));
  for (const work of result.works) {
    assert.equal(work.verified, true);
    assert.equal(work.type, 'Fanfic');
    assert.equal(work.provider, 'MediaMiner');
    assert.match(work.source_id, /^mediaminer:\d+$/);
    assert.match(work.source_url, /^https:\/\/www\.mediaminer\.org\/fanfic\/s\/.+\/\d+$/);
  }
  const clean = await catalog.searchWorks({
    query: 'Naruto', types: ['Fanfic'], sources: ['mediaminer'], includeAdult: false, limit: 4,
  });
  assert.equal(clean.ok, true, clean.error);
  assert.ok(clean.works.length > 0, 'MediaMiner não retornou obras livres');
  assert.ok(clean.works.every(work => work.is_adult === false));

  const adult = await catalog.searchWorks({
    query: 'Harry', types: ['Fanfic'], sources: ['mediaminer'], adultOnly: true, limit: 4,
  });
  assert.equal(adult.ok, true, adult.error);
  assert.ok(adult.works.length > 0, 'MediaMiner não retornou obras +18');
  assert.ok(adult.works.every(work => work.is_adult === true));
  assert.ok(adult.works.every(work => work.genres.includes('Adulto (+18)')));
  console.log(`MediaMiner validado: ${result.works.length} obras livres + ${adult.works.length} obras +18.`);
});

test('NovelPing devolve novels/fanfics verificáveis sem acessar /book/ nem /author/', { timeout: 90000 }, async (t) => {
  if (process.env.LIVE_API_TESTS !== '1') {
    t.skip('Defina LIVE_API_TESTS=1 para executar a verificação externa.');
    return;
  }
  const originalFetch = globalThis.fetch;
  const novelPingUrls = [];
  globalThis.fetch = async (input, init) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    let url = null;
    try { url = new URL(raw); } catch { /* URL inválida segue para o fetch original */ }
    if (url && (url.hostname === 'novelping.com' || url.hostname.endsWith('.novelping.com'))) {
      novelPingUrls.push(url);
      if (/^\/(book|author)\//i.test(url.pathname)) {
        throw new Error(`Rota proibida do NovelPing requisitada: ${url.pathname}`);
      }
    }
    return originalFetch(input, init);
  };
  try {
    const clean = await catalog.searchWorks({
      query: 'harry potter', types: ['Fanfic'], sources: ['novelping'], includeAdult: false, limit: 4,
    });
    assert.equal(clean.ok, true, clean.error);
    assert.ok(clean.works.length > 0, 'NovelPing não retornou fanfics livres');
    assert.ok(clean.providers.includes('NovelPing'));
    for (const work of clean.works) {
      assert.equal(work.verified, true);
      assert.equal(work.type, 'Fanfic');
      assert.equal(work.provider, 'NovelPing');
      assert.equal(work.is_adult, false);
      assert.match(work.source_id, /^novelping:[a-z0-9-]+$/);
      assert.match(work.source_url, /^https:\/\/novelping\.com\/book\/[a-z0-9-]+$/);
      assert.equal(work.content_url, '');
      assert.ok(work.title.length > 2);
      assert.ok(!work.genres.includes('Adulto (+18)'));
    }

    const adult = await catalog.searchWorks({
      query: 'harry potter', types: ['Fanfic'], sources: ['novelping'], adultOnly: true, limit: 4,
    });
    assert.equal(adult.ok, true, adult.error);
    assert.ok(adult.works.length > 0, 'NovelPing não retornou fanfics +18');
    assert.ok(adult.providers.includes('NovelPing'));
    for (const work of adult.works) {
      assert.equal(work.is_adult, true);
      assert.equal(work.provider, 'NovelPing');
      assert.ok(work.genres.includes('Adulto (+18)'));
      assert.match(work.source_url, /^https:\/\/novelping\.com\/book\/[a-z0-9-]+$/);
    }

    assert.ok(novelPingUrls.length > 0, 'nenhuma chamada ao NovelPing foi observada');
    for (const url of novelPingUrls) {
      assert.equal(url.hostname, 'novelping.com');
      assert.ok(!/^\/(book|author)\//i.test(url.pathname), `rota proibida: ${url.pathname}`);
      assert.ok(
        url.pathname === '/search'
        || /^\/novelping-genres\/[a-z0-9-]+$/i.test(url.pathname)
        || /^\/sort\/[a-z0-9-]+$/i.test(url.pathname),
        `rota fora do robots.txt: ${url.pathname}`,
      );
    }
    console.log(`NovelPing validado: ${clean.works.length} fanfics livres + ${adult.works.length} fanfics +18; ${novelPingUrls.length} chamadas permitidas.`);
  } finally {
    globalThis.fetch = originalFetch;
  }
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
