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
