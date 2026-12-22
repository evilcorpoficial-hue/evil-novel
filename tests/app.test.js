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
