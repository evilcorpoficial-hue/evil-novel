'use strict';
/* Gerado por scripts/build-worker-views.js — não edite manualmente. */
const TEMPLATES = {
  "admin/index": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
helpers = __locals.helpers,
  fmt = __locals.fmt,
  stats = __locals.stats,
  users = __locals.users,
  novels = __locals.novels,
  published = __locals.published,
  chapters = __locals.chapters,
  drafts = __locals.drafts,
  comments = __locals.comments,
  reports = __locals.reports,
  accesses = __locals.accesses,
  configWarnings = __locals.configWarnings,
  length = __locals.length,
  forEach = __locals.forEach,
  w = __locals.w,
  sync = __locals.sync,
  last_run = __locals.last_run,
  next_run = __locals.next_run,
  toLocaleString = __locals.toLocaleString,
  last_status = __locals.last_status,
  works_added = __locals.works_added,
  works_updated = __locals.works_updated,
  chapters_added = __locals.chapters_added,
  downloadsSize = __locals.downloadsSize,
  toFixed = __locals.toFixed,
  message = __locals.message,
  catalogMode = __locals.catalogMode,
  aiModelInfo = __locals.aiModelInfo,
  signals = __locals.signals,
  queries = __locals.queries,
  works = __locals.works,
  genres = __locals.genres,
  types = __locals.types,
  sourceIds = __locals.sourceIds,
  slice = __locals.slice,
  q = __locals.q,
  query = __locals.query,
  hits = __locals.hits,
  slug = __locals.slug,
  title = __locals.title,
  source_id = __locals.source_id,
  g = __locals.g,
  name = __locals.name,
  score = __locals.score,
  t = __locals.t,
  type = __locals.type,
  logs = __locals.logs,
  l = __locals.l,
  level = __locals.level,
  ts = __locals.ts,
  op = __locals.op,
  httpStatus = __locals.httpStatus,
  stringify = __locals.stringify,
  hint = __locals.hint,
  allGenres = __locals.allGenres,
  id = __locals.id,
  author_name = __locals.author_name,
  ownerMap = __locals.ownerMap,
  owner_id = __locals.owner_id,
  chapterCount = __locals.chapterCount,
  views = __locals.views,
  r = __locals.r,
  novel_slug = __locals.novel_slug,
  novel_title = __locals.novel_title,
  chapter_number = __locals.chapter_number,
  chapter_title = __locals.chapter_title,
  reason = __locals.reason,
  detail = __locals.detail,
  timeAgo = __locals.timeAgo,
  created_at = __locals.created_at;
    ; __append("<div class=\"container page dashboard\">\n  <nav class=\"breadcrumb\"><a href=\"/\">Início</a> <span>/</span> <span class=\"current\">Administração</span></nav>\n  <h1>Administração</h1>\n\n  <div class=\"stat-row\">\n    <div class=\"stat-card\"><strong>")
    ; __append(escapeFn( helpers.fmt(stats.users) ))
    ; __append("</strong><span>usuários</span></div>\n    <div class=\"stat-card\"><strong>")
    ; __append(escapeFn( helpers.fmt(stats.novels) ))
    ; __append("</strong><span>obras (")
    ; __append(escapeFn( helpers.fmt(stats.published) ))
    ; __append(" visíveis)</span></div>\n    <div class=\"stat-card\"><strong>")
    ; __append(escapeFn( helpers.fmt(stats.chapters) ))
    ; __append("</strong><span>capítulos (")
    ; __append(escapeFn( helpers.fmt(stats.drafts) ))
    ; __append(" rascunhos)</span></div>\n    <div class=\"stat-card\"><strong>")
    ; __append(escapeFn( helpers.fmt(stats.comments) ))
    ; __append("</strong><span>comentários</span></div>\n    <div class=\"stat-card\"><strong>")
    ; __append(escapeFn( helpers.fmt(stats.reports) ))
    ; __append("</strong><span>denúncias</span></div>\n    <div class=\"stat-card\"><strong>")
    ; __append(escapeFn( helpers.fmt(stats.accesses || 0) ))
    ; __append("</strong><span>acessos (45 dias)</span></div>\n  </div>\n\n  <section class=\"admin-section\">\n    <h2>Sincronização de descoberta (API)</h2>\n    ")
    ;  if (configWarnings && configWarnings.length) { 
    ; __append("\n      <ul class=\"config-warnings\">\n        ")
    ;  configWarnings.forEach(w => { 
    ; __append("<li>⚠ ")
    ; __append(escapeFn( w ))
    ; __append("</li>")
    ;  }) 
    ; __append("\n      </ul>\n    ")
    ;  } 
    ; __append("\n    <div class=\"sync-panel\">\n      <div class=\"sync-item\"><span>Última execução</span><strong>")
    ; __append(escapeFn( sync.last_run || 'nunca' ))
    ; __append("</strong></div>\n      <div class=\"sync-item\"><span>Próxima (diária, 06:00 São Paulo)</span><strong>")
    ; __append(escapeFn( sync.next_run ? new Date(sync.next_run).toLocaleString('pt-BR') : '—' ))
    ; __append("</strong></div>\n      <div class=\"sync-item\"><span>Status</span><strong class=\"")
    ; __append(escapeFn( sync.last_status === 'ok' ? 'status-ok' : 'status-bad' ))
    ; __append("\">")
    ; __append(escapeFn( sync.last_status ))
    ; __append("</strong></div>\n      <div class=\"sync-item\"><span>Obras adicionadas</span><strong>")
    ; __append(escapeFn( sync.works_added ))
    ; __append("</strong></div>\n      <div class=\"sync-item\"><span>Obras atualizadas</span><strong>")
    ; __append(escapeFn( sync.works_updated || 0 ))
    ; __append("</strong></div>\n      <div class=\"sync-item\"><span>Capítulos novos</span><strong>")
    ; __append(escapeFn( sync.chapters_added ))
    ; __append("</strong></div>\n      <div class=\"sync-item\"><span>Espaço em downloads</span><strong>")
    ; __append(escapeFn( (downloadsSize / (1024*1024)).toFixed(1) ))
    ; __append(" MB</strong></div>\n      <form method=\"post\" action=\"/admin/sync-now\" class=\"inline-form\">\n        <button class=\"btn btn-sm btn-primary\" type=\"submit\">Sincronizar agora</button>\n      </form>\n    </div>\n    ")
    ;  if (sync.message) { 
    ; __append("<p class=\"result-count\">")
    ; __append(escapeFn( sync.message ))
    ; __append("</p>")
    ;  } 
    ; __append("\n\n    <div class=\"integration-tools\">\n      <form method=\"post\" action=\"/admin/search-test\" class=\"inline-form admin-genre-form\">\n        <input type=\"text\" name=\"q\" placeholder=\"Testar busca da API (ex.: isekai com anti-herói)\" required minlength=\"2\">\n        <input type=\"number\" name=\"limit\" value=\"4\" min=\"1\" max=\"8\" style=\"width:64px\">\n        <button class=\"btn btn-sm btn-outline\" type=\"submit\">Testar busca</button>\n      </form>\n      <form method=\"post\" action=\"/admin/integration-check\" class=\"inline-form\">\n        <button class=\"btn btn-sm btn-outline\" type=\"submit\" title=\"Envia ao modelo: método HTTP, parâmetros, autenticação e JSON do importador\">Diagnóstico da integração</button>\n      </form>\n      ")
    ;  if (catalogMode === 'ai') { 
    ; __append("<a class=\"btn btn-sm btn-outline\" href=\"/api/models\" target=\"_blank\" rel=\"noopener noreferrer\">Ver modelos da API (JSON)</a>")
    ;  } else { 
    ; __append("<a class=\"btn btn-sm btn-outline\" href=\"/api/search?q=Jane%20Austen\" target=\"_blank\" rel=\"noopener noreferrer\">Ver API de títulos (JSON)</a>")
    ;  } 
    ; __append("\n    </div>\n    <p class=\"result-count\">Modelo em uso: ")
    ; __append(escapeFn( aiModelInfo ))
    ; __append(" — contrato da integração em <code>INTEGRACAO-API.md</code>.</p>\n  </section>\n\n  <section class=\"admin-section\">\n    <h2>Sinais de acesso recorrentes <small>(últimos 45 dias · anonimizados)</small></h2>\n    ")
    ; 
      const sig = typeof signals !== 'undefined' && signals ? signals : { queries: [], works: [], genres: [], types: [], sourceIds: [] };
      const hasSignals = (sig.queries && sig.queries.length) || (sig.works && sig.works.length) || (sig.genres && sig.genres.length) || (sig.types && sig.types.length);
    
    ; __append("\n    <p class=\"result-count\">Buscas repetidas, obras recorrentes, gêneros, tipos e fontes mais acessados orientam a atualização de metadados e a descoberta de novas obras (sem armazenar IP bruto).</p>\n    ")
    ;  if (!hasSignals) { 
    ; __append("\n      <p class=\"empty-note\">Ainda não há acessos recorrentes suficientes. Os sinais aparecem conforme os usuários buscam e abrem obras.</p>\n    ")
    ;  } else { 
    ; __append("\n      <div class=\"log-list\">\n        ")
    ;  (sig.queries || []).slice(0, 8).forEach(q => { 
    ; __append("\n          <div class=\"log-line\"><span class=\"log-op\">busca</span><span class=\"log-msg\"><strong>")
    ; __append(escapeFn( q.query ))
    ; __append("</strong> — ")
    ; __append(escapeFn( q.hits ))
    ; __append(" acesso(s)</span></div>\n        ")
    ;  }) 
    ; __append("\n        ")
    ;  (sig.works || []).slice(0, 8).forEach(w => { 
    ; __append("\n          <div class=\"log-line\"><span class=\"log-op\">obra</span><span class=\"log-msg\"><a href=\"/book/")
    ; __append(escapeFn( w.slug ))
    ; __append("\">")
    ; __append(escapeFn( w.title ))
    ; __append("</a>")
    ;  if (w.source_id) { 
    ; __append(" <small>")
    ; __append(escapeFn( w.source_id ))
    ; __append("</small>")
    ;  } 
    ; __append(" — ")
    ; __append(escapeFn( w.hits ))
    ; __append(" acesso(s)</span></div>\n        ")
    ;  }) 
    ; __append("\n        ")
    ;  (sig.genres || []).slice(0, 6).forEach(g => { 
    ; __append("\n          <div class=\"log-line\"><span class=\"log-op\">gênero</span><span class=\"log-msg\">")
    ; __append(escapeFn( g.name ))
    ; __append(" — ")
    ; __append(escapeFn( g.score ))
    ; __append(" acesso(s)</span></div>\n        ")
    ;  }) 
    ; __append("\n        ")
    ;  (sig.types || []).slice(0, 6).forEach(t => { 
    ; __append("\n          <div class=\"log-line\"><span class=\"log-op\">tipo</span><span class=\"log-msg\">")
    ; __append(escapeFn( t.type ))
    ; __append(" — ")
    ; __append(escapeFn( t.score ))
    ; __append(" acesso(s)</span></div>\n        ")
    ;  }) 
    ; __append("\n      </div>\n    ")
    ;  } 
    ; __append("\n  </section>\n\n  <section class=\"admin-section\">\n    <h2>Log de descoberta <small>(data/logs/discovery.log — últimas 30 entradas)</small></h2>\n    ")
    ;  if (!logs.length) { 
    ; __append("\n      <p class=\"empty-note\">Nenhum registro ainda. O sincronizador roda na inicialização e todos os dias às 06:00 (horário de São Paulo).</p>\n    ")
    ;  } else { 
    ; __append("\n      <div class=\"log-list\">\n        ")
    ;  logs.forEach(l => { 
    ; __append("\n          <div class=\"log-line log-")
    ; __append(escapeFn( l.level ))
    ; __append("\">\n            <time>")
    ; __append(escapeFn( l.ts ? new Date(l.ts).toLocaleString('pt-BR') : '?' ))
    ; __append("</time>\n            <span class=\"log-op\">")
    ; __append(escapeFn( l.op || '?' ))
    ; __append("</span>\n            ")
    ;  if (l.httpStatus) { 
    ; __append("<span class=\"badge badge-hidden\">")
    ; __append(escapeFn( l.httpStatus ))
    ; __append("</span>")
    ;  } 
    ; __append("\n            <span class=\"log-msg\">")
    ; __append(escapeFn( l.message || JSON.stringify(l).slice(0, 160) ))
    ; __append("</span>\n            ")
    ;  if (l.hint) { 
    ; __append("<em class=\"log-hint\">→ ")
    ; __append(escapeFn( l.hint ))
    ; __append("</em>")
    ;  } 
    ; __append("\n          </div>\n        ")
    ;  }) 
    ; __append("\n      </div>\n    ")
    ;  } 
    ; __append("\n  </section>\n\n  <section class=\"admin-section\">\n    <h2>Gêneros</h2>\n    <form method=\"post\" action=\"/admin/genres\" class=\"inline-form admin-genre-form\">\n      <input type=\"text\" name=\"name\" placeholder=\"Novo gênero (ex.: Fantasia)\" required minlength=\"2\">\n      <button class=\"btn btn-sm btn-primary\" type=\"submit\">Adicionar</button>\n    </form>\n    <div class=\"genre-tags\">\n      ")
    ;  allGenres.forEach(g => { 
    ; __append("\n        <form method=\"post\" action=\"/admin/genres/")
    ; __append(escapeFn( g.id ))
    ; __append("/delete\" class=\"inline-form\" data-confirm=\"Remover o gênero ")
    ; __append(escapeFn( g.name ))
    ; __append("?\">\n          <span class=\"genre-tag genre-tag--removable\">")
    ; __append(escapeFn( g.name ))
    ; __append("<button type=\"submit\" aria-label=\"Remover\">×</button></span>\n        </form>\n      ")
    ;  }) 
    ; __append("\n    </div>\n  </section>\n\n  <section class=\"admin-section\">\n    <h2>Obras (últimas 100)</h2>\n    <table class=\"data-table\">\n      <thead><tr><th>Obra</th><th>Autor da conta</th><th>Capítulos</th><th>Views</th><th>Visibilidade</th><th>Ações</th></tr></thead>\n      <tbody>\n        ")
    ;  works.forEach(w => { 
    ; __append("\n          <tr>\n            <td><a class=\"table-title\" href=\"/book/")
    ; __append(escapeFn( w.slug ))
    ; __append("\">")
    ; __append(escapeFn( w.title ))
    ; __append("</a><small>")
    ; __append(escapeFn( w.author_name ))
    ; __append("</small></td>\n            <td>")
    ; __append(escapeFn( ownerMap[w.owner_id] || '—' ))
    ; __append("</td>\n            <td>")
    ; __append(escapeFn( helpers.fmt(w.chapterCount) ))
    ; __append("</td>\n            <td>")
    ; __append(escapeFn( helpers.fmt(w.views) ))
    ; __append("</td>\n            <td>")
    ; __append(escapeFn( w.published ? 'visível' : 'oculta' ))
    ; __append("</td>\n            <td class=\"table-actions\">\n              ")
    ;  if (w.published) { 
    ; __append("\n                <form method=\"post\" action=\"/admin/novels/")
    ; __append(escapeFn( w.id ))
    ; __append("/unpublish\" class=\"inline-form\"><button class=\"btn btn-xs btn-outline\" type=\"submit\">Ocultar</button></form>\n              ")
    ;  } else { 
    ; __append("\n                <form method=\"post\" action=\"/admin/novels/")
    ; __append(escapeFn( w.id ))
    ; __append("/publish\" class=\"inline-form\"><button class=\"btn btn-xs btn-primary\" type=\"submit\">Publicar</button></form>\n              ")
    ;  } 
    ; __append("\n              <form method=\"post\" action=\"/admin/novels/")
    ; __append(escapeFn( w.id ))
    ; __append("/delete\" class=\"inline-form\" data-confirm=\"Excluir ")
    ; __append(escapeFn( w.title ))
    ; __append(" e todos os capítulos?\">\n                <button class=\"btn btn-xs btn-danger\" type=\"submit\">Excluir</button>\n              </form>\n            </td>\n          </tr>\n        ")
    ;  }) 
    ; __append("\n      </tbody>\n    </table>\n  </section>\n\n  <section class=\"admin-section\">\n    <h2>Denúncias recentes de capítulos</h2>\n    ")
    ;  if (!reports.length) { 
    ; __append("\n      <p class=\"empty-note\">Nenhuma denúncia registrada.</p>\n    ")
    ;  } else { 
    ; __append("\n      <table class=\"data-table\">\n        <thead><tr><th>Obra</th><th>Capítulo</th><th>Motivo</th><th>Detalhe</th><th>Quando</th></tr></thead>\n        <tbody>\n          ")
    ;  reports.forEach(r => { 
    ; __append("\n            <tr>\n              <td><a href=\"/book/")
    ; __append(escapeFn( r.novel_slug ))
    ; __append("\">")
    ; __append(escapeFn( r.novel_title ))
    ; __append("</a></td>\n              <td>")
    ; __append(escapeFn( r.chapter_number ))
    ; __append(" — ")
    ; __append(escapeFn( r.chapter_title ))
    ; __append("</td>\n              <td>")
    ; __append(escapeFn( r.reason ))
    ; __append("</td>\n              <td>")
    ; __append(escapeFn( r.detail || '—' ))
    ; __append("</td>\n              <td>")
    ; __append(escapeFn( helpers.timeAgo(r.created_at) ))
    ; __append("</td>\n            </tr>\n          ")
    ;  }) 
    ; __append("\n        </tbody>\n      </table>\n    ")
    ;  } 
    ; __append("\n  </section>\n</div>\n")
  return __output;

},
  "admin/search-test": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
