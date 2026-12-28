# Evil Novel

Plataforma SSR para descobrir, catalogar e ler obras reais com **títulos, autores, sinopses e links de fontes verificáveis**. O catálogo reúne **Gutendex/Project Gutenberg, Open Library, AniList, MangaDex, Wattpad, SquidgeWorld Archive, Portkey Archive, MediaMiner e NovelPing** — sem chave de API e sem inventar obras por IA.

## Destaques

- Catálogo multi-fonte com **9 tipos de obra**: Livro / Novel, Light Novel, Web Novel, Original, Mangá, Manhwa, Manhua, Fanfic e Quadrinhos.
- Obras **+18** sinalizadas com chip/selo “18+” e filtros opcionais “Somente +18” / “Sem +18”, sem age-gate.
- Home editorial responsiva, busca por título/autor/tipo e filtros por gênero, tipo e conteúdo (+18).
- Leitura e acesso direto sem cadastro/perfil: capítulos públicos abrem direto na página; textos protegidos levam direto à fonte oficial, sem redirecionadores intermediários.
- Atualização automática diária às **06:00 (horário de São Paulo)** — no Worker, cron `0 9 * * *` (09:00 UTC).
- API pública de títulos e busca bibliográfica multi-fonte com priorização por acessos recorrentes.
- Capas, sinopses, IDs estáveis e links para a fonte oficial; textos integrais de domínio público carregados do Project Gutenberg sob demanda.
- Biblioteca, histórico, avaliações, comentários e downloads privados no app Express.
- Publicação de obras próprias por autores e painel administrativo com sinais recorrentes.
- Leitor com temas, fontes, largura, espaçamento e atalhos de teclado.
- Sessões HMAC, senhas scrypt, cookies `Secure` em produção, CSP e proteção de origem.

## Catálogo multi-fonte e obras +18

| Fonte | O que fornece | Leitura no Evil Novel |
|---|---|---|
| Gutendex / Project Gutenberg | Clássicos e textos públicos | Texto integral no leitor quando `content_url` está disponível |
| Open Library | Fallback bibliográfico e capas públicas | Metadados + link oficial; sem baixar texto de obras modernas |
| AniList (GraphQL) | Mangás, manhwas, manhuas e light novels | Metadados + link oficial |
| MangaDex | Quadrinhos, mangás e obras seriadas | Metadados + link oficial |
| Wattpad | Web novels, originais e fanfics | Metadados + link oficial |
| SquidgeWorld Archive | Fanfics multi-fandom de todas as mídias: anime/mangá, livros, quadrinhos, games, filmes/TV, podcasts, música, mitologia, teatro e originais | Metadados + link oficial (somente páginas públicas de tags; nunca baixamos texto de capítulos) |
| Portkey Archive | Arquivo underground de fanfics antigas (nicho Harry Potter, 2002–2016) | Metadados + link oficial (`/search` HTML e API JSON `/meta/`; +18 por `NC17`) |
| MediaMiner | Arquivo underground multi-fandom (anime/mangá, livros, filmes/TV, games, música, originais e crossovers) | Metadados dos cards de busca HTML + link oficial (sem baixar capítulos) |
| NovelPing | Novels e fanfics traduzidas (incluindo +18) | Metadados dos cards das listagens/busca públicas + link oficial direto (sem acessar `/book/` nem copiar texto) |

