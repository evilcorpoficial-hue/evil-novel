'use strict';
/**
 * Evil Novel — adaptador de IA para busca de obras (100% server-side).
 *
 * Provedor escolhido: NVIDIA NIM (integrate.api.nvidia.com/v1) — API
 * OpenAI-compatible documentada oficialmente:
 *   GET  {base}/models            -> lista de modelos disponíveis
 *   POST {base}/chat/completions  -> chamada de chat (Bearer <API_KEY>)
 *
 * O sistema usa UM DOS MODELOS LISTADOS NA PRÓPRIA API para realizar a busca:
 *  - API_MODEL definido no .env -> usa esse modelo;
 *  - API_MODEL vazio -> auto-seleção na ordem de preferência:
 *    z-ai/glm-5.3 > z-ai/glm-5.3-flash > qualquer GLM > qualquer instr/chat.
 *
 * Regras de segurança:
 *  - A chave vem apenas de .env (lib/config.js) e nunca é logada nem exposta.
 *  - Falhas de autenticação/formato são registradas em data/logs/discovery.log
 *    com dica específica de resolução.
 *  - A busca devolve apenas METADADOS de obras (título, autor, sinopse própria,
 *    gêneros, classificação +18). Nenhum texto de capítulo é gerado ou copiado.
 */
const config = require('./config');
const { discovery: logDiscovery } = require('./logger');

/* ---------------- cliente base (OpenAI-compatible) ---------------- */

function baseUrl() {
  const url = String(config.provider.aiBaseUrl || '').trim().replace(/\/+$/, '');
  return url;
}

function authHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  // Todos os provedores OpenAI-compatible usam Bearer.
  headers.Authorization = 'Bearer ' + config.secretApiKey;
  return headers;
}

/**
 * GET {base}/models — os "modelos listados nela".
 * Retorna { ok, models: [{id}], raw }.
 */
async function listModels() {
  const base = baseUrl();
  if (!base) {
    logDiscovery({ op: 'ai-list-models', status: 'error', message: 'API_BASE_URL não configurada no .env', hint: 'Defina API_BASE_URL (ex.: https://integrate.api.nvidia.com/v1) para habilitar a busca por IA.' });
    return { ok: false, models: [] };
  }
  try {
    const res = await fetch(base + '/models', {
      headers: authHeaders(),
      signal: AbortSignal.timeout(config.provider.aiTimeoutMs),
    });
    const text = await res.text();
    if (!res.ok) {
      logDiscovery({ op: 'ai-list-models', status: 'error', httpStatus: res.status, endpoint: base + '/models', message: `Provedor respondeu ${res.status}: ${text.slice(0, 160)}`, hint: authHint(res.status, text) });
      return { ok: false, models: [] };
    }
    const data = JSON.parse(text);
    const arr = data.data || data.models || (Array.isArray(data) ? data : []);
    const models = arr.map(m => m && (m.id || m.model || m.name)).filter(Boolean);
    return { ok: true, models, raw: data };
  } catch (err) {
    logDiscovery({ op: 'ai-list-models', status: 'error', endpoint: base + '/models', message: `Falha ao listar modelos: ${err.message}`, hint: 'Verifique rede/DNS e se API_BASE_URL aponta para uma API OpenAI-compatible (JSON).' });
    return { ok: false, models: [] };
  }
}

function authHint(status, body) {
  if (/JWT serialization/i.test(body)) {
    return 'A API da NVIDIA NIM exige chave JWT (com pontos) ou moderna nvapi-...; a chave atual não corresponde a esse formato. Gere uma chave válida em build.nvidia.com e atualize API_KEY no .env.';
  }
  if (status === 401 || status === 403) {
    return 'Chave rejeitada: confira API_KEY no .env (válida, sem expiração) e o escopo da chave no provedor.';
  }
  return 'Verifique API_BASE_URL, a disponibilidade do serviço e o formato da chave.';
}

/* ---------------- seleção de modelo ---------------- */

const MODEL_PREFERENCE = [
  /^z-ai\/glm-5\.3$/i,
  /^z-ai\/glm-5\.3-flash$/i,
  /glm/i,
  /(chat|instruct|it)$/i,
];

let selectedModel = null;

/** Escolhe o modelo: API_MODEL (env) ou auto-seleção da lista da API. */
async function ensureModel() {
  if (config.provider.aiModel) {
    selectedModel = config.provider.aiModel;
    return selectedModel;
  }
  const { ok, models } = await listModels();
  if (!ok || !models.length) {
    selectedModel = null;
    return null;
  }
  for (const re of MODEL_PREFERENCE) {
    const found = models.find(m => re.test(m));
    if (found) { selectedModel = found; break; }
  }
  if (!selectedModel) selectedModel = models[0];
  logDiscovery({ op: 'ai-model-select', status: 'ok', model: selectedModel, available: models.length, message: `Modelo auto-selecionado de ${models.length} listados pela API.` });
  return selectedModel;
}