diagnostic = __locals.diagnostic,
  q = __locals.q,
  provider = __locals.provider,
  error = __locals.error,
  results = __locals.results,
  length = __locals.length,
  forEach = __locals.forEach,
  w = __locals.w,
  title = __locals.title,
  is_adult = __locals.is_adult,
  author = __locals.author,
  type = __locals.type,
  status = __locals.status,
  description = __locals.description,
  genres = __locals.genres,
  g = __locals.g,
  source_url = __locals.source_url;
    ; __append("<div class=\"container page\">\n  <nav class=\"breadcrumb\"><a href=\"/admin\">Administração</a> <span>/</span> <span class=\"current\">Diagnóstico da API</span></nav>\n  <h1>")
    ; __append(escapeFn( diagnostic ? 'Diagnóstico da integração' : `Teste de busca: “${q}”` ))
    ; __append("</h1>\n\n  ")
    ;  if (typeof provider !== 'undefined' && provider) { 
    ; __append("\n    <p class=\"result-count\">Fonte consultada: <strong>")
    ; __append(escapeFn( provider ))
    ; __append("</strong> — títulos com identificador e URL de origem.</p>\n  ")
    ;  } 
    ; __append("\n\n  ")
    ;  if (error) { 
    ; __append("<p class=\"form-error\">")
    ; __append(escapeFn( error ))
    ; __append("</p>")
    ;  } 
    ; __append("\n\n  ")
    ;  if (diagnostic) { 
    ; __append("\n    <section class=\"admin-section\">\n      <h2>Mensagem enviada ao modelo</h2>\n      <blockquote class=\"diag-message\">“")
    ; __append(escapeFn( q ))
    ; __append("”</blockquote>\n      <h2>Resposta do modelo</h2>\n      <pre class=\"diag-response\">")
    ; __append(escapeFn( diagnostic ))
    ; __append("</pre>\n      <p class=\"result-count\">O contrato real da integração está documentado em <code>INTEGRACAO-API.md</code>.</p>\n    </section>\n  ")
    ;  } 
    ; __append("\n\n  ")
    ;  if (results) { 
    ; __append("\n    <section class=\"admin-section\">\n      <h2>Resultados normalizados (formato do importador) — ")
    ; __append(escapeFn( results.length ))
    ; __append(" obra(s)</h2>\n      ")
    ;  if (!results.length) { 
    ; __append("\n        <p class=\"empty-note\">A consulta não retornou obras.</p>\n      ")
    ;  } else { 
    ; __append("\n        <div class=\"test-results\">\n          ")
    ;  results.forEach(w => { 
    ; __append("\n            <div class=\"test-result\">\n              <strong>")
    ; __append(escapeFn( w.title ))
    ; __append("</strong>\n              ")
    ;  if (w.is_adult) { 
    ; __append("<span class=\"adult-chip\" style=\"position:static\">18+</span>")
    ;  } 
    ; __append("\n              <small>")
    ; __append(escapeFn( w.author ))
    ; __append(" · ")
    ; __append(escapeFn( w.type ))
    ; __append(" · ")
    ; __append(escapeFn( w.status ))
    ; __append("</small>\n              <p>")
    ; __append(escapeFn( w.description ))
    ; __append("</p>\n              <div class=\"genre-tags\">\n                ")
    ;  (w.genres || []).forEach(g => { 
    ; __append("<span class=\"genre-tag\">")
    ; __append(escapeFn( g ))
    ; __append("</span>")
    ;  }) 
    ; __append("\n              </div>\n              ")
    ;  if (w.source_url) { 
    ; __append("<small>Fonte: <a href=\"")
    ; __append(escapeFn( w.source_url ))
    ; __append("\" target=\"_blank\" rel=\"noopener noreferrer\">")
    ; __append(escapeFn( w.source_url ))
    ; __append("</a></small>")
    ;  } 
    ; __append("\n            </div>\n          ")
    ;  }) 
    ; __append("\n        </div>\n        <p class=\"result-count\">Estes resultados são apenas diagnóstico — nada foi importado. O catálogo é abastecido pela atualização diária (06:00, horário de São Paulo) ou por “Sincronizar agora”.</p>\n      ")
    ;  } 
    ; __append("\n    </section>\n  ")
    ;  } 
    ; __append("\n\n  <div class=\"form-actions\">\n    <a class=\"btn btn-outline\" href=\"/admin\">← Voltar ao painel</a>\n  </div>\n</div>\n")
  return __output;

},
  "author": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
author = __locals.author,
  slice = __locals.slice,
  toUpperCase = __locals.toUpperCase,
  helpers = __locals.helpers,
  fmt = __locals.fmt,
  total = __locals.total,
  novels = __locals.novels,
  pages = __locals.pages,
  page = __locals.page;
    ; __append("<div class=\"container page\">\n  <nav class=\"breadcrumb\" aria-label=\"Trilha\">\n    <a href=\"/\">Início</a> <span>/</span> <span class=\"current\">")
    ; __append(escapeFn( author ))
    ; __append("</span>\n  </nav>\n  <div class=\"author-head\">\n    <span class=\"author-avatar\" aria-hidden=\"true\">")
    ; __append(escapeFn( author.slice(0, 1).toUpperCase() ))
    ; __append("</span>\n    <div>\n      <h1>")
    ; __append(escapeFn( author ))
    ; __append("</h1>\n      <p class=\"result-count\">")
    ; __append(escapeFn( helpers.fmt(total) ))
    ; __append(" obra(s) publicada(s)</p>\n    </div>\n  </div>\n  ")
    ; __append( include('partials/card-grid', { novels }) )
    ; __append("\n  ")
    ;  if (pages > 1) { 
    ; __append("\n    <nav class=\"pagination\">\n      ")
    ;  if (page > 1) { 
    ; __append("<a class=\"page-btn\" href=\"/author/")
    ; __append(escapeFn( encodeURIComponent(author) ))
    ; __append("?page=")
    ; __append(escapeFn( page - 1 ))
    ; __append("\">‹ Anterior</a>")
    ;  } 
    ; __append("\n      <span class=\"page-indicator\">Página ")
    ; __append(escapeFn( page ))
    ; __append(" de ")
    ; __append(escapeFn( pages ))
    ; __append("</span>\n      ")
    ;  if (page < pages) { 
    ; __append("<a class=\"page-btn\" href=\"/author/")
    ; __append(escapeFn( encodeURIComponent(author) ))
    ; __append("?page=")
    ; __append(escapeFn( page + 1 ))
    ; __append("\">Próxima ›</a>")
    ;  } 
    ; __append("\n    </nav>\n  ")
    ;  } 
    ; __append("\n</div>\n")
  return __output;

},
  "book": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
novel = __locals.novel,
  slug = __locals.slug,
  source_id = __locals.source_id,
  startsWith = __locals.startsWith,
  split = __locals.split,
  gutenberg = __locals.gutenberg,
  openlibrary = __locals.openlibrary,
  anilist = __locals.anilist,
  mangadex = __locals.mangadex,
  wattpad = __locals.wattpad,
  squidgeworld = __locals.squidgeworld,
  portkey = __locals.portkey,
  mediaminer = __locals.mediaminer,
  novelping = __locals.novelping,
  provider = __locals.provider,
  helpers = __locals.helpers,
  safeUrl = __locals.safeUrl,
  source_url = __locals.source_url,
  Manga = __locals.Manga,
  Comic = __locals.Comic,
  Novel = __locals.Novel,
  type = __locals.type,
  stats = __locals.stats,
  chapterCount = __locals.chapterCount,
  published = __locals.published,
  genres = __locals.genres,
  slice = __locals.slice,
  forEach = __locals.forEach,
  g = __locals.g,
  name = __locals.name,
  title = __locals.title,
  cover_url = __locals.cover_url,
  altCover = __locals.altCover,
  source = __locals.source,
  is_adult = __locals.is_adult,
  alt_title = __locals.alt_title,
  id = __locals.id,
  myRating = __locals.myRating,
  ratingAvg = __locals.ratingAvg,
  user = __locals.user,
  i = __locals.i,
  fmt = __locals.fmt,
  ratingCount = __locals.ratingCount,
  commentsTotal = __locals.commentsTotal,
  author_name = __locals.author_name,
  artist = __locals.artist,
  status = __locals.status,
  toLowerCase = __locals.toLowerCase,
  language = __locals.language,
  toUpperCase = __locals.toUpperCase,
  first = __locals.first,
  number = __locals.number,
  last = __locals.last,
  bookmarked = __locals.bookmarked,
  myDownload = __locals.myDownload,
  files = __locals.files,
  shareAbsoluteUrl = __locals.shareAbsoluteUrl,
  description = __locals.description,
  firstChapters = __locals.firstChapters,
  c = __locals.c,
  byAuthor = __locals.byAuthor,
  length = __locals.length,
  novels = __locals.novels,
  showRank = __locals.showRank,
  related = __locals.related,
  target = __locals.target,
  commentCount = __locals.commentCount;
    ; 
  const shareUrl = '/book/' + novel.slug;
  const canLoadPublicText = String(novel.source_id || '').startsWith('gutenberg:');
  const sourcePrefix = String(novel.source_id || '').split(':')[0];
  const sourceNames = { gutenberg: 'Project Gutenberg', openlibrary: 'Open Library', anilist: 'AniList', mangadex: 'MangaDex', wattpad: 'Wattpad', squidgeworld: 'SquidgeWorld Archive', portkey: 'Portkey Archive', mediaminer: 'MediaMiner', novelping: 'NovelPing' };
  const sourceName = sourceNames[sourcePrefix] || (novel.provider ? String(novel.provider) : 'Fonte oficial');
  const safeSourceUrl = helpers.safeUrl(novel.source_url);
  const typeLabel = ({ Manga: 'Mangá', Comic: 'Quadrinho', Novel: 'Livro / Novel' })[novel.type] || novel.type;
  const metadataOnlySource = sourcePrefix && sourcePrefix !== 'gutenberg' && !stats.chapterCount && Boolean(safeSourceUrl);

    ; __append("\n<div class=\"container page\">\n  ")
    ;  if (!novel.published) { 
    ; __append("<div class=\"preview-banner\"><strong>Pré-visualização</strong> — esta obra está oculta e só é visível para você e para a administração.</div>")
    ;  } 
    ; __append("\n  <nav class=\"breadcrumb\" aria-label=\"Trilha\"><a href=\"/\">Início</a><span>/</span>")
    ;  genres.slice(0, 1).forEach(g => { 
    ; __append("<a href=\"/genres/")
    ; __append(escapeFn( g.slug ))
    ; __append("\">")
    ; __append(escapeFn( g.name ))
    ; __append("</a><span>/</span>")
    ;  }) 
    ; __append("<span class=\"current\">")
    ; __append(escapeFn( novel.title ))
    ; __append("</span></nav>\n  <div class=\"book-layout\"><div class=\"book-main\"><div class=\"book-header\">\n    <div class=\"book-cover\"><img src=\"")
    ; __append(escapeFn( novel.cover_url || helpers.altCover(novel.slug) ))
    ; __append("\" alt=\"Capa de ")
    ; __append(escapeFn( novel.title ))
    ; __append("\" data-cover-image data-cover-fallback=\"")
    ; __append(escapeFn( helpers.altCover(novel.slug) ))
    ; __append("\"></div>\n    <div class=\"book-intro\">\n      <span class=\"section-kicker\">")
    ; __append(escapeFn( novel.source === 'api' ? 'OBRA COM FONTE VERIFICÁVEL' : 'PUBLICAÇÃO INDEPENDENTE' ))
    ; __append("</span>\n      <h1>")
    ; __append(escapeFn( novel.title ))
    ;  if (novel.is_adult) { 
    ; __append("<span class=\"adult-badge\" title=\"Conteúdo adulto\">18+</span>")
    ;  } 
    ; __append("</h1>\n      ")
    ;  if (novel.alt_title) { 
    ; __append("<p class=\"alt-title\"><em>")
    ; __append(escapeFn( novel.alt_title ))
    ; __append("</em></p>")
    ;  } 
    ; __append("\n      <div class=\"rate-info\">\n        <div class=\"rate-stars\" data-rate-widget data-novel-id=\"")
    ; __append(escapeFn( novel.id ))
    ; __append("\" data-my-rating=\"")
    ; __append(escapeFn( myRating ))
    ; __append("\"><div class=\"stars\" role=\"img\" aria-label=\"Média ")
    ; __append(escapeFn( stats.ratingAvg ))
    ; __append(" de 10\"><div class=\"stars-fill\" data-stars-fill style=\"width: ")
    ; __append(escapeFn( (stats.ratingAvg / 10) * 100 ))
    ; __append("%\"></div>")
    ;  if (user) { 
    ; __append("<div class=\"stars-input\" data-stars-input>")
    ;  for (let i = 1; i <= 10; i++) { 
    ; __append("<button type=\"button\" data-star=\"")
    ; __append(escapeFn( i ))
    ; __append("\" aria-label=\"Avaliar com ")
    ; __append(escapeFn( i ))
    ; __append("\"></button>")
    ;  } 
    ; __append("</div>")
    ;  } 
    ; __append("</div><span class=\"rate-text\" data-rate-text><strong>")
    ; __append(escapeFn( stats.ratingAvg || '—' ))
    ; __append("</strong>/10 · ")
    ; __append(escapeFn( helpers.fmt(stats.ratingCount) ))
    ; __append(" avaliações</span></div>\n        <span class=\"meta-sep\">·</span><a href=\"#comments\" class=\"comments-jump\">")
    ; __append(escapeFn( helpers.fmt(commentsTotal || 0) ))
    ; __append(" comentários</a>\n        <span class=\"readers-now\" data-readers-now data-novel-id=\"")
    ; __append(escapeFn( novel.id ))
    ; __append("\" hidden></span>\n      </div>\n      <ul class=\"book-meta\">\n        <li><span class=\"meta-label\">Autor:</span><a href=\"/author/")
    ; __append(escapeFn( encodeURIComponent(novel.author_name) ))
    ; __append("\">")
    ; __append(escapeFn( novel.author_name ))
    ; __append("</a></li>\n        ")
    ;  if (novel.artist) { 
    ; __append("<li><span class=\"meta-label\">Artista:</span>")
    ; __append(escapeFn( novel.artist ))
    ; __append("</li>")
    ;  } 
    ; __append("\n        <li class=\"genre-row\"><span class=\"meta-label\">Gêneros:</span>")
    ;  genres.forEach(g => { 
    ; __append("<a class=\"genre-tag\" href=\"/genres/")
    ; __append(escapeFn( g.slug ))
    ; __append("\">")
    ; __append(escapeFn( g.name ))
    ; __append("</a>")
    ;  }) 
    ; __append("</li>\n        <li><span class=\"meta-label\">Status:</span><span class=\"status-chip status-")
    ; __append(escapeFn( novel.status.toLowerCase() ))
    ; __append("\">")
    ; __append(escapeFn( novel.status === 'Completed' ? 'Completa' : novel.status ))
    ; __append("</span></li>\n        <li><span class=\"meta-label\">Formato:</span>")
    ; __append(escapeFn( typeLabel ))
    ; __append("</li>\n        <li><span class=\"meta-label\">Capítulos:</span>")
    ;  if (stats.chapterCount) { 
    ; __append(escapeFn( helpers.fmt(stats.chapterCount) ))
    ;  } else if (metadataOnlySource) { 
    ; __append("<span>na fonte oficial</span>")
    ;  } else { 
    ; __append("0")
    ;  } 
    ; __append("</li>\n        <li><span class=\"meta-label\">Idioma:</span>")
    ; __append(escapeFn( String(novel.language || '—').toUpperCase() ))
    ; __append("</li>\n        ")
    ;  if (safeSourceUrl) { 
    ; __append("<li><span class=\"meta-label\">Fonte:</span><a href=\"")
    ; __append(escapeFn( safeSourceUrl ))
    ; __append("\" target=\"_blank\" rel=\"noopener noreferrer\">")
    ; __append(escapeFn( sourceName ))
    ; __append(" ↗</a></li>")
    ;  } 
    ; __append("\n      </ul>\n      <div class=\"book-actions\">\n        ")
    ;  if (first) { 
    ; __append("<a class=\"btn btn-primary btn-read\" href=\"/book/")
    ; __append(escapeFn( novel.slug ))
    ; __append("/chapter-")
    ; __append(escapeFn( first.number ))
    ; __append("\">Ler agora <span>→</span></a>")
    ;  } else if (canLoadPublicText) { 
    ; __append("<a class=\"btn btn-primary btn-read\" href=\"/book/")
    ; __append(escapeFn( novel.slug ))
    ; __append("/chapter-1\">Preparar leitura <span>→</span></a>")
    ;  } else if (safeSourceUrl) { 
    ; __append("<a class=\"btn btn-primary btn-read\" href=\"")
    ; __append(escapeFn( safeSourceUrl ))
    ; __append("\" target=\"_blank\" rel=\"noopener noreferrer\">Ver na fonte oficial <span>↗</span></a>")
    ;  } 
    ; __append("\n        ")
    ;  if (last && last.number !== first?.number) { 
    ; __append("<a class=\"btn btn-outline\" href=\"/book/")
    ; __append(escapeFn( novel.slug ))
    ; __append("/chapter-")
    ; __append(escapeFn( last.number ))
    ; __append("\">Último capítulo</a>")
    ;  } 
    ; __append("\n        <button class=\"btn ")
    ; __append(escapeFn( bookmarked ? 'btn-success' : 'btn-outline' ))
    ; __append("\" data-bookmark data-novel-id=\"")
    ; __append(escapeFn( novel.id ))
    ; __append("\" data-bookmarked=\"")
    ; __append(escapeFn( bookmarked ? 1 : 0 ))
    ; __append("\"><span data-bookmark-label>")
    ; __append(escapeFn( bookmarked ? '✓ Na biblioteca' : '+ Minha biblioteca' ))
    ; __append("</span></button>\n      </div>\n      <div class=\"hosting-panel\" data-hosting-panel>\n        ")
    ;  if (!stats.chapterCount) { 
    ; __append("\n          <p class=\"hosting-note\">")
    ; __append(escapeFn( canLoadPublicText ? 'Leitura pública e sem cadastro: o texto em domínio público será carregado do Project Gutenberg quando você abrir “Preparar leitura”.' : safeSourceUrl ? 'Esta obra é um catálogo de metadados verificados. O texto completo está disponível apenas na fonte oficial e não é copiado nem redistribuído aqui — o botão abre diretamente a página da obra na fonte, sem intermediários.' : 'Esta obra ainda não tem capítulos publicados.' ))
    ; __append("</p>\n        ")
    ;  } else if (!user) { 
    ; __append("\n          <p class=\"hosting-note\">Leitura pública e sem cadastro — abra qualquer capítulo publicado sem criar conta. Guardar uma cópia privada no servidor é opcional: <a href=\"/login?next=")
    ; __append(escapeFn( encodeURIComponent('/book/' + novel.slug) ))
    ; __append("\">entre na sua conta</a> apenas se quiser ativar esse recurso.</p>\n        ")
    ;  } else if (myDownload) { 
    ; __append("\n          <p class=\"hosting-note hosting-note--active\"><strong>Cópia privada disponível</strong> — ")
    ; __append(escapeFn( myDownload.files ))
    ; __append(" capítulos hospedados para você.</p>\n          <button class=\"btn btn-sm btn-danger\" data-finish-download data-novel-id=\"")
    ; __append(escapeFn( novel.id ))
    ; __append("\">Concluir e liberar espaço</button>\n        ")
    ;  } else { 
    ; __append("\n          <p class=\"hosting-note\">Baixe os capítulos para sua área e continue a leitura de onde parou.</p>\n          <button class=\"btn btn-sm btn-outline\" data-download data-novel-id=\"")
    ; __append(escapeFn( novel.id ))
    ; __append("\"><span data-download-label>⬇ Baixar para leitura hospedada</span></button>\n        ")
    ;  } 
    ; __append("\n      </div>\n      <div class=\"book-share\"><span>Compartilhar:</span><a class=\"btn btn-xs btn-outline\" href=\"https://www.facebook.com/sharer/sharer.php?u=")
    ; __append(escapeFn( encodeURIComponent(shareAbsoluteUrl) ))
    ; __append("\" target=\"_blank\" rel=\"noopener noreferrer\">Facebook</a><a class=\"btn btn-xs btn-outline\" href=\"https://twitter.com/intent/tweet?url=")
    ; __append(escapeFn( encodeURIComponent(shareAbsoluteUrl) ))
    ; __append("&text=")
    ; __append(escapeFn( encodeURIComponent(novel.title) ))
    ; __append("\" target=\"_blank\" rel=\"noopener noreferrer\">X</a><button class=\"btn btn-xs btn-outline\" data-share-copy data-share-url=\"")
    ; __append(escapeFn( shareAbsoluteUrl ))
    ; __append("\">Copiar link</button></div>\n    </div>\n  </div>\n  <section class=\"book-desc\"><h2>Sinopse</h2><div class=\"desc-text\" data-desc>")
    ; __append(escapeFn( novel.description || 'A fonte não forneceu uma sinopse para esta obra. Consulte a ficha oficial para mais informações.' ))
    ; __append("</div></section>\n  ")
    ;  if (stats.chapterCount) { 
    ; __append("\n    <section class=\"book-chapters\"><div class=\"section-head\"><div><span class=\"section-kicker\">LEIA ONLINE · SEM CADASTRO</span><h2>Capítulos <small>(")
    ; __append(escapeFn( helpers.fmt(stats.chapterCount) ))
    ; __append(")</small></h2></div><button class=\"btn btn-xs btn-outline\" data-archive-toggle data-novel-slug=\"")
    ; __append(escapeFn( novel.slug ))
    ; __append("\" data-order=\"desc\">Mostrar lista completa</button></div><ul class=\"archive-list\">")
    ;  firstChapters.forEach(c => { 
    ; __append("<li><a href=\"/book/")
    ; __append(escapeFn( novel.slug ))
    ; __append("/chapter-")
    ; __append(escapeFn( c.number ))
    ; __append("\"><span class=\"archive-bullet\" aria-hidden=\"true\"></span><span class=\"archive-text\">Capítulo ")
    ; __append(escapeFn( c.number ))
    ; __append(": ")
    ; __append(escapeFn( c.title ))
    ; __append("</span></a></li>")
    ;  }) 
    ; __append("</ul><div data-archive-container hidden></div></section>\n  ")
    ;  } 
    ; __append("\n  ")
    ;  if (byAuthor.length) { 
    ; __append("<section class=\"related\"><h2>Outras obras de ")
    ; __append(escapeFn( novel.author_name ))
    ; __append("</h2>")
    ; __append( include('partials/card-grid', { novels: byAuthor, showRank: false }) )
    ; __append("</section>")
    ;  } 
    ; __append("\n  ")
    ;  if (related.length) { 
    ; __append("<section class=\"related\"><h2>Você também pode gostar</h2>")
    ; __append( include('partials/card-grid', { novels: related, showRank: false }) )
    ; __append("</section>")
    ;  } 
    ; __append("\n  <a id=\"comments\"></a>")
    ; __append( include('partials/comments', { target: 'novel', id: novel.id, commentsTotal: stats.commentCount || 0 }) )
    ; __append("\n</div></div></div>\n")
  return __output;

},
  "browse": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
