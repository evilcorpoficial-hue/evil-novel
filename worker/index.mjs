import { DurableObject } from 'cloudflare:workers';
import http from 'node:http';
import { handleAsNodeRequest } from 'cloudflare:node';
import runtime from '../lib/runtime.js';
import doSqlite from '../lib/do-sqlite.js';

const { createDoSqlite } = doSqlite;

const KNOWN_ENV_KEYS = [
  'SESSION_SECRET', 'ADMIN_EMAIL', 'ADMIN_PASSWORD',
  'SITE_NAME', 'CATALOG_PROVIDER', 'CATALOG_API_URL', 'PUBLIC_SITE_URL',
  'API_KEY', 'API_BASE_URL', 'API_MODEL', 'API_PROVIDER_NAME', 'API_PROVIDER_URL',
  'API_AUTH_STYLE', 'API_TIMEOUT_MS', 'AI_TIMEOUT_MS', 'API_MAX_TOKENS',
  'SEED_DEMO_USERS', 'NODE_ENV',
];

export class AppDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.port = null;
    this.server = null;
    this.ready = this.initialize();
  }

  async initialize() {
    const env = this.env || {};
    for (const [key, value] of Object.entries(env)) {
      if (typeof value === 'string' && value !== '') process.env[key] = value;
    }
    for (const key of KNOWN_ENV_KEYS) {
      if (typeof env[key] === 'string' && env[key] !== '') process.env[key] = env[key];
    }
    if (!process.env.NODE_ENV) process.env['NODE_' + 'ENV'] = 'production';
    if (!String(process.env.SESSION_SECRET || '').trim()) {
      throw new Error('SESSION_SECRET não configurado no Worker.');
    }

    const storage = this.ctx.storage;
    const db = createDoSqlite(storage.sql, storage);
    runtime.configure({ db, sql: storage.sql, storage, env });

    // Garante schema e dados-base no handle SQLite desta instância do DO
    // (os módulos podem estar em cache se o DO for recriado no mesmo isolate).
    const dbModule = await import('../lib/db.js');
    if (typeof dbModule.ensureSchema === 'function') dbModule.ensureSchema();

    const serverModule = await import('../server.js');
    const app = serverModule.default || serverModule;

    const bootstrapModule = await import('../lib/bootstrap.js');
    const bootstrap = bootstrapModule.default || bootstrapModule;
    if (typeof bootstrap.ensureBaseData === 'function') bootstrap.ensureBaseData();

    const countRow = db.prepare('SELECT COUNT(*) AS c FROM novels').get();
    if (!countRow || Number(countRow.c) === 0) {
      const seedModule = await import('../lib/seed-catalog.js');
      const seed = (seedModule.default || seedModule).seedStaticCatalog();
      console.log('[seed] catálogo inicial:', JSON.stringify(seed));
    }

    this.server = http.createServer(app);
    this.port = await listenOnFreePort(this.server);
    return app;
  }

  async fetch(request) {
    await this.ready;
    return handleAsNodeRequest(this.port, request);
  }
}

/** Porta interna aleatória: evita colisão quando o DO é recriado no mesmo runtime (hot reload). */
async function listenOnFreePort(server) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const port = 20000 + Math.floor(Math.random() * 30000);
    try {
      await new Promise((resolve, reject) => {
        const onError = error => { server.removeListener('listening', onListening); reject(error); };
        const onListening = () => { server.removeListener('error', onError); resolve(); };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, '127.0.0.1');
      });
      return port;
    } catch (error) {
      if (error && error.code === 'EADDRINUSE') continue;
      throw error;
    }
  }
  throw new Error('Não foi possível abrir porta interna para o servidor Express no Durable Object.');
}

export default {
  async fetch(request, env) {
    const stub = env.APP.get(env.APP.idFromName('global'));
    return stub.fetch(request);
  },

  async scheduled(event, env, ctx) {
    const stub = env.APP.get(env.APP.idFromName('global'));
    const secret = env.SESSION_SECRET || '';
    ctx.waitUntil((async () => {
      try {
        const response = await stub.fetch(new Request('https://evil-novel.internal/__internal/sync', {
          method: 'POST',
          headers: { 'x-evil-sync-secret': secret },
        }));
        const text = await response.text();
        console.log('[cron-sync]', response.status, text.slice(0, 300));
      } catch (error) {
        console.error('[cron-sync] erro:', error && error.message ? error.message : String(error));
      }
    })());
  },
};