function currentModel() { return selectedModel; }

/* ---------------- chat JSON ---------------- */

function extractJson(text) {
  if (!text) return null;
  let t = String(text).trim();
  // remove cercas de código
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/g, '');
  try { return JSON.parse(t); } catch { /* segue */ }
  // procura primeiro array ou objeto balanceado
  const start = Math.min(...['[', '{'].map(c => { const i = t.indexOf(c); return i === -1 ? Infinity : i; }));
  if (start === Infinity) return null;
  const open = t[start];
  const close = open === '[' ? ']' : '}';
  let depth = 0;
  for (let i = start; i < t.length; i++) {
    if (t[i] === open) depth++;
    else if (t[i] === close) {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(t.slice(start, i + 1)); } catch { return null; }
      }
    }
  }
  return null;
}

/**
 * POST {base}/chat/completions — uma chamada de chat que deve responder JSON.
 * Tenta response_format json_object; em caso de erro tenta sem (compatibilidade).
 */
async function chatJson({ system, user, maxTokens = 2000, temperature = 0.2 }) {
  const base = baseUrl();
  if (!base) return { ok: false };
  if (!config.provider.hasKey) {
    logDiscovery({ op: 'ai-chat', status: 'error', message: 'API_KEY ausente no .env', hint: 'Preencha API_KEY no .env (veja .env.example).' });
    return { ok: false };
  }
  const model = await ensureModel();
  if (!model) {
    logDiscovery({ op: 'ai-chat', status: 'error', message: 'Nenhum modelo disponível para a busca (lista de modelos vazia ou inacessível).', hint: 'Verifique API_BASE_URL e a chave; o modelo também pode ser fixado via API_MODEL no .env.' });
    return { ok: false };
  }

  const payload = {
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature,
    max_tokens: maxTokens,
  };

  const attempt = async (withJsonMode) => {
    const body = { ...payload };
    if (withJsonMode) body.response_format = { type: 'json_object' };
    return fetch(base + '/chat/completions', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.provider.aiTimeoutMs),
    });
  };

  let res;
  try {
    res = await attempt(true);
    if (res.status === 400 || res.status === 422) {
      // provedor pode não suportar response_format — tenta sem
      res = await attempt(false);
    }
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    logDiscovery({ op: 'ai-chat', status: 'error', model, endpoint: base + '/chat/completions', message: isTimeout ? 'Tempo limite excedido na chamada de chat' : `Falha de rede/DNS: ${err.message}`, hint: isTimeout ? 'Aumente AI_TIMEOUT_MS no .env ou use um modelo mais rápido (ex.: glm-5.3-flash).' : 'Verifique conectividade e HTTPS do provedor.' });
    return { ok: false };
  }

  const text = await res.text();
  if (!res.ok) {
    logDiscovery({ op: 'ai-chat', status: 'error', httpStatus: res.status, model, message: `Provedor respondeu ${res.status}: ${text.slice(0, 160)}`, hint: authHint(res.status, text) });
    return { ok: false };
  }
  try {
    const data = JSON.parse(text);
    const content = data.choices?.[0]?.message?.content || '';
    const json = extractJson(content);
    if (json === null || json === undefined) {
      logDiscovery({ op: 'ai-chat', status: 'error', model, message: 'Resposta do modelo não contém JSON válido', hint: 'Modelo pode ter ignorado o formato; verifique max_tokens (AI_MAX_TOKENS) e o prompt.' });
      return { ok: false };
    }
    return { ok: true, json, model, usage: data.usage || null };
  } catch {
    logDiscovery({ op: 'ai-chat', status: 'error', model, message: 'Resposta do provedor não é JSON', hint: 'Confirme se o endpoint é OpenAI-compatible (chat/completions).' });
    return { ok: false };
  }
}

/* ---------------- busca de obras (metadados) ---------------- */