type = __locals.type,
  adult = __locals.adult,
  heading = __locals.heading,
  basePath = __locals.basePath,
  keyword = __locals.keyword,
  genre = __locals.genre,
  allGenres = __locals.allGenres,
  forEach = __locals.forEach,
  g = __locals.g,
  slug = __locals.slug,
  name = __locals.name,
  workTypes = __locals.workTypes,
  t = __locals.t,
  sort = __locals.sort,
  startsWith = __locals.startsWith,
  updates = __locals.updates,
  hot = __locals.hot,
  complete = __locals.complete,
  popular = __locals.popular,
  discoveryError = __locals.discoveryError,
  imported = __locals.imported,
  helpers = __locals.helpers,
  fmt = __locals.fmt,
  total = __locals.total,
  novels = __locals.novels,
  showRank = __locals.showRank,
  pages = __locals.pages,
  page = __locals.page;
    ; __append("<div class=\"container page\">\n  ")
    ; 
    const currentType = typeof type !== 'undefined' ? type : '';
    const currentAdult = typeof adult !== 'undefined' ? adult : '';
    const adultLabel = currentAdult === 'only' ? 'Somente +18' : currentAdult === 'clean' ? 'Sem +18' : '';
    const extraParams = currentAdult ? { adult: currentAdult } : {};
  
    ; __append("\n  <nav class=\"breadcrumb\" aria-label=\"Trilha\"><a href=\"/\">Início</a><span>/</span><span class=\"current\">")
    ; __append(escapeFn( heading ))
    ; __append("</span></nav>\n  <div class=\"browse-head\">\n    <div><span class=\"section-kicker\">EXPLORE O ACERVO</span><h1>")
    ; __append(escapeFn( heading ))
    ; __append("</h1></div>\n    <form class=\"browse-filters\" method=\"get\" action=\"")
    ; __append(escapeFn( basePath ))
    ; __append("\">\n      <input type=\"hidden\" name=\"keyword\" value=\"")
    ; __append(escapeFn( typeof keyword !== 'undefined' ? keyword : '' ))
    ; __append("\">\n      <label>Gênero:<select name=\"genre\" onchange=\"this.form.submit()\"><option value=\"all\" ")
    ; __append(escapeFn( genre === 'all' ? 'selected' : '' ))
    ; __append(">Todos</option>")
    ;  allGenres.forEach(g => { 
    ; __append("<option value=\"")
    ; __append(escapeFn( g.slug ))
    ; __append("\" ")
    ; __append(escapeFn( genre === g.slug ? 'selected' : '' ))
    ; __append(">")
    ; __append(escapeFn( g.name ))
    ; __append("</option>")
    ;  }) 
    ; __append("</select></label>\n      <label>Tipo:<select name=\"type\" onchange=\"this.form.submit()\"><option value=\"\">Todos</option>")
    ;  (typeof workTypes !== 'undefined' ? workTypes : []).forEach(t => { 
    ; __append("<option value=\"")
    ; __append(escapeFn( t ))
    ; __append("\" ")
    ; __append(escapeFn( currentType === t ? 'selected' : '' ))
    ; __append(">")
    ; __append(escapeFn( t ))
    ; __append("</option>")
    ;  }) 
    ; __append("</select></label>\n      <label>Conteúdo:<select name=\"adult\" onchange=\"this.form.submit()\"><option value=\"\" ")
    ; __append(escapeFn( !currentAdult ? 'selected' : '' ))
    ; __append(">Todos</option><option value=\"clean\" ")
    ; __append(escapeFn( currentAdult === 'clean' ? 'selected' : '' ))
    ; __append(">Sem +18</option><option value=\"only\" ")
    ; __append(escapeFn( currentAdult === 'only' ? 'selected' : '' ))
    ; __append(">Somente +18</option></select></label>\n      ")
    ;  if (sort !== 'search' && basePath.startsWith('/sort')) { 
    ; __append("<label>Ordenar:<select name=\"sort\" disabled><option selected>")
    ; __append(escapeFn( { updates: 'Atualização', hot: 'Popularidade na fonte', complete: 'Visualizações (completas)', popular: 'Popularidade' }[sort] ))
    ; __append("</option></select></label>")
    ;  } 
    ; __append("\n    </form>\n  </div>\n  ")
    ;  if (typeof discoveryError !== 'undefined' && discoveryError) { 
    ; __append("<div class=\"form-error\" role=\"alert\">")
    ; __append(escapeFn( discoveryError ))
    ; __append("</div>")
    ;  } 
    ; __append("\n  ")
    ;  if (typeof imported !== 'undefined' && imported > 0) { 
    ; __append("<div class=\"form-success\" role=\"status\">")
    ; __append(escapeFn( imported ))
    ; __append(" obra(s) reais foram adicionadas ao acervo a partir das fontes oficiais.</div>")
    ;  } 
    ; __append("\n  ")
    ;  if (typeof keyword !== 'undefined' && keyword) { 
    ; __append("\n    <div class=\"search-summary\"><p class=\"result-count\">")
    ; __append(escapeFn( helpers.fmt(total) ))
    ; __append(" resultado(s) no acervo para “")
    ; __append(escapeFn( keyword ))
    ; __append("”")
    ; __append(escapeFn( currentType ? ` · ${currentType}` : '' ))
    ; __append(escapeFn( adultLabel ? ` · ${adultLabel}` : '' ))
    ; __append("</p><a class=\"btn btn-sm btn-outline\" href=\"/search?keyword=")
    ; __append(escapeFn( encodeURIComponent(keyword) ))
    ; __append("&discover=1")
    ; __append(escapeFn( currentType ? `&type=${encodeURIComponent(currentType)}` : '' ))
    ; __append(escapeFn( currentAdult ? `&adult=${encodeURIComponent(currentAdult)}` : '' ))
    ; __append("\">Buscar mais na fonte oficial ↗</a></div>\n  ")
    ;  } else { 
    ; __append("<p class=\"result-count\">")
    ; __append(escapeFn( helpers.fmt(total) ))
    ; __append(" obra(s)")
    ; __append(escapeFn( adultLabel ? ` · ${adultLabel}` : '' ))
    ; __append("</p>")
    ;  } 
    ; __append("\n  ")
    ; __append( include('partials/card-grid', { novels, showRank: false }) )
    ; __append("\n  ")
    ;  if (pages > 1) { 
    ; __append("<nav class=\"pagination\" aria-label=\"Paginação\">")
    ;  if (page > 1) { 
    ; __append("<a class=\"page-btn\" href=\"")
    ; __append(escapeFn( basePath ))
    ; __append("?")
    ; __append(escapeFn( new URLSearchParams({ ...(genre !== 'all' ? { genre } : {}), ...(currentType ? { type: currentType } : {}), ...extraParams, ...(typeof keyword !== 'undefined' && keyword ? { keyword } : {}), page: page - 1 }) ))
    ; __append("\">‹ Anterior</a>")
    ;  } 
    ; __append("<span class=\"page-indicator\">Página ")
    ; __append(escapeFn( page ))
    ; __append(" de ")
    ; __append(escapeFn( pages ))
    ; __append("</span>")
    ;  if (page < pages) { 
    ; __append("<a class=\"page-btn\" href=\"")
    ; __append(escapeFn( basePath ))
    ; __append("?")
    ; __append(escapeFn( new URLSearchParams({ ...(genre !== 'all' ? { genre } : {}), ...(currentType ? { type: currentType } : {}), ...extraParams, ...(typeof keyword !== 'undefined' && keyword ? { keyword } : {}), page: page + 1 }) ))
    ; __append("\">Próxima ›</a>")
    ;  } 
    ; __append("</nav>")
    ;  } 
    ; __append("\n</div>\n")
  return __output;

},
  "chapter": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
