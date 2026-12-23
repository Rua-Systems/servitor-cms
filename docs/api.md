# REST API

The REST API under `/api/v1` gives other applications access to published content: a static site generator, a mobile app or another website. It returns JSON and is described in OpenAPI 3.1 at `/api/v1/openapi.json`. Keys only read and never see drafts, unless you allow a key to [write drafts](#writing-drafts) as one user.

## API keys

Every request needs an API key. Staff create keys under **Integrations → API keys**:

1. Enter a **Name** that tells where the key is used, for example the name of a website.
2. Limit the key if you like:
   - **Languages**: clear **All languages** and select the languages the key may read.
   - **Categories**: clear **All categories** and select categories. Posts without a category are only visible to keys with all categories.
   - **Expires after**: a date after which the key stops working.
   - **Requests per minute**: a limit for this key. Empty means the default from the settings, 120 unless changed.
   - **Writes drafts as**: leave **Nobody** for a key that only reads. With a user, the key can [write drafts](#writing-drafts) as that user. You can choose yourself or a user with a lower role: an admin chooses an author, the founder anyone.
3. Choose **Create key** and confirm with your password, and a current code when two-factor authentication is on.
4. Copy the key. It starts with `svt_` and is shown only once.

Servitor stores only a SHA-256 hash of the key and a short prefix to find it. The list shows each key's status (**Active**, **Expired** or **Revoked**), scope, limit, whether it writes, creator and last use. **Revoke** ends access immediately and cannot be undone. Treat keys like passwords: keep them in the server-side configuration of the consuming application, never in public code.

## Authentication

Send the key as a bearer token:

```bash
curl -H "Authorization: Bearer svt_your_key" "https://cms.example.com/api/v1/languages"
```

- A missing or invalid key is answered with `401` and a `WWW-Authenticate` header.
- A key in the query string, such as `?api_key=`, is refused with `400 key_in_query` even when it is valid, because addresses end up in logs.
- The API never uses cookies, so a signed-in panel session does not grant API access.

## Endpoints

| Endpoint                                  | Returns                                             |
| ----------------------------------------- | --------------------------------------------------- |
| `GET /api/v1/posts`                       | Posts with their published translations, paginated. |
| `GET /api/v1/posts/{id}`                  | One post with all its published translations.       |
| `GET /api/v1/posts/by-slug/{lang}/{slug}` | The same, looked up by the slug of one translation. |
| `GET /api/v1/cards`                       | Cards with their published translations, paginated. |
| `GET /api/v1/cards/{id}`                  | One card with all its published translations.       |
| `GET /api/v1/cards/by-slug/{lang}/{slug}` | The same, looked up by the slug of one translation. |
| `GET /api/v1/pages`                       | Pages with their published translations, paginated. |
| `GET /api/v1/pages/{id}`                  | One page with all its published translations.       |
| `GET /api/v1/pages/by-slug/{lang}/{slug}` | The same, looked up by the slug of one translation. |
| `GET /api/v1/card-types`                  | Card types with their fields.                       |
| `GET /api/v1/languages`                   | Enabled content languages.                          |
| `GET /api/v1/posts/{id}/related?lang=`    | Posts related to a post in one language.            |
| `GET /api/v1/categories`                  | Categories with their names and slugs per language. |
| `GET /api/v1/series`                      | The series in use, with names and slugs.            |
| `GET /api/v1/tags?lang={code}`            | The tags of a language with their post counts.      |
| `GET /api/v1/authors`                     | Public author profiles: ID, name, bio and avatar.   |
| `GET /api/v1/openapi.json`                | The OpenAPI description. It needs no key.           |

Only `GET`, `HEAD` and `OPTIONS` are accepted, apart from the two paths that [write drafts](#writing-drafts) and the [MCP server](mcp.md) at `POST /api/v1/mcp`; other methods get `405`. A request with another method that has no `Content-Type` header, or the type of a form, is refused with `403` before it reaches the API. Every response respects the key's language and category limits: a post outside them is answered with `404`, as if it did not exist.

### Listing posts

`GET /api/v1/posts` accepts these parameters:

| Parameter                             | Meaning                                                                                                               |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `lang`                                | Language codes. Repeat the parameter or separate codes with commas. At most 20.                                       |
| `category`, `series`, `tag`, `author` | IDs to filter by.                                                                                                     |
| `q`                                   | Full-text search over title, excerpt and content, up to 200 characters and 10 terms. Accents are ignored.             |
| `published_from`, `published_to`      | A date such as `2026-09-01`, covering the whole day in UTC, or a date-time with an offset.                            |
| `sort`                                | `published_at` (default), `updated_at` or `views`.                                                                    |
| `order`                               | `desc` (default) or `asc`.                                                                                            |
| `page`                                | The page, from 1.                                                                                                     |
| `per_page`                            | Items per page, 20 by default and at most 100.                                                                        |
| `fallback`                            | `default` includes posts that have no translation in the requested languages with their default-language translation. |
| `content_format`                      | `html` (default), `json` for the editor document, or `both`.                                                          |

Unknown parameters and invalid values are answered with `400 invalid_query`, so typos do not go unnoticed. The single-post and single-card endpoints accept `content_format`; the other lists accept `page` and `per_page`, and `tags` requires `lang`.

`sort=views` orders the posts by their [views](public-site.md#views) on the public site in the last 30 days, most read first; posts with the same number are ordered newest first. Only the translations in the answer are added up, so `lang=de&sort=views` is the most read in German. The numbers themselves are not part of the answer: a body that changed with every view could never be answered with `304`. For the same reason this order sends an `ETag` but no `Last-Modified`.

### Series and related posts

Every post has `series`: `null`, or the `id` of its series and its `position`, the part number, which can be `null`. `GET /api/v1/series` lists the series that have at least one published post the key may read, with their names and slugs per language. To build the list of parts, request `GET /api/v1/posts?series=<id>` and sort by `series.position`; parts without a number come last, oldest first.

`GET /api/v1/posts/{id}/related?lang=<code>` returns the posts that share tags or the category with a post in that language, most related first. `lang` is required because tags belong to a language. `limit` sets how many are returned: 5 by default, at most 10. The answer has the shape of the list of posts, and only contains posts the key may read. It is `404` when the post has no published translation in that language.

The list of series and the related posts change when other posts change, so they carry an `ETag` but no `Last-Modified`: revalidate them with `If-None-Match`.

### Listing cards

[Cards](cards.md) are never returned by the post endpoints. `GET /api/v1/cards` accepts the parameters of the post list except `author`, and these:

| Parameter                            | Meaning                                                                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `type`                               | The key of a card type, such as `product`. `GET /api/v1/card-types` lists the keys.                                                                    |
| `field[key]`                         | Only cards whose shared field `key` has this value. Separate several values with commas to match any of them. Yes-or-no fields take `true` or `false`. |
| `field[key][min]`, `field[key][max]` | A range for number, price and date fields, including the limits. Dates are written like `2026-10-16`.                                                  |
| `sort`                               | `published_at` (default), `updated_at`, or `field.key` to sort by a shared field. Cards without a value come last in both directions.                  |

Field filters and field sorting need `type`, because the fields belong to the type. They work on fields shared by all translations; long texts and fields with a value per language cannot be filtered or sorted. A request with a field the type does not have, a choice that is not one of its options or a value of the wrong kind is answered with `400 invalid_query`. At most 20 fields can be filtered at once.

For example, products under 50 dollars that are in stock, cheapest first:

```text
GET /api/v1/cards?type=product&field[availability]=in_stock&field[price][max]=50&sort=field.price&order=asc
```

## Responses

Lists contain `data` and `meta`:

```json
{
  "data": [],
  "meta": { "page": 1, "per_page": 20, "total": 42, "total_pages": 3 }
}
```

Single items contain only `data`. A post looks like this:

```json
{
  "data": {
    "id": "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
    "author": {
      "id": "6fa459ea-ee8a-4ca4-894e-db77e160355e",
      "name": "Ada Lovelace",
      "bio": "Writes about engines and numbers.",
      "avatar": null
    },
    "category": {
      "id": "0f8fad5b-d9cb-469f-a165-70867728950e",
      "translations": [{ "language": "en", "name": "History", "slug": "history" }]
    },
    "cover": null,
    "published_at": "2026-09-24T09:00:00.000Z",
    "updated_at": "2026-09-24T10:30:00.000Z",
    "translations": [
      {
        "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        "language": "en",
        "slug": "the-analytical-engine",
        "previous_slugs": ["analytical-engine"],
        "url": "https://cms.example.com/blog/en/the-analytical-engine",
        "title": "The Analytical Engine",
        "excerpt": "A short history of the first general-purpose computer.",
        "meta_title": null,
        "meta_description": null,
        "og_image": null,
        "tags": [
          { "id": "9b2c1f10-58d1-4a7e-9a8c-2a3e3c7f1b11", "name": "history", "slug": "history" }
        ],
        "reading_time_minutes": 4,
        "published_at": "2026-09-24T09:00:00.000Z",
        "updated_at": "2026-09-24T10:30:00.000Z",
        "content_html": "<p>In 1837, Charles Babbage described…</p>"
      }
    ]
  }
}
```

- `url` is the address on the public site, or `null` in headless mode.
- `content_html` is sanitized HTML, ready to insert into a page. `content_json` is the editor document for applications that render content themselves.
- Images, such as `cover`, `og_image` and `avatar`, are objects with `id`, `width`, `height`, `alt` (alternative text per language) and `variants` with absolute URLs, widths and heights for the sizes `480`, `960`, `1600` and `full`.
- Dates are ISO 8601 in UTC.

A card has its type, the fields shared by all translations in `values`, its `gallery` in order and, in each translation, the fields with a value per language. Fields without a value are `null`, and yes-or-no fields are `true` or `false`. Cards have no author, no public address and no reading time:

```json
{
  "data": {
    "id": "c2f4a6b8-1d3e-4f50-8a7b-9c0d1e2f3a4b",
    "type": { "id": "5d1c7e3a-8f2b-4a6c-9e0d-1b2c3d4e5f60", "key": "product", "name": "Product" },
    "category": null,
    "cover": null,
    "gallery": [],
    "values": {
      "sku": "LAMP-1",
      "price": 49.5,
      "sale_price": null,
      "stock": 12,
      "availability": "in_stock",
      "brand": null
    },
    "published_at": "2026-10-16T09:00:00.000Z",
    "updated_at": "2026-10-16T09:00:00.000Z",
    "translations": [
      {
        "id": "8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e",
        "language": "en",
        "slug": "desk-lamp",
        "previous_slugs": [],
        "title": "Desk lamp",
        "excerpt": "A small lamp for long evenings.",
        "meta_title": null,
        "meta_description": null,
        "og_image": null,
        "tags": [],
        "values": { "details": "Brass, 40 cm high." },
        "published_at": "2026-10-16T09:00:00.000Z",
        "updated_at": "2026-10-16T09:00:00.000Z",
        "content_html": "<p>The lamp has a dimmer…</p>"
      }
    ]
  }
}
```

`GET /api/v1/card-types` returns each type with `id`, `key`, `name`, `updated_at` and its `fields` in order. Each field has `key`, `label`, `kind` (`text`, `long_text`, `number`, `price`, `select`, `boolean`, `url` or `date`), `required`, `translatable`, the `options` of a choice and the `currency` of a price.

### Slugs that changed

Every translation of a post or card lists the slugs it was published under before in `previous_slugs`, oldest first. A site that builds its own pages can use them to redirect old addresses to the current `slug`.

The `by-slug` endpoints also answer for an earlier slug: they return the post or card with its current data and status `200`. Compare the `slug` of the translation with the one you asked for and redirect when they differ. An earlier slug stops working here once another post or card of the same language is published under it.

## Writing drafts

A key can be allowed to write. Under **Integrations → API keys**, choose a user in **Writes drafts as** when you create the key. A key without a user only reads, and so does every key that existed before this feature. The choice cannot be changed later: revoke the key and create another.

A key that writes:

- creates posts and saves working drafts **as that user**, with the rights of an author, whatever the role of the user is. It reaches the posts of that user and nothing of anyone else, and it uses only images that the user uploaded.
- **publishes nothing.** It cannot publish, schedule, submit for review, unpublish or delete, and it cannot change the category, cover or series of an existing post. A person does that in the panel. Saving the draft of a published post leaves what readers see as it is, as it does in the editor.
- reaches posts only: no cards, pages or files.
- keeps its language and category limits: it reads and writes only translations in its languages and only posts in its categories. A key that is limited to categories must name one of them when it creates a post.
- stops working when the user is deactivated.

| Endpoint                             | Purpose                                                                                                                        |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/v1/drafts`                 | The posts of the user, the one changed last first, with the status and title of each translation. Takes `page` and `per_page`. |
| `POST /api/v1/drafts`                | Create a post with a first translation. Answers `201` with the draft and its address in `Location`.                            |
| `GET /api/v1/drafts/{id}`            | The working draft of every translation. `content=html` (default) or `content=json`.                                            |
| `PUT /api/v1/drafts/{id}/{language}` | Save the working draft of a language, or add the language to the post.                                                         |

AI assistants reach the same functions through the [MCP server](mcp.md).

Send the body as JSON with `Content-Type: application/json`:

```bash
curl -X POST -H "Authorization: Bearer svt_your_key" -H "Content-Type: application/json" \
  -d '{"language":"en","title":"Sailing at dawn","content_format":"markdown","content":"## Leaving\n\nWe left the **harbour** early.","tags":["Boats"]}' \
  "https://cms.example.com/api/v1/drafts"
```

| Field                                       | Meaning                                                                            |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| `language`                                  | Only when creating: the language code of the first translation.                    |
| `category`                                  | Only when creating: the ID of a category.                                          |
| `title`                                     | Required when creating and when adding a language.                                 |
| `slug`                                      | Left out or empty: made from the title.                                            |
| `excerpt`, `meta_title`, `meta_description` | Text fields. `null` clears a meta field.                                           |
| `tags`                                      | A list of tag names. It replaces the tags of the translation.                      |
| `content_format`                            | `html` (default), `markdown` or `json`.                                            |
| `content`                                   | A string of HTML or Markdown, or with `json` the document as the editor stores it. |
| `version`                                   | Only when saving a translation that exists: the `version` you last read.           |

The answer is the post with the working draft of each translation: the fields above, `status`, `published` (whether readers see a published version), `has_pending_changes`, `reading_time_minutes`, `version`, `updated_at` and `edit_url`, the address of the draft in the panel.

- When saving, a field you leave out keeps its value.
- The content goes through the same allowlist as the editor. What the editor has no block for is left out, scripts included.
- Images must already be in **Files** of the user and are written as `<img src="/media/{id}/1600.webp" alt="…">`. An image from another address is left out, and the API takes no uploads.
- `GET /api/v1/drafts/{id}` returns the HTML as the editor writes it. You can change it and send it back without losing formulas, videos or tables.
- `version` protects the work of others. When the draft changed since you read it, in the panel or through another request, the save is refused with `409` and nothing is written. Read the draft again and repeat the change.
- Each save is a revision in the history of the translation, like **Save** in the editor. The history keeps as many revisions as the settings say, so many saves push older revisions out.
- A draft that is refused leaves nothing behind: no empty post and no revision.
- Responses are marked `Cache-Control: no-store`.
- A key may write 30 times a minute, within its limit of requests.
- Browsers cannot write: the allowlist under **Integrations → CORS** opens the API to scripts on other sites for reading only. Keep a key that writes on a server.
- Creating a post or adding a language through a key is recorded in the audit log with the ID of the key.

## Errors

Errors always have the same shape:

```json
{ "error": { "code": "not_found", "message": "The requested resource does not exist." } }
```

| Status | Code                                                    | Meaning                                                                                   |
| ------ | ------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 400    | `invalid_query`                                         | An unknown parameter or an invalid value.                                                 |
| 400    | `invalid_body`                                          | The body is not JSON, has an unknown field or an invalid value.                           |
| 400    | `version_required`                                      | A save of an existing translation came without `version`.                                 |
| 400    | `key_in_query`                                          | An API key was sent in the query string.                                                  |
| 401    | `unauthorized`                                          | The key is missing, invalid, expired or revoked.                                          |
| 403    | `read_only_key`                                         | The key was not given a user to write as.                                                 |
| 403    | `write_user_inactive`                                   | The user the key writes as was deactivated.                                               |
| 404    | `not_found`                                             | Nothing matches, or the content is outside the key's scope.                               |
| 405    | `method_not_allowed`                                    | The path does not accept the method.                                                      |
| 409    | `conflict`                                              | The draft changed since the `version` that was sent.                                      |
| 413    | `body_too_large`                                        | The body is larger than 1.5 million characters.                                           |
| 415    | `unsupported_media_type`                                | The body was not sent as `application/json`.                                              |
| 422    | `unknown_language`, `unknown_category`                  | The language or category does not exist or is outside the key's scope.                    |
| 422    | `title_required`, `invalid_slug`, `slug_taken`          | The draft has no title, or the slug cannot be used.                                       |
| 422    | `invalid_content`, `content_too_large`, `invalid_media` | The content is not a valid document, is too large or uses an image the user does not own. |
| 422    | `too_many_tags`, `tag_too_long`                         | More than 20 tags, or a tag longer than 50 characters.                                    |
| 429    | `rate_limited`                                          | The key used up its requests for the current minute.                                      |
| 500    | `internal_error`                                        | An unexpected error; it is logged on the server.                                          |

## Caching

Responses carry `ETag` and `Last-Modified` and are marked `Cache-Control: private, no-cache`. Send the stored values back with `If-None-Match` or `If-Modified-Since`, and the API answers `304 Not Modified` without a body when nothing changed:

```bash
curl -i -H "Authorization: Bearer svt_your_key" -H 'If-None-Match: "Qm9vay1zdG9yZS1leGFtcGxlLWV0YWc"' "https://cms.example.com/api/v1/posts?lang=en"
```

Combine caching with [webhooks](webhooks.md) to fetch content only when it changes.

## Rate limits

Each key may make a number of requests per minute: its own limit, or the default from the settings. Every response reports the state of the current window:

| Header                | Meaning                                         |
| --------------------- | ----------------------------------------------- |
| `RateLimit-Limit`     | Requests allowed per minute for this key.       |
| `RateLimit-Remaining` | Requests left in the current window.            |
| `RateLimit-Reset`     | Seconds until the window ends.                  |
| `Retry-After`         | Only on `429`: seconds to wait before retrying. |

## Calling the API from browsers

Browsers may call the API only from origins on the allowlist under **Integrations → CORS**. Enter origins as `scheme://host[:port]`, for example `https://www.example.com`; they are matched exactly, wildcards are not accepted and credentials are never allowed.

Keep in mind that a key used in a browser is visible to every visitor. Only do this with a key that is limited to content you would publish anyway, or call the API from your server instead.

## Example: fetching every post

```js
const base = 'https://cms.example.com/api/v1';
const headers = { Authorization: `Bearer ${process.env.SERVITOR_API_KEY}` };

async function fetchAllPosts(language) {
  const posts = [];

  for (let page = 1; ; page += 1) {
    const response = await fetch(`${base}/posts?lang=${language}&per_page=100&page=${page}`, {
      headers
    });

    if (!response.ok) {
      throw new Error(`The API answered ${response.status}`);
    }

    const body = await response.json();

    posts.push(...body.data);

    if (page >= body.meta.total_pages) {
      return posts;
    }
  }
}
```
