'use strict';
/**
 * Contexto de execução (Node local x Durable Object no Cloudflare Workers).
 * O Worker configura este módulo ANTES de carregar o app (server.js).
 */
let state = null;

function configure(workerState) {
  state = {
    mode: 'worker',
    db: workerState.db || null,
    sql: workerState.sql || null,
    storage: workerState.storage || null,
    env: workerState.env || null,
  };
}

function isWorker() {
  return !!(state && state.mode === 'worker');
}

function getDb() {
  if (!isWorker() || !state.db) throw new Error('Banco do Worker não configurado.');
  return state.db;
}

function getStorage() {
  return isWorker() ? state.storage : null;
}

function getSql() {
  return isWorker() ? state.sql : null;
}

function getEnv() {
  return isWorker() ? state.env : process.env;
}

module.exports = { configure, isWorker, getDb, getStorage, getSql, getEnv };