novel = __locals.novel,
  id = __locals.id,
  chapter = __locals.chapter,
  slug = __locals.slug,
  title = __locals.title,
  number = __locals.number,
  helpers = __locals.helpers,
  fmt = __locals.fmt,
  views = __locals.views,
  prev = __locals.prev,
  chapterList = __locals.chapterList,
  forEach = __locals.forEach,
  c = __locals.c,
  next = __locals.next,
  content = __locals.content,
  split = __locals.split,
  n = __locals.n,
  filter = __locals.filter,
  p = __locals.p,
  trim = __locals.trim,
  esc = __locals.esc,
  replace = __locals.replace,
  g = __locals.g,
  user = __locals.user,
  downloadJustFinished = __locals.downloadJustFinished,
  target = __locals.target,
  commentsTotal = __locals.commentsTotal,
  s = __locals.s,
  v = __locals.v;
    ; __append("<div class=\"reader-page\" data-reader-page data-novel-id=\"")
    ; __append(escapeFn( novel.id ))
    ; __append("\" data-chapter-id=\"")
    ; __append(escapeFn( chapter.id ))
    ; __append("\">\n  <div class=\"container reader-head\">\n    <nav class=\"breadcrumb\" aria-label=\"Trilha\">\n      <a href=\"/\">Início</a> <span>/</span>\n      <a href=\"/book/")
    ; __append(escapeFn( novel.slug ))
    ; __append("\">")
    ; __append(escapeFn( novel.title ))
    ; __append("</a> <span>/</span>\n      <span class=\"current\">Capítulo ")
    ; __append(escapeFn( chapter.number ))
    ; __append("</span>\n    </nav>\n    <h1 class=\"chapter-title\">Capítulo ")
    ; __append(escapeFn( chapter.number ))
    ; __append(": ")
    ; __append(escapeFn( chapter.title ))
    ; __append("</h1>\n    <div class=\"chapter-sub\">\n      <span>")
    ; __append(escapeFn( novel.title ))
    ; __append("</span>\n      <span class=\"meta-sep\">·</span>\n      <span>")
    ; __append(escapeFn( helpers.fmt(chapter.views) ))
    ; __append(" leituras</span>\n      <span class=\"readers-now\" data-readers-now data-novel-id=\"")
    ; __append(escapeFn( novel.id ))
    ; __append("\" hidden></span>\n    </div>\n  </div>\n\n  <div class=\"reader-nav\">\n    <div class=\"container reader-nav-inner\">\n      <a class=\"btn btn-sm btn-outline ")
    ; __append(escapeFn( prev ? '' : 'is-disabled' ))
    ; __append("\"\n         ")
    ; __append(escapeFn( prev ? `href="/book/${novel.slug}/chapter-${prev.number}"` : 'aria-disabled="true"' ))
    ; __append("\n         data-chapter-nav=\"prev\">‹ Anterior</a>\n\n      <div class=\"chapter-jump\">\n        <select data-chapter-jump aria-label=\"Ir para capítulo\">\n          ")
    ;  chapterList.forEach(c => { 
    ; __append("\n            <option value=\"")
    ; __append(escapeFn( c.number ))
    ; __append("\" ")
    ; __append(escapeFn( c.number === chapter.number ? 'selected' : '' ))
    ; __append(">Capítulo ")
    ; __append(escapeFn( c.number ))
    ; __append(": ")
    ; __append(escapeFn( c.title ))
    ; __append("</option>\n          ")
    ;  }) 
    ; __append("\n        </select>\n      </div>\n\n      <a class=\"btn btn-sm btn-outline ")
    ; __append(escapeFn( next ? '' : 'is-disabled' ))
    ; __append("\"\n         ")
    ; __append(escapeFn( next ? `href="/book/${novel.slug}/chapter-${next.number}"` : 'aria-disabled="true"' ))
    ; __append("\n         data-chapter-nav=\"next\">Próxima ›</a>\n    </div>\n  </div>\n\n  <div class=\"reader-body theme-")
    ; __append(escapeFn( 'default' ))
    ; __append("\" data-reader-body>\n    <div class=\"reader-content\" data-reader-content>\n      ")
    ;  chapter.content.split(/\n{2,}/).filter(p => p.trim()).forEach(p => { 
    ; __append("\n        <p>")
    ; __append( helpers.esc(p.trim()).replace(/\n/g, '<br>') )
    ; __append("</p>\n      ")
    ;  }) 
    ; __append("\n    </div>\n\n    <div class=\"reader-footer container\">\n      <div class=\"reader-actions\">\n        ")
    ;  if (user) { 
    ; __append("\n          <button type=\"button\" class=\"btn btn-xs btn-outline\" data-report-chapter data-chapter-id=\"")
    ; __append(escapeFn( chapter.id ))
    ; __append("\">Reportar problema</button>\n        ")
    ;  } 
    ; __append("\n        <a class=\"btn btn-xs btn-outline\" href=\"/book/")
    ; __append(escapeFn( novel.slug ))
    ; __append("\">Voltar à obra</a>\n      </div>\n\n      <div class=\"reader-end-nav\">\n        ")
    ;  if (prev) { 
    ; __append("<a class=\"btn btn-sm btn-outline\" href=\"/book/")
    ; __append(escapeFn( novel.slug ))
    ; __append("/chapter-")
    ; __append(escapeFn( prev.number ))
    ; __append("\">‹ Cap. anterior</a>")
    ;  } 
    ; __append("\n        ")
    ;  if (next) { 
    ; __append("<a class=\"btn btn-sm btn-primary\" href=\"/book/")
    ; __append(escapeFn( novel.slug ))
    ; __append("/chapter-")
    ; __append(escapeFn( next.number ))
    ; __append("\">Próximo capítulo ›</a>\n        ")
    ;  } else { 
    ; __append("<span class=\"end-note\">Você está no capítulo mais recente.</span>")
    ;  } 
    ; __append("\n      </div>\n      ")
    ;  if (downloadJustFinished) { 
    ; __append("\n        <p class=\"finish-note\">✓ Leitura concluída — a cópia hospedada desta obra foi excluída do servidor para liberar espaço.</p>\n      ")
    ;  } 
    ; __append("\n      <p class=\"hotkey-hint\">Dica: use as teclas <kbd>A</kbd> e <kbd>D</kbd> para navegar entre capítulos.</p>\n    </div>\n  </div>\n\n  <div class=\"container reader-comments\">\n    ")
    ; __append( include('partials/comments', { target: 'chapter', id: chapter.id, commentsTotal: 0 }) )
    ; __append("\n  </div>\n</div>\n\n<!-- Configurações do leitor (persistentes via localStorage) -->\n<div class=\"reader-settings\" data-reader-settings hidden>\n  <div class=\"rs-panel\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"reader-settings-title\">\n    <span id=\"reader-settings-title\" class=\"sr-only\">Configurações de leitura</span>\n    <div class=\"rs-head\">\n      <strong>Configurações de leitura</strong>\n      <button type=\"button\" class=\"linklike\" data-rs-close aria-label=\"Fechar\">✕</button>\n    </div>\n    <label class=\"rs-row\"><span>Tema</span>\n      <select data-rs=\"theme\">\n        <option value=\"light\">Claro</option>\n        <option value=\"paper\">Papel</option>\n        <option value=\"sepia\">Sépia</option>\n        <option value=\"night\">Noturno</option>\n        <option value=\"classic\">Clássico (escuro)</option>\n        <option value=\"black\">Preto (AMOLED)</option>\n      </select>\n    </label>\n    <label class=\"rs-row\"><span>Fonte</span>\n      <select data-rs=\"fontFamily\">\n        <option value=\"serif\">Serifada (Livro)</option>\n        <option value=\"sans\">Sem serifa (Sistema)</option>\n        <option value=\"dyslexic\">Dislexia-amigável</option>\n        <option value=\"mono\">Monoespaçada</option>\n      </select>\n    </label>\n    <label class=\"rs-row\"><span>Tamanho</span>\n      <span class=\"rs-inline\">\n        <button type=\"button\" data-font-step=\"-1\" aria-label=\"Diminuir\">A−</button>\n        <select data-rs=\"fontSize\">\n          ")
    ;  [16,18,20,22,24,26,28,30,32,34,36,38,40].forEach(s => { 
    ; __append("<option value=\"")
    ; __append(escapeFn( s ))
    ; __append("px\">")
    ; __append(escapeFn( s ))
    ; __append("</option>")
    ;  }) 
    ; __append("\n        </select>\n        <button type=\"button\" data-font-step=\"1\" aria-label=\"Aumentar\">A+</button>\n      </span>\n    </label>\n    <label class=\"rs-row\"><span>Altura da linha</span>\n      <select data-rs=\"lineHeight\">\n        ")
    ;  ['140%','160%','180%','200%'].forEach(v => { 
    ; __append("<option value=\"")
    ; __append(escapeFn( v ))
    ; __append("\">")
    ; __append(escapeFn( v ))
    ; __append("</option>")
    ;  }) 
    ; __append("\n      </select>\n    </label>\n    <label class=\"rs-row\"><span>Largura</span>\n      <select data-rs=\"pageWidth\">\n        <option value=\"compact\">Compacta</option>\n        <option value=\"standard\">Padrão</option>\n        <option value=\"wide\">Larga</option>\n        <option value=\"full\">Total</option>\n      </select>\n    </label>\n    <label class=\"rs-row\"><span>Espaçamento</span>\n      <select data-rs=\"paragraphSpacing\">\n        <option value=\"wide\">Amplo</option>\n        <option value=\"compact\">Compacto</option>\n      </select>\n    </label>\n    <label class=\"rs-row\"><span>Alinhamento</span>\n      <select data-rs=\"textAlign\">\n        <option value=\"left\">Esquerda</option>\n        <option value=\"justify\">Justificado</option>\n      </select>\n    </label>\n    <label class=\"rs-row\"><span>Recuo de parágrafo</span>\n      <select data-rs=\"indent\">\n        <option value=\"no\">Desligado</option>\n        <option value=\"yes\">Ligado</option>\n      </select>\n    </label>\n    <label class=\"rs-row\"><span>Auto próximo capítulo</span>\n      <select data-rs=\"autoload\">\n        <option value=\"no\">Desligado</option>\n        <option value=\"yes\">Ligado</option>\n      </select>\n    </label>\n    <div class=\"rs-reset\"><button type=\"button\" class=\"linklike\" data-rs-reset>Restaurar padrões</button></div>\n  </div>\n</div>\n<button class=\"rs-fab\" data-rs-open aria-label=\"Configurações de leitura\">Aa</button>\n")
  return __output;

},
  "dashboard/chapter-form": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
novel = __locals.novel,
  id = __locals.id,
  title = __locals.title,
  chapter = __locals.chapter,
  number = __locals.number,
  nextNumber = __locals.nextNumber,
  error = __locals.error,
  content = __locals.content,
  status = __locals.status;
    ; __append("<div class=\"container page dashboard\">\n  <nav class=\"breadcrumb\">\n    <a href=\"/dashboard\">Painel do autor</a> <span>/</span>\n    <a href=\"/dashboard/works/")
    ; __append(escapeFn( novel.id ))
    ; __append("\">")
    ; __append(escapeFn( novel.title ))
    ; __append("</a> <span>/</span>\n    <span class=\"current\">")
    ; __append(escapeFn( chapter && chapter.id ? `Editar capítulo ${chapter.number}` : 'Novo capítulo' ))
    ; __append("</span>\n  </nav>\n  <h1>")
    ; __append(escapeFn( chapter && chapter.id ? `Editar capítulo ${chapter.number}` : `Novo capítulo (nº ${nextNumber})` ))
    ; __append("</h1>\n\n  ")
    ;  if (error) { 
    ; __append("<p class=\"form-error\">")
    ; __append(escapeFn( error ))
    ; __append("</p>")
    ;  } 
    ; __append("\n\n  <form class=\"chapter-editor\" method=\"post\"\n        action=\"")
    ; __append(escapeFn( chapter && chapter.id ? `/dashboard/works/${novel.id}/chapters/${chapter.id}/edit` : `/dashboard/works/${novel.id}/chapters` ))
    ; __append("\">\n    <div class=\"form-grid\">\n      <label>Número do capítulo *\n        <input type=\"number\" name=\"number\" step=\"0.1\" min=\"0.1\" required value=\"")
    ; __append(escapeFn( chapter ? chapter.number : nextNumber ))
    ; __append("\">\n      </label>\n      <label class=\"span-2\">Título *\n        <input type=\"text\" name=\"title\" required maxlength=\"200\" value=\"")
    ; __append(escapeFn( chapter?.title || '' ))
    ; __append("\">\n      </label>\n      <label class=\"span-2\">Conteúdo * <small>(linhas em branco separam parágrafos)</small>\n        <textarea name=\"content\" rows=\"20\" required\n                  placeholder=\"Era uma noite escura e silenciosa...&#10;&#10;O vento soprava entre as torres...\">")
    ; __append(escapeFn( chapter?.content || '' ))
    ; __append("</textarea>\n      </label>\n      <label class=\"span-2\">Situação\n        <select name=\"status\">\n          <option value=\"published\" ")
    ; __append(escapeFn( !chapter || chapter.status === 'published' ? 'selected' : '' ))
    ; __append(">Publicado — visível para leitores</option>\n          <option value=\"draft\" ")
    ; __append(escapeFn( chapter?.status === 'draft' ? 'selected' : '' ))
    ; __append(">Rascunho — só você vê</option>\n        </select>\n      </label>\n    </div>\n    <div class=\"form-actions\">\n      <button type=\"submit\" class=\"btn btn-primary\">Salvar capítulo</button>\n      <a class=\"btn btn-outline\" href=\"/dashboard/works/")
    ; __append(escapeFn( novel.id ))
    ; __append("\">Cancelar</a>\n    </div>\n  </form>\n</div>\n")
  return __output;

},
  "dashboard/chapters": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
novel = __locals.novel,
  title = __locals.title,
  status = __locals.status,
  toLowerCase = __locals.toLowerCase,
  genres = __locals.genres,
  forEach = __locals.forEach,
  g = __locals.g,
  name = __locals.name,
  published = __locals.published,
  id = __locals.id,
  slug = __locals.slug,
  query = __locals.query,
  saved = __locals.saved,
  chapters = __locals.chapters,
  length = __locals.length,
  c = __locals.c,
  number = __locals.number,
  helpers = __locals.helpers,
  fmt = __locals.fmt,
  word_count = __locals.word_count,
  views = __locals.views,
  published_at = __locals.published_at,
  timeAgo = __locals.timeAgo;
    ; __append("<div class=\"container page dashboard\">\n  <nav class=\"breadcrumb\">\n    <a href=\"/dashboard\">Painel do autor</a> <span>/</span>\n    <span class=\"current\">")
    ; __append(escapeFn( novel.title ))
    ; __append("</span>\n  </nav>\n\n  <div class=\"dash-head\">\n    <div>\n      <h1>")
    ; __append(escapeFn( novel.title ))
    ; __append("</h1>\n      <p class=\"result-count\">\n        <span class=\"status-chip status-")
    ; __append(escapeFn( novel.status.toLowerCase() ))
    ; __append("\">")
    ; __append(escapeFn( novel.status ))
    ; __append("</span>\n        ")
    ;  genres.forEach(g => { 
    ; __append("<span class=\"genre-tag\">")
    ; __append(escapeFn( g.name ))
    ; __append("</span>")
    ;  }) 
    ; __append("\n        · ")
    ; __append(escapeFn( novel.published ? 'visível no catálogo' : 'oculta' ))
    ; __append("\n      </p>\n    </div>\n    <div class=\"dash-actions\">\n      <a class=\"btn btn-primary\" href=\"/dashboard/works/")
    ; __append(escapeFn( novel.id ))
    ; __append("/chapters/new\">+ Novo capítulo</a>\n      <a class=\"btn btn-outline\" href=\"/dashboard/works/")
    ; __append(escapeFn( novel.id ))
    ; __append("/edit\">Editar obra</a>\n      ")
    ;  if (novel.published) { 
    ; __append("\n        <a class=\"btn btn-outline\" href=\"/book/")
    ; __append(escapeFn( novel.slug ))
    ; __append("\">Ver no catálogo</a>\n      ")
    ;  } 
    ; __append("\n      <form method=\"post\" action=\"/dashboard/works/")
    ; __append(escapeFn( novel.id ))
    ; __append("/delete\" class=\"inline-form\" data-confirm=\"Excluir a obra e TODOS os capítulos? Esta ação não pode ser desfeita.\">\n        <button class=\"btn btn-danger btn-sm\" type=\"submit\">Excluir obra</button>\n      </form>\n    </div>\n  </div>\n\n  ")
    ;  if (typeof query.saved !== 'undefined') { 
    ; __append("<p class=\"form-success\">Capítulo salvo com sucesso.</p>")
    ;  } 
    ; __append("\n\n  <table class=\"data-table\">\n    <thead>\n      <tr><th>Nº</th><th>Título</th><th>Situação</th><th>Palavras</th><th>Views</th><th>Publicação</th><th>Ações</th></tr>\n    </thead>\n    <tbody>\n      ")
    ;  if (!chapters.length) { 
    ; __append("\n        <tr><td colspan=\"7\" class=\"empty-note\">Nenhum capítulo ainda — crie o primeiro!</td></tr>\n      ")
    ;  } 
    ; __append("\n      ")
    ;  chapters.forEach(c => { 
    ; __append("\n        <tr>\n          <td>")
    ; __append(escapeFn( c.number ))
    ; __append("</td>\n          <td><a class=\"table-title\" href=\"/dashboard/works/")
    ; __append(escapeFn( novel.id ))
    ; __append("/chapters/")
    ; __append(escapeFn( c.id ))
    ; __append("/edit\">")
    ; __append(escapeFn( c.title ))
    ; __append("</a></td>\n          <td><span class=\"badge ")
    ; __append(escapeFn( c.status === 'draft' ? 'badge-hidden' : 'badge-published' ))
    ; __append("\">")
    ; __append(escapeFn( c.status === 'draft' ? 'rascunho' : 'publicado' ))
    ; __append("</span></td>\n          <td>")
    ; __append(escapeFn( helpers.fmt(c.word_count) ))
    ; __append("</td>\n          <td>")
    ; __append(escapeFn( helpers.fmt(c.views) ))
    ; __append("</td>\n          <td>")
    ; __append(escapeFn( c.published_at ? helpers.timeAgo(c.published_at) : '—' ))
    ; __append("</td>\n          <td class=\"table-actions\">\n            <form method=\"post\" action=\"/dashboard/chapters/")
    ; __append(escapeFn( c.id ))
    ; __append("/toggle\" class=\"inline-form\">\n              <button class=\"btn btn-xs btn-outline\" type=\"submit\">")
    ; __append(escapeFn( c.status === 'draft' ? 'Publicar' : 'Despublicar' ))
    ; __append("</button>\n            </form>\n            <a class=\"btn btn-xs btn-outline\" href=\"/dashboard/works/")
    ; __append(escapeFn( novel.id ))
    ; __append("/chapters/")
    ; __append(escapeFn( c.id ))
    ; __append("/edit\">Editar</a>\n            ")
    ;  if (c.status === 'published') { 
    ; __append("\n              <a class=\"btn btn-xs btn-outline\" href=\"/book/")
    ; __append(escapeFn( novel.slug ))
    ; __append("/chapter-")
    ; __append(escapeFn( c.number ))
    ; __append("\">Ver</a>\n            ")
    ;  } 
    ; __append("\n            <form method=\"post\" action=\"/dashboard/chapters/")
    ; __append(escapeFn( c.id ))
    ; __append("/delete\" class=\"inline-form\" data-confirm=\"Excluir o capítulo ")
    ; __append(escapeFn( c.number ))
    ; __append("?\">\n              <button class=\"btn btn-xs btn-danger\" type=\"submit\">Excluir</button>\n            </form>\n          </td>\n        </tr>\n      ")
    ;  }) 
    ; __append("\n    </tbody>\n  </table>\n</div>\n")
  return __output;

},
  "dashboard/index": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
works = __locals.works,
  length = __locals.length,
  helpers = __locals.helpers,
  fmt = __locals.fmt,
  totals = __locals.totals,
  chapters = __locals.chapters,
  views = __locals.views,
  forEach = __locals.forEach,
  w = __locals.w,
  id = __locals.id,
  title = __locals.title,
  type = __locals.type,
  author_name = __locals.author_name,
  status = __locals.status,
  toLowerCase = __locals.toLowerCase,
  chapterCount = __locals.chapterCount,
  published = __locals.published,
  timeAgo = __locals.timeAgo,
  updated_at = __locals.updated_at;
    ; __append("<div class=\"container page dashboard\">\n  <nav class=\"breadcrumb\"><a href=\"/\">Início</a> <span>/</span> <span class=\"current\">Painel do autor</span></nav>\n  <div class=\"dash-head\">\n    <h1>Painel do autor</h1>\n    <a class=\"btn btn-primary\" href=\"/dashboard/works/new\">+ Nova obra</a>\n  </div>\n\n  <div class=\"stat-row\">\n    <div class=\"stat-card\"><strong>")
    ; __append(escapeFn( works.length ))
    ; __append("</strong><span>obras</span></div>\n    <div class=\"stat-card\"><strong>")
    ; __append(escapeFn( helpers.fmt(totals.chapters) ))
    ; __append("</strong><span>capítulos</span></div>\n    <div class=\"stat-card\"><strong>")
    ; __append(escapeFn( helpers.fmt(totals.views) ))
    ; __append("</strong><span>visualizações</span></div>\n  </div>\n\n  ")
    ;  if (!works.length) { 
    ; __append("\n    <div class=\"cta-box\">\n      <h2>Publique sua primeira obra</h2>\n      <p>Crie a obra, defina gêneros e status, e comece a hospedar capítulos — em rascunho ou publicados.</p>\n      <a class=\"btn btn-primary\" href=\"/dashboard/works/new\">Criar obra</a>\n    </div>\n  ")
    ;  } else { 
    ; __append("\n    <table class=\"data-table\">\n      <thead>\n        <tr><th>Obra</th><th>Status</th><th>Capítulos</th><th>Views</th><th>Visibilidade</th><th>Atualizada</th><th></th></tr>\n      </thead>\n      <tbody>\n        ")
    ;  works.forEach(w => { 
    ; __append("\n          <tr>\n            <td>\n              <a class=\"table-title\" href=\"/dashboard/works/")
    ; __append(escapeFn( w.id ))
    ; __append("\">")
    ; __append(escapeFn( w.title ))
    ; __append("</a>\n              <small>")
    ; __append(escapeFn( w.type ))
    ; __append(" · ")
    ; __append(escapeFn( w.author_name ))
    ; __append("</small>\n            </td>\n            <td><span class=\"status-chip status-")
    ; __append(escapeFn( w.status.toLowerCase() ))
    ; __append("\">")
    ; __append(escapeFn( w.status ))
    ; __append("</span></td>\n            <td>")
    ; __append(escapeFn( helpers.fmt(w.chapterCount) ))
    ; __append("</td>\n            <td>")
    ; __append(escapeFn( helpers.fmt(w.views) ))
    ; __append("</td>\n            <td>\n              <form method=\"post\" action=\"/dashboard/works/")
    ; __append(escapeFn( w.id ))
    ; __append("/toggle\" class=\"inline-form\">\n                <button class=\"badge ")
    ; __append(escapeFn( w.published ? 'badge-published' : 'badge-hidden' ))
    ; __append("\" type=\"submit\" title=\"Alternar visibilidade\">\n                  ")
    ; __append(escapeFn( w.published ? 'publicada' : 'oculta' ))
    ; __append("\n                </button>\n              </form>\n            </td>\n            <td>")
    ; __append(escapeFn( helpers.timeAgo(w.updated_at) ))
    ; __append("</td>\n            <td class=\"table-actions\">\n              <a class=\"btn btn-xs btn-outline\" href=\"/dashboard/works/")
    ; __append(escapeFn( w.id ))
    ; __append("\">Capítulos</a>\n              <a class=\"btn btn-xs btn-outline\" href=\"/dashboard/works/")
    ; __append(escapeFn( w.id ))
    ; __append("/edit\">Editar</a>\n            </td>\n          </tr>\n        ")
    ;  }) 
    ; __append("\n      </tbody>\n    </table>\n  ")
    ;  } 
    ; __append("\n</div>\n")
  return __output;

},
  "dashboard/work-form": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
