# Evil Novel

Plataforma SSR para descobrir, catalogar e ler obras reais com **títulos, autores, sinopses e links de fontes verificáveis**. O catálogo reúne **Gutendex/Project Gutenberg, Open Library, AniList, MangaDex e Wattpad** — sem chave de API e sem inventar obras por IA.

## Destaques

- Catálogo multi-fonte com **9 tipos de obra**: Livro / Novel, Light Novel, Web Novel, Original, Mangá, Manhwa, Manhua, Fanfic e Quadrinhos.
- Obras **+18** sinalizadas com chip/selo “18+” e filtros opcionais “Somente +18” / “Sem +18”, sem age-gate.
- Home editorial responsiva, busca por título/autor/tipo e filtros por gênero e tipo.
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

- Obras de fontes externas (AniList, MangaDex, Wattpad e Open Library) entram como **ficha de catálogo**: o app exibe apenas metadados públicos, a capa carregada da CDN oficial (quando disponível) e o botão para a fonte oficial, sem copiar texto ou arquivos de capa protegidos.
- A sinalização `is_adult` vem dos próprios metadados das fontes (por exemplo `isAdult` no AniList, `contentRating` no MangaDex e `mature`/tags no Wattpad) e é exibida como informação — não há bloqueio de idade.
- O ranking combina prioridade por obras/tipos/gêneros recorrentes, frescor (`source_updated_at`) e popularidade da fonte, com cache curto e tolerância a falha parcial quando uma das fontes não responde.

## Acessos recorrentes e priorização

O módulo `lib/access-signals.js` registra acessos que alimentam a descoberta e a ordenação da busca:

- Eventos registrados na tabela `work_accesses`: `view`, `read`, `download`, `bookmark` e `search` (termos normalizados).
- O identificador do usuário é anonimizado: `u:<id>` para contas autenticadas ou `a:<hash>` (SHA-256 truncado) para visitantes — **nenhum IP bruto é armazenado**.
- Deduplicação: 15 minutos por obra/tipo/usuário e 2 minutos por termo de busca/usuário. Os dados ficam retidos por até 120 dias e os sinais agregados consideram os últimos 45 dias.
- Obra recorrente = 2+ acessos ou 2+ usuários distintos; termo recorrente = 2+ buscas. O score prioriza usuários distintos e dias distintos.
- O ciclo de sincronização (12 horas) e a API de busca atualizam primeiro as obras recorrentes na fonte oficial (`refreshRecurringWorks`) e descobrem novidades usando os termos, gêneros e tipos mais recorrentes.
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

## Site estático no GitHub Pages

A versão pública gratuita roda em **https://evilcorpoficial-hue.github.io/evil-novel/** pelo GitHub Pages, sem servidor nem banco de dados. Um workflow do GitHub Actions (`.github/workflows/pages.yml`) baixa os textos e capas do Project Gutenberg no build, gera o site em `dist/` e publica automaticamente a cada push em `main`.

- Acervo curado com **51 obras reais**: 16 clássicos de domínio público com capítulos divididos a partir do texto original e leitura no navegador + 35 fichas externas verificadas (AniList, MangaDex e Wattpad), das quais 21 são sinalizadas +18.
- Catálogo com filtros combinados por tipo, gênero, público (“Somente +18”/“Sem +18”) e ordenação por acessos recorrentes; busca com filtros de tipo e público.
- Capas dos clássicos são baixadas do Project Gutenberg no build. Obras externas exibem a capa oficial por hotlink das CDNs de origem (`s4.anilist.co`, `img.wattpad.com`, `uploads.mangadex.org`), com fallback tipográfico (tipo, iniciais e selo 18+ quando aplicável) caso a imagem não carregue — nenhum arquivo de capa externa é copiado para o repositório ou para `dist/`. Observação: o CDN do MangaDex aplica verificação anti-bot a imagens requisitadas por navegadores de outros sites, então as 5 fichas do MangaDex normalmente exibem o fallback tipográfico; a URL oficial da capa segue salva no catálogo e o link para a página oficial permanece disponível.
- Busca, favoritos (“Minha estante”), progresso de leitura dos clássicos, preferências do leitor e sinais anônimos de acessos recorrentes (obras, tipos, gêneros, buscas) ficam salvos somente no `localStorage` do próprio navegador.
- Sem cadastro, comentários ou uploads nessa versão; o app Express completo continua no repositório e pode ser publicado no Render.

```bash
npm run build:static     # gera dist/ com o catálogo, textos e capas dos clássicos
npm run preview:static   # pré-visualiza em http://127.0.0.1:4173/evil-novel/
```

## API pública

| Rota | Função |
|---|---|
| `GET /api/health` | Health check com provedor, fontes e tipos disponíveis |
| `GET /api/titles?q=&type=&types=&adult=&sort=&limit=24` | Lista obras já importadas, com autor, tipo, selo +18 e fonte |
| `GET /api/search?q=Jane+Austen&type=&types=&adult=&adult_only=&limit=6` | Consulta as fontes em tempo real, priorizando obras e tipos recorrentes |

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

`API_KEY`, `API_BASE_URL` e `API_PROVIDER_URL` são necessárias **somente** para os provedores legados/opcionais. O modo `ai` não é recomendado como catálogo, pois um modelo sem consulta bibliográfica não prova a existência de uma obra.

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
scripts/build-static.js    gera o site estático em dist/
scripts/split-text.js      divisão dos textos do Gutenberg em capítulos
static-src/                JS e CSS complementares da versão estática
.github/workflows/pages.yml  build e deploy no GitHub Pages
tests/                     testes locais e teste externo opt-in
render.yaml                Blueprint do Render
```

## Privacidade e licenças

Metadados pertencem aos provedores de origem. Textos do Project Gutenberg são oferecidos sob os termos da própria fonte e sua disponibilidade de domínio público pode variar por jurisdição. O site não baixa textos de obras modernas da Open Library nem de fontes externas; para essas, apresenta apenas metadados e link oficial. Obras sinalizadas +18 são destinadas somente a maiores de 18 anos na fonte de origem.

Código sob licença MIT. Veja [LICENSE](LICENSE).
