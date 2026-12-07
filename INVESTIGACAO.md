# Investigação — engenharia reversa do novelping.com

> **Nota (20/10/2026):** este relatório descreve a fase 1 do projeto, quando o
> clone se chamava **Layista**. O projeto foi rebatizado como **Evil Novel**,
> ganhou descoberta de obras via API (chave em `.env`), preferências
> algorítmicas, conteúdo +18 sempre visível (sem age-gate, por decisão do
> produto) e hospedagem temporária de downloads. O mapa de
> paridade abaixo permanece válido para as funcionalidades de catálogo/leitor.

**Data:** 19/10/2026 · **Alvo:** `https://novelping.com/` · **Objetivo:** mapear as funcionalidades de
hospedagem/catalogação de obras para clonar o comportamento (não o código) no projeto **Layista**.

## Metodologia e evidências

O servidor MCP do REA não estava registrado nesta sessão; seguindo o guia de
`connection-and-recovery` da skill, o trabalho foi conduzido por duas rotas equivalentes:

1. **Observação de runtime** com ferramentas de navegador nativas (abertura, snapshots de
   acessibilidade e navegação pelas páginas-chave). *Observações obtidas por ferramentas comuns —
   não são evidência REA formal.*
2. **CLI do REA** (`rea-agents@6.7.0`) sobre os 12 arquivos JavaScript do site baixados
   (`analyze-javascript-application`), com **evidência REA real**:

| Item | Valor |
|---|---|
| Evidência (análise) | `ev_16668bef09d8c277774eb410665d81929fe3e4218bfb80576ec937df654c71a3` |
| Evidência (view resumo) | `ev_48bceedfa35e301cacc230991483a1b99aba61e00e50012e86ec0af5b31b40d8` |
| Sujeito | `novelping-js` (diretório), SHA-256 `20395b2182…d3d699` |
| Cobertura | 12 arquivos relevantes, 11 JS parseados, 64.351 nós de AST, 0 falhas de parse |
| Grafo semântico | data-flow 25.807 · closure 3.663 · call-flow 2.139 · object-flow 994 · boundary 97 · event 33 · timer 5 · request 23 relações |
| Bundle | Webpack detectado (app.min.js, scripts.min.js); código nunca executado (análise estática) |
| Limitações | grafo parcial (14.971 unknowns); análise de texto inerte — não prova execução em runtime |

Evidência bruta salva em `%TEMP%\opencode\novelping-js\rea-evidence-utf8.json`.

## O que o site é (observação)

Plataforma **SSR** (HTML renderizado no servidor, estilo Bootstrap + jQuery) para leitura de
novels traduzidas, com camada AJAX para interações. **Não é** uma plataforma de upload de
usuários: as obras são catalogadas/importadas pela operação do site. O clone, portanto, precisava
criar o lado de *hospedagem* (autores/publicação) que o original não expõe publicamente.

## Mapa de funcionalidades observadas

### Catálogo público
| Funcionalidade | Evidência |
|---|---|
| Home com seções **Hot Novel** (top 10 + filtro por gênero), **Latest Release**, **Novel Completed** | HTML da home; `scripts.min.js` chama `/hot-novels` e `/latest-novels` por gênero |
| Listagens `/sort/updates|hot|complete|popular` com paginação | menu "Novel List" + páginas 200 OK |
| Páginas de gênero `/novelping-genres/<slug>` (53 gêneros no dropdown) | HTML do header |
| Busca: formulário `/search?keyword=` + **busca instantânea** no dropdown (endpoint `search-novel`, `$.get`) | `scripts.min.js` (contexto capturado na investigação) |
| Página da obra `/book/<slug>`: capa, título, rating 0–10 com nº de avaliações, autor (link `/author/<nome>`), gêneros, status (OnGoing/Completed), nº de capítulos, views, sinopse, breadcrumb | HTML de `/book/stealing-spree` |
| Ações: **READ NOW** (1º capítulo), último capítulo, **Add to library** (`/add-bookmark`/`/remove-bookmark`, exigem login), compartilhar (Facebook/X/Reddit/copiar link) | HTML da página da obra |
| Lista de capítulos: primeiros 20 renderizados + template para carregar o resto; arquivo completo via `/chapter-archive`; dropdown de salto | `scripts.min.js` + HTML |
| Relacionadas: "por autor" + "por gênero" | seções `related-novels` |
| Contador de leitores ativos (heartbeat `/ajax/active-presence`, localStorage) | `active-presence.js` |
| Contadores de views (`/increase-novel-views`, `/increase-chapter-views`) | `scripts.min.js` |

