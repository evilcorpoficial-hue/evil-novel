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
| **SquidgeWorld Archive** | Fanfics multi-fandom de todas as mídias (anime/mangá, livros, quadrinhos, games, filmes/TV, podcasts, música, mitologia, teatro e originais) | Não (metadados de páginas públicas de tags e link oficial) |
| **Portkey Archive** | Arquivo underground de fanfics (nicho Harry Potter, 2002–2016) | Não (metadados da busca HTML e da API `/meta/` + link oficial) |
| **MediaMiner** | Arquivo underground multi-fandom (anime/mangá, livros, filmes/TV, games, música, originais e crossovers) | Não (metadados dos cards da busca HTML + link oficial) |
| **NovelPing** | Novels e fanfics traduzidas, incluindo +18 | Não (metadados dos cards das listagens/busca públicas + link oficial direto; nunca `/book/` nem `/author/`) |

Cada resultado passa por um formato normalizado com `source_id`, `source_url`, `provider`, `type`, `is_adult`, `language`, `cover_url` e `verified`. A aplicação não pede a um modelo de IA que se lembre de títulos; as capas externas são carregadas por hotlink da CDN oficial da fonte e nunca copiadas para o repositório. SquidgeWorld, Portkey, MediaMiner e NovelPing fornecem apenas metadados: o texto dos capítulos das obras protegidas nunca é baixado. Textos integrais no app existem somente para obras em domínio público do Project Gutenberg (`gutenberg:`); nas demais, a ficha leva direto à fonte oficial, sem intermediários.

### Tipos de obra aceitos

`Novel`, `Light Novel`, `Web Novel`, `Original`, `Manga`, `Manhwa`, `Manhua`, `Fanfic`, `Comic`.

### Sinalização +18

`is_adult` é extraído dos metadados da própria fonte (por exemplo `isAdult` no AniList, `contentRating` `erotica`/`pornographic` no MangaDex, `mature`/tags no Wattpad, rating `Explicit` no SquidgeWorld, `NC17` no Portkey, rating `X` no MediaMiner e, no NovelPing, somente o contexto adulto confirmado da consulta — `genres=ADULT` ou rota `/novelping-genres/adult`, nunca heurística de título). O selo “18+” é informativo: não há age-gate, e os filtros `adult=0`/`clean` e `adult=1`/`only`/`adult_only=1` permitem excluir ou restringir obras +18 na API e na interface (“Sem +18” / “Somente +18”).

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

## 6. SquidgeWorld Archive (fanfics multi-fandom de todas as mídias)

```http
GET https://squidgeworld.org/tags/<tag>/works?work_search[sort_column]=kudos_count&work_search[sort_direction]=desc
Accept: text/html
```