novel = __locals.novel,
  id = __locals.id,
  title = __locals.title,
  error = __locals.error,
  alt_title = __locals.alt_title,
  author_name = __locals.author_name,
  user = __locals.user,
  display_name = __locals.display_name,
  artist = __locals.artist,
  forEach = __locals.forEach,
  s = __locals.s,
  status = __locals.status,
  Ongoing = __locals.Ongoing,
  Completed = __locals.Completed,
  Hiatus = __locals.Hiatus,
  Dropped = __locals.Dropped,
  workTypes = __locals.workTypes,
  t = __locals.t,
  type = __locals.type,
  language = __locals.language,
  description = __locals.description,
  cover_url = __locals.cover_url,
  allGenres = __locals.allGenres,
  g = __locals.g,
  selectedGenres = __locals.selectedGenres,
  includes = __locals.includes,
  name = __locals.name,
  is_adult = __locals.is_adult,
  published = __locals.published;
    ; __append("<div class=\"container page dashboard\">\n  <nav class=\"breadcrumb\">\n    <a href=\"/dashboard\">Painel do autor</a> <span>/</span>\n    <span class=\"current\">")
    ; __append(escapeFn( novel && novel.id ? 'Editar obra' : 'Nova obra' ))
    ; __append("</span>\n  </nav>\n  <h1>")
    ; __append(escapeFn( novel && novel.id ? `Editar: ${novel.title}` : 'Nova obra' ))
    ; __append("</h1>\n\n  ")
    ;  if (error) { 
    ; __append("<p class=\"form-error\">")
    ; __append(escapeFn( error ))
    ; __append("</p>")
    ;  } 
    ; __append("\n\n  <form class=\"work-form\" method=\"post\"\n        action=\"")
    ; __append(escapeFn( novel && novel.id ? `/dashboard/works/${novel.id}/edit` : '/dashboard/works' ))
    ; __append("\">\n    <div class=\"form-grid\">\n      <label class=\"span-2\">Título *\n        <input type=\"text\" name=\"title\" required minlength=\"2\" maxlength=\"200\" value=\"")
    ; __append(escapeFn( novel?.title || '' ))
    ; __append("\">\n      </label>\n      <label>Título alternativo\n        <input type=\"text\" name=\"alt_title\" maxlength=\"200\" value=\"")
    ; __append(escapeFn( novel?.alt_title || '' ))
    ; __append("\">\n      </label>\n      <label>Autor(a) exibido\n        <input type=\"text\" name=\"author_name\" maxlength=\"80\" value=\"")
    ; __append(escapeFn( novel?.author_name ?? user.display_name ))
    ; __append("\">\n        <small>Deixe como está para usar seu nome de exibição.</small>\n      </label>\n      <label>Artista\n        <input type=\"text\" name=\"artist\" maxlength=\"80\" value=\"")
    ; __append(escapeFn( novel?.artist || '' ))
    ; __append("\">\n      </label>\n\n      <fieldset class=\"span-2\">\n        <legend>Classificação</legend>\n        <label>Status\n          <select name=\"status\">\n            ")
    ;  ['Ongoing','Completed','Hiatus','Dropped'].forEach(s => { 
    ; __append("\n              <option value=\"")
    ; __append(escapeFn( s ))
    ; __append("\" ")
    ; __append(escapeFn( novel?.status === s ? 'selected' : '' ))
    ; __append(">")
    ; __append(escapeFn( { Ongoing: 'Em andamento', Completed: 'Completa', Hiatus: 'Em hiato', Dropped: 'Abandonada' }[s] ))
    ; __append("</option>\n            ")
    ;  }) 
    ; __append("\n          </select>\n        </label>\n        <label>Tipo\n          <select name=\"type\">\n            ")
    ;  (typeof workTypes !== 'undefined' ? workTypes : ['Novel','Light Novel','Web Novel','Original','Manga','Manhwa','Manhua','Fanfic','Comic']).forEach(t => { 
    ; __append("\n              <option value=\"")
    ; __append(escapeFn( t ))
    ; __append("\" ")
    ; __append(escapeFn( (novel?.type || 'Novel') === t ? 'selected' : '' ))
    ; __append(">")
    ; __append(escapeFn( t ))
    ; __append("</option>\n            ")
    ;  }) 
    ; __append("\n          </select>\n        </label>\n        <label>Idioma\n          <select name=\"language\">\n            <option value=\"pt\" ")
    ; __append(escapeFn( novel?.language === 'pt' ? 'selected' : '' ))
    ; __append(">Português</option>\n            <option value=\"en\" ")
    ; __append(escapeFn( novel?.language === 'en' ? 'selected' : '' ))
    ; __append(">Inglês</option>\n            <option value=\"es\" ")
    ; __append(escapeFn( novel?.language === 'es' ? 'selected' : '' ))
    ; __append(">Espanhol</option>\n          </select>\n        </label>\n      </fieldset>\n\n      <label class=\"span-2\">Sinopse\n        <textarea name=\"description\" rows=\"6\" maxlength=\"5000\">")
    ; __append(escapeFn( novel?.description || '' ))
    ; __append("</textarea>\n      </label>\n\n      <label class=\"span-2\">Capa — URL externa\n        <input type=\"url\" name=\"cover_url\" placeholder=\"https://...\" value=\"")
    ; __append(escapeFn( novel?.cover_url || '' ))
    ; __append("\">\n      </label>\n      <label class=\"span-2\">Capa — enviar arquivo <small>(png/jpg/webp, máx. 3 MB)</small>\n        <input type=\"file\" accept=\"image/*\" data-cover-file>\n        <input type=\"hidden\" name=\"cover_data\" data-cover-data>\n        <img class=\"cover-preview\" data-cover-preview src=\"")
    ; __append(escapeFn( novel?.cover_url || '' ))
    ; __append("\" alt=\"\" hidden>\n      </label>\n\n      <fieldset class=\"span-2\">\n        <legend>Gêneros <small>(segure Ctrl para vários)</small></legend>\n        <select name=\"genres\" multiple size=\"8\" class=\"genre-multi\">\n          ")
    ;  allGenres.forEach(g => { 
    ; __append("\n            <option value=\"")
    ; __append(escapeFn( g.id ))
    ; __append("\" ")
    ; __append(escapeFn( selectedGenres.includes(g.id) ? 'selected' : '' ))
    ; __append(">")
    ; __append(escapeFn( g.name ))
    ; __append("</option>\n          ")
    ;  }) 
    ; __append("\n        </select>\n      </fieldset>\n\n      <label class=\"check-row\">\n        <input type=\"checkbox\" name=\"is_adult\" ")
    ; __append(escapeFn( novel?.is_adult ? 'checked' : '' ))
    ; __append(">\n        Conteúdo adulto (+18) — exibe o selo 18+ sem bloquear o acesso\n      </label>\n      <label class=\"check-row\">\n        <input type=\"checkbox\" name=\"published\" ")
    ; __append(escapeFn( !novel || novel.published ? 'checked' : '' ))
    ; __append(">\n        Obra visível no catálogo público\n      </label>\n    </div>\n\n    <div class=\"form-actions\">\n      <button type=\"submit\" class=\"btn btn-primary\">Salvar obra</button>\n      <a class=\"btn btn-outline\" href=\"/dashboard\">Cancelar</a>\n    </div>\n  </form>\n</div>\n")
  return __output;

},
  "downloads": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
fmtBytes = __locals.fmtBytes,
  totalSize = __locals.totalSize,
  rows = __locals.rows,
  length = __locals.length,
  forEach = __locals.forEach,
  r = __locals.r,
  slug = __locals.slug,
  title = __locals.title,
  novel_status = __locals.novel_status,
  helpers = __locals.helpers,
  timeAgo = __locals.timeAgo,
  created_at = __locals.created_at,
  files = __locals.files,
  total_chapters = __locals.total_chapters,
  last_chapter = __locals.last_chapter,
  size_bytes = __locals.size_bytes,
  novel_id = __locals.novel_id;
    ; __append("<div class=\"container page\">\n  <nav class=\"breadcrumb\"><a href=\"/\">Início</a> <span>/</span> <span class=\"current\">Leituras hospedadas</span></nav>\n  <div class=\"dash-head\">\n    <div>\n      <h1>Leituras hospedadas</h1>\n      <p class=\"result-count\">Obras baixadas ficam no servidor até você concluir — então são excluídas para liberar espaço (")
    ; __append(escapeFn( fmtBytes(totalSize) ))
    ; __append(" em uso agora).</p>\n    </div>\n  </div>\n\n  ")
    ;  if (!rows.length) { 
    ; __append("\n    <p class=\"empty-note\">Nenhuma obra hospedada. Abra uma obra no catálogo e use “⬇ Baixar para leitura hospedada”.</p>\n  ")
    ;  } else { 
    ; __append("\n    <table class=\"data-table\">\n      <thead><tr><th>Obra</th><th>Capítulos hospedados</th><th>Última leitura</th><th>Espaço</th><th>Ações</th></tr></thead>\n      <tbody>\n        ")
    ;  rows.forEach(r => { 
    ; __append("\n          <tr>\n            <td>\n              <a class=\"table-title\" href=\"/book/")
    ; __append(escapeFn( r.slug ))
    ; __append("\">")
    ; __append(escapeFn( r.title ))
    ; __append("</a>\n              <small>")
    ; __append(escapeFn( r.novel_status ))
    ; __append(" · baixada ")
    ; __append(escapeFn( helpers.timeAgo(r.created_at) ))
    ; __append("</small>\n            </td>\n            <td>")
    ; __append(escapeFn( r.files ))
    ; __append(" de ")
    ; __append(escapeFn( r.total_chapters ))
    ; __append("</td>\n            <td>")
    ; __append(escapeFn( r.last_chapter ? 'Cap. ' + r.last_chapter : '—' ))
    ; __append("</td>\n            <td>")
    ; __append(escapeFn( fmtBytes(r.size_bytes) ))
    ; __append("</td>\n            <td class=\"table-actions\">\n              ")
    ;  if (r.last_chapter) { 
    ; __append("\n                <a class=\"btn btn-xs btn-outline\" href=\"/book/")
    ; __append(escapeFn( r.slug ))
    ; __append("/chapter-")
    ; __append(escapeFn( r.last_chapter ))
    ; __append("\">Continuar</a>\n              ")
    ;  } else { 
    ; __append("\n                <a class=\"btn btn-xs btn-outline\" href=\"/book/")
    ; __append(escapeFn( r.slug ))
    ; __append("/chapter-1\">Começar</a>\n              ")
    ;  } 
    ; __append("\n              <button class=\"btn btn-xs btn-danger\" data-finish-download data-novel-id=\"")
    ; __append(escapeFn( r.novel_id ))
    ; __append("\"\n                      data-reload=\"1\">Concluir e liberar espaço</button>\n            </td>\n          </tr>\n        ")
    ;  }) 
    ; __append("\n      </tbody>\n    </table>\n    <p class=\"result-count\">A cópia só é removida quando você confirma “Concluir e liberar espaço”. A obra e seu histórico continuam preservados.</p>\n  ")
    ;  } 
    ; __append("\n</div>\n")
  return __output;

},
  "error": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
title = __locals.title,
  message = __locals.message;
    ; __append("<div class=\"container error-page\">\n  <div class=\"error-card\">\n    <h1>")
    ; __append(escapeFn( title ))
    ; __append("</h1>\n    <p>")
    ; __append(escapeFn( message ))
    ; __append("</p>\n    <a class=\"btn btn-primary\" href=\"/\">Voltar ao início</a>\n  </div>\n</div>\n")
  return __output;

},
  "footer": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
getFullYear = __locals.getFullYear;
    ; __append("<footer class=\"site-footer\">\n  <div class=\"container footer-inner\">\n    <div class=\"footer-brand\">\n      <a class=\"brand\" href=\"/\"><span class=\"brand-mark\" aria-hidden=\"true\">EN</span><span class=\"brand-name\">Evil Novel</span></a>\n      <p>Um espaço para descobrir histórias reais, ler obras de domínio público sem cadastro e chegar direto à fonte oficial das demais — com transparência sobre a origem de cada obra.</p>\n      <span class=\"footer-source\">Dados: Gutendex · Open Library · AniList · MangaDex · Wattpad · SquidgeWorld Archive · Portkey Archive · MediaMiner · NovelPing · Textos públicos: Project Gutenberg</span>\n    </div>\n    <div><strong class=\"footer-heading\">Descobrir</strong><ul class=\"footer-links\"><li><a href=\"/sort/updates\">Todo o acervo</a></li><li><a href=\"/sort/hot\">Destaques</a></li><li><a href=\"/sort/popular\">Mais populares</a></li><li><a href=\"/genres/classicos\">Clássicos</a></li></ul></div>\n    <div><strong class=\"footer-heading\">Sua conta (opcional)</strong><ul class=\"footer-links\"><li><a href=\"/library\">Minha biblioteca</a></li><li><a href=\"/preferences\">Preferências</a></li><li><a href=\"/downloads\">Leituras hospedadas</a></li><li><a href=\"/register\">Publicar uma obra</a></li></ul></div>\n    <div><strong class=\"footer-heading\">Transparência</strong><ul class=\"footer-links\"><li><a href=\"https://gutendex.com\" target=\"_blank\" rel=\"noopener noreferrer\">Sobre a fonte ↗</a></li><li><a href=\"https://novelping.com\" target=\"_blank\" rel=\"noopener noreferrer\">NovelPing ↗</a></li><li><a href=\"https://www.gutenberg.org/policy/permission.html\" target=\"_blank\" rel=\"noopener noreferrer\">Direitos e licenças ↗</a></li><li><a href=\"/api/titles\">API do catálogo</a></li></ul></div>\n  </div>\n  <div class=\"footer-base container\"><span>© ")
    ; __append(escapeFn( new Date().getFullYear() ))
    ; __append(" Evil Novel · Projeto educacional.</span><span>Obras e metadados pertencem aos seus autores e provedores de origem.</span></div>\n</footer>\n<a href=\"#\" class=\"backtop\" data-backtop aria-label=\"Voltar ao topo\"><svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M12 19V5m-7 7 7-7 7 7\"/></svg></a>\n")
  return __output;

},
  "header": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
