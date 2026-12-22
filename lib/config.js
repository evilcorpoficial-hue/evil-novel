'use strict';
/**
 * Evil Novel — configuração central.
 * Carrega variáveis do arquivo .env (ignorado pelo Git) SEM dependências externas.
 * A API key vive apenas aqui, em memória do servidor: nenhuma rota, view ou
 * asset do cliente recebe este valor.
 */
const fs = require('node:fs');
const path = require('node:path');
const runtime = require('./runtime');

const ENV_FILE = runtime.isWorker() ? '' : path.join(__dirname, '..', '.env');

/** Parser mínimo de .env: CHAVE=valor, ignora comentários (#) e linhas vazias. */
function parseEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const fileEnv = runtime.isWorker() ? {} : parseEnvFile(ENV_FILE);
const env = { ...fileEnv, ...process.env }; // process.env tem precedência

const apiKey = (env.API_KEY || '').trim();
const providerUrl = (env.API_PROVIDER_URL || '').trim();
const aiBaseUrl = (env.API_BASE_URL || '').trim();

const config = {
  site: {
    name: (env.SITE_NAME || 'Evil Novel').trim(),
    tagline: 'Livros reais, fontes verificáveis e leitura sem complicação',
    publicUrl: (env.PUBLIC_SITE_URL || '').trim().replace(/\/+$/, ''),
  },
  provider: {
    name: (env.API_PROVIDER_NAME || 'Provedor externo').trim(),
    catalog: ['gutendex', 'rest', 'ai'].includes(env.CATALOG_PROVIDER) ? env.CATALOG_PROVIDER : 'gutendex',
    catalogUrl: (env.CATALOG_API_URL || 'https://gutendex.com/books').trim(),
    // Provedor REST genérico (opcional, legado)
    url: providerUrl,
    authStyle: ['bearer', 'x-api-key', 'query'].includes(env.API_AUTH_STYLE) ? env.API_AUTH_STYLE : 'bearer',
    timeoutMs: Math.max(3000, parseInt(env.API_TIMEOUT_MS, 10) || 15000),
    hasKey: apiKey.length > 0,
    // Provedor de IA OpenAI-compatible (busca por modelo)
    aiBaseUrl,
    aiModel: (env.API_MODEL || '').trim(),
    aiTimeoutMs: Math.max(10000, parseInt(env.AI_TIMEOUT_MS, 10) || 90000),
    aiMaxTokens: Math.max(500, parseInt(env.AI_MAX_TOKENS, 10) || 2500),
  },
  port: parseInt(env.PORT, 10) || 3000,
};

/** SEGREDO: apenas módulos server-side de descoberta usam isto. */
config.secretApiKey = apiKey;

config.warnings = [];
if (!runtime.isWorker() && !fs.existsSync(ENV_FILE) && process.env.NODE_ENV !== 'production') config.warnings.push('Arquivo .env ausente — o catálogo público funciona sem chave; copie .env.example apenas para integrações opcionais.');
if (config.provider.catalog === 'rest' && (!config.provider.hasKey || !config.provider.url)) {
  config.warnings.push('CATALOG_PROVIDER=rest exige API_KEY e API_PROVIDER_URL.');
}
if (config.provider.catalog === 'ai' && (!config.provider.hasKey || !config.provider.aiBaseUrl)) {
  config.warnings.push('CATALOG_PROVIDER=ai exige API_KEY e API_BASE_URL. A IA não é recomendada como fonte de títulos.');
}

module.exports = config;