- Autenticação: **não exige chave**.
- Fonte OTW-Archive com dezenas de milhares de fanfics de todas as mídias: anime/mangá (`Naruto`, `One Piece`, `Attack on Titan`, `My Hero Academia`), games (`Genshin Impact`, `Honkai: Star Rail`, `The Legend of Zelda`, `Dragon Age`, `Final Fantasy VII`), livros (`Pride and Prejudice`, `Sherlock Holmes`, `Percy Jackson`, `The Lord of the Rings`, `The Hunger Games`), quadrinhos/animações (`Marvel Cinematic Universe`, `DC Universe`, `Spider-Man`, `The Owl House`, `Avatar: The Last Airbender`), filmes/TV (`Star Wars`, `Star Trek`, `Supernatural`, `Doctor Who`, `Stranger Things`, `Game of Thrones`, `Merlin`, `Teen Wolf`, `Hannibal`, `9-1-1`, `The 100`, `Heated Rivalry`), podcasts (`The Magnus Archives`, `Welcome to Night Vale`), franquias transmidiáticas (`The Witcher`, `The Untamed`/`Mò Dào Zǔ Shī`), música/celebridades (`One Direction`, `Taylor Swift RPF`, `Actor RPF`), teatro (`Beetlejuice [The Musical]`, `Dear Evan Hansen`), mitologia (`Greek Mythology`, `Mythology & Folklore`), originais e outros.
- **Política de coleta**: somente páginas públicas de tags (`/tags/<tag>/works`), permitidas pelo `robots.txt`. As rotas bloqueadas para `User-agent: *` (`/works?`, `/works/search?`, `/tags/search?`, `/autocomplete/`, `/downloads/`, `/external_works/`, `/bookmarks/search?`, `/people/search?`) não são acessadas, e o texto das obras/capítulos nunca é baixado. Tags com sinônimos redirecionam para a tag canônica; o adaptador reaplica ordenação e filtro de rating na URL canônica quando o redirecionamento descarta a query string.
- A consulta textual é tratada como **tag**: apelidos conhecidos (`witcher` → `Wiedźmin | The Witcher - All Media Types`, `genshin` → `Genshin Impact`, `untamed` → `Mò Dào Zǔ Shī ...`, etc.), gêneros (`romance` → `Romance`, `angst` → `Angst`), tag digitada e correspondência aproximada entre as tags canônicas de descoberta. Sem consulta, rotaciona por 3 tags canônicas de mídias diferentes a cada 6 horas. Tag inexistente retorna lista vazia sem erro.
- **+18**: apenas o rating `Explicit` é sinalizado como `is_adult` (análogo a NC-17); `Mature` não é tratado como +18. Com `adultOnly`, o filtro `include_work_search[rating_ids][]=1063754175` é enviado à fonte e o resultado ainda é conferido localmente; com `includeAdult=false`, obras `Explicit` são filtradas localmente.
- Mapeamento: `source_id` = `squidgeworld:<id>`; `source_url` = `https://squidgeworld.org/works/<id>`; `type` = `Fanfic`; `provider` = `SquidgeWorld Archive`; `alt_title` = fandoms unidos por ` · `; `genres` = tags freeform mapeadas + `Fanfic` (+ `Adulto (+18)` quando `Explicit`); `language` = código/label do idioma; `source_downloads` = `max(hits, kudos)`; `source_updated_at` = data do card (absoluta ou relativa convertida para ISO); `description` = sinopse pública do card.
- `getWorkDetails('squidgeworld:<id>')` usa apenas o cache de metadados dos cards já vistos em buscas recentes (TTL de 5 minutos); não baixa a página da obra (que contém o texto).
- **Limitação de ambiente (Anubis):** a partir da rede do Cloudflare Workers o SquidgeWorld responde uma página de desafio anti-bot Anubis (`Making sure you're not a bot!` / `/.within.website/`). O adaptador detecta esse desafio, não tenta contorná-lo, registra o motivo, ativa um circuit breaker curto (cerca de 10 minutos) e devolve erro claro (`SquidgeWorld Archive está protegido pelo desafio anti-bot Anubis neste ambiente...`). Em self-host/IP residencial a fonte continua funcionando normalmente; em produção no Worker, as demais fontes (incluindo MediaMiner) seguem atendendo.

## 7. Portkey Archive (arquivo underground, nicho Harry Potter)

```http
GET https://portkey-archive.org/search?rating[]=g&rating[]=pg&rating[]=pg13&rating[]=r&rating[]=nc17&sort=words-desc
Accept: text/html
```

```http
GET https://portkey-archive.org/api/v1/story/<id>/meta/
Accept: application/json
```

- Autenticação: **não exige chave**.
- Arquivo underground de fanfics antigas (2002–2016), principalmente do universo Harry Potter, com classificações `G`, `PG`, `PG13`, `R` e `NC17`.
- **Política de coleta**: a descoberta usa apenas a busca HTML pública e a ficha usa somente `/api/v1/story/<id>/meta/` (JSON de metadados). A rota de texto `/api/v1/story/<id>/` nunca é requisitada.
- Busca: filtros `rating[]` conforme o pedido (`NC17` apenas em `adultOnly`; excluído em `includeAdult=false`), `genre[]` quando há termo de gênero, `title=<termo>` com fallback `summary=<termo>`, ordenação `words-desc`. Suporta gêneros `action/adventure`, `angst`, `drama`, `horror`, `humor`, `mystery`, `romance`, `suspense`.
- Mapeamento: `source_id` = `portkey:<id>`; `source_url` = `https://portkey-archive.org/story/<id>/`; `type` = `Fanfic`; `provider` = `Portkey Archive`; `is_adult` = rating `NC17`; `alt_title` = `Harry Potter · <pairing>`; `genres` = gêneros + `Fanfic` (+ `Adulto (+18)` quando `NC17`); `source_downloads` = `word_count`; `source_updated_at` = `update_date`/`publish_date` convertidos de Unix para ISO.
- O filtro +18 também é conferido localmente após o parse dos cards.

## 8. MediaMiner (arquivo underground multi-fandom)

