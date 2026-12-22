# Integração da API de catálogo

## Fontes de verdade

O catálogo padrão (`CATALOG_PROVIDER=gutendex`) é **multi-fonte** e não exige chave:

| Fonte | Uso principal | Texto integral no app |
|---|---|---|
| **Gutendex** (Project Gutenberg) | Clássicos e obras de domínio público | Sim, quando `content_url` está disponível |
| **Open Library** | Fallback bibliográfico e capas públicas | Não (apenas metadados e link oficial) |
| **AniList** (GraphQL) | Mangás, manhwas, manhuas, light novels e +18 | Não (metadados, capa oficial e link) |
| **MangaDex** | Mangás, manhwas, manhuas, quadrinhos e +18 | Não (metadados, capa oficial e link) |
| **Wattpad** (API v3) | Fanfics, web novels e originais | Não (metadados, capa oficial e link) |

Cada resultado passa por um formato normalizado com `source_id`, `source_url`, `provider`, `type`, `is_adult`, `language`, `cover_url` e `verified`. A aplicação não pede a um modelo de IA que se lembre de títulos; as capas externas são carregadas por hotlink da CDN oficial da fonte e nunca copiadas para o repositório.

### Tipos de obra aceitos

`Novel`, `Light Novel`, `Web Novel`, `Original`, `Manga`, `Manhwa`, `Manhua`, `Fanfic`, `Comic`.

### Sinalização +18

`is_adult` é extraído dos metadados da própria fonte (por exemplo `isAdult` no AniList, `contentRating` `erotica`/`pornographic` no MangaDex e `mature`/tags no Wattpad). O selo “18+” é informativo: não há age-gate, e os filtros `adult=0` e `adult=1`/`adult_only=1` permitem excluir ou restringir obras +18.

## 1. Gutendex

### Requisição

```http
GET https://gutendex.com/books?search=<termo>&copyright=false
Accept: application/json
```

- Autenticação: **não exige chave**.
- Sem termo, retorna obras populares da fonte.
- Para recomendações por tema, usa `topic=<gênero em inglês>`.
- Timeout curto; em falha/timeout/503, o adaptador consulta a Open Library e as demais fontes em paralelo, tolerando falha parcial.

### Campos consumidos

`results[].id`, `title`, `authors`, `summaries`, `subjects`, `bookshelves`, `languages`, `formats` e `download_count`.

Normalização:

```json
{
  "title": "Pride and Prejudice",
  "author": "Jane Austen",
  "description": "Sinopse fornecida pela fonte, quando disponível",
  "genres": ["Romance", "Clássicos"],
  "is_adult": false,
  "status": "Completed",
  "type": "Novel",
  "language": "en",
  "cover_url": "https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg",
  "source_url": "https://www.gutenberg.org/ebooks/1342",
  "source_id": "gutenberg:1342",
  "content_url": "https://www.gutenberg.org/ebooks/1342.txt.utf-8",
  "source_downloads": 208430,
  "provider": "Project Gutenberg",
  "verified": true
}
```

Quando `content_url` está disponível, o primeiro acesso a “Preparar leitura” baixa o texto público, remove cabeçalho/rodapé do Gutenberg e reconhece divisões existentes de capítulos. O sistema não gera texto por IA.

## 2. Fallback Open Library

### Requisição

```http
GET https://openlibrary.org/search.json?q=<termo>&limit=<n>&fields=key,title,author_name,cover_i,first_publish_year,subject,language,edition_count,ratings_average,ratings_count
Accept: application/json
```

- Autenticação: **não exige chave**.
- `source_id` usa a chave da obra, por exemplo `openlibrary:OL66554W`.
- `source_url` aponta para `https://openlibrary.org/works/<id>`.
- Capas usam `covers.openlibrary.org` quando `cover_i` existe.
- A Open Library fornece metadados; a aplicação não presume que o texto esteja liberado e não oferece download/leitura inexistente.

## 3. AniList (GraphQL)

```http
POST https://graphql.anilist.co
Content-Type: application/json
Accept: application/json
```

- Autenticação: **não exige chave**.
- Consulta `Page.media(type: MANGA, ...)` com filtros de `search`, país de origem (`JP`, `KR`, `CN`, `TW`), formato (`NOVEL`) e `isAdult`.
- Mapeamento de tipo: `KR` → `Manhwa`, `CN`/`TW` → `Manhua`, `format: NOVEL` → `Light Novel`/`Web Novel`, demais → `Manga`.
- `source_id` = `anilist:<id>`; `source_url` = `https://anilist.co/manga/<id>`; `is_adult` = `isAdult`.
- `cover_url` vem de `coverImage.extraLarge` (CDN oficial `s4.anilist.co`, exibida por hotlink).
- Popularidade (`popularity`) vira `source_downloads` e `updatedAt` vira `source_updated_at`.