- Obras de fontes externas (AniList, MangaDex, Wattpad, SquidgeWorld Archive, Portkey Archive, MediaMiner, NovelPing e Open Library) entram como **ficha de catálogo**: o app exibe apenas metadados públicos, a capa carregada da CDN oficial (quando disponível) e o botão para a fonte oficial, sem copiar texto ou arquivos de capa protegidos.
- O SquidgeWorld Archive é consultado apenas por páginas públicas de tags (`/tags/<tag>/works`), permitidas pelo `robots.txt`; as rotas bloqueadas (`/works?`, `/works/search?`, `/tags/search?` etc.) e o texto das obras nunca são acessados. A descoberta cobre tags canônicas de várias mídias, com apelidos para buscas comuns e filtro `Explicit` → +18.
- O Portkey Archive é consultado pela busca HTML pública e pela API de metadados (`/api/v1/story/<id>/meta/`); a página de texto da obra (`/api/v1/story/<id>/`) não é baixada.
- O MediaMiner é consultado somente pela busca HTML pública (`/fanfic/src.php`), cujo `robots.txt` é aberto (`User-agent: *` sem bloqueios); o adaptador lê apenas os cards de resultado (título, autor, fandom, gêneros, rating, resumo e contadores) e nunca requisita páginas de leitura/capítulos.
- O NovelPing (`novelping.com`) é consultado apenas por páginas permitidas no `robots.txt` (`/search`, `/novelping-genres/*` e `/sort/*`). O adaptador lê somente os cards de listagem (título, autor, capa oficial, link da obra e último capítulo) e **nunca acessa `/book/`, `/author/` nem o texto das obras**, respeitando os Termos de Uso (§4.2, que proíbem copiar/republicar/transmitir/distribuir o material). O filtro +18 usa somente o contexto confirmado da consulta (`genres=ADULT` ou página Adult) — nunca heurística de título. As consultas limpas sempre incluem ao menos um gênero, porque `genres_exclude=ADULT` sozinho não é confiável na fonte.
- **Limitação do SquidgeWorld no Cloudflare Workers:** o SquidgeWorld responde com desafio anti-bot Anubis a partir da rede do Cloudflare. O adaptador detecta a página de desafio, não tenta contorná-la, interrompe temporariamente as consultas à fonte (circuit breaker curto) e retorna erro claro; a fonte continua funcionando localmente/self-host e a descoberta segue coberta pelas demais fontes, incluindo o MediaMiner e o NovelPing.
- A sinalização `is_adult` vem dos próprios metadados das fontes (por exemplo `isAdult` no AniList, `contentRating` no MangaDex, `mature`/tags no Wattpad, rating `Explicit` no SquidgeWorld, `NC17` no Portkey e rating `X` no MediaMiner) e, no NovelPing, exclusivamente do contexto de consulta adulta confirmada (`genres=ADULT`/rota Adult). Ela é exibida como informação — não há bloqueio de idade.
- O ranking combina prioridade por obras/tipos/gêneros recorrentes, frescor (`source_updated_at`) e popularidade da fonte, com cache curto e tolerância a falha parcial quando uma das fontes não responde.

## Acessos recorrentes e priorização

O módulo `lib/access-signals.js` registra acessos que alimentam a descoberta e a ordenação da busca:

- Eventos registrados na tabela `work_accesses`: `view`, `read`, `download`, `bookmark` e `search` (termos normalizados).
- O identificador do usuário é anonimizado: `u:<id>` para contas autenticadas ou `a:<hash>` (SHA-256 truncado) para visitantes — **nenhum IP bruto é armazenado**.
- Deduplicação: 15 minutos por obra/tipo/usuário e 2 minutos por termo de busca/usuário. Os dados ficam retidos por até 120 dias e os sinais agregados consideram os últimos 45 dias.
- Obra recorrente = 2+ acessos ou 2+ usuários distintos; termo recorrente = 2+ buscas. O score prioriza usuários distintos e dias distintos.
- O ciclo de sincronização (diário às 06:00 em `America/Sao_Paulo`) e a API de busca atualizam primeiro as obras recorrentes na fonte oficial (`refreshRecurringWorks`) e descobrem novidades usando os termos, gêneros e tipos mais recorrentes, com passes específicos para fanfics multi-fandom/multi-mídia do SquidgeWorld Archive, para o arquivo nichado Portkey Archive, para o arquivo multi-fandom MediaMiner, para novels/fanfics do NovelPing e para obras +18.
- Na versão estática, os mesmos sinais ficam somente no `localStorage` do navegador (`evilnovel_access_v1`), sem envio a servidores.

## Rodar localmente

Requisitos: **Node.js 22.13+** (recomendado: 24.x, com `node:sqlite`).

