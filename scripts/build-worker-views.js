'use strict';
/**
 * Gera worker/views.generated.cjs com as funções EJS pré-compiladas.
 * Cada template recebe via destructuredLocals todos os identificadores
 * livres usados no próprio template (sem `with` e sem `eval` em runtime).
 */
const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');

const ROOT = path.join(__dirname, '..');
const VIEWS_DIR = path.join(ROOT, 'views');
const OUT_FILE = path.join(ROOT, 'worker', 'views.generated.cjs');

const KEYWORDS = new Set((
  'break case catch class const continue debugger default delete do else export extends finally for ' +
  'function if import in instanceof let new return super switch this throw try typeof var void while with ' +
  'yield async await of static get set true false null undefined'
).split(' '));

const GLOBALS = new Set((
  'Array ArrayBuffer BigInt Boolean Buffer Date Error EvalError Function Infinity Intl JSON Map Math NaN ' +
  'Number Object Promise Proxy RangeError ReferenceError Reflect RegExp Set String Symbol SyntaxError ' +
  'TypeError URIError URL URLSearchParams WeakMap WeakSet AbortController AbortSignal TextEncoder TextDecoder ' +
  'decodeURI decodeURIComponent encodeURI encodeURIComponent escape eval isFinite isNaN parseFloat parseInt ' +
  'globalThis console crypto fetch Request Response Headers structuredClone queueMicrotask setTimeout ' +
  'setInterval clearTimeout clearInterval process window document self module exports require __dirname __filename'
).split(' '));

const RESERVED = new Set(['locals', 'escapeFn', 'include', 'rethrow', '__locals', '__output', '__append']);

function walk(dir, base = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(path.join(dir, entry.name), rel));
    else if (entry.name.endsWith('.ejs')) out.push(rel);
  }
  return out.sort();
}

function tokenizeCode(code, out) {
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (c === '/' && code[i + 1] === '/') { while (i < code.length && code[i] !== '\n') i++; continue; }
    if (c === '/' && code[i + 1] === '*') { i += 2; while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) i++; i += 2; continue; }
    if (c === '\'' || c === '"') {
      const quote = c; i++;
      while (i < code.length && code[i] !== quote) { if (code[i] === '\\') i++; i++; }
      i++; continue;
    }
    if (c === '`') {
      i++;
      while (i < code.length && code[i] !== '`') {
        if (code[i] === '\\') { i += 2; continue; }
        if (code[i] === '$' && code[i + 1] === '{') {
          i += 2; let depth = 1; const start = i;
          while (i < code.length && depth > 0) {
            if (code[i] === '{') depth++;
            else if (code[i] === '}') depth--;
            if (depth > 0) i++;
          }
          tokenizeCode(code.slice(start, i), out);
          i++; continue;
        }
        i++;
      }
      i++; continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i + 1;
      while (j < code.length && /[\w$]/.test(code[j])) j++;
      out.add(code.slice(i, j));
      i = j; continue;
    }
    i++;
  }
}

function collectIdentifiers(source) {
  const ids = new Set();
  const regex = /<%([-_=]?)([\s\S]*?)[-_]?%>/g;
  let match;
  while ((match = regex.exec(source))) {
    if (match[1] === '=' || match[1] === '-' || match[1] === '_' || match[1] === '') {
      tokenizeCode(match[2], ids);
    }
  }
  return ids;
}

function compileTemplate(rel, source) {
  const tokens = collectIdentifiers(source);
  // Nunca passar identificadores reservados/globais/keywords como locals.
  let candidates = [...tokens].filter(t => !KEYWORDS.has(t) && !GLOBALS.has(t) && !RESERVED.has(t));
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const fn = ejs.compile(source, {
        client: true,
        strict: true,
        compileDebug: false,
        destructuredLocals: candidates,
        filename: rel,
      });
      return fn.toString();
    } catch (error) {
      const already = /Identifier '([^']+)' has already been declared/.exec(String(error && error.message));
      if (already && candidates.includes(already[1])) {
        candidates = candidates.filter(name => name !== already[1]);
        continue;
      }
      const reserved = /Unexpected token '([^']+)'/.exec(String(error && error.message));
      if (reserved && candidates.includes(reserved[1])) {
        candidates = candidates.filter(name => name !== reserved[1]);
        continue;
      }
      throw new Error(`Falha ao compilar ${rel}: ${error.message}`);
    }
  }
  throw new Error(`Não foi possível compilar ${rel}`);
}

function buildOutput() {
  const files = walk(VIEWS_DIR);
  const entries = [];
  for (const rel of files) {
    const key = rel.replace(/\.ejs$/, '');
    const source = fs.readFileSync(path.join(VIEWS_DIR, rel), 'utf8');
    entries.push([key, compileTemplate(rel, source)]);
  }
  const body = entries.map(([key, fnSource]) => `  ${JSON.stringify(key)}: ${fnSource.replace(/\n+$/, '')}`).join(',\n');
  const output = `'use strict';\n/* Gerado por scripts/build-worker-views.js — não edite manualmente. */\nconst TEMPLATES = {\n${body}\n};\nmodule.exports = { TEMPLATES };\n`;
  return { entries, output };
}

function main() {
  const check = process.argv.includes('--check');
  const { entries, output } = buildOutput();
  if (check) {
    const current = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : '';
    if (current !== output) {
      console.error('[views] worker/views.generated.cjs está desatualizado — rode `npm run build:worker`.');
      process.exitCode = 1;
      return;
    }
    console.log(`[views] ${entries.length} templates pré-compilados em sincronia.`);
    return;
  }
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, output, 'utf8');
  console.log(`[views] ${entries.length} templates pré-compilados em ${path.relative(ROOT, OUT_FILE)} (${output.length} bytes)`);
}

if (require.main === module) main();
module.exports = { compileTemplate, collectIdentifiers };
