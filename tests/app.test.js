'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'evil-novel-test-'));
process.env.DATA_DIR = tempDir;
process.env.SESSION_SECRET = 'test-secret-with-at-least-32-random-characters';
process.env.CATALOG_PROVIDER = 'gutendex';
process.env.NODE_ENV = 'test';

const app = require('../server');
const { db, now } = require('../lib/db');
const discovery = require('../lib/discovery');
const accessSignals = require('../lib/access-signals');
const catalog = require('../lib/catalog-provider');
const { hashPassword } = require('../lib/auth');
const squidgeFixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'squidgeworld-naruto.html'), 'utf8');
const portkeyFixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'portkey-search.html'), 'utf8');
const mediaMinerFixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'mediaminer-search.html'), 'utf8');
const mediaMinerAdultFixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'mediaminer-adult.html'), 'utf8');
const novelPingCleanFixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'novelping-clean.html'), 'utf8');
const novelPingAdultFixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'novelping-adult.html'), 'utf8');

let server;
let base;
let novel;
let chapter;
let cookie = '';

async function request(route, options = {}) {
  return fetch(base + route, { redirect: 'manual', ...options });
}

function registerPayload(extra = {}) {
  return new URLSearchParams({ email: 'reader@example.com', password: 'reader-password', display_name: 'Leitor Teste', role: 'reader', ...extra });
}

test.before(async () => {
  const imported = discovery.importWork({
    title: 'Pride and Prejudice', altTitle: '', author: 'Jane Austen', description: 'Obra real usada como fixture bibliográfica.',
    coverUrl: '', genres: ['Romance'], isAdult: false, sourceId: 'openlibrary:OL66554W',
    sourceUrl: 'https://openlibrary.org/works/OL66554W', contentUrl: '', sourceDownloads: 0,
    language: 'eng', status: 'Completed', type: 'Novel', chapters: [],
  });
  const info = db.prepare(`INSERT INTO novels (slug, title, author_name, description, status, type, published, updated_at)
    VALUES ('xss-fixture', 'Capítulo de teste', 'Autor Teste', '', 'Ongoing', 'Novel', 1, ?)`).run(now());
  novel = db.prepare('SELECT * FROM novels WHERE id = ?').get(Number(info.lastInsertRowid));
  const chapterInfo = db.prepare(`INSERT INTO chapters (novel_id, number, title, content, status, published_at, updated_at)
    VALUES (?, 1, 'Payload escapado', ?, 'published', ?, ?)`)
    .run(novel.id, '<img src=x onerror=alert(1)> & texto\nnova linha', now(), now());
  chapter = db.prepare('SELECT * FROM chapters WHERE id = ?').get(Number(chapterInfo.lastInsertRowid));
  assert.ok(imported.novelId);
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => {
  if (server) server.close();
  db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('health e home renderizam com catálogo e layout novo', async () => {
  const health = await request('/api/health');
  assert.equal(health.status, 200);
  assert.equal((await health.json()).ok, true);
  const home = await request('/');
  const html = await home.text();
  assert.equal(home.status, 200);
  assert.match(html, /Histórias <em>reais\.<\/em>/);
  assert.match(html, /Pride and Prejudice/);
  assert.match(html, /Open Library/);
  assert.match(html, /id="novels-section"/);
  assert.match(html, /\/covers\/alt\/pride-and-prejudice\.svg/);
  assert.match(html, /SquidgeWorld Archive/);
  assert.match(html, /Portkey Archive/);
  assert.match(html, /MediaMiner/);
});

test('capa alternativa SVG é gerada para obras sem capa da API', async () => {
  const response = await request('/covers/alt/pride-and-prejudice.svg');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^image\/svg\+xml/);
  const svg = await response.text();
  assert.match(svg, /^<svg/);
  assert.match(svg, /Pride and Prejudice/);
  assert.match(svg, /Jane Austen/);
  const missing = await request('/covers/alt/nao-existe.svg');
  assert.equal(missing.status, 404);
});

test('API pública lista títulos persistidos com fonte verificável', async () => {
  const response = await request('/api/titles?q=Pride');
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.count, 1);
  assert.equal(data.titles[0].title, 'Pride and Prejudice');
  assert.equal(data.titles[0].author, 'Jane Austen');
  assert.match(data.titles[0].source_url, /^https:\/\/openlibrary\.org\//);
});

test('registro Gutenberg da mesma obra habilita a fonte de leitura pública', () => {
  discovery.importWork({
    title: 'Pride and Prejudice', altTitle: '', author: 'Jane Austen', description: '', coverUrl: '', genres: ['Romance'],
    isAdult: false, sourceId: 'gutenberg:1342', sourceUrl: 'https://www.gutenberg.org/ebooks/1342',
    contentUrl: 'https://www.gutenberg.org/ebooks/1342.txt.utf-8', sourceDownloads: 208430,
    language: 'en', status: 'Completed', type: 'Novel', chapters: [],
  });
  const row = db.prepare("SELECT source_id, content_url FROM novels WHERE slug = 'pride-and-prejudice'").get();
  assert.equal(row.source_id, 'gutenberg:1342');
  assert.match(row.content_url, /^https:\/\/www\.gutenberg\.org\//);
});

test('capítulo escapa HTML armazenado e preserva quebras de linha', async () => {
  const response = await request(`/book/${novel.slug}/chapter-1`);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'));
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt; &amp; texto<br>nova linha/);
});

test('cadastro bloqueia redirect scheme-relative e cria sessão', async () => {
  const response = await request('/register', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: registerPayload({ next: '//attacker.example' }),
  });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/');
  cookie = response.headers.get('set-cookie')?.split(';')[0] || '';
  assert.match(cookie, /layista_session=/);
});

test('comentários de capítulo: criar, listar, responder e curtir', async () => {
  const created = await request('/ajax/comments', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ target: 'chapter', id: chapter.id, body: 'Comentário real do capítulo' }),
  });
  assert.equal(created.status, 200);
  const createdData = await created.json();
  const listed = await request(`/ajax/comments?target=chapter&id=${chapter.id}`);
  const listData = await listed.json();
  assert.match(listData.html, /Comentário real do capítulo/);

  const reply = await request('/ajax/comments', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ target: 'chapter', id: chapter.id, parentId: createdData.id, body: 'Resposta ao comentário' }),
  });
  assert.equal(reply.status, 200);
  const like = await request(`/ajax/comments/${createdData.id}/like`, { method: 'POST', headers: { Cookie: cookie } });
  assert.equal((await like.json()).likes, 1);
  const updated = await (await request(`/ajax/comments?target=chapter&id=${chapter.id}`)).json();
  assert.match(updated.html, /Resposta ao comentário/);
});

test('concluir download remove cópia, nunca a obra ou o histórico', async () => {
  await request(`/book/${novel.slug}/chapter-1`, { headers: { Cookie: cookie } });
  const downloaded = await request('/ajax/download', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ novelId: novel.id }),
  });
  assert.equal(downloaded.status, 200);
  const finished = await request('/ajax/download/finish', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ novelId: novel.id }),
  });
  assert.equal(finished.status, 200);
  assert.ok(db.prepare('SELECT id FROM novels WHERE id = ?').get(novel.id));
  assert.ok(db.prepare('SELECT user_id FROM history WHERE novel_id = ?').get(novel.id));
  assert.equal(db.prepare('SELECT user_id FROM downloads WHERE novel_id = ?').get(novel.id), undefined);
});

test('requisições cross-site de escrita são rejeitadas', async () => {
  const response = await request('/ajax/bookmark', {
    method: 'POST', headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ novelId: novel.id }),
  });
  assert.equal(response.status, 403);
});

test('divisor de texto reconhece capítulos sem gerar conteúdo', () => {
  const sample = '*** START OF THE PROJECT GUTENBERG EBOOK TEST ***\nPrefácio\n\nChapter I.\nTexto do primeiro capítulo com palavras suficientes.\n\nChapter II.\nTexto do segundo capítulo com palavras suficientes.\n*** END OF THE PROJECT GUTENBERG EBOOK TEST ***';
  const chapters = discovery.splitBookText(sample);
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].title, 'Chapter I.');
  assert.match(chapters[1].content, /segundo capítulo/);
});

