'use strict';
/**
 * Motor de views para o Worker: usa templates EJS pré-compilados
 * (worker/views.generated.cjs) porque o runtime bloqueia `new Function`/`eval`.
 */
const { TEMPLATES } = require('../worker/views.generated.cjs');

const ESCAPE_RULES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&#34;',
  "'": '&#39;',
};

function escapeXML(markup) {
  if (markup == undefined) return '';
  return String(markup).replace(/[&<>'"]/g, c => ESCAPE_RULES[c] || c);
}

function normalizeName(name) {
  return String(name || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.ejs$/, '');
}

function resolveInclude(fromKey, includePath) {
  const raw = String(includePath || '').replace(/\\/g, '/');
  const dir = fromKey.includes('/') ? fromKey.slice(0, fromKey.lastIndexOf('/')) : '';
  let target = raw.startsWith('/') ? raw.slice(1) : (dir ? `${dir}/${raw}` : raw);
  const parts = [];
  for (const seg of target.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  let key = parts.join('/');
  if (key.endsWith('.ejs')) key = key.slice(0, -4);
  return key;
}

function runTemplate(key, fn, locals) {
  const include = (includePath, includeData) => {
    const merged = includeData ? { ...locals, ...includeData } : locals;
    return renderTemplate(resolveInclude(key, includePath), merged);
  };
  return fn(locals, escapeXML, include, (error) => { throw error; });
}

function renderTemplate(name, locals) {
  const key = normalizeName(name);
  const fn = TEMPLATES[key];
  if (!fn) throw new Error(`Template não encontrado: ${name}`);
  return runTemplate(key, fn, locals || {});
}

module.exports = { renderTemplate, escapeXML, resolveInclude };