```http
GET https://www.mediaminer.org/fanfic/src.php?a=1&srcht=srchb&srch=<termo>&rate=<faixa>
Accept: text/html
```

- Autenticação: **não exige chave**.
- Arquivo underground com fóruns/categorias de fanfics de anime/mangá, livros (`Harry Potter`, `Twilight`, `The Lord of the Rings`), filmes/TV (`Supernatural`), games, música, originais e crossovers; o `robots.txt` (`User-agent: *` sem bloqueios) permite a consulta.
- **Política de coleta**: o adaptador usa somente a busca HTML pública (`/fanfic/src.php`) e lê apenas os cards de resultado (`<article>`) — título, autor, fandom, gêneros, tipo, rating, resumo, capítulos, palavras, visitas e última revisão. Páginas de leitura/capítulos (`view_st.php`, `/fanfic/s/...`) nunca são baixadas.
- Faixas de rating: `AT` (G/PG/PG13) + `YX` (R/NC17) cobrem todas as obras, alternadas/intercaladas no resultado; `adultOnly` consulta apenas `X` (NC17); `includeAdult=false` consulta `AY` (todos menos NC17) e ainda confere localmente. O site força `rate=AT` quando o parâmetro falta, por isso a faixa é sempre explícita. A segunda página (`start=15`) é buscada apenas quando o limite pedido supera os 15 cards da primeira.
- Gêneros são filtrados por ID (`gnr`) quando o termo de gênero é conhecido (Action=1, Adventure=2, Comedy=5, Drama=7, Fantasy=9, Horror=10, Mystery=13, Romance=18, Sci-fi=20, Supernatural=21, Suspense=22, Thriller=23, Angst=25, Shoujo=26, Shounen=27 etc.).
- Mapeamento: `source_id` = `mediaminer:<id>`; `source_url` = URL oficial do card `/fanfic/s/<...>/<id>`; `type` = `Fanfic`; `provider` = `MediaMiner`; `alt_title` = fandoms unidos por ` · `; `is_adult` = rating `X`; `genres` = gêneros/tipos mapeados + `Fanfic` (+ `Adulto (+18)` quando `X`); `description` = resumo do card; `source_downloads` = visitas (sufixos `K`/`M` convertidos); `source_updated_at` = `Latest Revision` convertida de PDT/PST para ISO; `language` = `en`; `status` = `Ongoing` (a listagem não informa conclusão); `cover_url` = vazio (capa alternativa SVG do app).
- `getWorkDetails('mediaminer:<id>')` usa apenas o cache de metadados dos cards já vistos em buscas recentes (TTL de 5 minutos); nenhuma página de obra é requisitada.

## 9. NovelPing (novels e fanfics traduzidas)

```http
GET https://novelping.com/search?advanced=1&keyword=<termo>&genres=FAN-FICTION&genre_mode=AND&genres_exclude=ADULT
Accept: text/html
```

```http
GET https://novelping.com/novelping-genres/adult?sort=LASTEST
Accept: text/html
```

