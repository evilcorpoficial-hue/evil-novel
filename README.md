# Evil Novel

Plataforma SSR para descobrir, catalogar e ler livros com **títulos, autores e fontes verificáveis**. O catálogo usa [Gutendex](https://gutendex.com) e faz fallback automático para a [Open Library](https://openlibrary.org) quando necessário. Nenhuma IA é usada para inventar obras.

## Destaques

- Home editorial responsiva, busca por título/autor e filtros por gênero.
- API pública de títulos e busca bibliográfica sem chave.
- Capas, sinopses, IDs estáveis e links para a fonte oficial.
- Textos de domínio público carregados do Project Gutenberg sob demanda.
- Biblioteca, histórico, avaliações, comentários e downloads privados.
- Publicação de obras próprias por autores e painel administrativo.
- Leitor com temas, fontes, largura, espaçamento e atalhos de teclado.
- Sessões HMAC, senhas scrypt, cookies `Secure` em produção, CSP e proteção de origem.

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

- Acervo curado com 16 clássicos reais de domínio público, capítulos divididos a partir do texto original e leitura direta no navegador.
- Busca, filtros por gênero, favoritos ("Minha estante"), progresso de leitura e preferências do leitor são salvos no `localStorage` do próprio navegador.
- Sem cadastro, comentários ou uploads nessa versão; o app Express completo continua no repositório e pode ser publicado no Render.

```bash
npm run build:static     # gera dist/ com o catálogo, textos e capas
npm run preview:static   # pré-visualiza em http://127.0.0.1:4173/evil-novel/
```

## API pública

| Rota | Função |
|---|---|
| `GET /api/health` | Health check para hospedagem/monitoramento |
| `GET /api/titles?q=&limit=24` | Lista obras já importadas, com autor e fonte |
| `GET /api/search?q=Jane+Austen&limit=6` | Consulta a fonte bibliográfica em tempo real |

A busca humana em `/search?keyword=...&discover=1` também importa os resultados para o catálogo. Consultas externas possuem cache curto e rate limit por IP. A chave de provedores opcionais nunca é enviada ao navegador.

O contrato completo está em [INTEGRACAO-API.md](INTEGRACAO-API.md).

## Configuração

Copie `.env.example` para `.env` somente se quiser alterar o padrão ou usar integrações opcionais.

| Variável | Padrão/função |
|---|---|
| `CATALOG_PROVIDER` | `gutendex` (recomendado), `rest` ou `ai` |
| `CATALOG_API_URL` | `https://gutendex.com/books` |
| `PUBLIC_SITE_URL` | URL pública para compartilhamento; se vazia, usa o host da requisição |
| `SESSION_SECRET` | Segredo estável das sessões; obrigatório em produção |
| `PORT` | Porta HTTP (3000 localmente; definida pela hospedagem em produção) |
| `DATA_DIR` | Diretório do SQLite, logs e downloads; padrão `./data` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Cria admin idempotentemente; senha com 12+ caracteres |
| `SEED_DEMO_USERS` | `true` cria contas demo apenas para desenvolvimento |
| `SITE_NAME` | Nome do site |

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

**Persistência:** o plano gratuito usa filesystem efêmero e pode hibernar. O catálogo é reconstruído pela API, mas contas, uploads e histórico não sobrevivem a todo redeploy/restart. Para dados duráveis, use um disco persistente pago montado em `/var/data` com `DATA_DIR=/var/data`, uma única instância e backups — ou migre o repositório para banco/storage gerenciados. Não execute um seed destrutivo no build: o seed deste projeto é idempotente.

## Estrutura

```text
server.js                  rotas, SSR, API pública e middlewares
lib/catalog-provider.js    Gutendex + fallback Open Library
lib/discovery.js           importação, sync e textos sob demanda
lib/db.js                  SQLite, schema e migrações
lib/bootstrap.js           inicialização idempotente
lib/auth.js                scrypt + sessões HMAC
views/                     páginas EJS
public/                    CSS e JavaScript do cliente
static-data/books.js       acervo curado da versão estática
scripts/build-static.js    gera o site estático em dist/
scripts/split-text.js      divisão dos textos do Gutenberg em capítulos
static-src/                JS e CSS complementares da versão estática
.github/workflows/pages.yml  build e deploy no GitHub Pages
tests/                     testes locais e teste externo opt-in
render.yaml                Blueprint do Render
```

## Privacidade e licenças

Metadados pertencem aos provedores de origem. Textos do Project Gutenberg são oferecidos sob os termos da própria fonte e sua disponibilidade de domínio público pode variar por jurisdição. O site não baixa textos de obras modernas da Open Library; para essas, apresenta apenas metadados e link oficial.

Código sob licença MIT. Veja [LICENSE](LICENSE).
