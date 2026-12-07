# Integração da API de catálogo

## Fonte de verdade

O catálogo padrão é **Gutendex**, API pública do Project Gutenberg, com fallback automático para **Open Library**. As duas fontes fornecem registros bibliográficos reais e URLs oficiais. A aplicação não pede a um modelo de IA que se lembre de títulos.

## 1. Gutendex

### Requisição

```http
GET https://gutendex.com/books?search=<termo>&copyright=false
Accept: application/json
```

- Autenticação: **não exige chave**.
- Sem termo, retorna obras populares da fonte.
- Para recomendações por tema, usa `topic=<gênero em inglês>`.
- Timeout curto; em falha/timeout/503, o adaptador consulta a Open Library.

### Campos consumidos

`results[].id`, `title`, `authors`, `summaries`, `subjects`, `bookshelves`, `languages`, `formats` e `download_count`.

Normalização:

```json
{
  "title": "Pride and Prejudice",
  "author": "Jane Austen",
  "description": "Sinopse fornecida pela fonte, quando disponível",
  "genres": ["Romance", "Literatura"],
  "is_adult": false,
  "status": "Completed",
  "type": "Novel",
  "language": "en",
  "cover_url": "https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg",
  "source_url": "https://www.gutenberg.org/ebooks/1342",
  "source_id": "gutenberg:1342",
  "content_url": "https://www.gutenberg.org/ebooks/1342.txt.utf-8",
  "source_downloads": 208430,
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

## 3. Endpoints expostos pelo Evil Novel

### Títulos locais

```http
GET /api/titles?q=Pride&limit=24
```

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
    "language": "eng"
  }]
}
```

### Busca externa em tempo real

```http
GET /api/search?q=Pride%20and%20Prejudice&limit=3
```

Resposta inclui `provider`, `verified: true`, `count` e `works[]` no formato normalizado. Não exige login, mas possui rate limit. Falhas da fonte retornam HTTP 502; consulta inválida retorna 400; excesso retorna 429.

### Health check

```http
GET /api/health
```

Retorna `{ "ok": true, "service": "Evil Novel", "provider": "gutendex", "titles": 29 }`. O número de títulos varia conforme o banco.

## 4. Importação e deduplicação

`lib/discovery.js` valida campos, limita enums do banco, preserva idioma/capa/fonte e deduplica por `(source, source_id)` e slug. Inserções são transacionais. Gêneros são normalizados em português e IDs estáveis têm namespace do provedor.

O sync inicial e o ciclo de 12 horas atualizam o catálogo. Falhas são registradas em `data/logs/discovery.log` e o estado não é apresentado como sucesso quando a fonte falha.

## 5. Provedores opcionais

`CATALOG_PROVIDER=rest` mantém o adaptador REST legado (`API_PROVIDER_URL`, `API_KEY`, `API_AUTH_STYLE`). `CATALOG_PROVIDER=ai` mantém o cliente OpenAI-compatible apenas por compatibilidade. Esses modos não são a fonte padrão e não recebem o selo de catálogo verificado sem URL de origem.

## Segurança

- O provedor padrão não possui segredo.
- Credenciais opcionais ficam server-side e `.env` está fora do Git.
- Somente URLs HTTP(S) são aceitas nos links renderizados.
- O carregamento de texto aceita somente HTTPS dos domínios permitidos do Project Gutenberg/Gutendex, timeout e limite de tamanho.
- A API externa usa cache, rate limit e timeouts.