## 4. MangaDex

```http
GET https://api.mangadex.org/manga?limit=<n>&includes[]=cover_art&includes[]=author&includes[]=artist&contentRating[]=safe&contentRating[]=suggestive...
Accept: application/json
```

- Autenticação: **não exige chave**.
- O filtro `contentRating[]` inclui `erotica` e `pornographic` apenas quando obras +18 estão permitidas; esses ratings também definem `is_adult`.
- Mapeamento por `originalLanguage`: `ko` → `Manhwa`, `zh` → `Manhua`, `ja` → `Manga`, demais → `Comic`.
- `source_id` = `mangadex:<uuid>`; `source_url` = `https://mangadex.org/title/<uuid>`; a capa oficial (`cover_art`) é exibida por hotlink de `uploads.mangadex.org`, sem cópia local.

## 5. Wattpad (API v3)

```http
GET https://www.wattpad.com/api/v3/stories?query=<termo>&limit=<n>&fields=stories(id,title,description,cover,user,tags,mature,completed,voteCount,readCount,url,modifyDate,createDate,language,categories,length)
Accept: application/json
```

- Autenticação: **não exige chave**.
- `type` = `Fanfic`; idioma convertido para código curto (`en`, `pt`, `es`, ...).
- `is_adult` = `mature === true` ou tags adultas conhecidas (`adult`, `erotica`, `smut`, `nsfw`, `18+`, etc.).
- `source_id` = `wattpad:<id>`; `source_url` = `https://www.wattpad.com/story/<id>` (ou URL oficial retornada); a capa oficial é exibida por hotlink de `img.wattpad.com` (em resolução maior, `-512-`), sem cópia local.
- A API não possui filtro server-side confiável de +18; o filtro é aplicado sobre os resultados retornados.

## 6. Ranking multi-fonte

`lib/catalog-provider.js`:

- Consulta as cinco fontes em paralelo com timeouts curtos e aceita sucesso parcial.
- Cache em memória de 5 minutos por combinação de consulta/filtros.
- Deduplica por `source_id`, normaliza gêneros em português e limita campos.
- `rankWorks` combina:
  - prioridade por obras recorrentes (`prioritySourceIds`),
  - prioridade por tipos (`priorityTypes`) e gêneros (`priorityGenres`) recorrentes,
  - frescor (`source_updated_at`),
  - popularidade da fonte (`source_downloads`) e correspondência de consulta.
- `getWorkDetails(source_id)` busca a ficha atualizada na fonte oficial para atualizar obras recorrentes.

## 7. Acessos recorrentes e priorização

`lib/access-signals.js` mantém a tabela `work_accesses` (SQLite):

| Coluna | Conteúdo |
|---|---|
| `novel_id` / `source_id` | Obra acessada (nulo em buscas) |
| `kind` | `view`, `read`, `download`, `bookmark` ou `search` |
| `query` | Termo normalizado (apenas `search`) |
| `user_key` | `u:<id>` autenticado ou `a:<16 hex SHA-256>` anônimo (sem IP bruto) |
| `created_at` | Data/hora do evento |

Regras:

- Deduplicação por obra/tipo/usuário em janela de **15 minutos**; buscas por usuário em **2 minutos**.
- Retenção de **120 dias** (`pruneAccesses` no ciclo de sync); sinais agregados usam **45 dias**.
- Sinais retornados por `getAccessSignals()`:
  - `queries`: termos com 2+ buscas, pontuados por usuários distintos;
  - `works`: obras com 2+ acessos ou 2+ usuários distintos, pontuadas por usuários, dias distintos e total de acessos;
  - `genres` e `types`: preferências implícitas extraídas dos acessos;
  - `sourceIds`: IDs das obras recorrentes.
- `refreshRecurringWorks` reconsulta a fonte oficial e atualiza metadados (descrição, gêneros, tipo, capa, `is_adult`, `source_updated_at`) das obras recorrentes com `source_id` reconhecido.
- `syncCatalog` (a cada 12 horas) e `syncByAccessSignals` usam os sinais para buscar novidades por termos, gêneros e tipos recorrentes, além de passes focados em Manhwa/Manhua/Comic, Fanfic/Light Novel/Web Novel e +18.
- `searchCatalog` (API `/api/search`) e `searchAndImport` (busca humana com `discover=1`) aplicam prioridade de obras/tipos/gêneros recorrentes e atualizam até 2 obras recorrentes relacionadas à consulta.

## 8. Endpoints expostos pelo Evil Novel

### Títulos locais

```http
GET /api/titles?q=Pride&limit=24
```

Parâmetros:

- `q`: busca por título, título alternativo ou autor.
- `type` / `types`: tipo único ou lista separada por vírgula (ex.: `types=Manhwa,Manhua`).
- `adult` (ou `is_adult` / `include_adult`): `1`/`true`/`only` filtra somente +18; `0`/`false` exclui +18.
- `sort`: `popular` (padrão), `recent`, `title` ou `updated`.
- `limit`: 1 a 50 (padrão 24).