allGenres = __locals.allGenres,
  forEach = __locals.forEach,
  g = __locals.g,
  slug = __locals.slug,
  name = __locals.name,
  keyword = __locals.keyword,
  user = __locals.user,
  display_name = __locals.display_name,
  slice = __locals.slice,
  toUpperCase = __locals.toUpperCase,
  role = __locals.role,
  path = __locals.path;
    ; __append("<header class=\"site-header\">\n  <div class=\"container header-inner\">\n    <button class=\"nav-toggle\" data-nav-toggle aria-label=\"Abrir menu\" aria-expanded=\"false\" aria-controls=\"main-nav\"><span></span><span></span><span></span></button>\n    <a class=\"brand\" href=\"/\">\n      <span class=\"brand-mark\" aria-hidden=\"true\"><svg viewBox=\"0 0 32 32\" width=\"32\" height=\"32\" xmlns=\"http://www.w3.org/2000/svg\"><rect width=\"32\" height=\"32\" rx=\"9\" fill=\"#e25544\"/><path d=\"M5 16c4-5.8 7.7-8.4 11-8.4S23 10.2 27 16c-4 5.8-7.7 8.4-11 8.4S9 21.8 5 16Z\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\"/><circle cx=\"16\" cy=\"16\" r=\"4\" fill=\"#fff\"/><path d=\"M16 13.5v5\" stroke=\"#e25544\" stroke-width=\"2\" stroke-linecap=\"round\"/></svg></span>\n      <span class=\"brand-copy\"><span class=\"brand-name\">Evil Novel</span><small>READ SOMETHING REAL</small></span>\n    </a>\n    <nav class=\"main-nav\" id=\"main-nav\" aria-label=\"Navegação principal\">\n      <ul>\n        <li><a href=\"/sort/updates\">Explorar</a></li>\n        <li class=\"dropdown\"><a href=\"/sort/hot\">Em alta</a></li>\n        <li class=\"dropdown dropdown--wide\">\n          <a href=\"#\" data-dropdown-toggle aria-expanded=\"false\">Gêneros <svg width=\"10\" height=\"10\" viewBox=\"0 0 24 24\" fill=\"currentColor\" aria-hidden=\"true\"><path d=\"M7 10l5 5 5-5z\"/></svg></a>\n          <div class=\"dropdown-menu genre-grid\">")
    ;  allGenres.forEach(g => { 
    ; __append("<a href=\"/genres/")
    ; __append(escapeFn( g.slug ))
    ; __append("\">")
    ; __append(escapeFn( g.name ))
    ; __append("</a>")
    ;  }) 
    ; __append("</div>\n        </li>\n      </ul>\n    </nav>\n    <form class=\"search\" action=\"/search\" role=\"search\" data-live-search>\n      <div class=\"search-holder\"><input type=\"search\" name=\"keyword\" placeholder=\"Buscar título ou autor\" aria-label=\"Buscar título ou autor\" autocomplete=\"off\" value=\"")
    ; __append(escapeFn( typeof keyword !== 'undefined' && keyword ? keyword : '' ))
    ; __append("\"><button type=\"submit\" aria-label=\"Buscar\"><svg width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"m21 21-4.3-4.3\"/></svg></button></div>\n      <div class=\"search-results\" data-search-results hidden></div>\n    </form>\n    <div class=\"header-actions\">\n      ")
    ;  if (user) { 
    ; __append("\n        <div class=\"dropdown user-menu\">\n          <a href=\"#\" data-dropdown-toggle aria-expanded=\"false\" class=\"user-trigger\"><span class=\"user-avatar\">")
    ; __append(escapeFn( user.display_name.slice(0, 1).toUpperCase() ))
    ; __append("</span><span class=\"user-name\">")
    ; __append(escapeFn( user.display_name ))
    ; __append("</span><svg width=\"10\" height=\"10\" viewBox=\"0 0 24 24\" fill=\"currentColor\"><path d=\"M7 10l5 5 5-5z\"/></svg></a>\n          <ul class=\"dropdown-menu dropdown-menu--right\">\n            ")
    ;  if (user.role === 'author' || user.role === 'admin') { 
    ; __append("<li><a href=\"/dashboard\">Painel do autor</a></li>")
    ;  } 
    ; __append("\n            ")
    ;  if (user.role === 'admin') { 
    ; __append("<li><a href=\"/admin\">Administração</a></li>")
    ;  } 
    ; __append("\n            <li><a href=\"/library\">Minha biblioteca</a></li><li><a href=\"/downloads\">Leituras hospedadas</a></li><li><a href=\"/preferences\">Preferências</a></li><li><a href=\"/profile\">Configurações</a></li>\n            <li><form action=\"/logout\" method=\"post\"><button type=\"submit\" class=\"linklike\">Sair da conta</button></form></li>\n          </ul>\n        </div>\n      ")
    ;  } else { 
    ; __append("<a class=\"login-link\" href=\"/login?next=")
    ; __append(escapeFn( encodeURIComponent(path) ))
    ; __append("\">Entrar</a><a class=\"login-link\" href=\"/register\" title=\"Conta opcional: favoritos, recomendações e publicação de obras próprias\">Criar conta</a>")
    ;  } 
    ; __append("\n    </div>\n  </div>\n</header>\n")
  return __output;

},
  "home": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
hero = __locals.hero,
  hot = __locals.hot,
  length = __locals.length,
  slug = __locals.slug,
  cover_url = __locals.cover_url,
  helpers = __locals.helpers,
  altCover = __locals.altCover,
  title = __locals.title,
  author_name = __locals.author_name,
  fmt = __locals.fmt,
  catalogStats = __locals.catalogStats,
  works = __locals.works,
  authors = __locals.authors,
  chapters = __locals.chapters,
  myDownloads = __locals.myDownloads,
  forEach = __locals.forEach,
  r = __locals.r,
  files = __locals.files,
  continueReading = __locals.continueReading,
  chapter_number = __locals.chapter_number,
  chapter_title = __locals.chapter_title,
  forYou = __locals.forYou,
  novels = __locals.novels,
  showRank = __locals.showRank,
  asianWorks = __locals.asianWorks,
  novelsHome = __locals.novelsHome,
  fanficsHome = __locals.fanficsHome,
  allGenres = __locals.allGenres,
  g = __locals.g,
  name = __locals.name,
  latest = __locals.latest,
  catalogProvider = __locals.catalogProvider;
    ;  const featured = (typeof hero !== 'undefined' && hero) ? hero : (hot && hot.length ? hot[0] : null); 
    ; __append("\n<section class=\"hero\">\n  <div class=\"container hero-grid\">\n    <div class=\"hero-copy\">\n      <span class=\"eyebrow\"><span class=\"live-dot\"></span> Acervo conectado a fontes abertas de livros, quadrinhos e fanfics</span>\n      <h1>Histórias <em>reais.</em><br>Leitura do seu jeito.</h1>\n      <p class=\"hero-lead\">Descubra novels, light novels, mangás, manhwas, manhuas, fanfics e quadrinhos com origem verificável — inclusive obras +18 sinalizadas. Leia textos de domínio público direto na página, sem cadastro; nas demais obras, acesse a fonte oficial em um clique.</p>\n      <form class=\"hero-search\" action=\"/search\" role=\"search\">\n        <svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"m21 21-4.3-4.3\"/></svg>\n        <input type=\"search\" name=\"keyword\" placeholder=\"Título ou autor — ex.: Jane Austen\" aria-label=\"Buscar título ou autor\" required minlength=\"2\">\n        <button class=\"btn btn-primary\" type=\"submit\">Explorar acervo</button>\n      </form>\n      <div class=\"hero-proof\">\n        <span>✓ Metadados verificáveis</span><span>✓ Leitura sem cadastro</span><span>✓ Filtros para +18</span>\n      </div>\n    </div>\n    <div class=\"hero-showcase\">\n      ")
    ;  if (featured) { 
    ; __append("\n        <div class=\"showcase-orbit orbit-one\"></div><div class=\"showcase-orbit orbit-two\"></div>\n        <a class=\"featured-book\" href=\"/book/")
    ; __append(escapeFn( featured.slug ))
    ; __append("\">\n          <span class=\"featured-kicker\">DESTAQUE DO ACERVO</span>\n          <div class=\"featured-cover\">\n            <img src=\"")
    ; __append(escapeFn( featured.cover_url || helpers.altCover(featured.slug) ))
    ; __append("\" alt=\"Capa de ")
    ; __append(escapeFn( featured.title ))
    ; __append("\" data-cover-image data-cover-fallback=\"")
    ; __append(escapeFn( helpers.altCover(featured.slug) ))
    ; __append("\">\n            <span class=\"verified-seal\">✓ Origem verificada</span>\n          </div>\n          <div class=\"featured-info\">\n            <strong>")
    ; __append(escapeFn( featured.title ))
    ; __append("</strong>\n            <span>")
    ; __append(escapeFn( featured.author_name ))
    ; __append("</span>\n            <small>Conhecer esta obra <b>→</b></small>\n          </div>\n        </a>\n      ")
    ;  } else { 
    ; __append("\n        <div class=\"featured-book featured-book--empty\">\n          <span class=\"featured-kicker\">ACERVO EM SINCRONIZAÇÃO</span>\n          <div class=\"empty-book-mark\">EN</div>\n          <div class=\"featured-info\"><strong>Novas histórias estão chegando</strong><span>A primeira sincronização acontece automaticamente.</span><small><a href=\"/search?keyword=Jane%20Austen&discover=1\">Buscar um título agora →</a></small></div>\n        </div>\n      ")
    ;  } 
    ; __append("\n    </div>\n  </div>\n  <div class=\"container hero-stats\" aria-label=\"Números do acervo\">\n    <div><strong>")
    ; __append(escapeFn( helpers.fmt(catalogStats.works) ))
    ; __append("</strong><span>obras catalogadas</span></div>\n    <div><strong>")
    ; __append(escapeFn( helpers.fmt(catalogStats.authors) ))
    ; __append("</strong><span>autores no acervo</span></div>\n    <div><strong>")
    ; __append(escapeFn( helpers.fmt(catalogStats.chapters) ))
    ; __append("</strong><span>capítulos para ler</span></div>\n    <div class=\"source-stat\"><span>FONTES CONECTADAS</span><strong>Gutendex · Open Library <small>· AniList · MangaDex · Wattpad · SquidgeWorld Archive · Portkey Archive · MediaMiner · NovelPing</small></strong></div>\n  </div>\n</section>\n\n")
    ;  if (myDownloads && myDownloads.length) { 
    ; __append("\n  <section class=\"container home-section\">\n    <div class=\"section-head\"><div><span class=\"section-kicker\">SUA ESTANTE</span><h2><a href=\"/downloads\">Leituras hospedadas</a></h2></div><a class=\"see-all\" href=\"/downloads\">Gerenciar →</a></div>\n    <div class=\"continue-strip\">\n      ")
    ;  myDownloads.forEach(r => { 
    ; __append("<a class=\"continue-card\" href=\"/book/")
    ; __append(escapeFn( r.slug ))
    ; __append("\"><img src=\"")
    ; __append(escapeFn( r.cover_url || helpers.altCover(r.slug) ))
    ; __append("\" alt=\"Capa de ")
    ; __append(escapeFn( r.title ))
    ; __append("\" loading=\"lazy\" data-cover-image data-cover-fallback=\"")
    ; __append(escapeFn( helpers.altCover(r.slug) ))
    ; __append("\"><span class=\"continue-info\"><strong>")
    ; __append(escapeFn( r.title ))
    ; __append("</strong><small>")
    ; __append(escapeFn( r.files ))
    ; __append(" capítulos disponíveis · cópia privada</small></span><span class=\"continue-arrow\">→</span></a>")
    ;  }) 
    ; __append("\n    </div>\n  </section>\n")
    ;  } 
    ; __append("\n\n")
    ;  if (continueReading.length) { 
    ; __append("\n  <section class=\"container home-section continue-reading\">\n    <div class=\"section-head\"><div><span class=\"section-kicker\">DE ONDE VOCÊ PAROU</span><h2>Continue lendo</h2></div></div>\n    <div class=\"continue-strip\">\n      ")
    ;  continueReading.forEach(r => { 
    ; __append("<a class=\"continue-card\" href=\"/book/")
    ; __append(escapeFn( r.slug ))
    ; __append("/chapter-")
    ; __append(escapeFn( r.chapter_number ))
    ; __append("\"><img src=\"")
    ; __append(escapeFn( r.cover_url || helpers.altCover(r.slug) ))
    ; __append("\" alt=\"Capa de ")
    ; __append(escapeFn( r.title ))
    ; __append("\" loading=\"lazy\" data-cover-image data-cover-fallback=\"")
    ; __append(escapeFn( helpers.altCover(r.slug) ))
    ; __append("\"><span class=\"continue-info\"><strong>")
    ; __append(escapeFn( r.title ))
    ; __append("</strong><small>Cap. ")
    ; __append(escapeFn( r.chapter_number ))
    ; __append(": ")
    ; __append(escapeFn( r.chapter_title ))
    ; __append("</small></span><span class=\"continue-arrow\">→</span></a>")
    ;  }) 
    ; __append("\n    </div>\n  </section>\n")
    ;  } 
    ; __append("\n\n")
    ;  if (forYou && forYou.length) { 
    ; __append("\n  <section class=\"container home-section\" id=\"foryou-section\">\n    <div class=\"section-head\"><div><span class=\"section-kicker\">CURADORIA PESSOAL</span><h2>Para você</h2></div><button class=\"btn btn-xs btn-outline\" data-user-sync>Atualizar recomendações</button></div>\n    <p class=\"result-count\">Sugestões baseadas nas suas leituras, favoritos e preferências.</p>\n    <div id=\"foryou-cards\">")
    ; __append( include('partials/card-grid', { novels: forYou, showRank: false }) )
    ; __append("</div>\n  </section>\n")
    ;  } 
    ; __append("\n\n")
    ;  if (asianWorks && asianWorks.length) { 
    ; __append("\n<section class=\"container home-section\" id=\"asian-section\">\n  <div class=\"section-head\">\n    <div><span class=\"section-kicker\">PRIORIDADE DA HOME · MANHWA · MANGÁ · MANHUA · LIGHT NOVEL · WEB NOVEL</span><h2>Obras asiáticas</h2></div>\n    <div class=\"type-pills\">\n      <a href=\"/sort/popular?type=Manhwa\">Manhwa</a>\n      <a href=\"/sort/popular?type=Manga\">Mangá</a>\n      <a href=\"/sort/popular?type=Manhua\">Manhua</a>\n      <a href=\"/sort/popular?type=Light%20Novel\">Light Novel</a>\n      <a href=\"/sort/popular?type=Web%20Novel\">Web Novel</a>\n    </div>\n  </div>\n  <div id=\"asian-cards\">")
    ; __append( include('partials/card-grid', { novels: asianWorks, showRank: false }) )
    ; __append("</div>\n</section>\n")
    ;  } 
    ; __append("\n\n")
    ;  if (novelsHome && novelsHome.length) { 
    ; __append("\n<section class=\"container home-section\" id=\"novels-section\">\n  <div class=\"section-head\">\n    <div><span class=\"section-kicker\">NOVELS · CLÁSSICOS · ORIGINAIS</span><h2><a href=\"/sort/popular?type=Novel\">Novels</a></h2></div>\n    <a class=\"see-all\" href=\"/sort/popular?type=Novel\">Ver novels →</a>\n  </div>\n  <div id=\"novels-cards\">")
    ; __append( include('partials/card-grid', { novels: novelsHome, showRank: false }) )
    ; __append("</div>\n</section>\n")
    ;  } 
    ; __append("\n\n")
    ;  if (fanficsHome && fanficsHome.length) { 
    ; __append("\n<section class=\"container home-section\" id=\"fanfics-section\">\n  <div class=\"section-head\">\n    <div><span class=\"section-kicker\">FANFICS · HISTÓRIAS DE FÃS</span><h2><a href=\"/sort/popular?type=Fanfic\">Fanfics</a></h2></div>\n    <a class=\"see-all\" href=\"/sort/popular?type=Fanfic\">Ver fanfics →</a>\n  </div>\n  <div id=\"fanfics-cards\">")
    ; __append( include('partials/card-grid', { novels: fanficsHome, showRank: false }) )
    ; __append("</div>\n</section>\n")
    ;  } 
    ; __append("\n\n<section class=\"container home-section\" id=\"hot-section\">\n  <div class=\"section-head\">\n    <div><span class=\"section-kicker\">DESTAQUES DA COMUNIDADE</span><h2><a href=\"/sort/hot\">Em destaque</a></h2></div>\n    <select data-genre-filter=\"/ajax/hot-novels\" data-target=\"#hot-cards\" class=\"genre-select\" aria-label=\"Filtrar destaques por gênero\"><option value=\"all\">Todos os gêneros</option>")
    ;  allGenres.forEach(g => { 
    ; __append("<option value=\"")
    ; __append(escapeFn( g.slug ))
    ; __append("\">")
    ; __append(escapeFn( g.name ))
    ; __append("</option>")
    ;  }) 
    ; __append("</select>\n  </div>\n  <div id=\"hot-cards\">")
    ; __append( include('partials/card-grid', { novels: hot, showRank: true }) )
    ; __append("</div>\n</section>\n\n<section class=\"container home-section\" id=\"latest-section\">\n  <div class=\"section-head\">\n    <div><span class=\"section-kicker\">CHEGARAM RECENTEMENTE</span><h2><a href=\"/sort/updates\">Novidades no catálogo</a></h2></div>\n    <a class=\"see-all\" href=\"/sort/updates\">Ver todo o acervo →</a>\n  </div>\n  <div id=\"latest-cards\">")
    ; __append( include('partials/card-grid', { novels: latest, showRank: false }) )
    ; __append("</div>\n</section>\n\n<section class=\"container home-section publish-cta\">\n  <div class=\"cta-box\">\n    <span class=\"section-kicker\">LEITURA SEM COMPLICAÇÃO</span>\n    <h2>Seu próximo livro começa com uma busca.</h2>\n    <p>Os metadados vêm de fontes abertas e oficiais — <a href=\"https://gutendex.com\" target=\"_blank\" rel=\"noopener noreferrer\">Gutendex</a>, <a href=\"https://openlibrary.org\" target=\"_blank\" rel=\"noopener noreferrer\">Open Library</a>, <a href=\"https://anilist.co\" target=\"_blank\" rel=\"noopener noreferrer\">AniList</a>, <a href=\"https://mangadex.org\" target=\"_blank\" rel=\"noopener noreferrer\">MangaDex</a>, <a href=\"https://www.wattpad.com\" target=\"_blank\" rel=\"noopener noreferrer\">Wattpad</a>, <a href=\"https://squidgeworld.org\" target=\"_blank\" rel=\"noopener noreferrer\">SquidgeWorld Archive</a>, <a href=\"https://portkey-archive.org\" target=\"_blank\" rel=\"noopener noreferrer\">Portkey Archive</a>, <a href=\"https://www.mediaminer.org\" target=\"_blank\" rel=\"noopener noreferrer\">MediaMiner</a> e <a href=\"https://novelping.com\" target=\"_blank\" rel=\"noopener noreferrer\">NovelPing</a> - cobrindo novels, light novels, web novels, mangás, manhwas, manhuas, fanfics de todas as mídias e quadrinhos, inclusive obras +18 sinalizadas com o selo 18+. A leitura é aberta, sem cadastro: os textos em domínio público disponíveis são carregados do Project Gutenberg sob demanda e, nas obras cujo texto é protegido, a ficha leva direto ao link oficial da fonte. Conta é opcional — útil para favoritos, recomendações e para publicar obras próprias.</p>\n    <div class=\"cta-actions\"><a class=\"btn btn-primary\" href=\"/sort/popular\">Explorar o acervo</a><a class=\"btn btn-outline\" href=\"/sort/popular?adult=clean\">Ver obras sem +18</a></div>\n    <small class=\"provider-credit\">")
    ; __append(escapeFn( catalogProvider ))
    ; __append(" · títulos e autores não são gerados por IA</small>\n  </div>\n</section>\n")
  return __output;

},
  "layout": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