### Leitor de capítulos
- URL `/book/<slug>/chapter-<número>` (ou slug com sufixo do título).
- Navegação prev/next com `data-chapter-*`, seletor de salto, **atalhos A/D** (`chapter-hotkeys.js`).
- **Configurações persistidas em localStorage**: 14 temas, brilho do texto, 15 fontes, tamanho 16–40px,
  altura de linha, largura de página (compact/standard/wide/full), espaçamento de parágrafos,
  alinhamento, recuo, auto-próximo-capítulo (`autoload`), reset.
- Formatação de parágrafos via `formatChapterBreaks` (`chapter-breaks.js`).
- Comentários por capítulo com ordenação (Latest / Most Liked / Oldest), editor com emojis e limite 10.000.
- **Reportar capítulo** (`/report-chapter`), feedback/reactions (`/ajax/novel-feedback`).

### Contas e leitor
- Login `/login-email` + modal (`auth-modal.js`, inclui Google Token URL), cadastro `/register`, `next` para retorno.
- Biblioteca (bookmark), histórico de leitura (`novels_history` no lado cliente; `/getHistorys`),
  "continue reading" na home, `/user-settings`.

### Descobertas de infraestrutura (estáticas)
- Endpoint AJAX base `https://novelping.com/ajax` com **CSRF**: token no `<meta>` + refresh via
  `/ajax/csrf-token` com de-duplicação de requisições (comentários do próprio código observados no HTML).
- Imagens em CDN separada (`images.novelping.com`), sitemap XML, manifest PWA, `__CRAWLER_ACCESS__`.

## Paridade implementada no Layista

| Original | Layista |
|---|---|
| `/hot-novels`, `/latest-novels` | `/ajax/hot-novels`, `/ajax/latest-novels` (grade + filtro por gênero) |
| `/search-novel` (busca instantânea) | `/ajax/search` (fragmento HTML para o dropdown) |
| `/add-bookmark` / `/remove-bookmark` | `POST /ajax/bookmark` (toggle) |
| `/rate-novel` | `POST /ajax/rate` (1–10) |
| `/chapter-archive` | `GET /ajax/chapter-archive/:slug` |
| `/getHistorys` | histórico automático no acesso do capítulo + `POST /ajax/history` |
| `/report-chapter` | `POST /ajax/report` |
| `/ajax/active-presence` | `POST /ajax/presence` (mapa em memória, TTL 90 s) |
| `/ajax/csrf-token` | dispensado (sessão HMAC SameSite, sem estado CSRF server-side) |
| A/D, temas, fontes, larguras, autoload | idênticos, com menos opções (6 temas, 4 fontes) |
| **—** (não existe no original) | **Painel do autor**: CRUD de obras e capítulos (rascunho/publicado), capa por upload, gêneros, visibilidade, estatísticas — o lado de hospedagem |
| **—** | **Admin**: publicar/ocultar/excluir obras, gerenciar gêneros, denúncias, estatísticas |

## Desconhecidos e limites

- O backend real do site não é observável por HTTP; comportamentos server-side (modelos, banco,
  moderação, monetização "paid/premium/free") são **inferências** dos labels e endpoints no HTML.
- Análise REA é estática: webpack bundles não foram executados; relações dinâmicas ficam unknowns.
- Requisições autenticadas (biblioteca, histórico real) não foram exercidas no site de referência
  (sem conta) — o comportamento logado no clone segue o modelo observado nos endpoints/labels.