```bash
npm ci
npm run seed       # opcional e idempotente: cria gêneros, sem apagar dados
npm run sync       # opcional: importa títulos reais imediatamente
npm start          # http://localhost:3000
```

A aplicação inicia mesmo sem `.env`: o catálogo padrão não exige credenciais e a primeira sincronização ocorre automaticamente após o start.

```bash
npm run dev        # desenvolvimento com reload do Node
npm test           # testes locais com banco temporário
npm run test:live  # teste externo (use LIVE_API_TESTS=1)
npm run check      # sintaxe do servidor e do cliente
```

No PowerShell, o teste externo completo é:

```powershell
$env:LIVE_API_TESTS='1'; npm run test:live
```

## App completo no Cloudflare Workers

O app Express completo (contas, comentários, biblioteca, admin, API, uploads e sincronização) está publicado em **https://evil-novel.evilcorpoficial.workers.dev**. A versão estática do GitHub Pages continua separada e inalterada.

- Arquitetura: um Worker ESM (`worker/index.mjs`) + um Durable Object SQLite (`AppDO`, id `global`) que executa o app Express via `cloudflare:node`. As views EJS são pré-compiladas por `scripts/build-worker-views.js` em `worker/views.generated.cjs` (sem `fs`/`eval` no Worker) e os arquivos de `public/` são servidos pelo Workers Assets com `public/_headers`.
- Persistência no Durable Object: catálogo, contas, comentários, biblioteca, histórico, avaliações, uploads de capas (`uploads`), downloads (`download_files`), logs (`discovery_logs`) e sinais de acesso ficam no SQLite do DO. O seed inicial usa as 51 obras verificáveis de `static-data/books.js`, sem copiar capas protegidas.
- Sincronização: o cron do Worker (`0 9 * * *` = 06:00 em `America/Sao_Paulo`, UTC-3) chama `POST /__internal/sync` autenticado com `SESSION_SECRET`; o admin também pode disparar em `/admin/sync-now`. A rota interna responde `404` sem o segredo correto. Localmente (`npm start`), o agendador calcula o próximo horário diário das 06:00 no mesmo fuso.
- O app Node local (`npm start`) e o banco `data/layista.db` continuam funcionando sem mudança de schema.

Desenvolvimento local do Worker (usa `.dev.vars`, ignorado pelo Git, com `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` etc.; o SQLite local fica em `.wrangler/state`):

```bash
npm run dev:worker   # http://127.0.0.1:8787
```

Publicação (segredos nunca vão para o Git; use `wrangler secret bulk` com um JSON local ignorado, como `.secrets.local/production-secrets.json`, ou `wrangler secret put`):

```bash
npx wrangler login
npm run build:worker
npx wrangler deploy
npx wrangler secret bulk .secrets.local/production-secrets.json
```

O Worker exige `SESSION_SECRET` para iniciar; `ADMIN_EMAIL` e `ADMIN_PASSWORD` criam a conta admin de forma idempotente; `API_KEY`, `API_BASE_URL`, `API_MODEL`, `API_PROVIDER_NAME`, `API_PROVIDER_URL`, `API_AUTH_STYLE`, `AI_TIMEOUT_MS`, `AI_MAX_TOKENS` e `API_TIMEOUT_MS` habilitam as integrações opcionais. Variáveis públicas ficam em `wrangler.jsonc` (`SITE_NAME`, `PUBLIC_SITE_URL`, `CATALOG_PROVIDER`, `CATALOG_API_URL`, `SEED_DEMO_USERS`, `NODE_ENV`). Antes de publicar, rode `npm run check`, `npm test` e `npx wrangler deploy --dry-run`.

## Site estático no GitHub Pages

A versão pública gratuita roda em **https://evilcorpoficial-hue.github.io/evil-novel/** pelo GitHub Pages, sem servidor nem banco de dados. Um workflow do GitHub Actions (`.github/workflows/pages.yml`) baixa os textos e capas do Project Gutenberg no build, gera o site em `dist/` e publica automaticamente a cada push em `main`.

