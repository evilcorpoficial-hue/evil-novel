'use strict';
/**
 * Capa alternativa gerada localmente (SVG tipográfico original) para obras
 * cuja API não forneceu capa ou cuja imagem externa falhou ao carregar.
 * Nenhuma imagem protegida é copiada: o desenho é composto apenas por
 * gradientes, formas geométricas e os metadados factuais da obra.
 */

const TYPE_LABELS = {
  'Novel': 'NOVEL',
  'Light Novel': 'LIGHT NOVEL',
  'Web Novel': 'WEB NOVEL',
  'Original': 'ORIGINAL',
  'Manga': 'MANGÁ',
  'Manhwa': 'MANHWA',
  'Manhua': 'MANHUA',
  'Fanfic': 'FANFIC',
  'Comic': 'QUADRINHOS',
};

const PALETTES = [
  { a: '#190f2e', b: '#3b1d6e', accent: '#f0abfc', soft: '#c4b5fd' },
  { a: '#2b0f18', b: '#7f1d1d', accent: '#fca5a5', soft: '#fecaca' },
  { a: '#07201f', b: '#115e59', accent: '#5eead4', soft: '#99f6e4' },
  { a: '#0f172a', b: '#1e3a8a', accent: '#93c5fd', soft: '#bfdbfe' },
  { a: '#241306', b: '#92400e', accent: '#fcd34d', soft: '#fde68a' },
  { a: '#210b2c', b: '#86198f', accent: '#f5d0fe', soft: '#fae8ff' },
  { a: '#0c1f14', b: '#166534', accent: '#86efac', soft: '#bbf7d0' },
  { a: '#1f1720', b: '#9d174d', accent: '#fbcfe8', soft: '#fce7f3' },
];

function hashString(value) {
  let hash = 2166136261;
  const text = String(value || '');
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function escapeXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  }[ch]));
}

function wrapText(text, maxChars, maxLines) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    if (word.length > maxChars) {
      let rest = word;
      while (rest.length > maxChars) {
        lines.push(rest.slice(0, maxChars - 1) + '…');
        rest = rest.slice(maxChars - 1);
      }
      current = rest;
    } else {
      current = word;
    }
    if (lines.length >= maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (!lines.length) lines.push('Obra sem título');
  if (lines.length === maxLines) {
    const consumed = lines.join(' ').length;
    const original = words.join(' ').length;
    if (consumed < original - 1) {
      const last = lines[maxLines - 1];
      lines[maxLines - 1] = last.length > 1 ? last.slice(0, -1).trimEnd() + '…' : '…';
    }
  }
  return lines;
}

function renderAltCover(novel = {}) {
  const title = String(novel.title || novel.slug || 'Obra sem título').trim();
  const author = String(novel.author_name || novel.author || 'Autor desconhecido').trim();
  const type = String(novel.type || 'Novel').trim();
  const typeLabel = TYPE_LABELS[type] || type.toUpperCase();
  const isAdult = !!novel.is_adult || !!novel.isAdult;
  const palette = PALETTES[hashString(`${title}|${type}`) % PALETTES.length];
  const lines = wrapText(title, 17, 4);
  const fontSize = lines.length <= 2 ? 44 : lines.length === 3 ? 37 : 31;
  const lineHeight = Math.round(fontSize * 1.14);
  const titleBlockHeight = lines.length * lineHeight;
  const startY = 300 - Math.round(titleBlockHeight / 2) + fontSize;
  const titleLines = lines.map((line, index) =>
    `<text x="38" y="${startY + index * lineHeight}" fill="#ffffff" font-family="Georgia, 'Times New Roman', serif" font-size="${fontSize}" font-weight="700">${escapeXml(line)}</text>`
  ).join('');
  const authorLine = wrapText(author, 30, 1)[0];
  const ghost = escapeXml(title.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1).toUpperCase() || 'E');
  const adultBadge = isAdult
    ? `<g transform="translate(302 34)"><rect width="64" height="30" rx="8" fill="#dc2626"/><text x="32" y="20" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-size="14" font-weight="700">18+</text></g>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600" viewBox="0 0 400 600" role="img" aria-label="Capa alternativa de ${escapeXml(title)}">
  <title>${escapeXml(title)} — capa alternativa</title>
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${palette.a}"/>
      <stop offset="1" stop-color="${palette.b}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.85" cy="0.12" r="0.75">
      <stop offset="0" stop-color="${palette.accent}" stop-opacity="0.34"/>
      <stop offset="1" stop-color="${palette.accent}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.55" stop-color="#000000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.42"/>
    </linearGradient>
    <clipPath id="frame"><rect width="400" height="600" rx="0"/></clipPath>
  </defs>
  <g clip-path="url(#frame)">
    <rect width="400" height="600" fill="url(#bg)"/>
    <rect width="400" height="600" fill="url(#glow)"/>
    <circle cx="342" cy="468" r="128" fill="none" stroke="${palette.accent}" stroke-opacity="0.22" stroke-width="1.5"/>
    <circle cx="342" cy="468" r="92" fill="none" stroke="${palette.soft}" stroke-opacity="0.16" stroke-width="1"/>
    <circle cx="342" cy="468" r="56" fill="${palette.accent}" fill-opacity="0.08"/>
    <path d="M-20 540 L420 250 L420 300 L-20 590 Z" fill="${palette.accent}" fill-opacity="0.07"/>
    <path d="M-20 585 L420 295 L420 312 L-20 602 Z" fill="${palette.soft}" fill-opacity="0.10"/>
    <text x="386" y="520" text-anchor="end" fill="${palette.accent}" fill-opacity="0.10" font-family="Georgia, serif" font-size="210" font-weight="700">${ghost}</text>
    <rect width="400" height="600" fill="url(#fade)"/>
    <rect x="38" y="47" width="4" height="18" rx="2" fill="${palette.accent}"/>
    <text x="50" y="61" fill="#ffffff" fill-opacity="0.86" font-family="Arial, sans-serif" font-size="11" font-weight="700" letter-spacing="2.6">EVIL NOVEL</text>
    <text x="38" y="104" fill="${palette.accent}" font-family="Arial, sans-serif" font-size="12" font-weight="700" letter-spacing="2">${escapeXml(typeLabel)}</text>
    <rect x="38" y="122" width="52" height="3" rx="1.5" fill="${palette.accent}"/>
    ${titleLines}
    <line x1="38" y1="482" x2="362" y2="482" stroke="#ffffff" stroke-opacity="0.18" stroke-width="1"/>
    <text x="38" y="514" fill="#ffffff" fill-opacity="0.82" font-family="Arial, sans-serif" font-size="14" font-weight="600">${escapeXml(authorLine)}</text>
    <text x="38" y="558" fill="${palette.soft}" fill-opacity="0.78" font-family="Arial, sans-serif" font-size="9" font-weight="700" letter-spacing="2.2">CAPA ALTERNATIVA · EVIL NOVEL</text>
    ${adultBadge}
  </g>
</svg>`;
}

module.exports = { renderAltCover, wrapText, escapeXml, TYPE_LABELS };