Resposta:

```json
{
  "count": 1,
  "titles": [{
    "title": "Pride and Prejudice",
    "slug": "pride-and-prejudice",
    "author": "Jane Austen",
    "cover_url": "https://...",
    "source_url": "https://openlibrary.org/works/OL66554W",
    "source_id": "openlibrary:OL66554W",
    "language": "eng",
    "type": "Novel",
    "is_adult": 0,
    "provider": "Open Library"
  }]
}
```

### Busca externa em tempo real

```http
GET /api/search?q=Pride%20and%20Prejudice&limit=3&types=Novel&adult=0
```

Parâmetros:

- `q` (ou `keyword`): termo com 2+ caracteres (obrigatório).
- `type` / `types`: restringe aos tipos aceitos.
- `adult`: `only` (ou `adult_only=1`/`true`) retorna apenas +18; `0`/`false`/`exclude`/`no` exclui +18; padrão inclui.
- `include_adult=0` também exclui +18.
- `limit`: 1 a 18 (padrão 6).

A rota registra o termo como sinal de busca, aplica a priorização por acessos recorrentes, atualiza obras recorrentes relacionadas e responde:

```json
{
  "query": "Pride and Prejudice",
  "provider": "Multi-fonte (Gutendex · Open Library · AniList · MangaDex · Wattpad)",
  "providers": ["Gutendex", "Open Library"],
  "verified": true,
  "count": 3,
  "total": 12,
  "updated": 0,
  "priority": { "queries": 2, "works": 4, "genres": 3, "types": 2, "prioritySourceIds": 4 },
  "works": []
}
```

Sem login, mas com rate limit por IP. Consulta inválida ou tipo inválido retorna HTTP 400; excesso de requisições retorna 429; fontes indisponíveis retornam HTTP 502.

### Health check

```http
GET /api/health
```

Retorna:

```json
{
  "ok": true,
  "service": "Evil Novel",
  "provider": "gutendex",
  "catalog": "Multi-fonte (Gutendex · Open Library · AniList · MangaDex · Wattpad)",
  "sources": ["gutendex", "openlibrary", "anilist", "mangadex", "wattpad"],
  "types": ["Novel", "Light Novel", "Web Novel", "Original", "Manga", "Manhwa", "Manhua", "Fanfic", "Comic"],
  "titles": 29
}
```

O número de títulos varia conforme o banco.

## 9. Importação e deduplicação

`lib/discovery.js` valida campos, limita enums do banco (`WORK_TYPES` e flags), preserva idioma, capa, fonte e `source_updated_at`, e deduplica por `(source, source_id)` e slug. Inserções são transacionais. Gêneros são normalizados em português e IDs estáveis têm namespace do provedor (`gutenberg:`, `openlibrary:`, `anilist:`, `mangadex:`, `wattpad:`).

Apenas obras `gutenberg:` carregam capítulos/texto integral (`ensureChapters`); as demais permanecem como fichas de metadados com link oficial.

Na versão estática, `static-data/books.js` guarda `coverUrl` (URL `https://` na CDN oficial do provedor) nas fichas externas; o build valida o host, expõe `coverUrl` em `dist/catalog.json` e renderiza a imagem com `referrerpolicy="no-referrer"` e fallback tipográfico oculto. Só os clássicos têm arquivos de capa em `dist/assets/covers/`. Como o CDN do MangaDex aplica verificação anti-bot a hotlinks de navegador, as fichas do MangaDex normalmente recorrem ao fallback tipográfico sem bloquear a ficha nem o link oficial.

O sync inicial e o ciclo de 12 horas atualizam o catálogo. Falhas são registradas em `data/logs/discovery.log` e o estado não é apresentado como sucesso quando a fonte falha.

## 10. Provedores opcionais

`CATALOG_PROVIDER=rest` mantém o adaptador REST legado (`API_PROVIDER_URL`, `API_KEY`, `API_AUTH_STYLE`). `CATALOG_PROVIDER=ai` mantém o cliente OpenAI-compatible apenas por compatibilidade. Esses modos não são a fonte padrão e não recebem o selo de catálogo verificado sem URL de origem.

## Segurança

- O provedor padrão multi-fonte não possui segredo.
- Credenciais opcionais ficam server-side e `.env` está fora do Git.
- Somente URLs HTTP(S) são aceitas nos links renderizados.
- O carregamento de texto aceita somente HTTPS dos domínios permitidos do Project Gutenberg/Gutendex, timeout e limite de tamanho.
- A API externa usa cache, rate limit, timeouts curtos e tolerância a falha parcial.
- Sinais de acesso nunca armazenam IP bruto: apenas hash truncado ou ID de conta.