title = __locals.title,
  site = __locals.site,
  name = __locals.name,
  body = __locals.body;
    ; __append("<!DOCTYPE html>\n<html lang=\"pt-BR\">\n<head>\n  <meta charset=\"UTF-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n  <title>")
    ; __append(escapeFn( title ))
    ; __append("</title>\n  <meta name=\"theme-color\" content=\"#11100f\">\n  <meta name=\"description\" content=\"Evil Novel — descubra livros, novels e fanfics com fontes verificáveis, leia textos de domínio público sem cadastro e acesse direto a fonte oficial das demais obras.\">\n  <meta property=\"og:site_name\" content=\"")
    ; __append(escapeFn( site.name ))
    ; __append("\">\n  <meta property=\"og:title\" content=\"")
    ; __append(escapeFn( title ))
    ; __append("\">\n  <meta property=\"og:type\" content=\"website\">\n  <link rel=\"icon\" href=\"/img/favicon.svg\" type=\"image/svg+xml\">\n  <link rel=\"preconnect\" href=\"https://fonts.googleapis.com\">\n  <link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin>\n  <link href=\"https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,600;0,700;1,600&display=swap\" rel=\"stylesheet\">\n  <link rel=\"stylesheet\" href=\"/css/style.css?v=10\">\n  <link rel=\"stylesheet\" href=\"/css/reader.css?v=10\">\n</head>\n<body>\n  <a class=\"skip-link\" href=\"#container\">Ir para o conteúdo</a>\n  <div id=\"wrapper\">\n    ")
    ; __append( include('header') )
    ; __append("\n    <main id=\"container\" tabindex=\"-1\">")
    ; __append( body )
    ; __append("</main>\n    ")
    ; __append( include('footer') )
    ; __append("\n  </div>\n  <div class=\"toast\" data-toast role=\"status\" aria-live=\"polite\" hidden></div>\n  <script src=\"/js/app.js?v=10\" defer></script>\n</body>\n</html>\n")
  return __output;

},
  "library": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
tab = __locals.tab,
  bookmarks = __locals.bookmarks,
  length = __locals.length,
  history = __locals.history,
  forEach = __locals.forEach,
  n = __locals.n,
  slug = __locals.slug,
  cover_url = __locals.cover_url,
  helpers = __locals.helpers,
  altCover = __locals.altCover,
  title = __locals.title,
  author_name = __locals.author_name,
  status = __locals.status,
  fmt = __locals.fmt,
  chapterCount = __locals.chapterCount,
  timeAgo = __locals.timeAgo,
  saved_at = __locals.saved_at,
  lastChapter = __locals.lastChapter,
  number = __locals.number,
  id = __locals.id,
  h = __locals.h,
  updated_at = __locals.updated_at,
  chapter_number = __locals.chapter_number,
  chapter_title = __locals.chapter_title;
    ; __append("<div class=\"container page\">\n  <nav class=\"breadcrumb\"><a href=\"/\">Início</a> <span>/</span> <span class=\"current\">Minha biblioteca</span></nav>\n  <h1>Minha biblioteca</h1>\n\n  <div class=\"library-tabs\">\n    <a class=\"tab ")
    ; __append(escapeFn( tab === 'library' ? 'is-active' : '' ))
    ; __append("\" href=\"/library\">Salvos (")
    ; __append(escapeFn( bookmarks.length ))
    ; __append(")</a>\n    <a class=\"tab ")
    ; __append(escapeFn( tab === 'history' ? 'is-active' : '' ))
    ; __append("\" href=\"/library?tab=history\">Histórico (")
    ; __append(escapeFn( history.length ))
    ; __append(")</a>\n  </div>\n\n  ")
    ;  if (tab === 'library') { 
    ; __append("\n    ")
    ;  if (!bookmarks.length) { 
    ; __append("\n      <p class=\"empty-note\">Você ainda não salvou nenhuma obra. Use o botão “+ Minha biblioteca” na página de uma obra.</p>\n    ")
    ;  } else { 
    ; __append("\n      <div class=\"library-list\">\n        ")
    ;  bookmarks.forEach(n => { 
    ; __append("\n          <div class=\"library-item\">\n            <a href=\"/book/")
    ; __append(escapeFn( n.slug ))
    ; __append("\" class=\"library-cover\">\n              <img src=\"")
    ; __append(escapeFn( n.cover_url || helpers.altCover(n.slug) ))
    ; __append("\" alt=\"Capa de ")
    ; __append(escapeFn( n.title ))
    ; __append("\" data-cover-image data-cover-fallback=\"")
    ; __append(escapeFn( helpers.altCover(n.slug) ))
    ; __append("\">\n            </a>\n            <div class=\"library-info\">\n              <a class=\"library-title\" href=\"/book/")
    ; __append(escapeFn( n.slug ))
    ; __append("\">")
    ; __append(escapeFn( n.title ))
    ; __append("</a>\n              <small>")
    ; __append(escapeFn( n.author_name ))
    ; __append(" · ")
    ; __append(escapeFn( n.status ))
    ; __append(" · ")
    ; __append(escapeFn( helpers.fmt(n.chapterCount) ))
    ; __append(" capítulos · salvo ")
    ; __append(escapeFn( helpers.timeAgo(n.saved_at) ))
    ; __append("</small>\n              ")
    ;  if (n.lastChapter) { 
    ; __append("\n                <a class=\"latest-chapter\" href=\"/book/")
    ; __append(escapeFn( n.slug ))
    ; __append("/chapter-")
    ; __append(escapeFn( n.lastChapter.number ))
    ; __append("\">Último: Cap. ")
    ; __append(escapeFn( n.lastChapter.number ))
    ; __append(": ")
    ; __append(escapeFn( n.lastChapter.title ))
    ; __append("</a>\n              ")
    ;  } 
    ; __append("\n            </div>\n            <button class=\"btn btn-xs btn-outline\" data-bookmark data-novel-id=\"")
    ; __append(escapeFn( n.id ))
    ; __append("\" data-bookmarked=\"1\"><span data-bookmark-label>Remover</span></button>\n          </div>\n        ")
    ;  }) 
    ; __append("\n      </div>\n    ")
    ;  } 
    ; __append("\n  ")
    ;  } else { 
    ; __append("\n    ")
    ;  if (!history.length) { 
    ; __append("\n      <p class=\"empty-note\">Seu histórico de leitura aparecerá aqui.</p>\n    ")
    ;  } else { 
    ; __append("\n      <div class=\"library-list\">\n        ")
    ;  history.forEach(h => { 
    ; __append("\n          <div class=\"library-item\">\n            <a href=\"/book/")
    ; __append(escapeFn( h.slug ))
    ; __append("\" class=\"library-cover\">\n              <img src=\"")
    ; __append(escapeFn( h.cover_url || helpers.altCover(h.slug) ))
    ; __append("\" alt=\"Capa de ")
    ; __append(escapeFn( h.title ))
    ; __append("\" data-cover-image data-cover-fallback=\"")
    ; __append(escapeFn( helpers.altCover(h.slug) ))
    ; __append("\">\n            </a>\n            <div class=\"library-info\">\n              <a class=\"library-title\" href=\"/book/")
    ; __append(escapeFn( h.slug ))
    ; __append("\">")
    ; __append(escapeFn( h.title ))
    ; __append("</a>\n              <small>")
    ; __append(escapeFn( h.author_name ))
    ; __append(" · lido ")
    ; __append(escapeFn( helpers.timeAgo(h.updated_at) ))
    ; __append("</small>\n              <a class=\"latest-chapter\" href=\"/book/")
    ; __append(escapeFn( h.slug ))
    ; __append("/chapter-")
    ; __append(escapeFn( h.chapter_number ))
    ; __append("\">Continuar: Cap. ")
    ; __append(escapeFn( h.chapter_number ))
    ; __append(": ")
    ; __append(escapeFn( h.chapter_title ))
    ; __append("</a>\n            </div>\n          </div>\n        ")
    ;  }) 
    ; __append("\n      </div>\n    ")
    ;  } 
    ; __append("\n  ")
    ;  } 
    ; __append("\n</div>\n")
  return __output;

},
  "login": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
error = __locals.error,
  next = __locals.next;
    ; __append("<div class=\"container auth-page\">\n  <div class=\"auth-card\">\n    <h1>Entrar</h1>\n    ")
    ;  if (error) { 
    ; __append("<p class=\"form-error\">")
    ; __append(escapeFn( error ))
    ; __append("</p>")
    ;  } 
    ; __append("\n    <form method=\"post\" action=\"/login\" class=\"auth-form\">\n      <input type=\"hidden\" name=\"next\" value=\"")
    ; __append(escapeFn( next ))
    ; __append("\">\n      <label>E-mail\n        <input type=\"email\" name=\"email\" required autocomplete=\"email\" autofocus>\n      </label>\n      <label>Senha\n        <input type=\"password\" name=\"password\" required autocomplete=\"current-password\">\n      </label>\n      <button type=\"submit\" class=\"btn btn-primary btn-block\">Entrar</button>\n    </form>\n    <p class=\"auth-alt\">Não tem conta? <a href=\"/register?role=author\">Criar conta de autor</a> · <a href=\"/register\">conta de leitor</a></p>\n  </div>\n</div>\n")
  return __output;

},
  "partials/card-grid": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
showRank = __locals.showRank,
  novels = __locals.novels,
  length = __locals.length,
  forEach = __locals.forEach,
  n = __locals.n,
  i = __locals.i,
  is_adult = __locals.is_adult,
  slug = __locals.slug,
  title = __locals.title,
  cover_url = __locals.cover_url,
  helpers = __locals.helpers,
  altCover = __locals.altCover,
  padStart = __locals.padStart,
  author_name = __locals.author_name,
  type = __locals.type,
  chapterCount = __locals.chapterCount,
  fmt = __locals.fmt,
  source = __locals.source,
  provider = __locals.provider,
  ratingAvg = __locals.ratingAvg,
  lastChapter = __locals.lastChapter,
  number = __locals.number;
    ;  const ranked = typeof showRank !== 'undefined' && showRank; 
    ; __append("\n")
    ;  if (!novels || !novels.length) { 
    ; __append("\n  <div class=\"catalog-empty\">\n    <span class=\"empty-icon\" aria-hidden=\"true\">⌕</span>\n    <div><strong>Nenhuma obra por aqui ainda.</strong><p>A sincronização inicial pode levar alguns segundos. Você também pode procurar um título diretamente na fonte.</p></div>\n    <a class=\"btn btn-sm btn-outline\" href=\"/search?keyword=Jane%20Austen&discover=1\">Buscar na fonte</a>\n  </div>\n")
    ;  } else { 
    ; __append("\n  <div class=\"card-grid ")
    ; __append(escapeFn( ranked ? 'card-grid--ranked' : '' ))
    ; __append("\">\n    ")
    ;  novels.forEach((n, i) => { 
    ; __append("\n      <article class=\"novel-card ")
    ; __append(escapeFn( n.is_adult ? 'is-adult' : '' ))
    ; __append("\">\n        <a class=\"novel-card-link\" href=\"/book/")
    ; __append(escapeFn( n.slug ))
    ; __append("\" title=\"")
    ; __append(escapeFn( n.title ))
    ; __append("\">\n          <div class=\"novel-cover\">\n            <img src=\"")
    ; __append(escapeFn( n.cover_url || helpers.altCover(n.slug) ))
    ; __append("\" alt=\"Capa de ")
    ; __append(escapeFn( n.title ))
    ; __append("\" loading=\"lazy\" data-cover-image data-cover-fallback=\"")
    ; __append(escapeFn( helpers.altCover(n.slug) ))
    ; __append("\">\n            ")
    ;  if (ranked && i < 10) { 
    ; __append("<span class=\"hot-num\">")
    ; __append(escapeFn( String(i + 1).padStart(2, '0') ))
    ; __append("</span>")
    ;  } 
    ; __append("\n            ")
    ;  if (n.is_adult) { 
    ; __append("<span class=\"adult-chip\">18+</span>")
    ;  } 
    ; __append("\n            <span class=\"cover-action\" aria-hidden=\"true\">Ver obra →</span>\n          </div>\n          <div class=\"novel-card-body\">\n            <h2 class=\"novel-title\">")
    ; __append(escapeFn( n.title ))
    ; __append("</h2>\n            <p class=\"novel-author\">")
    ; __append(escapeFn( n.author_name ))
    ; __append("</p>\n            <div class=\"novel-meta\">\n              <span class=\"chapter-count\">")
    ; __append(escapeFn( n.type && n.type !== 'Novel' ? n.type : (n.chapterCount ? 'Novel' : 'Livro') ))
    ;  if (n.chapterCount) { 
    ; __append(" · ")
    ; __append(escapeFn( helpers.fmt(n.chapterCount) ))
    ; __append(" cap.")
    ;  } 
    ; __append("</span>\n              ")
    ;  if (n.source === 'api') { 
    ; __append("<span class=\"verified-label\" title=\"Metadados com fonte verificável")
    ; __append(escapeFn( n.provider ? ' (' + n.provider + ')' : '' ))
    ; __append("\">✓ Verificado</span>")
    ;  } else { 
    ; __append("<span class=\"rating\" title=\"")
    ; __append(escapeFn( n.ratingAvg ))
    ; __append("/10\">★ ")
    ; __append(escapeFn( n.ratingAvg || '—' ))
    ; __append("</span>")
    ;  } 
    ; __append("\n            </div>\n          </div>\n        </a>\n        ")
    ;  if (n.lastChapter) { 
    ; __append("<a class=\"latest-chapter\" href=\"/book/")
    ; __append(escapeFn( n.slug ))
    ; __append("/chapter-")
    ; __append(escapeFn( n.lastChapter.number ))
    ; __append("\">Continuar: cap. ")
    ; __append(escapeFn( n.lastChapter.number ))
    ; __append(" <span>→</span></a>")
    ;  } 
    ; __append("\n      </article>\n    ")
    ;  }) 
    ; __append("\n  </div>\n")
    ;  } 
    ; __append("\n")
  return __output;

},
  "partials/chapter-archive": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
chapters = __locals.chapters,
  forEach = __locals.forEach,
  c = __locals.c,
  novelSlug = __locals.novelSlug,
  number = __locals.number,
  title = __locals.title;
    ; __append("<ul class=\"archive-list\">\n  ")
    ;  chapters.forEach(c => { 
    ; __append("\n    <li>\n      <a href=\"/book/")
    ; __append(escapeFn( novelSlug ))
    ; __append("/chapter-")
    ; __append(escapeFn( c.number ))
    ; __append("\" title=\"")
    ; __append(escapeFn( c.title ))
    ; __append("\">\n        <span class=\"archive-bullet\" aria-hidden=\"true\"></span>\n        <span class=\"archive-text\">Capítulo ")
    ; __append(escapeFn( c.number ))
    ; __append(": ")
    ; __append(escapeFn( c.title ))
    ; __append("</span>\n      </a>\n    </li>\n  ")
    ;  }) 
    ; __append("\n</ul>\n")
  return __output;

},
  "partials/comment-list": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