const SYSTEM_SEARCH = `Você é o motor de busca de obras do catálogo Evil Novel.
Para a consulta recebida, retorne OBRAS REAIS que correspondam, com base no seu conhecimento (e na web, se tiver acesso).

FORMATO OBRIGATÓRIO — JSON estrito, sem markdown, sem cercas de código:
{
  "works": [
    {
      "title": "título real da obra",
      "alt_title": "título alternativo ou string vazia",
      "author": "autor(a) real",
      "description": "sinopse factual de 2 a 4 frases, escrita por você (não copie texto de sites)",
      "genres": ["Ação", "Fantasia", "..."],
      "is_adult": false,
      "status": "Ongoing",
      "type": "Web Novel",
      "source_url": "URL canônica oficial da obra, se conhecida; senão string vazia"
    }
  ]
}

REGRAS:
- Gêneros use termos comuns: Ação, Aventura, Comédia, Drama, Fantasia, Ficção Científica, Mistério, Romance, Slice of Life, Sobrenatural, Suspense, Terror, Artes Marciais, Isekai, Magia, Reencarnação, Sistema, Urbano, Adulto (+18), Ecchi, Smut, Erótico.
- NÃO filtre por classificação etária: inclua obras +18 quando corresponderem à consulta, marcando "is_adult": true.
- NÃO invente obras inexistentes. NÃO inclua texto de capítulos — apenas metadados.
- Sinopses breves, suas palavras, factuais.
- Se não conhecer obras correspondentes, retorne {"works": []}.`;

/**
 * Busca obras via IA e devolve no formato do importador
 * (title, alt_title, author, description, genres[], is_adult, status, type, source_url).
 */
async function searchWorks({ query, limit = 6, genres = [], keywords = [] } = {}) {
  const user = [
    `Consulta: "${query}".`,
    genres.length ? `Gêneros de interesse: ${genres.join(', ')}.` : '',
    keywords.length ? `Palavras-chave: ${keywords.join(', ')}.` : '',
    `Retorne no máximo ${limit} obras.`,
    'Sem filtro de classificação: inclua conteúdo adulto quando relevante (is_adult=true).',
  ].filter(Boolean).join('\n');

  const r = await chatJson({
    system: SYSTEM_SEARCH,
    user,
    maxTokens: config.provider.aiMaxTokens,
    temperature: 0.3,
  });
  if (!r.ok) return { ok: false, works: [] };

  const arr = Array.isArray(r.json) ? r.json : (Array.isArray(r.json.works) ? r.json.works : []);
  const works = arr
    .filter(w => w && w.title)
    .slice(0, limit)
    .map(w => ({
      title: String(w.title),
      alt_title: String(w.alt_title || ''),
      author: String(w.author || 'Desconhecido'),
      description: String(w.description || ''),
      genres: Array.isArray(w.genres) ? w.genres.map(String) : [],
      is_adult: w.is_adult === true || /adult|\+18|smut|erótic|erotic|hentai|ecchi/i.test(String(w.genres || '')),
      status: /complete|finaliz/i.test(String(w.status || '')) ? 'Completed' : 'Ongoing',
      type: String(w.type || 'Web Novel'),
      source_url: String(w.source_url || ''),
      source_id: 'ai:' + String(w.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
    }));
  return { ok: true, works, model: r.model };
}

/* ---------------- diagnóstico ("envie esta mensagem") ---------------- */

const SYSTEM_DIAG = `Você é o assistente de integração do Evil Novel (plataforma de novels).
O sistema se conecta a uma API OpenAI-compatible em ${'<base>'} (GET /models; POST /chat/completions com Authorization: Bearer) e usa um modelo listado pela própria API para buscar metadados de obras.
O importador do catálogo espera um array JSON de objetos com as chaves:
title, alt_title, author, description, genres (array), is_adult (boolean), status ("Ongoing"|"Completed"|"Hiatus"), type, source_url.
Responda de forma objetiva e técnica.`;

/** Envia a mensagem de diagnóstico ao modelo e devolve a resposta (texto). */
async function sendDiagnostic(message) {
  const base = baseUrl();
  const r = await chatJson({
    system: SYSTEM_DIAG.replace('<base>', base || '(não configurada)'),
    user: message + '\n\nResponda em JSON: {"method": "...", "search_parameters": "...", "auth_format": "...", "importer_json": "...", "notes": "..."}',
    maxTokens: 1200,
    temperature: 0.1,
  });
  if (!r.ok) return { ok: false, text: 'Falha ao consultar o modelo — verifique o log de descoberta (data/logs/discovery.log).' };
  const j = r.json;
  const text = [
    'Método HTTP: ' + (j.method || j.http_method || '—'),
    'Parâmetros de busca: ' + (j.search_parameters || j.parameters || '—'),
    'Formato de autenticação: ' + (j.auth_format || j.authentication || '—'),
    'JSON esperado pelo importador: ' + (j.importer_json || j.json_format || '—'),
    j.notes ? 'Observações: ' + j.notes : '',
  ].filter(Boolean).join('\n\n');
  return { ok: true, text, model: r.model };
}

module.exports = { listModels, ensureModel, currentModel, chatJson, searchWorks, sendDiagnostic };