- Autenticação: **não exige chave**.
- **Respeito ao robots.txt e aos Termos de Uso (§4.2)**: o adaptador só acessa rotas permitidas pelo `robots.txt` (`/search`, `/novelping-genres/*` e `/sort/*`), valida a URL antes e depois de cada requisição (inclusive redirecionamentos) e **nunca requisita `/book/` nem `/author/`**. Só lê os cards das listagens (título, autor, capa oficial em `images.novelping.com`, link oficial da obra e título do último capítulo); nenhum texto é copiado, republicado ou redistribuído. O robô não tenta contornar desafios anti-bot quando a fonte os apresenta.
- **Consulta limpa**: o `genres_exclude=ADULT` sozinho não é confiável no NovelPing, então toda consulta limpa inclui ao menos um gênero. Fanfic limpa usa `genres=FAN-FICTION&genre_mode=AND&genres_exclude=ADULT`; gênero específico usa `genres=<GÊNERO>&genre_mode=AND&genres_exclude=ADULT`; descoberta genérica limpa usa 12 gêneros (o formulário limita a 12) com `genre_mode=OR&genres_exclude=ADULT`.
- **Consulta adulta**: `genres=FAN-FICTION&genres=ADULT&genre_mode=AND` (fanfic +18), `<GÊNERO>&genres=ADULT&genre_mode=AND` (gênero +18) ou `genres=ADULT&genre_mode=OR` (adulto por keyword); sem termo/gênero/fanfic usa a rota `/novelping-genres/adult?sort=LASTEST`.
- **Filtro +18**: `is_adult` é marcado **exclusivamente pelo contexto confirmado da consulta** (página/rota adulta ou `genres=ADULT`), nunca pelo título do card. Quando o mesmo `source_id` aparece em consulta limpa e adulta, prevalece o selo +18. `adultOnly=true` consulta apenas contexto adulto; `includeAdult=false` consulta apenas contexto limpo e ainda filtra localmente; gênero `erótico`/`+18` força o modo adulto.
- **Mapeamento**: `source_id` = `novelping:<slug>`; `source_url` = `https://novelping.com/book/<slug>` (link oficial armazenado, nunca visitado pelo servidor); `provider` = `NovelPing`; `type` = `Fanfic`, `Novel` ou `Web Novel` conforme o tipo pedido; `is_adult` pelo contexto; `status` = `Completed` quando o card traz o selo `label-full`; `genres` = gênero da consulta/fanfic (+ `Fanfic` e `Adulto (+18)` conforme o caso); `description` = aviso de metadados com link para a ficha oficial; `cover_url` = capa da CDN oficial `images.novelping.com`; `content_url` = vazio.
- `getWorkDetails('novelping:<slug>')` usa apenas o cache de metadados dos cards já vistos em buscas recentes (TTL de 5 minutos); nenhuma página de obra é requisitada.

## 10. Ranking multi-fonte

`lib/catalog-provider.js`:

- Consulta as nove fontes em paralelo com timeouts curtos e aceita sucesso parcial (`sources` permite restringir fontes por requisição).
- Cache em memória de 5 minutos por combinação de consulta/filtros.
- Deduplica por `source_id`, normaliza gêneros em português e limita campos.
- `rankWorks` combina:
  - prioridade por obras recorrentes (`prioritySourceIds`),
  - prioridade por tipos (`priorityTypes`) e gêneros (`priorityGenres`) recorrentes,
  - frescor (`source_updated_at`),
  - popularidade da fonte (`source_downloads`) e correspondência de consulta.
- `getWorkDetails(source_id)` busca a ficha atualizada na fonte oficial para atualizar obras recorrentes (no SquidgeWorld, no MediaMiner e no NovelPing usa apenas o cache de metadados dos cards de busca, sem baixar páginas de obra).

## 11. Acessos recorrentes e priorização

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
- `refreshRecurringWorks` reconsulta a fonte oficial e atualiza metadados (descrição, gêneros, tipo, capa, `is_adult`, `source_updated_at`) das obras recorrentes com `source_id` reconhecido — incluindo `squidgeworld:`, `mediaminer:` e `novelping:` (via cache de metadados da busca) e `portkey:` (via `/meta/`).
- `syncCatalog` (diário às 06:00 em `America/Sao_Paulo`; cron do Worker `0 9 * * *`) e `syncByAccessSignals` usam os sinais para buscar novidades por termos, gêneros e tipos recorrentes, além de passes focados em Manhwa/Manhua/Comic, Fanfic/Light Novel/Web Novel, +18, SquidgeWorld Archive (fanfics multi-fandom/multi-mídia), Portkey Archive, MediaMiner (multi-fandom) e NovelPing (novels/fanfics, limpas e +18).
- `searchCatalog` (API `/api/search`, que aceita `sources`) e `searchAndImport` (busca humana com `discover=1`) aplicam prioridade de obras/tipos/gêneros recorrentes e atualizam até 2 obras recorrentes relacionadas à consulta.

## 12. Endpoints expostos pelo Evil Novel

### Títulos locais

```http
GET /api/titles?q=Pride&limit=24
```

Parâmetros:

- `q`: busca por título, título alternativo ou autor.
- `type` / `types`: tipo único ou lista separada por vírgula (ex.: `types=Manhwa,Manhua`).
- `adult` (ou `is_adult` / `include_adult`): `1`/`true`/`only` filtra somente +18; `0`/`false`/`exclude`/`clean` exclui +18.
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
GET /api/search?q=Pride%20and%20Prejudice&limit=3&types=Novel&adult=0&sources=openlibrary
```

Parâmetros:

- `q` (ou `keyword`): termo com 2+ caracteres (obrigatório).
- `type` / `types`: restringe aos tipos aceitos.
- `sources` (ou `source`): lista separada por vírgula para restringir fontes; aceita `gutendex`, `openlibrary`, `anilist`, `mangadex`, `wattpad`, `squidgeworld`, `portkey`, `mediaminer`, `novelping` (padrão: todas).
- `adult`: `only` (ou `adult_only=1`/`true`) retorna apenas +18; `0`/`false`/`exclude`/`no`/`clean` exclui +18; padrão inclui.
- `include_adult=0` também exclui +18.
- `limit`: 1 a 18 (padrão 6).

A rota registra o termo como sinal de busca, aplica a priorização por acessos recorrentes, atualiza obras recorrentes relacionadas e responde:

```json
{
  "query": "Pride and Prejudice",
  "provider": "Multi-fonte (Gutendex · Open Library · AniList · MangaDex · Wattpad · SquidgeWorld Archive · Portkey Archive · MediaMiner · NovelPing)",
  "providers": ["Gutendex", "Open Library"],
  "verified": true,
  "count": 3,
  "total": 12,
  "updated": 0,
  "priority": { "queries": 2, "works": 4, "genres": 3, "types": 2, "prioritySourceIds": 4 },
  "works": []
}
```

Sem login, mas com rate limit por IP. Consulta inválida, tipo inválido ou fonte inválida retornam HTTP 400; excesso de requisições retorna 429; fontes indisponíveis retornam HTTP 502.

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
  "catalog": "Multi-fonte (Gutendex · Open Library · AniList · MangaDex · Wattpad · SquidgeWorld Archive · Portkey Archive · MediaMiner · NovelPing)",
  "sources": ["gutendex", "openlibrary", "anilist", "mangadex", "wattpad", "squidgeworld", "portkey", "mediaminer", "novelping"],
  "types": ["Novel", "Light Novel", "Web Novel", "Original", "Manga", "Manhwa", "Manhua", "Fanfic", "Comic"],
  "titles": 29
}
```

O número de títulos varia conforme o banco.

## 13. Importação e deduplicação

`lib/discovery.js` valida campos, limita enums do banco (`WORK_TYPES` e flags), preserva idioma, capa, fonte e `source_updated_at`, e deduplica por `(source, source_id)` e slug. Inserções são transacionais. Gêneros são normalizados em português e IDs estáveis têm namespace do provedor (`gutenberg:`, `openlibrary:`, `anilist:`, `mangadex:`, `wattpad:`, `squidgeworld:`, `portkey:`, `mediaminer:`, `novelping:`).

Apenas obras `gutenberg:` carregam capítulos/texto integral (`ensureChapters`); as demais permanecem como fichas de metadados com link oficial.

Na versão estática, `static-data/books.js` guarda `coverUrl` (URL `https://` na CDN oficial do provedor) nas fichas externas; o build valida o host, expõe `coverUrl` em `dist/catalog.json` e renderiza a imagem com `referrerpolicy="no-referrer"` e fallback tipográfico oculto. Só os clássicos têm arquivos de capa em `dist/assets/covers/`. Como o CDN do MangaDex aplica verificação anti-bot a hotlinks de navegador, as fichas do MangaDex normalmente recorrem ao fallback tipográfico sem bloquear a ficha nem o link oficial.

O sync inicial e a atualização diária às **06:00 (horário de São Paulo)** — `0 9 * * *` UTC no Worker — atualizam o catálogo. Falhas são registradas em `data/logs/discovery.log` e o estado não é apresentado como sucesso quando a fonte falha.

## 14. Provedores opcionais

`CATALOG_PROVIDER=rest` mantém o adaptador REST legado (`API_PROVIDER_URL`, `API_KEY`, `API_AUTH_STYLE`). `CATALOG_PROVIDER=ai` mantém o cliente OpenAI-compatible apenas por compatibilidade. Esses modos não são a fonte padrão e não recebem o selo de catálogo verificado sem URL de origem.

## Segurança

- O provedor padrão multi-fonte não possui segredo.
- Credenciais opcionais ficam server-side e `.env` está fora do Git.
- Somente URLs HTTP(S) são aceitas nos links renderizados.
- O carregamento de texto aceita somente HTTPS dos domínios permitidos do Project Gutenberg/Gutendex, timeout e limite de tamanho.
- A API externa usa cache, rate limit, timeouts curtos e tolerância a falha parcial.
- Sinais de acesso nunca armazenam IP bruto: apenas hash truncado ou ID de conta.