comments = __locals.comments,
  length = __locals.length,
  forEach = __locals.forEach,
  c = __locals.c,
  id = __locals.id,
  display_name = __locals.display_name,
  slice = __locals.slice,
  toUpperCase = __locals.toUpperCase,
  role = __locals.role,
  created_at = __locals.created_at,
  helpers = __locals.helpers,
  timeAgo = __locals.timeAgo,
  body = __locals.body,
  viewer = __locals.viewer,
  liked_by_me = __locals.liked_by_me,
  likes = __locals.likes,
  replies = __locals.replies,
  filter = __locals.filter,
  r = __locals.r,
  parent_id = __locals.parent_id;
    ;  if (!comments.length) { 
    ; __append("\n  <p class=\"empty-note\">Seja o primeiro a comentar!</p>\n")
    ;  } 
    ; __append("\n")
    ;  comments.forEach(c => { 
    ; __append("\n  <article class=\"comment\" data-comment-id=\"")
    ; __append(escapeFn( c.id ))
    ; __append("\">\n    <div class=\"comment-avatar\" aria-hidden=\"true\">")
    ; __append(escapeFn( c.display_name.slice(0, 1).toUpperCase() ))
    ; __append("</div>\n    <div class=\"comment-main\">\n      <div class=\"comment-meta\">\n        <strong>")
    ; __append(escapeFn( c.display_name ))
    ; __append("</strong>\n        ")
    ;  if (c.role === 'author' || c.role === 'admin') { 
    ; __append("<span class=\"badge badge-author\">autor</span>")
    ;  } 
    ; __append("\n        <time datetime=\"")
    ; __append(escapeFn( c.created_at ))
    ; __append("\">")
    ; __append(escapeFn( helpers.timeAgo(c.created_at) ))
    ; __append("</time>\n      </div>\n      <p class=\"comment-body\">")
    ; __append(escapeFn( c.body ))
    ; __append("</p>\n      <div class=\"comment-actions\">\n        ")
    ;  if (viewer) { 
    ; __append("\n          <button type=\"button\" class=\"linklike\" data-like-comment data-liked=\"")
    ; __append(escapeFn( c.liked_by_me ? 1 : 0 ))
    ; __append("\">\n            ♥ <span data-like-count>")
    ; __append(escapeFn( c.likes ))
    ; __append("</span>\n          </button>\n          <button type=\"button\" class=\"linklike\" data-reply-toggle data-comment-id=\"")
    ; __append(escapeFn( c.id ))
    ; __append("\">Responder</button>\n        ")
    ;  } else { 
    ; __append("\n          <span class=\"likes-static\">♥ ")
    ; __append(escapeFn( c.likes ))
    ; __append("</span>\n        ")
    ;  } 
    ; __append("\n      </div>\n      <div class=\"replies\" data-replies data-comment-id=\"")
    ; __append(escapeFn( c.id ))
    ; __append("\">\n        ")
    ;  replies.filter(r => r.parent_id === c.id).forEach(r => { 
    ; __append("\n          <div class=\"comment comment--reply\" data-comment-id=\"")
    ; __append(escapeFn( r.id ))
    ; __append("\">\n            <div class=\"comment-avatar\" aria-hidden=\"true\">")
    ; __append(escapeFn( r.display_name.slice(0, 1).toUpperCase() ))
    ; __append("</div>\n            <div class=\"comment-main\">\n              <div class=\"comment-meta\">\n                <strong>")
    ; __append(escapeFn( r.display_name ))
    ; __append("</strong>\n                <time datetime=\"")
    ; __append(escapeFn( r.created_at ))
    ; __append("\">")
    ; __append(escapeFn( helpers.timeAgo(r.created_at) ))
    ; __append("</time>\n              </div>\n              <p class=\"comment-body\">")
    ; __append(escapeFn( r.body ))
    ; __append("</p>\n              <div class=\"comment-actions\">\n                ")
    ;  if (viewer) { 
    ; __append("\n                  <button type=\"button\" class=\"linklike\" data-like-comment data-liked=\"")
    ; __append(escapeFn( r.liked_by_me ? 1 : 0 ))
    ; __append("\">\n                    ♥ <span data-like-count>")
    ; __append(escapeFn( r.likes ))
    ; __append("</span>\n                  </button>\n                ")
    ;  } else { 
    ; __append("\n                  <span class=\"likes-static\">♥ ")
    ; __append(escapeFn( r.likes ))
    ; __append("</span>\n                ")
    ;  } 
    ; __append("\n              </div>\n            </div>\n          </div>\n        ")
    ;  }) 
    ; __append("\n        ")
    ;  if (viewer) { 
    ; __append("\n          <form class=\"reply-form\" data-reply-form data-parent=\"")
    ; __append(escapeFn( c.id ))
    ; __append("\" hidden>\n            <textarea name=\"body\" rows=\"2\" maxlength=\"10000\" placeholder=\"Responder...\" required></textarea>\n            <button type=\"submit\" class=\"btn btn-sm btn-outline\">Enviar</button>\n          </form>\n        ")
    ;  } 
    ; __append("\n      </div>\n    </div>\n  </article>\n")
    ;  }) 
    ; __append("\n")
  return __output;

},
  "partials/comments": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
target = __locals.target,
  id = __locals.id,
  user = __locals.user,
  display_name = __locals.display_name,
  slice = __locals.slice,
  toUpperCase = __locals.toUpperCase,
  path = __locals.path;
    ; 
/* Seção de comentários reutilizável (obra ou capítulo).
   target: 'novel' | 'chapter' — id: id do alvo */

    ; __append("\n<section class=\"comments-section\" data-comments\n         data-target=\"")
    ; __append(escapeFn( target ))
    ; __append("\" data-target-id=\"")
    ; __append(escapeFn( id ))
    ; __append("\" data-can-comment=\"")
    ; __append(escapeFn( user ? 1 : 0 ))
    ; __append("\">\n  <div class=\"comments-head\">\n    <h2>Comentários <span class=\"comment-total\" data-comment-total>…</span></h2>\n    <div class=\"comment-sort\" role=\"group\" aria-label=\"Ordenar comentários\">\n      <button type=\"button\" data-sort-value=\"latest\" class=\"sort-pill is-active\" aria-pressed=\"true\">Recentes</button>\n      <button type=\"button\" data-sort-value=\"most-liked\" class=\"sort-pill\" aria-pressed=\"false\">Curtidos</button>\n      <button type=\"button\" data-sort-value=\"oldest\" class=\"sort-pill\" aria-pressed=\"false\">Antigos</button>\n    </div>\n  </div>\n\n  ")
    ;  if (user) { 
    ; __append("\n    <form class=\"comment-composer\" data-comment-composer>\n      <div class=\"composer-avatar\" aria-hidden=\"true\">")
    ; __append(escapeFn( user.display_name.slice(0, 1).toUpperCase() ))
    ; __append("</div>\n      <div class=\"composer-body\">\n        <textarea name=\"body\" rows=\"3\" maxlength=\"10000\" placeholder=\"Escreva um comentário...\" required></textarea>\n        <div class=\"composer-actions\">\n          <span class=\"composer-count\" data-char-count>0 / 10000</span>\n          <button type=\"submit\" class=\"btn btn-primary btn-sm\">Comentar</button>\n        </div>\n      </div>\n    </form>\n  ")
    ;  } else { 
    ; __append("\n    <p class=\"comments-login-note\">\n      Ler e acompanhar os comentários é livre. Para comentar, entre ou crie uma conta (opcional): <a href=\"/login?next=")
    ; __append(escapeFn( encodeURIComponent(path) ))
    ; __append("\">entrar</a>.\n    </p>\n  ")
    ;  } 
    ; __append("\n\n  <div class=\"comment-list\" data-comment-list>\n    <p class=\"empty-note\">Carregando comentários…</p>\n  </div>\n</section>\n")
  return __output;

},
  "partials/search-results": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
rows = __locals.rows,
  length = __locals.length,
  keyword = __locals.keyword,
  forEach = __locals.forEach,
  n = __locals.n,
  slug = __locals.slug,
  cover_url = __locals.cover_url,
  helpers = __locals.helpers,
  altCover = __locals.altCover,
  title = __locals.title,
  is_adult = __locals.is_adult,
  author_name = __locals.author_name,
  type = __locals.type,
  status = __locals.status;
    ;  if (!rows.length) { 
    ; __append("\n  <div class=\"search-empty\">Nenhum resultado para \"")
    ; __append(escapeFn( keyword ))
    ; __append("\"</div>\n")
    ;  } else { 
    ; __append("\n  ")
    ;  rows.forEach(n => { 
    ; __append("\n    <a class=\"search-result-item\" href=\"/book/")
    ; __append(escapeFn( n.slug ))
    ; __append("\">\n      ")
    ;  if (n.cover_url) { 
    ; __append("<img src=\"")
    ; __append(escapeFn( n.cover_url ))
    ; __append("\" alt=\"\" loading=\"lazy\" data-cover-image data-cover-fallback=\"")
    ; __append(escapeFn( helpers.altCover(n.slug) ))
    ; __append("\">")
    ;  } else { 
    ; __append("<img src=\"")
    ; __append(escapeFn( helpers.altCover(n.slug) ))
    ; __append("\" alt=\"\" loading=\"lazy\" data-cover-image data-cover-fallback=\"")
    ; __append(escapeFn( helpers.altCover(n.slug) ))
    ; __append("\">")
    ;  } 
    ; __append("\n      <span class=\"sr-info\">\n        <strong>")
    ; __append(escapeFn( n.title ))
    ;  if (n.is_adult) { 
    ; __append(" <span class=\"adult-chip\" style=\"position:static;display:inline-block;margin-left:4px\">18+</span>")
    ;  } 
    ; __append("</strong>\n        <small>")
    ; __append(escapeFn( n.author_name ))
    ; __append(" · ")
    ; __append(escapeFn( n.type && n.type !== 'Novel' ? n.type : (n.status || '') ))
    ; __append("</small>\n      </span>\n    </a>\n  ")
    ;  }) 
    ; __append("\n  <a class=\"search-result-more\" href=\"/search?keyword=")
    ; __append(escapeFn( encodeURIComponent(keyword) ))
    ; __append("\">Ver todos os resultados</a>\n")
    ;  } 
    ; __append("\n")
  return __output;

},
  "preferences": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
saved = __locals.saved,
  error = __locals.error,
  allGenres = __locals.allGenres,
  forEach = __locals.forEach,
  g = __locals.g,
  slug = __locals.slug,
  pref = __locals.pref,
  genres = __locals.genres,
  includes = __locals.includes,
  name = __locals.name,
  keywords = __locals.keywords,
  join = __locals.join,
  allowAdult = __locals.allowAdult,
  profile = __locals.profile,
  weights = __locals.weights,
  length = __locals.length,
  slice = __locals.slice,
  w = __locals.w,
  weight = __locals.weight;
    ; __append("<div class=\"container page\">\n  <nav class=\"breadcrumb\"><a href=\"/\">Início</a> <span>/</span> <span class=\"current\">Preferências</span></nav>\n  <h1>Preferências de descoberta</h1>\n  <p class=\"result-count\">\n    O algoritmo combina estas escolhas com o seu comportamento (biblioteca, histórico de leitura,\n    avaliações e downloads) para orientar as buscas da API na atualização diária das 06:00 (horário de São Paulo).\n  </p>\n\n  ")
    ;  if (saved) { 
    ; __append("<p class=\"form-success\">Preferências salvas — as próximas sincronizações vão usá-las.</p>")
    ;  } 
    ; __append("\n  ")
    ;  if (error) { 
    ; __append("<p class=\"form-error\">")
    ; __append(escapeFn( error ))
    ; __append("</p>")
    ;  } 
    ; __append("\n\n  <form method=\"post\" action=\"/preferences\" class=\"work-form\">\n    <div class=\"form-grid\">\n      <fieldset class=\"span-2\">\n        <legend>Gêneros favoritos <small>(segure Ctrl para vários — pesam 3x no algoritmo)</small></legend>\n        <select name=\"genres\" multiple size=\"10\" class=\"genre-multi\">\n          ")
    ;  allGenres.forEach(g => { 
    ; __append("\n            <option value=\"")
    ; __append(escapeFn( g.slug ))
    ; __append("\" ")
    ; __append(escapeFn( pref.genres.includes(g.slug) ? 'selected' : '' ))
    ; __append(">")
    ; __append(escapeFn( g.name ))
    ; __append("</option>\n          ")
    ;  }) 
    ; __append("\n        </select>\n      </fieldset>\n\n      <label class=\"span-2\">Palavras-chave de interesse\n        <input type=\"text\" name=\"keywords\" maxlength=\"300\"\n               placeholder=\"ex.: anti-herói, magia antiga, cultivo, terror psicológico\"\n               value=\"")
    ; __append(escapeFn( pref.keywords.join(', ') ))
    ; __append("\">\n        <small>Separadas por vírgula; somam 5 pontos quando aparecem no título/sinopse.</small>\n      </label>\n\n      <fieldset class=\"span-2\">\n        <legend>Conteúdo adulto</legend>\n        <label class=\"check-row\">\n          <input type=\"checkbox\" name=\"allow_adult\" ")
    ; __append(escapeFn( pref.allowAdult !== false ? 'checked' : '' ))
    ; __append(">\n          Incluir obras +18 nas recomendações e buscas do meu perfil <small>(padrão: ligado)</small>\n        </label>\n        <p class=\"result-count\">Todas as obras — inclusive +18 — estão sempre visíveis no catálogo, sem verificação\n        de idade. Este ajuste afeta apenas as <em>recomendações algorítmicas</em> e as buscas do seu perfil:\n        desligue para que o algoritmo priorize apenas obras não marcadas como +18.</p>\n      </fieldset>\n    </div>\n\n    <div class=\"form-actions\">\n      <button type=\"submit\" class=\"btn btn-primary\">Salvar preferências</button>\n      <button type=\"button\" class=\"btn btn-outline\" data-user-sync>Atualizar recomendações agora</button>\n    </div>\n  </form>\n\n  <section class=\"admin-section\">\n    <h2>Perfil detectado pelo algoritmo</h2>\n    ")
    ;  if (!profile.weights.length) { 
    ; __append("\n      <p class=\"empty-note\">Ainda sem sinais: salve obras na biblioteca, leia ou avalie para o algoritmo aprender seus gostos.</p>\n    ")
    ;  } else { 
    ; __append("\n      <div class=\"genre-tags\">\n        ")
    ;  profile.weights.slice(0, 18).forEach(w => { 
    ; __append("\n          <span class=\"genre-tag\">")
    ; __append(escapeFn( w.name ))
    ; __append(" <small>· peso ")
    ; __append(escapeFn( w.weight ))
    ; __append("</small></span>\n        ")
    ;  }) 
    ; __append("\n      </div>\n      <p class=\"result-count\">Pesos = hits implícitos (biblioteca/histórico/avaliações/downloads) + 3 por gênero favorito.</p>\n    ")
    ;  } 
    ; __append("\n  </section>\n</div>\n")
  return __output;

},
  "profile": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
saved = __locals.saved,
  error = __locals.error,
  user = __locals.user,
  display_name = __locals.display_name,
  role = __locals.role;
    ; __append("<div class=\"container auth-page\">\n  <div class=\"auth-card\">\n    <h1>Configurações da conta</h1>\n    ")
    ;  if (saved) { 
    ; __append("<p class=\"form-success\">Alterações salvas.</p>")
    ;  } 
    ; __append("\n    ")
    ;  if (error) { 
    ; __append("<p class=\"form-error\">")
    ; __append(escapeFn( error ))
    ; __append("</p>")
    ;  } 
    ; __append("\n    <form method=\"post\" action=\"/profile\" class=\"auth-form\">\n      <label>Nome de exibição\n        <input type=\"text\" name=\"display_name\" required minlength=\"2\" maxlength=\"40\" value=\"")
    ; __append(escapeFn( user.display_name ))
    ; __append("\">\n      </label>\n      <fieldset>\n        <legend>Trocar senha <small>(opcional)</small></legend>\n        <label>Senha atual\n          <input type=\"password\" name=\"current_password\" autocomplete=\"current-password\">\n        </label>\n        <label>Nova senha <small>(mín. 6)</small>\n          <input type=\"password\" name=\"new_password\" minlength=\"6\" autocomplete=\"new-password\">\n        </label>\n      </fieldset>\n      <button type=\"submit\" class=\"btn btn-primary btn-block\">Salvar</button>\n    </form>\n    <p class=\"auth-alt\">Tipo de conta: <strong>")
    ; __append(escapeFn( user.role ))
    ; __append("</strong>. Autores acessam o <a href=\"/dashboard\">painel de publicação</a>.</p>\n  </div>\n</div>\n")
  return __output;

},
  "register": function anonymous(locals, escapeFn, include, rethrow
) {
"use strict";
escapeFn = escapeFn || function (markup) {
  return markup == undefined
    ? ''
    : String(markup)
      .replace(_MATCH_HTML, encode_char);
};
var _ENCODE_HTML_RULES = {
      "&": "&amp;"
    , "<": "&lt;"
    , ">": "&gt;"
    , '"': "&#34;"
    , "'": "&#39;"
    }
  , _MATCH_HTML = /[&<>'"]/g;
function encode_char(c) {
  return _ENCODE_HTML_RULES[c] || c;
};
;
  var __output = "";
  function __append(s) { if (s !== undefined && s !== null) __output += s }
  var __locals = (locals || {}),
error = __locals.error,
  next = __locals.next,
  values = __locals.values,
  display_name = __locals.display_name,
  email = __locals.email,
  includes = __locals.includes,
  query = __locals.query,
  role = __locals.role;
    ; __append("<div class=\"container auth-page\">\n  <div class=\"auth-card\">\n    <h1>Criar conta</h1>\n    ")
    ;  if (error) { 
    ; __append("<p class=\"form-error\">")
    ; __append(escapeFn( error ))
    ; __append("</p>")
    ;  } 
    ; __append("\n    <form method=\"post\" action=\"/register\" class=\"auth-form\">\n      <input type=\"hidden\" name=\"next\" value=\"")
    ; __append(escapeFn( next ))
    ; __append("\">\n      <label>Nome de exibição\n        <input type=\"text\" name=\"display_name\" required minlength=\"2\" maxlength=\"40\" value=\"")
    ; __append(escapeFn( values.display_name || '' ))
    ; __append("\">\n      </label>\n      <label>E-mail\n        <input type=\"email\" name=\"email\" required autocomplete=\"email\" value=\"")
    ; __append(escapeFn( values.email || '' ))
    ; __append("\">\n      </label>\n      <label>Senha <small>(mín. 6 caracteres)</small>\n        <input type=\"password\" name=\"password\" required minlength=\"6\" autocomplete=\"new-password\">\n      </label>\n      <fieldset class=\"role-choice\">\n        <legend>Tipo de conta</legend>\n        <label class=\"role-option\">\n          <input type=\"radio\" name=\"role\" value=\"reader\" checked>\n          <span><strong>Leitor</strong><small>ler, avaliar, comentar e montar biblioteca</small></span>\n        </label>\n        <label class=\"role-option\">\n          <input type=\"radio\" name=\"role\" value=\"author\" ")
    ; __append(escapeFn( (typeof next !== 'undefined' && next.includes('dashboard')) || (typeof query !== 'undefined' && query.role === 'author') ? 'checked' : '' ))
    ; __append(">\n          <span><strong>Autor</strong><small>publicar obras e gerenciar capítulos</small></span>\n        </label>\n      </fieldset>\n      <button type=\"submit\" class=\"btn btn-primary btn-block\">Criar conta</button>\n    </form>\n    <p class=\"auth-alt\">Já tem conta? <a href=\"/login\">Entrar</a></p>\n  </div>\n</div>\n")
  return __output;

}
};
module.exports = { TEMPLATES };
