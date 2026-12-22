'use strict';
/**
 * Seed inicial do catálogo no Worker (somente quando o banco está vazio):
 * usa as obras reais verificáveis de static-data/books.js — nunca copia
 * capas protegidas nem inventa títulos/sinopses.
 */
const { db } = require('./db');
const discovery = require('./discovery');

function seedStaticCatalog() {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM novels').get();
  if (existing && existing.count > 0) return { skipped: true, added: 0, total: existing.count };

  const books = require('../static-data/books.js');
  let added = 0;
  for (const book of books || []) {
    try {
      const isGutenberg = !!book.gutenbergId;
      const provider = book.provider || (isGutenberg ? 'Project Gutenberg' : '');
      const sourceId = book.sourceId || (isGutenberg ? `gutenberg:${book.gutenbergId}` : `local:${book.slug}`);
      const sourceUrl = book.sourceUrl || (isGutenberg ? `https://www.gutenberg.org/ebooks/${book.gutenbergId}` : '');
      const contentUrl = isGutenberg ? `https://www.gutenberg.org/ebooks/${book.gutenbergId}.txt.utf-8` : '';
      const result = discovery.importWork({
        title: book.title,
        altTitle: '',
        author: book.author || 'Autor desconhecido',
        description: book.description || '',
        coverUrl: book.coverUrl || '',
        genres: Array.isArray(book.genres) ? book.genres : [],
        isAdult: !!book.isAdult,
        sourceId,
        sourceUrl,
        contentUrl,
        sourceDownloads: 0,
        provider,
        sourceUpdatedAt: null,
        language: book.language || 'en',
        status: book.status || (isGutenberg ? 'Completed' : 'Ongoing'),
        type: book.type || 'Novel',
        chapters: [],
      });
      if (result.created) added += 1;
    } catch (error) {
      console.error('[seed] falha ao importar obra:', book && book.slug, error && error.message);
    }
  }
  return { skipped: false, added, total: db.prepare('SELECT COUNT(*) AS count FROM novels').get().count };
}

module.exports = { seedStaticCatalog };
