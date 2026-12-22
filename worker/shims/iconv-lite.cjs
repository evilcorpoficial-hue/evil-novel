'use strict';
/*
 * Stub mínimo de iconv-lite para o Workers (body-parser/raw-body só precisam
 * decodificar UTF-8/ASCII/Latin-1). Evita carregar o pacote completo no bundle.
 */
function normalized(enc) {
  return String(enc || 'utf-8').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function encodingExists(enc) {
  const e = normalized(enc);
  return ['utf8', 'utf', 'ascii', 'usascii', 'latin1', 'iso88591', 'binary', 'base64', 'hex'].includes(e);
}

function decode(buf, encoding) {
  if (typeof buf === 'string') return buf;
  const e = normalized(encoding);
  if (e === 'latin1' || e === 'iso88591' || e === 'binary') {
    return Buffer.from(buf).toString('latin1');
  }
  if (e === 'base64') return Buffer.from(buf).toString('base64');
  if (e === 'hex') return Buffer.from(buf).toString('hex');
  return Buffer.from(buf).toString('utf8');
}

function encode(str, encoding) {
  const e = normalized(encoding);
  if (e === 'latin1' || e === 'iso88591' || e === 'binary') {
    return Buffer.from(String(str ?? ''), 'latin1');
  }
  if (e === 'base64') return Buffer.from(String(str ?? ''), 'base64');
  if (e === 'hex') return Buffer.from(String(str ?? ''), 'hex');
  return Buffer.from(String(str ?? ''), 'utf8');
}

function getDecoder(encoding) {
  if (encoding && !encodingExists(encoding)) {
    const error = new Error('Encoding not recognized: ' + encoding);
    error.code = 'ENCODING_NOT_RECOGNIZED';
    throw error;
  }
  const e = normalized(encoding);
  const label = (e === 'latin1' || e === 'iso88591' || e === 'binary') ? 'latin1'
    : (e === 'ascii' || e === 'usascii') ? 'ascii' : 'utf-8';
  const decoder = new TextDecoder(label);
  return {
    write(chunk) { return decoder.decode(chunk, { stream: true }); },
    end() { return decoder.decode(); },
  };
}

module.exports = {
  decode, encode, encodingExists, getDecoder,
  defaultCharUnicode: '\uFFFD',
  defaultCharSingleByte: '?',
};