test('SquidgeWorld e Portkey: parser offline, normalização, +18 e busca filtrada', async () => {
  assert.ok(catalog.ALL_SOURCES.includes('squidgeworld'));
  assert.ok(catalog.ALL_SOURCES.includes('portkey'));
  assert.match(catalog.PROVIDER_NAME, /SquidgeWorld Archive/);
  assert.match(catalog.PROVIDER_NAME, /Portkey Archive/);

  // SquidgeWorld: página pública de tag com 2 cards reais (Teen e Explicit)
  const cards = catalog.parseSquidgeWorldWorksHtml(squidgeFixture);
  assert.deepEqual(cards.map(c => c.id), [72514, 85425]);
  assert.deepEqual(cards[0].fandoms, ['Naruto']);
  assert.equal(cards[0].rating, 'teen');
  assert.equal(cards[0].complete, true);
  assert.equal(cards[0].language, 'en');
  assert.equal(cards[0].words, 5707);
  assert.equal(cards[0].chapters, 1);
  assert.equal(cards[0].kudos, 79);
  assert.equal(cards[0].hits, 488);
  assert.ok(cards[0].tags.includes('Fluff'));
  assert.equal(cards[1].rating, 'explicit');
  assert.equal(cards[1].ratingLabel, 'Explicit');
  assert.equal(cards[1].complete, true);

  const squidgeWorks = cards.map(catalog.normalizeSquidgeWorld);
  const cleanCard = squidgeWorks[0];
  assert.equal(cleanCard.source_id, 'squidgeworld:72514');
  assert.equal(cleanCard.source_url, 'https://squidgeworld.org/works/72514');
  assert.equal(cleanCard.provider, 'SquidgeWorld Archive');
  assert.equal(cleanCard.type, 'Fanfic');
  assert.equal(cleanCard.is_adult, false);
  assert.equal(cleanCard.status, 'Completed');
  assert.equal(cleanCard.language, 'en');
  assert.equal(cleanCard.source_updated_at, '2023-10-08T00:00:00.000Z');
  assert.equal(cleanCard.alt_title, 'Naruto');
  assert.match(cleanCard.description, /Five times Naruto/);
  assert.equal(cleanCard.year, 2023);
  const explicitCard = squidgeWorks[1];
  assert.equal(explicitCard.source_id, 'squidgeworld:85425');
  assert.equal(explicitCard.is_adult, true);
  assert.ok(explicitCard.genres.includes('Fanfic'));
  assert.ok(explicitCard.genres.includes('Adulto (+18)'));
  assert.ok(!explicitCard.genres.includes('Infantojuvenil'));
  assert.equal(explicitCard.source_updated_at, '2020-06-12T00:00:00.000Z');

  // Portkey: busca HTML real com 1 NC17 e 1 PG13
  const stories = catalog.parsePortkeySearchHtml(portkeyFixture);
  assert.deepEqual(stories.map(s => s.id), [8159, 4565]);
  assert.equal(stories[0].rating, 'NC17');
  assert.equal(stories[1].rating, 'PG13');
  const portkeyWorks = stories.map(catalog.normalizePortkey);
  assert.equal(portkeyWorks[0].source_id, 'portkey:8159');
  assert.equal(portkeyWorks[0].title, 'All Roads Lead Back: Take2');
  assert.equal(portkeyWorks[0].author, 'pandiesboxx');
  assert.equal(portkeyWorks[0].is_adult, true);
  assert.equal(portkeyWorks[0].source_url, 'https://portkey-archive.org/story/8159/');
  assert.equal(portkeyWorks[0].provider, 'Portkey Archive');
  assert.equal(portkeyWorks[0].type, 'Fanfic');
  assert.ok(portkeyWorks[0].genres.includes('Adulto (+18)'));
  assert.equal(portkeyWorks[0].alt_title, 'Harry Potter · Harry & Hermione');
  assert.equal(portkeyWorks[0].source_updated_at, '2009-01-01T00:00:00.000Z');
  assert.equal(portkeyWorks[1].source_id, 'portkey:4565');
  assert.equal(portkeyWorks[1].is_adult, false);
  assert.ok(!portkeyWorks[1].genres.includes('Adulto (+18)'));

  // MediaMiner: busca HTML real com cards livres (T) e cards +18 (X = NC17)
  assert.ok(catalog.ALL_SOURCES.includes('mediaminer'));
  assert.match(catalog.PROVIDER_NAME, /MediaMiner/);
  const mediaCards = catalog.parseMediaMinerSearchHtml(mediaMinerFixture);
  assert.equal(mediaCards.length, 15);
  assert.equal(mediaCards[0].id, 174600);
  assert.equal(mediaCards[0].title, 'The Golden Prince and His Blossom');
  assert.equal(mediaCards[0].author, 'WhiteKnight20');
  assert.equal(mediaCards[0].rating, 'T');
  assert.match(mediaCards[0].ratingLabel, /^T - Teen/);
  assert.deepEqual(mediaCards[0].fandoms, ['Naruto']);
  assert.deepEqual(mediaCards[0].genres, ['Drama', 'Fantasy', 'Romance']);
  assert.deepEqual(mediaCards[0].types, ['Alternate Universe']);
  assert.equal(mediaCards[0].updated, 'July 18, 2026 18:05 PDT');
  assert.equal(mediaCards[0].chapters, 2);
  assert.equal(mediaCards[0].words, 610);
  assert.equal(mediaCards[0].visits, 201);
  assert.match(mediaCards[0].summary, /political royal AU/);

  const mediaWorks = mediaCards.map(catalog.normalizeMediaMiner);
  const cleanMedia = mediaWorks[0];
  assert.equal(cleanMedia.source_id, 'mediaminer:174600');
  assert.equal(cleanMedia.source_url, 'https://www.mediaminer.org/fanfic/s/naruto-fan-fiction/the-golden-prince-and-his-blossom/174600');
  assert.equal(cleanMedia.provider, 'MediaMiner');
  assert.equal(cleanMedia.type, 'Fanfic');
  assert.equal(cleanMedia.is_adult, false);
  assert.equal(cleanMedia.status, 'Ongoing');
  assert.equal(cleanMedia.language, 'en');
  assert.equal(cleanMedia.alt_title, 'Naruto');
  assert.equal(cleanMedia.source_updated_at, '2026-07-19T01:05:00.000Z');
  assert.equal(cleanMedia.source_downloads, 201);
  assert.equal(cleanMedia.year, 2026);
  assert.ok(cleanMedia.genres.includes('Fanfic'));
  assert.ok(!cleanMedia.genres.includes('Adulto (+18)'));

  const mediaAdultCards = catalog.parseMediaMinerSearchHtml(mediaMinerAdultFixture);
  assert.equal(mediaAdultCards.length, 15);
  assert.equal(mediaAdultCards[0].id, 173946);
  assert.equal(mediaAdultCards[0].rating, 'X');
  assert.match(mediaAdultCards[0].ratingLabel, /^X - Adult/);
  assert.deepEqual(mediaAdultCards[0].fandoms, ['Twilight', 'Harry Potter - Series']);
  assert.equal(mediaAdultCards[0].words, 23800);
  assert.equal(mediaAdultCards[0].visits, 12100);
  const adultMedia = catalog.normalizeMediaMiner(mediaAdultCards[0]);
  assert.equal(adultMedia.source_id, 'mediaminer:173946');
  assert.equal(adultMedia.is_adult, true);
  assert.ok(adultMedia.genres.includes('Adulto (+18)'));
  assert.ok(adultMedia.genres.includes('BL'));
  assert.ok(adultMedia.genres.includes('Fanfic'));
  assert.equal(adultMedia.alt_title, 'Twilight · Harry Potter - Series');
  assert.equal(adultMedia.source_updated_at, '2026-03-02T04:35:00.000Z');
  assert.equal(adultMedia.source_downloads, 12100);

  // Busca e agregação com fetch mockado (sem rede): apelidos, filtros +18 e cache de metadados
  const originalFetch = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (input) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
      calls.push(url);
      if (url.hostname !== 'squidgeworld.org') throw new Error(`Host inesperado no teste: ${url.hostname}`);
      const tag = decodeURIComponent(url.pathname.replace(/^\/tags\//, '').replace(/\/works$/, ''));
      if (tag.toLowerCase() === 'zzzznotagzzzz') {
        return new Response('not found', { status: 404, headers: { 'Content-Type': 'text/html' } });
      }
      return new Response(squidgeFixture, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    };

    const byAlias = await catalog.searchSquidgeWorld({ query: 'witcher', limit: 5 });
    assert.equal(byAlias.works.length, 2);
    assert.equal(byAlias.total, 2);
    assert.equal(byAlias.provider, 'SquidgeWorld Archive');
    const aliasPath = decodeURIComponent(calls[0].pathname);
    assert.equal(aliasPath, '/tags/Wied\u017amin | The Witcher - All Media Types/works');
    assert.equal(calls[0].searchParams.get('work_search[sort_column]'), 'kudos_count');
    assert.equal(calls[0].searchParams.get('work_search[sort_direction]'), 'desc');
    assert.equal(calls[0].searchParams.getAll('include_work_search[rating_ids][]').length, 0);

    // metadados do card ficam em cache: getWorkDetails não baixa a página de texto da obra
    const callsBeforeDetails = calls.length;
    const details = await catalog.getWorkDetails('squidgeworld:85425');
    assert.equal(details.ok, true);
    assert.equal(details.work.source_id, 'squidgeworld:85425');
    assert.equal(details.work.is_adult, true);
    assert.match(details.description, /When Butsuma/);
    assert.equal(calls.length, callsBeforeDetails);
    const missingDetails = await catalog.getWorkDetails('squidgeworld:999999');
    assert.equal(missingDetails.ok, false);
    assert.equal(calls.length, callsBeforeDetails);

    const clean = await catalog.searchSquidgeWorld({ query: 'witcher', includeAdult: false, limit: 5 });
    assert.deepEqual(clean.works.map(w => w.source_id), ['squidgeworld:72514']);
    assert.equal(clean.total, 1);
    assert.ok(clean.works.every(w => !w.is_adult));

    const explicitOnly = await catalog.searchSquidgeWorld({ query: 'witcher', adultOnly: true, limit: 5 });
    assert.deepEqual(explicitOnly.works.map(w => w.source_id), ['squidgeworld:85425']);
    assert.ok(explicitOnly.works.every(w => w.is_adult));
    const explicitCall = calls[calls.length - 1];
    assert.deepEqual(explicitCall.searchParams.getAll('include_work_search[rating_ids][]'), ['1063754175']);

    const unknown = await catalog.searchSquidgeWorld({ query: 'zzzznotagzzzz', limit: 3 });
    assert.deepEqual(unknown.works, []);
    assert.equal(unknown.total, 0);
    assert.ok(calls.some(u => decodeURIComponent(u.pathname).includes('zzzznotagzzzz')));

    const skipTypes = await catalog.searchSquidgeWorld({ query: 'witcher', types: ['Novel'], limit: 3 });
    assert.deepEqual(skipTypes.works, []);

    const aggregate = await catalog.searchWorks({ query: 'witcher', types: ['Fanfic'], sources: ['squidgeworld'], limit: 4 });
    assert.equal(aggregate.ok, true);
    assert.deepEqual(aggregate.providers, ['SquidgeWorld Archive']);
    assert.equal(aggregate.works.length, 2);
    assert.ok(aggregate.works.every(w => w.source_id.startsWith('squidgeworld:')));

    // MediaMiner: busca HTML filtrada por rating e metadados em cache
    globalThis.fetch = async (input) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
      calls.push(url);
      if (url.hostname !== 'www.mediaminer.org') throw new Error(`Host inesperado no teste: ${url.hostname}`);
      const rate = url.searchParams.get('rate');
      const html = rate === 'X' || rate === 'YX' ? mediaMinerAdultFixture : mediaMinerFixture;
      return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    };
    const mmAll = await catalog.searchMediaMiner({ query: 'Naruto', limit: 4 });
    assert.equal(mmAll.provider, 'MediaMiner');
    assert.equal(mmAll.works.length, 4);
    assert.ok(mmAll.works.some(w => w.is_adult));
    assert.ok(mmAll.works.some(w => !w.is_adult));
    const mmAllCalls = calls.slice(-2);
    assert.equal(mmAllCalls[0].searchParams.get('srch'), 'Naruto');
    assert.equal(mmAllCalls[0].searchParams.get('srcht'), 'srchb');
    assert.deepEqual(mmAllCalls.map(u => u.searchParams.get('rate')), ['AT', 'YX']);

    const mmClean = await catalog.searchMediaMiner({ query: 'Naruto', includeAdult: false, limit: 6 });
    assert.equal(mmClean.works.length, 6);
    assert.ok(mmClean.works.every(w => !w.is_adult));
    assert.equal(calls[calls.length - 1].searchParams.get('rate'), 'AY');

    const mmAdult = await catalog.searchMediaMiner({ query: 'Harry', adultOnly: true, limit: 5 });
    assert.equal(mmAdult.works.length, 5);
    assert.ok(mmAdult.works.every(w => w.is_adult));
    assert.equal(calls[calls.length - 1].searchParams.get('rate'), 'X');
    assert.ok(mmAdult.works.some(w => w.source_id === 'mediaminer:173946'));

    const mmCallsBeforeDetails = calls.length;
    const mmDetails = await catalog.getWorkDetails('mediaminer:174600');
    assert.equal(mmDetails.ok, true);
    assert.equal(mmDetails.work.source_id, 'mediaminer:174600');
    assert.equal(mmDetails.work.is_adult, false);
    assert.match(mmDetails.description, /political royal AU/);
    assert.equal(calls.length, mmCallsBeforeDetails);
    const mmMissingDetails = await catalog.getWorkDetails('mediaminer:999999');
    assert.equal(mmMissingDetails.ok, false);
    assert.equal(calls.length, mmCallsBeforeDetails);

    const mmAggregate = await catalog.searchWorks({ query: 'Naruto', types: ['Fanfic'], sources: ['mediaminer'], limit: 6 });
    assert.equal(mmAggregate.ok, true);
    assert.deepEqual(mmAggregate.providers, ['MediaMiner']);
    assert.equal(mmAggregate.works.length, 6);
    assert.ok(mmAggregate.works.every(w => w.source_id.startsWith('mediaminer:')));

    // Portkey: filtro de rating na busca + normalização/agregação
    globalThis.fetch = async (input) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
      calls.push(url);
      if (url.hostname !== 'portkey-archive.org') throw new Error(`Host inesperado no teste: ${url.hostname}`);
      return new Response(portkeyFixture, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    };
    const portkeyClean = await catalog.searchPortkey({ query: 'love', includeAdult: false, limit: 10 });
    assert.deepEqual(portkeyClean.works.map(w => w.source_id), ['portkey:4565']);
    assert.ok(!portkeyClean.works[0].is_adult);
    const portkeyCleanUrl = calls[calls.length - 1];
    assert.equal(portkeyCleanUrl.searchParams.get('title'), 'love');
    assert.equal(portkeyCleanUrl.searchParams.get('sort'), 'words-desc');
    assert.ok(portkeyCleanUrl.searchParams.getAll('rating[]').includes('pg13'));
    assert.ok(!portkeyCleanUrl.searchParams.getAll('rating[]').includes('nc17'));

    const portkeyAdult = await catalog.searchPortkey({ query: 'love', adultOnly: true, limit: 10 });
    assert.deepEqual(portkeyAdult.works.map(w => w.source_id), ['portkey:8159']);
    assert.ok(portkeyAdult.works.every(w => w.is_adult));
    assert.deepEqual(calls[calls.length - 1].searchParams.getAll('rating[]'), ['nc17']);

    const portkeyAggregate = await catalog.searchWorks({ query: 'love', types: ['Fanfic'], sources: ['portkey'], adultOnly: true, limit: 4 });
    assert.equal(portkeyAggregate.ok, true);
    assert.deepEqual(portkeyAggregate.providers, ['Portkey Archive']);
    assert.equal(portkeyAggregate.works.length, 1);
    assert.equal(portkeyAggregate.works[0].source_id, 'portkey:8159');
    assert.equal(portkeyAggregate.works[0].is_adult, true);

    // getWorkDetails Portkey consulta apenas a API JSON de metadados (/meta/)
    globalThis.fetch = async (input) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
      calls.push(url);
      return new Response(JSON.stringify({
        result: 'success',
        story: {
          id: 9168, title: 'Big girls cry', author: 'Rosali', rating: 'PG13',
          summary: 'Sinopse pública vinda da API de metadados.', genres: ['Drama', 'Romance'],
          pairing: 'Harry & Hermione', publish_date: 1474502400, update_date: 1476316800,
          word_count: 3659, chapter_count: 2, status: 'in_progress',
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const meta = await catalog.getWorkDetails('portkey:9168');
    assert.equal(meta.ok, true);
    assert.equal(meta.work.source_id, 'portkey:9168');
    assert.equal(meta.work.is_adult, false);
    assert.equal(meta.work.source_url, 'https://portkey-archive.org/story/9168/');
    assert.match(meta.description, /Sinopse pública/);
    const metaCall = calls[calls.length - 1];
    assert.equal(metaCall.hostname, 'portkey-archive.org');
    assert.equal(metaCall.pathname, '/api/v1/story/9168/meta/');

    // SquidgeWorld sob desafio Anubis: detecta, não tenta burlar e evita novas requisições
    globalThis.fetch = async (input) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
      calls.push(url);
      if (url.hostname !== 'squidgeworld.org') throw new Error(`Host inesperado no teste: ${url.hostname}`);
      return new Response(
        '<!doctype html><html><head><title>Making sure you&#39;re not a bot!</title><link rel="stylesheet" href="/.within.website/x/xess/xess.min.css"></head></html>',
        { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
      );
    };
    const callsBeforeChallenge = calls.length;
    await assert.rejects(
      () => catalog.searchSquidgeWorld({ query: 'uniqueanubistestzzz', limit: 3 }),
      /anti-bot|Anubis/i,
    );
    assert.equal(calls.length, callsBeforeChallenge + 1);
    await assert.rejects(
      () => catalog.searchSquidgeWorld({ query: 'uniqueanubistestzzz2', limit: 3 }),
      /anti-bot|Anubis/i,
    );
    assert.equal(calls.length, callsBeforeChallenge + 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('NovelPing: parser offline, contexto +18, busca permitida sem /book/ e agregação', async () => {
  assert.ok(catalog.ALL_SOURCES.includes('novelping'));
  assert.equal(catalog.ALL_SOURCES.length, 9);
  assert.match(catalog.PROVIDER_NAME, /NovelPing/);

  // Cards reais das páginas de busca limpa (3 cards + sidebar/paginação armadilha)
  const cleanCards = catalog.parseNovelPingCards(novelPingCleanFixture);
  assert.equal(cleanCards.length, 3);
  assert.ok(cleanCards.every(c => c.slug !== 'sidebar-trap-title'));
  assert.equal(cleanCards[0].slug, 'harry-potter-the-system-made-me-a-tyrant-setting-up-shop-at-hogwarts');
  assert.equal(cleanCards[0].title, 'Harry Potter: The System Made Me a Tyrant, Setting Up Shop at Hogwarts');
  assert.equal(cleanCards[0].author, 'Greyhoundss');
  assert.equal(cleanCards[1].author, 'Manga_Empire');
  assert.equal(cleanCards[2].author, 'Biting Brussels Sprout');
  assert.match(cleanCards[0].coverUrl, /^https:\/\/images\.novelping\.com\/novel_200_89\/.+\.jpg\?v=1792914142230$/);
  assert.equal(cleanCards[0].latestChapter, "Chapter 341: Malfoy's Choice");
  assert.equal(cleanCards[0].complete, false);
  assert.equal(cleanCards[0].hot, false);
  assert.equal(cleanCards[2].hot, true);
  assert.equal(catalog.novelPingPageTotal(novelPingCleanFixture), 220);

  // Página adulta real (4 cards; o selo +18 vem do contexto, nunca do título)
  const adultCards = catalog.parseNovelPingCards(novelPingAdultFixture);
  assert.equal(adultCards.length, 4);
  assert.ok(adultCards.every(c => c.slug !== 'sidebar-trap-title'));
  assert.equal(adultCards[0].title, 'Harry Potter: Ero World');
  assert.equal(adultCards[0].author, 'Light_novel_addict');
  assert.equal(adultCards[1].title, "Harry Potter: Se'x Oriented Hogwarts");
  assert.equal(adultCards[1].author, 'SmutDxddy');
  assert.equal(adultCards[2].complete, true);
  assert.equal(adultCards[2].author, 'TheFanficGOD');
  assert.equal(catalog.novelPingPageTotal(novelPingAdultFixture), 0);

  // Normalização: card adulto só recebe selo +18 se o contexto for adulto
  const cleanNorm = catalog.normalizeNovelPing(cleanCards[0], { isAdult: false, type: 'Fanfic', genres: ['FAN-FICTION'] });
  assert.equal(cleanNorm.source_id, 'novelping:harry-potter-the-system-made-me-a-tyrant-setting-up-shop-at-hogwarts');
  assert.equal(cleanNorm.source_url, 'https://novelping.com/book/harry-potter-the-system-made-me-a-tyrant-setting-up-shop-at-hogwarts');
  assert.equal(cleanNorm.provider, 'NovelPing');
  assert.equal(cleanNorm.type, 'Fanfic');
  assert.equal(cleanNorm.is_adult, false);
  assert.equal(cleanNorm.status, 'Ongoing');
  assert.equal(cleanNorm.content_url, '');
  assert.equal(cleanNorm.language, 'en');
  assert.equal(cleanNorm.cover_url, cleanCards[0].coverUrl);
  assert.match(cleanNorm.description, /NovelPing/);
  assert.ok(cleanNorm.genres.includes('Literatura'));
  assert.ok(cleanNorm.genres.includes('Fanfic'));
  assert.ok(!cleanNorm.genres.includes('Adulto (+18)'));
  const adultTitledButCleanContext = catalog.normalizeNovelPing(adultCards[0], { isAdult: false, type: 'Fanfic', genres: ['FAN-FICTION'] });
  assert.equal(adultTitledButCleanContext.is_adult, false);
  assert.ok(!adultTitledButCleanContext.genres.includes('Adulto (+18)'));
  const adultNorm = catalog.normalizeNovelPing(adultCards[0], { isAdult: true, type: 'Fanfic', genres: ['FAN-FICTION'] });
  assert.equal(adultNorm.is_adult, true);
  assert.ok(adultNorm.genres.includes('Adulto (+18)'));
  assert.equal(catalog.normalizeNovelPing(adultCards[2], { isAdult: true, type: 'Fanfic' }).status, 'Completed');

  // Busca com fetch mockado: só rotas permitidas, nunca /book/ nem /author/
  const originalFetch = globalThis.fetch;
  const calls = [];
  const respond = (url) => {
    if (url.hostname !== 'novelping.com') throw new Error(`Host inesperado no teste: ${url.hostname}`);
    if (url.pathname.startsWith('/book/') || url.pathname.startsWith('/author/')) {
      throw new Error(`Rota proibida pelo robots.txt acessada: ${url.pathname}`);
    }
    const allowed = url.pathname === '/search'
      || /^\/novelping-genres\/[a-z0-9-]+$/i.test(url.pathname)
      || /^\/sort\/[a-z0-9-]+$/i.test(url.pathname);
    if (!allowed) throw new Error(`Rota fora da lista permitida: ${url.pathname}`);
    const isAdult = url.pathname === '/novelping-genres/adult'
      || (url.searchParams.getAll('genres').includes('ADULT') && !url.searchParams.has('genres_exclude'));
    return new Response(isAdult ? novelPingAdultFixture : novelPingCleanFixture, {
      status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  };
  try {
    globalThis.fetch = async (input) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
      calls.push(url);
      return respond(url);
    };

    const clean = await catalog.searchNovelPing({
      query: 'harry potter', genreTerm: 'fanfiction', includeAdult: false, types: ['Fanfic'], limit: 10,
    });
    assert.equal(clean.provider, 'NovelPing');
    assert.equal(clean.works.length, 3);
    assert.equal(clean.total, 220);
    assert.ok(clean.works.every(w => w.is_adult === false && w.type === 'Fanfic' && w.provider === 'NovelPing'));
    assert.ok(clean.works.every(w => !w.genres.includes('Adulto (+18)')));
    const cleanCall = calls[calls.length - 1];
    assert.equal(cleanCall.pathname, '/search');
    assert.equal(cleanCall.searchParams.get('keyword'), 'harry potter');
    assert.deepEqual(cleanCall.searchParams.getAll('genres'), ['FAN-FICTION']);
    assert.equal(cleanCall.searchParams.get('genre_mode'), 'AND');
    assert.equal(cleanCall.searchParams.get('genres_exclude'), 'ADULT');

    // Busca limpa genérica: sempre inclui gêneros (12 no máximo) além de genres_exclude=ADULT
    calls.length = 0;
    const genericClean = await catalog.searchNovelPing({ includeAdult: false, limit: 5 });
    const genericCall = calls[calls.length - 1];
    assert.equal(genericCall.pathname, '/search');
    const genericGenres = genericCall.searchParams.getAll('genres');
    assert.equal(genericGenres.length, 12);
    assert.equal(new Set(genericGenres).size, 12);
    assert.ok(!genericGenres.includes('ADULT'));
    assert.equal(genericCall.searchParams.get('genre_mode'), 'OR');
    assert.equal(genericCall.searchParams.get('genres_exclude'), 'ADULT');
    assert.equal(genericCall.searchParams.get('sort'), 'LASTEST');
    assert.equal(genericClean.works.length, 3);

    // Somente +18 sem termo usa a rota adulta permitida
    calls.length = 0;
    const adultOnly = await catalog.searchNovelPing({ adultOnly: true, includeAdult: true, limit: 10 });
    assert.equal(adultOnly.works.length, 4);
    assert.ok(adultOnly.works.every(w => w.is_adult === true && w.genres.includes('Adulto (+18)')));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].pathname, '/novelping-genres/adult');
    assert.equal(calls[0].searchParams.get('sort'), 'LASTEST');

    // Gênero "erótico"/ADULT força o modo adulto
    calls.length = 0;
    const adultGenre = await catalog.searchNovelPing({ genreTerm: 'erotic', includeAdult: true, limit: 10 });
    assert.equal(adultGenre.works.length, 4);
    assert.ok(adultGenre.works.every(w => w.is_adult === true));
    assert.equal(calls[0].pathname, '/novelping-genres/adult');

    // Fanfic +18 usa genres=FAN-FICTION + genres=ADULT com AND
    calls.length = 0;
    const adultFanfic = await catalog.searchNovelPing({
      query: 'harry potter', types: ['Fanfic'], includeAdult: true, adultOnly: true, limit: 10,
    });
    assert.equal(adultFanfic.works.length, 4);
    assert.ok(adultFanfic.works.every(w => w.is_adult && w.type === 'Fanfic'));
    assert.deepEqual(calls[calls.length - 1].searchParams.getAll('genres'), ['FAN-FICTION', 'ADULT']);
    assert.equal(calls[calls.length - 1].searchParams.get('genre_mode'), 'AND');
    assert.ok(!calls[calls.length - 1].searchParams.has('genres_exclude'));

    // Misto: consulta limpa + adulta intercala resultados e deduplica promovendo +18
    calls.length = 0;
    const both = await catalog.searchNovelPing({
      query: 'harry potter', genreTerm: 'fanfiction', types: ['Fanfic'], includeAdult: true, limit: 12,
    });
    assert.equal(calls.length, 2);
    assert.equal(both.works.length, 7);
    assert.equal(new Set(both.works.map(w => w.source_id)).size, 7);
    assert.equal(both.works.filter(w => w.is_adult).length, 4);
    assert.equal(both.works.filter(w => !w.is_adult).length, 3);

    // O mesmo card visto em contexto limpo e adulto prevalece com selo +18
    calls.length = 0;
    globalThis.fetch = async (input) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
      calls.push(url);
      if (url.hostname !== 'novelping.com') throw new Error(`Host inesperado: ${url.hostname}`);
      return new Response(novelPingCleanFixture, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    };
    const promoted = await catalog.searchNovelPing({
      query: 'promocao contexto', genreTerm: 'fanfiction', types: ['Fanfic'], includeAdult: true, limit: 12,
    });
    assert.equal(promoted.works.length, 3);
    assert.ok(promoted.works.every(w => w.is_adult === true && w.genres.includes('Adulto (+18)')));

    // Metadados ficam em cache: getWorkDetails não baixa a página /book/
    globalThis.fetch = async (input) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
      calls.push(url);
      return respond(url);
    };
    calls.length = 0;
    const details = await catalog.getWorkDetails(clean.works[0].source_id);
    assert.equal(details.ok, true);
    assert.equal(details.work.source_id, clean.works[0].source_id);
    assert.match(details.description, /NovelPing/);
    assert.equal(calls.length, 0);
    const missing = await catalog.getWorkDetails('novelping:nao-visto-nunca');
    assert.equal(missing.ok, false);
    assert.equal(calls.length, 0);

    // Agregação multi-fonte: NovelPing só devolve resultados compatíveis com o filtro
    calls.length = 0;
    const aggClean = await catalog.searchWorks({
      query: 'agregado limpo unico', types: ['Fanfic'], sources: ['novelping'], includeAdult: false, limit: 6,
    });
    assert.equal(aggClean.ok, true);
    assert.deepEqual(aggClean.providers, ['NovelPing']);
    assert.equal(aggClean.works.length, 3);
    assert.ok(aggClean.works.every(w => w.source_id.startsWith('novelping:') && w.is_adult === false && w.type === 'Fanfic'));

    const aggAdult = await catalog.searchWorks({
      query: 'agregado adulto unico', types: ['Fanfic'], sources: ['novelping'], adultOnly: true, limit: 6,
    });
    assert.equal(aggAdult.ok, true);
    assert.deepEqual(aggAdult.providers, ['NovelPing']);
    assert.equal(aggAdult.works.length, 4);
    assert.ok(aggAdult.works.every(w => w.is_adult === true && w.genres.includes('Adulto (+18)')));
    for (const url of calls) {
      assert.equal(url.hostname, 'novelping.com');
      assert.ok(!String(url.pathname).startsWith('/book/'));
      assert.ok(!String(url.pathname).startsWith('/author/'));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

let manhwaWork;
let fanficWork;
let comicWork;
let xssManhua;

test('novos tipos de obra, +18 e metadados de fonte são persistidos e filtráveis', async () => {
  manhwaWork = discovery.importWork({
    title: 'Fixture Manhwa Adulto', altTitle: '', author: 'Autor Real', description: 'Fixture de manhwa +18.',
    coverUrl: '', genres: ['Ação', 'Adulto (+18)'], isAdult: true, sourceId: 'anilist:990001',
    sourceUrl: 'https://anilist.co/manga/990001', contentUrl: '', sourceDownloads: 42,
    provider: 'AniList', sourceUpdatedAt: '2026-01-02T03:04:05.000Z',
    language: 'ko', status: 'Ongoing', type: 'Manhwa', chapters: [],
  });
  fanficWork = discovery.importWork({
    title: 'Fixture Fanfic Livre', altTitle: '', author: 'Autora Real', description: 'Fixture de fanfic.',
    coverUrl: '', genres: ['Romance'], isAdult: false, sourceId: 'wattpad:990002',
    sourceUrl: 'https://www.wattpad.com/story/990002', contentUrl: '', sourceDownloads: 7,
    provider: 'Wattpad', sourceUpdatedAt: '2026-01-03T00:00:00.000Z',
    language: 'en', status: 'Ongoing', type: 'Fanfic', chapters: [],
  });
  comicWork = discovery.importWork({
    title: 'Fixture Quadrinho Real', altTitle: '', author: 'Quadrinista Real', description: 'Fixture de quadrinho.',
    coverUrl: '', genres: ['Aventura'], isAdult: false, sourceId: 'mangadex:990003',
    sourceUrl: 'https://mangadex.org/title/990003', contentUrl: '', sourceDownloads: 9,
    provider: 'MangaDex', sourceUpdatedAt: '2026-01-04T00:00:00.000Z',
    language: 'ja', status: 'Ongoing', type: 'Comic', chapters: [],
  });
  assert.ok(manhwaWork.novelId && fanficWork.novelId && comicWork.novelId);

  const stored = db.prepare('SELECT type, is_adult, provider, source_updated_at, source_url FROM novels WHERE id = ?').get(manhwaWork.novelId);
  assert.equal(stored.type, 'Manhwa');
  assert.equal(stored.is_adult, 1);
  assert.equal(stored.provider, 'AniList');
  assert.match(stored.source_updated_at, /^2026-01-02/);
  assert.equal(stored.source_url, 'https://anilist.co/manga/990001');

  const health = await (await request('/api/health')).json();
  assert.ok(health.types.includes('Manhwa'));
  assert.ok(health.types.includes('Fanfic'));
  assert.ok(health.sources.includes('anilist'));
  assert.ok(health.sources.includes('wattpad'));

  const manhwas = await (await request('/api/titles?type=Manhwa')).json();
  assert.ok(manhwas.titles.length >= 1);
  assert.ok(manhwas.titles.every(t => t.type === 'Manhwa'));
  const adult = manhwas.titles.find(t => t.title === 'Fixture Manhwa Adulto');
  assert.equal(adult.is_adult, 1);
  assert.equal(adult.provider, 'AniList');
  assert.ok(adult.source_updated_at);

  const adultOnly = await (await request('/api/titles?type=Manhwa&adult=1')).json();
  assert.equal(adultOnly.titles.length, 1);
  assert.equal(adultOnly.titles[0].title, 'Fixture Manhwa Adulto');

  const clean = await (await request('/api/titles?type=Fanfic&adult=0')).json();
  assert.equal(clean.titles.length, 1);
  assert.equal(clean.titles[0].title, 'Fixture Fanfic Livre');

  const badType = await request('/api/titles?type=Invalido');
  assert.equal(badType.status, 400);
  assert.match((await badType.json()).error, /Tipo inválido/);

  const browseRes = await request('/sort/updates?type=Manhwa');
  const browseHtml = await browseRes.text();
  assert.equal(browseRes.status, 200);
  assert.match(browseHtml, /Fixture Manhwa Adulto/);
  assert.match(browseHtml, /adult-chip/);
  assert.ok(!browseHtml.includes('Fixture Fanfic Livre'));
});

test('SquidgeWorld, Portkey e MediaMiner: importação, fonte, selo +18 e capa alternativa', async () => {
  const squidge = discovery.importWork({
    title: 'Fixture Fanfic SquidgeWorld', altTitle: 'Naruto', author: 'Autora Squidge',
    description: 'Metadados públicos da página de tag do SquidgeWorld.',
    coverUrl: '', genres: ['Fanfic', 'Adulto (+18)'], isAdult: true, sourceId: 'squidgeworld:777001',
    sourceUrl: 'https://squidgeworld.org/works/777001', contentUrl: '', sourceDownloads: 321,
    provider: 'SquidgeWorld Archive', sourceUpdatedAt: '2024-05-01T00:00:00.000Z',
    language: 'en', status: 'Completed', type: 'Fanfic', chapters: [],
  });
  const portkey = discovery.importWork({
    title: 'Fixture Fanfic Portkey', altTitle: 'Harry Potter · Harry & Hermione', author: 'Autor Portkey',
    description: 'Metadados públicos da API de metadados do Portkey Archive.',
    coverUrl: '', genres: ['Romance', 'Fanfic', 'Adulto (+18)'], isAdult: true, sourceId: 'portkey:777002',
    sourceUrl: 'https://portkey-archive.org/story/777002/', contentUrl: '', sourceDownloads: 654,
    provider: 'Portkey Archive', sourceUpdatedAt: '2008-05-01T00:00:00.000Z',
    language: 'en', status: 'Ongoing', type: 'Fanfic', chapters: [],
  });
  const mediaMiner = discovery.importWork({
    title: 'Fixture Fanfic MediaMiner', altTitle: 'Harry Potter - Series', author: 'Autor MediaMiner',
    description: 'Metadados públicos dos cards de busca do MediaMiner.',
    coverUrl: '', genres: ['Romance', 'Fanfic', 'Adulto (+18)'], isAdult: true, sourceId: 'mediaminer:777003',
    sourceUrl: 'https://www.mediaminer.org/fanfic/s/harry-potter-series-fan-fiction/fixture/777003',
    contentUrl: '', sourceDownloads: 432, provider: 'MediaMiner',
    sourceUpdatedAt: '2025-06-01T00:00:00.000Z', language: 'en', status: 'Ongoing', type: 'Fanfic', chapters: [],
  });
  assert.ok(squidge.novelId && portkey.novelId && mediaMiner.novelId);

  const health = await (await request('/api/health')).json();
  assert.ok(health.sources.includes('squidgeworld'));
  assert.ok(health.sources.includes('portkey'));
  assert.ok(health.sources.includes('mediaminer'));
  assert.match(health.catalog, /SquidgeWorld Archive/);
  assert.match(health.catalog, /Portkey Archive/);
  assert.match(health.catalog, /MediaMiner/);

  const row = db.prepare('SELECT slug, type, is_adult, provider, source_url, language FROM novels WHERE id = ?').get(squidge.novelId);
  assert.equal(row.type, 'Fanfic');
  assert.equal(row.is_adult, 1);
  assert.equal(row.provider, 'SquidgeWorld Archive');
  assert.equal(row.language, 'en');
  assert.equal(row.source_url, 'https://squidgeworld.org/works/777001');

  const page = await request(`/book/${row.slug}`);
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /SquidgeWorld Archive/);
  assert.match(html, /adult-badge/);
  assert.ok(html.includes(`/covers/alt/${row.slug}.svg`));
  const cover = await request(`/covers/alt/${row.slug}.svg`);
  assert.equal(cover.status, 200);
  assert.match(await cover.text(), /Fixture Fanfic SquidgeWorld/);

  const portkeyRow = db.prepare('SELECT slug, provider, source_url FROM novels WHERE id = ?').get(portkey.novelId);
  assert.equal(portkeyRow.provider, 'Portkey Archive');
  assert.equal(portkeyRow.source_url, 'https://portkey-archive.org/story/777002/');
  const portkeyPage = await request(`/book/${portkeyRow.slug}`);
  const portkeyHtml = await portkeyPage.text();
  assert.equal(portkeyPage.status, 200);
  assert.match(portkeyHtml, /Portkey Archive/);
  assert.match(portkeyHtml, /adult-badge/);
  assert.ok(portkeyHtml.includes(`/covers/alt/${portkeyRow.slug}.svg`));

  const mediaMinerRow = db.prepare('SELECT slug, provider, source_url, is_adult FROM novels WHERE id = ?').get(mediaMiner.novelId);
  assert.equal(mediaMinerRow.provider, 'MediaMiner');
  assert.equal(mediaMinerRow.is_adult, 1);
  assert.equal(mediaMinerRow.source_url, 'https://www.mediaminer.org/fanfic/s/harry-potter-series-fan-fiction/fixture/777003');
  const mediaMinerPage = await request(`/book/${mediaMinerRow.slug}`);
  const mediaMinerHtml = await mediaMinerPage.text();
  assert.equal(mediaMinerPage.status, 200);
  assert.match(mediaMinerHtml, /MediaMiner/);
  assert.match(mediaMinerHtml, /adult-badge/);
  assert.ok(mediaMinerHtml.includes(`/covers/alt/${mediaMinerRow.slug}.svg`));
  const mediaMinerCover = await request(`/covers/alt/${mediaMinerRow.slug}.svg`);
  assert.equal(mediaMinerCover.status, 200);
  assert.match(await mediaMinerCover.text(), /Fixture Fanfic MediaMiner/);

  const listed = await (await request('/api/titles?q=Fixture%20Fanfic%20SquidgeWorld')).json();
  assert.equal(listed.count, 1);
  assert.equal(listed.titles[0].provider, 'SquidgeWorld Archive');
  assert.equal(listed.titles[0].is_adult, 1);
  const cleanFanfics = await (await request('/api/titles?type=Fanfic&adult=0')).json();
  assert.ok(!cleanFanfics.titles.some(t => t.source_id.startsWith('squidgeworld:')));
  assert.ok(!cleanFanfics.titles.some(t => t.source_id.startsWith('portkey:')));
  assert.ok(!cleanFanfics.titles.some(t => t.source_id.startsWith('mediaminer:')));
});

test('NovelPing: ficha de metadados com link oficial, filtros +18 e atualização diária 06:00', async () => {
  const cleanPing = discovery.importWork({
    title: 'Fixture NovelPing Limpa', altTitle: '', author: 'Autora NovelPing',
    description: 'Obra catalogada no NovelPing. A sinopse e os capítulos estão disponíveis na ficha oficial da fonte.',
    coverUrl: '', genres: ['Fanfic', 'Romance'], isAdult: false, sourceId: 'novelping:fixture-limpa',
    sourceUrl: 'https://novelping.com/book/fixture-limpa', contentUrl: '', sourceDownloads: 9000002,
    provider: 'NovelPing', sourceUpdatedAt: '2026-12-01T00:00:00.000Z', language: 'en',
    status: 'Ongoing', type: 'Fanfic', chapters: [],
  });
  const adultPing = discovery.importWork({
    title: 'Fixture NovelPing Adulta', altTitle: '', author: 'Autor NovelPing',
    description: 'Obra catalogada no NovelPing. A sinopse e os capítulos estão disponíveis na ficha oficial da fonte.',
    coverUrl: '', genres: ['Fanfic', 'Adulto (+18)'], isAdult: true, sourceId: 'novelping:fixture-adulta',
    sourceUrl: 'https://novelping.com/book/fixture-adulta', contentUrl: '', sourceDownloads: 9000001,
    provider: 'NovelPing', sourceUpdatedAt: '2026-12-01T00:00:00.000Z', language: 'en',
    status: 'Completed', type: 'Fanfic', chapters: [],
  });
  assert.ok(cleanPing.novelId && adultPing.novelId);

  const health = await (await request('/api/health')).json();
  assert.ok(health.sources.includes('novelping'));
  assert.equal(health.sources.length, 9);
  assert.match(health.catalog, /NovelPing/);

  const home = await (await request('/')).text();
  assert.match(home, /NovelPing/);
  assert.match(home, /Leitura sem cadastro/);
  assert.ok(!home.includes('Criar conta gratuita'));

  const cleanRow = db.prepare('SELECT id, slug, type, is_adult, provider, source_url, content_url FROM novels WHERE id = ?').get(cleanPing.novelId);
  const adultRow = db.prepare('SELECT slug, type, is_adult, provider, source_url FROM novels WHERE id = ?').get(adultPing.novelId);
  assert.equal(cleanRow.is_adult, 0);
  assert.equal(adultRow.is_adult, 1);
  assert.equal(cleanRow.provider, 'NovelPing');
  assert.equal(cleanRow.source_url, 'https://novelping.com/book/fixture-limpa');
  assert.equal(cleanRow.content_url, null);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM chapters WHERE novel_id = ?').get(cleanRow.id).c, 0);

  // Ficha pública, sem login, com aviso de metadados e link direto para a fonte oficial
  const hyperlink = await request(`/book/${cleanRow.slug}`);
  const cleanHtml = await hyperlink.text();
  assert.equal(hyperlink.status, 200);
  assert.match(cleanHtml, /NovelPing/);
  assert.match(cleanHtml, /catálogo de metadados verificados/);
  assert.match(cleanHtml, /sem intermediários/);
  assert.ok(cleanHtml.includes('href="https://novelping.com/book/fixture-limpa"'));
  assert.match(cleanHtml, /Ver na fonte oficial/);
  assert.match(cleanHtml, /na fonte oficial/);
  assert.ok(!cleanHtml.includes('/chapter-1'));
  assert.ok(!/Entre<\/a> para/.test(cleanHtml));
  assert.ok(!cleanHtml.includes('adult-badge'));
  const adultPage = await request(`/book/${adultRow.slug}`);
  const adultHtml = await adultPage.text();
  assert.equal(adultPage.status, 200);
  assert.match(adultHtml, /adult-badge/);
  assert.ok(adultHtml.includes('href="https://novelping.com/book/fixture-adulta"'));

  // Filtros "Somente +18" / "Sem +18" na listagem, busca e endpoints AJAX
  const onlySort = await request('/sort/updates?adult=only');
  const onlyHtml = await onlySort.text();
  assert.equal(onlySort.status, 200);
  assert.match(onlyHtml, /Fixture NovelPing Adulta/);
  assert.ok(!onlyHtml.includes('Fixture NovelPing Limpa'));
  assert.match(onlyHtml, /value="only"\s+selected/);
  assert.match(onlyHtml, /Somente \+18/);
  assert.match(onlyHtml, /Sem \+18/);

  const cleanSort = await request('/sort/updates?adult=clean');
  const cleanSortHtml = await cleanSort.text();
  assert.equal(cleanSort.status, 200);
  assert.match(cleanSortHtml, /Fixture NovelPing Limpa/);
  assert.ok(!cleanSortHtml.includes('Fixture NovelPing Adulta'));
  assert.match(cleanSortHtml, /value="clean"\s+selected/);

  const cleanSearch = await request('/search?keyword=Fixture%20NovelPing&adult=clean');
  const cleanSearchHtml = await cleanSearch.text();
  assert.equal(cleanSearch.status, 200);
  assert.match(cleanSearchHtml, /Fixture NovelPing Limpa/);
  assert.ok(!cleanSearchHtml.includes('Fixture NovelPing Adulta'));
  assert.match(cleanSearchHtml, /Sem \+18/);

  const onlySearch = await request('/search?keyword=Fixture%20NovelPing&adult=only');
  const onlySearchHtml = await onlySearch.text();
  assert.equal(onlySearch.status, 200);
  assert.match(onlySearchHtml, /Fixture NovelPing Adulta/);
  assert.ok(!onlySearchHtml.includes('Fixture NovelPing Limpa'));

  const hotClean = await (await request('/ajax/hot-novels?adult=clean&genre=all')).text();
  assert.match(hotClean, /Fixture NovelPing Limpa/);
  assert.ok(!hotClean.includes('Fixture NovelPing Adulta'));
  const hotAdult = await (await request('/ajax/hot-novels?adult=only&genre=all')).text();
  assert.match(hotAdult, /Fixture NovelPing Adulta/);
  assert.ok(!hotAdult.includes('Fixture NovelPing Limpa'));
  const latestClean = await (await request('/ajax/latest-novels?adult=clean&genre=all')).text();
  assert.ok(!latestClean.includes('Fixture NovelPing Adulta'));

  const titlesClean = await (await request('/api/titles?q=Fixture%20NovelPing&adult=clean')).json();
  assert.equal(titlesClean.count, 1);
  assert.equal(titlesClean.titles[0].title, 'Fixture NovelPing Limpa');
  const titlesAdult = await (await request('/api/titles?q=Fixture%20NovelPing&adult=only')).json();
  assert.equal(titlesAdult.count, 1);
  assert.equal(titlesAdult.titles[0].title, 'Fixture NovelPing Adulta');

  // Atualização diária às 06:00 em America/Sao_Paulo (09:00 UTC) e cron do Worker
  assert.equal(discovery.nextDailySync(new Date('2026-12-28T02:00:00.000Z')).toISOString(), '2026-12-28T09:00:00.000Z');
  assert.equal(discovery.nextDailySync(new Date('2026-12-28T08:59:59.000Z')).toISOString(), '2026-12-28T09:00:00.000Z');
  assert.equal(discovery.nextDailySync(new Date('2026-12-28T09:00:00.000Z')).toISOString(), '2026-12-29T09:00:00.000Z');
  assert.equal(discovery.nextDailySync(new Date('2026-12-28T23:30:00.000Z')).toISOString(), '2026-12-29T09:00:00.000Z');
  const wrangler = fs.readFileSync(path.join(__dirname, '..', 'wrangler.jsonc'), 'utf8');
  assert.match(wrangler, /"crons"\s*:\s*\[\s*"0 9 \* \* \*"\s*\]/);
  assert.ok(!wrangler.includes('0 */12 * * *'));
});

test('acessos recorrentes são anonimizados e alimentam os sinais de priorização', async () => {
  const hashKey = accessSignals.userKeyFor({ ip: '198.51.100.77' });
  assert.match(hashKey, /^a:[0-9a-f]{16}$/);
  assert.ok(!hashKey.includes('198.51.100.77'));
  assert.equal(accessSignals.userKeyFor({ user: { id: 5 } }), 'u:5');

  // dois usuários distintos acessam a mesma obra recorrente
  assert.equal(accessSignals.recordAccess({ novelId: manhwaWork.novelId, kind: 'view', userKey: 't:user-a' }), true);
  assert.equal(accessSignals.recordAccess({ novelId: manhwaWork.novelId, kind: 'view', userKey: 't:user-a' }), false);
  assert.equal(accessSignals.recordAccess({ novelId: manhwaWork.novelId, kind: 'read', userKey: 't:user-b' }), true);

  // buscas repetidas: mesma pessoa em 2 min é deduplicada, outra pessoa soma
  assert.equal(accessSignals.recordSearch({ query: 'Manhwa Adulto', userKey: 't:user-a' }), true);
  assert.equal(accessSignals.recordSearch({ query: 'manhwa adulto', userKey: 't:user-a' }), false);
  assert.equal(accessSignals.recordSearch({ query: 'Mánhwa Adulto!', userKey: 't:user-b' }), true);

  const signals = accessSignals.getAccessSignals({ days: 45, limit: 8 });
  assert.ok(signals.queries.some(q => q.query === 'manhwa adulto' && q.hits >= 2 && q.users >= 2));
  assert.ok(signals.works.some(w => w.source_id === 'anilist:990001' && w.hits >= 2));
  assert.ok(signals.sourceIds.includes('anilist:990001'));
  assert.ok(signals.types.some(t => t.type === 'Manhwa'));
  assert.ok(signals.genres.some(g => g.slug === 'acao'));

  // rota pública registra acesso anonimizado (sem IP bruto) e renderiza selo 18+ e fonte
  const slug = db.prepare('SELECT slug FROM novels WHERE id = ?').get(manhwaWork.novelId).slug;
  const page = await request(`/book/${slug}`);
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /adult-badge/);
  assert.match(html, /AniList/);
  const viewRow = db.prepare("SELECT user_key FROM work_accesses WHERE novel_id = ? AND kind = 'view' ORDER BY id DESC LIMIT 1").get(manhwaWork.novelId);
  assert.match(viewRow.user_key, /^a:[0-9a-f]{16}$/);

  // busca instantânea mostra tipo, selo 18+ e escapa o termo
  const live = await request('/ajax/search?keyword=Fixture%20Manhwa');
  const liveHtml = await live.text();
  assert.equal(live.status, 200);
  assert.match(liveHtml, /Fixture Manhwa Adulto/);
  assert.match(liveHtml, /18\+/);
  assert.match(liveHtml, /Manhwa/);

  // favorito registra acesso vinculado à conta
  const bookmarked = await request('/ajax/bookmark', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ novelId: manhwaWork.novelId }),
  });
  assert.equal(bookmarked.status, 200);
  assert.equal((await bookmarked.json()).bookmarked, true);
  const userRow = db.prepare("SELECT id FROM users WHERE email = 'reader@example.com'").get();
  assert.ok(db.prepare("SELECT id FROM work_accesses WHERE novel_id = ? AND kind = 'bookmark' AND user_key = ?").get(manhwaWork.novelId, `u:${userRow.id}`));
});

test('busca ao vivo usa prioridades por acesso e atualiza obras recorrentes', async () => {
  const originalSearch = catalog.searchWorks;
  const originalDetails = catalog.getWorkDetails;
  let seenArgs = null;
  let detailsCalls = 0;
  try {
    catalog.getWorkDetails = async (sourceId) => {
      detailsCalls += 1;
      assert.equal(sourceId, 'anilist:990001');
      return { ok: true, description: 'Sinopse atualizada pela fonte oficial.', work: null };
    };
    catalog.searchWorks = async (args) => {
      seenArgs = args;
      return {
        ok: true, total: 1, provider: catalog.PROVIDER_NAME, providers: ['AniList'],
        works: [{
          title: 'Fixture Manhwa Adulto', author: 'Autor Real', description: 'Fixture de manhwa +18.',
          genres: ['Ação'], is_adult: true, type: 'Manhwa', source_id: 'anilist:990001',
          source_url: 'https://anilist.co/manga/990001', provider: 'AniList', verified: true,
          source_updated_at: '2026-02-01T00:00:00.000Z',
        }],
      };
    };

    const result = await discovery.searchCatalog({ query: 'Manhwa', limit: 4 });
    assert.equal(result.ok, true);
    assert.ok(result.updated >= 1);
    assert.ok(detailsCalls >= 1);
    assert.ok(seenArgs.prioritySourceIds.includes('anilist:990001'));
    assert.ok(seenArgs.priorityTypes.includes('Manhwa'));
    assert.ok(seenArgs.priorityGenres.length > 0);
    assert.ok(result.signals.works >= 1);

    const refreshed = db.prepare("SELECT description FROM novels WHERE source_id = 'anilist:990001'").get();
    assert.equal(refreshed.description, 'Sinopse atualizada pela fonte oficial.');

    const apiResponse = await request('/api/search?q=Manhwa&limit=4&type=Manhwa');
    assert.equal(apiResponse.status, 200);
    const data = await apiResponse.json();
    assert.equal(data.provider, catalog.PROVIDER_NAME);
    assert.equal(data.verified, true);
    assert.equal(data.works.length, 1);
    assert.equal(data.works[0].is_adult, true);
    assert.equal(data.works[0].type, 'Manhwa');
    assert.equal(data.works[0].provider, 'AniList');
    assert.ok(data.priority && Number.isInteger(data.updated));
    assert.ok(db.prepare("SELECT id FROM work_accesses WHERE kind = 'search' AND query = 'manhwa' LIMIT 1").get());

    // `sources` restringe a consulta a uma fonte específica e valida nomes inválidos
    const sourceSearch = await request('/api/search?q=Naruto&limit=2&type=Fanfic&sources=squidgeworld&adult=0');
    assert.equal(sourceSearch.status, 200);
    assert.deepEqual(seenArgs.sources, ['squidgeworld']);
    assert.equal(seenArgs.includeAdult, false);
    assert.equal(seenArgs.adultOnly, false);

    const mediaSearch = await request('/api/search?q=Naruto&limit=2&type=Fanfic&sources=mediaminer');
    assert.equal(mediaSearch.status, 200);
    assert.deepEqual(seenArgs.sources, ['mediaminer']);
    assert.equal(seenArgs.includeAdult, true);

    const novelPingSearch = await request('/api/search?q=Naruto&limit=2&type=Fanfic&sources=novelping&adult=clean');
    assert.equal(novelPingSearch.status, 200);
    assert.deepEqual(seenArgs.sources, ['novelping']);
    assert.equal(seenArgs.includeAdult, false);
    assert.equal(seenArgs.adultOnly, false);

    const novelPingAdult = await request('/api/search?q=Naruto&limit=2&type=Fanfic&sources=novelping&adult=only');
    assert.equal(novelPingAdult.status, 200);
    assert.deepEqual(seenArgs.sources, ['novelping']);
    assert.equal(seenArgs.includeAdult, true);
    assert.equal(seenArgs.adultOnly, true);

    const invalidSource = await request('/api/search?q=Naruto&sources=invalida');
    assert.equal(invalidSource.status, 400);
    assert.match((await invalidSource.json()).error, /Fonte inválida/);

    const invalid = await request('/api/search?q=Manhwa&type=Invalido');
    assert.equal(invalid.status, 400);

    const emptyQuery = await request('/api/search?q=a');
    assert.equal(emptyQuery.status, 400);
  } finally {
    catalog.searchWorks = originalSearch;
    catalog.getWorkDetails = originalDetails;
  }
});

test('views escapam metadados externos e bloqueiam links javascript:', async () => {
  xssManhua = discovery.importWork({
    title: '<script>alert("x")</script> Manhua Teste', altTitle: '', author: '<img src=x onerror=alert(1)>',
    description: '<svg onload=alert(2)>', coverUrl: '', genres: ['Ação'], isAdult: true,
    sourceId: 'mangadex:xss-1', sourceUrl: 'javascript:alert(3)', contentUrl: '', sourceDownloads: 0,
    provider: '<b>Fonte</b>', sourceUpdatedAt: null, language: 'ja', status: 'Ongoing', type: 'Manhua', chapters: [],
  });
  const slug = db.prepare('SELECT slug FROM novels WHERE id = ?').get(xssManhua.novelId).slug;
  const page = await request(`/book/${slug}`);
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.ok(!html.includes('<script>alert("x")</script>'));
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'));
  assert.ok(!html.includes('<svg onload=alert(2)>'));
  assert.ok(!html.includes('href="javascript:'));
  assert.match(html, /&lt;script&gt;alert/);
  assert.match(html, /Mangá|MangaDex/);

  const searchPage = await request('/search?keyword=Manhua&type=Manhua');
  const searchHtml = await searchPage.text();
  assert.equal(searchPage.status, 200);
  assert.ok(!searchHtml.includes('<script>alert("x")</script>'));
  assert.ok(!searchHtml.includes('<b>Fonte</b>'));
  assert.ok(!searchHtml.includes('href="javascript:'));
  assert.match(searchHtml, /&lt;script&gt;alert/);
});

test('painel admin mostra sinais recorrentes e obras atualizadas', async () => {
  db.prepare("INSERT INTO users (email, password_hash, display_name, role) VALUES ('admin@example.com', ?, 'Admin Teste', 'admin')")
    .run(hashPassword('admin-password'));
  const login = await request('/login', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ email: 'admin@example.com', password: 'admin-password' }),
  });
  assert.equal(login.status, 302);
  const adminCookie = login.headers.get('set-cookie')?.split(';')[0] || '';
  const res = await request('/admin', { headers: { Cookie: adminCookie } });
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(html, /Sinais de acesso recorrentes/);
  assert.match(html, /Obras atualizadas/);
  assert.match(html, /manhwa adulto/);
  assert.match(html, /Fixture Manhwa Adulto/);
  assert.match(html, /Gutendex · Open Library|Multi-fonte/);
});