- Acervo curado com **51 obras reais**: 16 clássicos de domínio público com capítulos divididos a partir do texto original e leitura no navegador + 35 fichas externas verificadas (AniList, MangaDex e Wattpad), das quais 21 são sinalizadas +18.
- Catálogo com filtros combinados por tipo, gênero, público (“Somente +18”/“Sem +18”) e ordenação por acessos recorrentes; busca com filtros de tipo e público.
- Capas dos clássicos são baixadas do Project Gutenberg no build. Obras externas exibem a capa oficial por hotlink das CDNs de origem (`s4.anilist.co`, `img.wattpad.com`, `uploads.mangadex.org`), com fallback tipográfico (tipo, iniciais e selo 18+ quando aplicável) caso a imagem não carregue — nenhum arquivo de capa externa é copiado para o repositório ou para `dist/`. Observação: o CDN do MangaDex aplica verificação anti-bot a imagens requisitadas por navegadores de outros sites, então as 5 fichas do MangaDex normalmente exibem o fallback tipográfico; a URL oficial da capa segue salva no catálogo e o link para a página oficial permanece disponível.
- Busca, favoritos (“Minha estante”), progresso de leitura dos clássicos, preferências do leitor e sinais anônimos de acessos recorrentes (obras, tipos, gêneros, buscas) ficam salvos somente no `localStorage` do próprio navegador.
- Sem cadastro, comentários ou uploads nessa versão; o app Express completo está disponível no Cloudflare Workers (seção acima) e também pode ser publicado no Render.

```bash
npm run build:static     # gera dist/ com o catálogo, textos e capas dos clássicos
npm run preview:static   # pré-visualiza em http://127.0.0.1:4173/evil-novel/
```

## API pública

| Rota | Função |
|---|---|
| `GET /api/health` | Health check com provedor, fontes e tipos disponíveis |
| `GET /api/titles?q=&type=&types=&adult=&sort=&limit=24` | Lista obras já importadas, com autor, tipo, selo +18 e fonte |
| `GET /api/search?q=Jane+Austen&type=&types=&adult=&adult_only=&sources=&limit=6` | Consulta as fontes em tempo real, priorizando obras e tipos recorrentes; `sources` restringe a fontes específicas (`gutendex`, `openlibrary`, `anilist`, `mangadex`, `wattpad`, `squidgeworld`, `portkey`, `mediaminer`, `novelping`) |

A busca humana em `/search?keyword=...&discover=1` também importa os resultados para o catálogo. Consultas externas possuem cache curto e rate limit por IP. A chave de provedores opcionais nunca é enviada ao navegador.

O contrato completo está em [INTEGRACAO-API.md](INTEGRACAO-API.md).

## Configuração

Copie `.env.example` para `.env` somente se quiser alterar o padrão ou usar integrações opcionais.

| Variável | Padrão/função |
|---|---|
| `CATALOG_PROVIDER` | `gutendex` (recomendado: catálogo multi-fonte sem chave), `rest` ou `ai` |
| `CATALOG_API_URL` | Somente para o modo REST legado; o catálogo multi-fonte usa endpoints públicos fixos |
| `PUBLIC_SITE_URL` | URL pública para compartilhamento; se vazia, usa o host da requisição |
| `SESSION_SECRET` | Segredo estável das sessões; obrigatório em produção |
| `PORT` | Porta HTTP (3000 localmente; definida pela hospedagem em produção) |
| `DATA_DIR` | Diretório do SQLite, logs e downloads; padrão `./data` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Cria admin idempotentemente; senha com 12+ caracteres |
| `SEED_DEMO_USERS` | `true` cria contas demo apenas para desenvolvimento |
| `SITE_NAME` | Nome do site |
| `BASE_PATH` / `SITE_URL` | Usados apenas no build estático (`npm run build:static`) |

`API_KEY`, `API_BASE_URL` e `API_PROVIDER_URL` são necessárias **somente** para os provedores legados/opcionais. O modo `ai` não é recomendado como catálogo, pois um modelo sem consulta bibliográfica não prova a existência de uma obra. No Worker, segredos são configurados com `wrangler secret` (nunca em `wrangler.jsonc` nem no repositório); o `.env` local continua sendo usado apenas pelo app Node.

