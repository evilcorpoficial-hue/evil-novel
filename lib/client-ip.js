'use strict';
/**
 * Helpers de requisição sensíveis ao runtime (Cloudflare Workers x Node local).
 */
const runtime = require('./runtime');

/** IP do cliente: no Worker usa CF-Connecting-IP (confiável atrás da borda). */
function clientIp(req) {
  const headers = (req && req.headers) || {};
  if (runtime.isWorker()) {
    const cf = String(headers['cf-connecting-ip'] || '').trim();
    if (cf) return cf;
    const xff = String(headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff) return xff;
  }
  return (req && (req.ip || (req.socket && req.socket.remoteAddress))) || 'unknown';
}

/** Protocolo público da requisição (respeita X-Forwarded-Proto no Worker). */
function requestProtocol(req) {
  if (runtime.isWorker()) {
    const proto = String((req && req.headers && req.headers['x-forwarded-proto']) || '').split(',')[0].trim().toLowerCase();
    if (proto === 'http' || proto === 'https') return proto;
    return 'https';
  }
  return (req && req.protocol) || 'http';
}

module.exports = { clientIp, requestProtocol };
