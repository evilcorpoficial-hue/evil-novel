'use strict';

/**
 * Divide o texto integral de uma obra do Project Gutenberg em capítulos.
 * Não gera conteúdo: apenas reconhece títulos já presentes no arquivo.
 */

function stripGutenberg(raw) {
  let text = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  text = text.replace(/^[\s\S]*?\*\*\*\s*START OF (?:THE |THIS )?PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i, '');
  text = text.replace(/\*\*\*\s*END OF (?:THE |THIS )?PROJECT GUTENBERG EBOOK[\s\S]*$/i, '');
  return text.trim();
}

const MINOR_WORDS = new Set([
  'a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'so', 'yet', 'of', 'in', 'on', 'at', 'to',
  'from', 'by', 'with', 'as', 'into', 'onto', 'upon', 'over', 'under', 'between', 'through',
]);

function isMostlyUpper(text) {
  const letters = String(text || '').replace(/[^A-Za-zÀ-ÿ]/g, '');
  if (letters.length < 2) return false;
  const upper = letters.replace(/[^A-ZÀ-Ý]/g, '').length;
  return upper / letters.length > 0.7;
}

function titleCase(text) {
  return String(text || '').toLowerCase().split(/\s+/).map((word, index, all) => {
    if (!word) return word;
    if (word === 'i') return 'I';
    const bare = word.replace(/[^a-z’']/g, '');
    if (index > 0 && index < all.length - 1 && /^[a-z]/.test(word) && MINOR_WORDS.has(bare)) return word;
    return word.replace(/(^|[“‘"'(\-–—])([a-zà-ÿ])/g, (match, prefix, letter) => prefix + letter.toUpperCase());
  }).join(' ');
}

function prettifyTitle(raw) {
  const title = String(raw || '').trim();
  return isMostlyUpper(title) ? titleCase(title) : title;
}

function finalizeTitle(raw) {
  let title = String(raw || '').replace(/[_*]+/g, '').replace(/\s+/g, ' ').trim();
  if (!title) return '';
  let suffix = '';
  const continuedMatch = title.match(/^(.*?)[-–—]{2,}\s*\(?continued\)?\.?\s*$/i);
  if (continuedMatch) {
    title = continuedMatch[1].trim();
    suffix = ' (continuação)';
  }
  if (isMostlyUpper(title)) title = titleCase(title);
  title = title.replace(/^[\s\-–—:;,.]+|[\s\-–—:;,.]+$/g, '');
  return (title + suffix).trim().slice(0, 160);
}

function cleanTitle(raw) {
  let title = String(raw || '').replace(/\s+/g, ' ').trim();
  title = title.replace(/^(?:CHAPTER|Chapter|BOOK|Book|PART|Part)\s+(?:\d+|[IVXLCDM]+)(?:\s*[.:!\-–—]\s*|\s+)?/i, '');
  title = title.replace(/^(?:[IVXLCDM]+|\d+)[.)]\s+/i, '');
  title = title.replace(/^(?:[IVXLCDM]+|\d+)\s+/i, '');
  title = title.replace(/^[\s[\]().\-–—:;,]+|[\s[\]().\-–—:;,]+$/g, '');
  if (!title || /^(?:[IVXLCDM]+|\d+)$/i.test(title)) return '';
  return finalizeTitle(title);
}

function cleanContent(raw) {
  let text = String(raw || '')
    .replace(/\[Illustration[^\]]*\]/gi, '')
    .replace(/\[OCR[^\]]*\]/gi, '')
    .replace(/^\s*(?:Project Gutenberg|Produced by|Transcriber|E-text prepared|HTML version|This eBook is for the use)[^\n]*$/gim, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  text = text.split('\n').filter((line, i, all) => {
    if (!/^\s*\d{1,4}\s*$/.test(line)) return true;
    const before = all[i - 1] ?? '';
    const after = all[i + 1] ?? '';
    return !(before.trim() === '' && after.trim() === '');
  }).join('\n');
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function looksLikeTitle(line) {
  const title = String(line || '').trim();
  if (title.length < 2 || title.length > 90) return false;
  if (/[.,;:]$/.test(title)) return false;
  if (/^[(_[]/.test(title)) return false;
  if (/^(?:CHAPTER|Chapter|BOOK|Book|PART|Part)\b/.test(title)) return false;
  const letters = title.replace(/[^A-Za-zÀ-ÿ]/g, '');
  if (letters.length < 2) return false;
  const upper = letters.replace(/[^A-ZÀ-Ý]/g, '').length;
  if (upper / letters.length > 0.7) return true;
  const words = title.split(/\s+/).filter(word => /[A-Za-zÀ-ÿ]/.test(word));
  if (!words.length || words.length > 12) return false;
  return words.every(word => /^[A-ZÀ-Ý“"'[(]/.test(word) || /^(?:a|an|the|of|in|on|and|or|to|for|with|at|by|from|de|da|do)$/i.test(word));
}

function locateLines(text) {
  const lines = text.split('\n');
  const offsets = [];
  let cursor = 0;
  for (const line of lines) {
    offsets.push(cursor);
    cursor += line.length + 1;
  }
  return { lines, offsets };
}

function collectMatches(text, test) {
  const { lines, offsets } = locateLines(text);
  const matches = [];
  for (let i = 0; i < lines.length; i++) {
    if (test(lines[i])) matches.push({ index: offsets[i], line: lines[i] });
  }
  return matches;
}

function splitBookText(raw, options = {}) {
  let text = stripGutenberg(raw);
  if (typeof options.startMarker === 'string' && options.startMarker) {
    const at = options.startLast ? text.lastIndexOf(options.startMarker) : text.indexOf(options.startMarker);
    if (at > 0) text = text.slice(at).trim();
  } else if (options.startMarker instanceof RegExp) {
    const flags = options.startMarker.flags.includes('g') ? options.startMarker.flags : `${options.startMarker.flags}g`;
    const re = new RegExp(options.startMarker.source, flags);
    let last = null;
    let hit;
    while ((hit = re.exec(text))) {
      last = hit;
      if (!options.startLast) break;
      if (hit[0].length === 0) re.lastIndex++;
    }
    if (last && last.index > 0) text = text.slice(last.index).trim();
  }
  if (text.length < 100) throw new Error('A fonte não forneceu um texto legível.');

  const titledChapter = collectMatches(text, line => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.length > 140) return false;
    if (!/^(?:CHAPTER|Chapter|BOOK|Book|PART|Part)\s+(?:\d+|[IVXLCDM]+)(?:\s*[.:!\-–—]\s*.*|\s+.*)?$/.test(trimmed)) return false;
    // Evita linhas de "Extracts" como "BOOK I. (_Folio_), CHAPTER I. ...".
    if (/^(?:BOOK|Book|PART|Part)\b/.test(trimmed) && /\bCHAPTER\b/i.test(trimmed)) return false;
    return true;
  });
  const bareChapter = collectMatches(text, line => /^\s*(?:CHAPTER|Chapter|BOOK|Book|PART|Part)\s+(?:\d+|[IVXLCDM]+)\s*$/.test(line));
  const titledRoman = collectMatches(text, line => /^\s*[IVXLCDM]+\.\s+\S/.test(line) && line.trim().length <= 140);
  const bareRoman = collectMatches(text, line => /^\s*[IVXLCDM]+\.\s*$/.test(line) || /^\s{2,}[IVXLCDM]+\s*$/.test(line));
  const bareNumber = collectMatches(text, line => /^\s*\d+\.\s*$/.test(line));

  let matches = [];
  if (titledChapter.length >= 2) matches = titledChapter;
  else if (bareChapter.length >= 2) matches = bareChapter;
  else if (titledRoman.length >= 2) matches = titledRoman;
  else if (bareRoman.length >= 2) matches = bareRoman;
  else if (bareNumber.length >= 2) matches = bareNumber;
  else if (titledChapter.length === 1) matches = titledChapter;
  else if (bareChapter.length === 1) matches = bareChapter;
  else if (titledRoman.length === 1) matches = titledRoman;

  // Entradas de sumário ficam muito próximas umas das outras.
  matches = matches.filter((match, i) => {
    const next = matches[i + 1];
    if (!next) return true;
    return next.index - match.index > 400;
  });

  if (matches.length < 2) {
    return [{ number: 1, title: '', content: cleanContent(text) }];
  }

  const chapters = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index;
    const end = matches[i + 1]?.index ?? text.length;
    const section = text.slice(start, end).trim();
    const lineEnd = section.indexOf('\n');
    const heading = (lineEnd >= 0 ? section.slice(0, lineEnd) : section).trim();
    let title = cleanTitle(heading);
    let body = lineEnd >= 0 ? section.slice(lineEnd + 1) : '';
    if (!title) {
      const bodyLines = body.split('\n');
      const firstText = bodyLines.findIndex(line => line.trim());
      const nextLine = firstText >= 0 ? bodyLines[firstText + 1] : undefined;
      if (firstText >= 0 && (nextLine === undefined || nextLine.trim() === '')) {
        const rawCandidate = bodyLines[firstText].trim();
        const wrapped = /^[_*].+[_*][.,;:]?$/.test(rawCandidate);
        const continued = /[-–—]{2,}\s*_?continued_?\.?\s*$/i.test(rawCandidate);
        const innerCandidate = rawCandidate.replace(/^[_*]+|[_*]+$/g, '').trim();
        const cleanedCandidate = innerCandidate
          .replace(/[-–—]{2,}\s*_?continued_?\.?\s*$/i, '')
          .replace(/[.,;:]+$/g, '')
          .trim();
        const punctuationOk = wrapped || continued || !/[.,;:]$/.test(innerCandidate);
        if (punctuationOk && looksLikeTitle(cleanedCandidate)) {
          title = finalizeTitle(rawCandidate);
          bodyLines.splice(firstText, 1);
          body = bodyLines.join('\n');
        }
      }
    }
    const content = cleanContent(body);
    if (content.length > 30) {
      chapters.push({ number: chapters.length + 1, title, content });
    }
  }

  if (!chapters.length) {
    return [{ number: 1, title: '', content: cleanContent(text) }];
  }

  return chapters;
}

module.exports = { splitBookText, cleanTitle, cleanContent, stripGutenberg, prettifyTitle };