### Contas demo locais

Com `SEED_DEMO_USERS=true` antes de `npm run seed`:

- Admin: `admin@evilnovel.local` / `admin123`
- Leitor: `leitor@evilnovel.local` / `leitor123`

Nunca ative contas demo em produção.

## Deploy no Render

O repositório inclui `render.yaml` (Blueprint), `.node-version` e health check.

1. Crie um repositório no GitHub com este código.
2. No Render, escolha **New → Blueprint** e conecte o repositório.
3. O Blueprint usa `npm ci`, `npm start`, Node 24 e `/api/health`.
4. Guarde o `SESSION_SECRET` gerado pelo Render e configure um admin próprio, se desejar.
5. Após o deploy, teste `/`, `/api/health` e `/api/search?q=Pride%20and%20Prejudice`.

**Persistência:** o plano gratuito usa filesystem efêmero e pode hibernar. O catálogo é reconstruído pelas fontes, mas contas, uploads, histórico e sinais de acesso não sobrevivem a todo redeploy/restart. Para dados duráveis, use um disco persistente pago montado em `/var/data` com `DATA_DIR=/var/data`, uma única instância e backups — ou migre o repositório para banco/storage gerenciados. Não execute um seed destrutivo no build: o seed deste projeto é idempotente.

## Estrutura

```text
server.js                  rotas, SSR, API pública e middlewares
lib/catalog-provider.js    provedor multi-fonte e ranking
lib/discovery.js           importação, sync, refresh de recorrentes e busca
lib/access-signals.js      acessos anonimizados e sinais recorrentes
lib/db.js                  SQLite, schema e migrações
lib/bootstrap.js           inicialização idempotente
lib/auth.js                scrypt + sessões HMAC
views/                     páginas EJS
public/                    CSS e JavaScript do cliente
static-data/books.js       acervo curado da versão estática (51 obras)
lib/seed-catalog.js         seed idempotente das 51 obras no Worker
scripts/build-worker-views.js  gera views EJS pré-compiladas do Worker
worker/index.mjs           Worker ESM + Durable Object SQLite (Express via cloudflare:node)
worker/views.generated.cjs views EJS compiladas para o Worker
lib/client-ip.js           IP/protocolo do cliente no Node e no Worker
lib/alt-cover.js           capas alternativas SVG para obras sem capa da API
lib/do-sqlite.js           adapter síncrono sobre a SQL API do Durable Object
lib/runtime.js             contexto Node local x Worker
lib/worker-views.js        renderer das views pré-compiladas
lib/uploads.js             uploads no filesystem local ou SQLite do DO
wrangler.jsonc             configuração do Worker, assets, DO e cron
public/_headers            headers de segurança dos assets estáticos
scripts/build-static.js    gera o site estático em dist/
scripts/split-text.js      divisão dos textos do Gutenberg em capítulos
static-src/                JS e CSS complementares da versão estática
.github/workflows/pages.yml  build e deploy no GitHub Pages
tests/                     testes locais, fixtures HTML reais e teste externo opt-in
render.yaml                Blueprint do Render
```

## Privacidade e licenças

Metadados pertencem aos provedores de origem. Textos do Project Gutenberg são oferecidos sob os termos da própria fonte e sua disponibilidade de domínio público pode variar por jurisdição. O site não baixa textos de obras modernas da Open Library nem de fontes externas (incluindo os capítulos das fanfics do SquidgeWorld Archive, do Portkey Archive, do MediaMiner e do NovelPing); para essas, apresenta apenas metadados e link oficial. A descoberta no SquidgeWorld respeita o `robots.txt` e se limita a páginas públicas de tags; a do MediaMiner lê somente cards da busca HTML pública; a do NovelPing usa apenas páginas permitidas no `robots.txt` (`/search`, `/novelping-genres/*`, `/sort/*`), sem acessar `/book/` ou `/author/` e sem copiar/republicar o material protegido. Obras sinalizadas +18 são destinadas somente a maiores de 18 anos na fonte de origem.

Código sob licença MIT. Veja [LICENSE](LICENSE).
