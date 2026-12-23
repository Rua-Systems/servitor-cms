# Pages

A page is a piece of content that stands on its own, such as **About**, **Contact** or an imprint. It is written in the same editor as a post, has translations, revisions, a cover image and SEO fields, and goes through the same publishing steps. Unlike a post it has no category and no tags, it stays out of the lists and feeds of posts, and it can take a place in the menu of the public site.

## Who can work with pages

Admins and the founder create pages. Authors do not see **Pages** in the sidebar and cannot create one.

Like a post, a page belongs to the person who created it. Only the owner can edit, publish or delete it. Other staff can read it and, according to the [moderation rules](publishing.md), hide it.

## Creating a page

1. Open **Content → Pages**.
2. Select **New page**. When more than one content language is enabled, choose the language of the first translation first.
3. Write the title and the content. Add translations as you do for a post.
4. Select **Publish**.

A page can be published as soon as it has a title and content. The excerpt and the meta description are optional; when the meta description is empty, the excerpt is used for search engines.

The list of pages can be searched by title and filtered by the status of a translation.

## The menu

The **Settings** tab of a page has **Place in the menu**:

- Leave it empty to keep the page out of the menu.
- Enter a number from 0 to 999 to add the page to the menu. Lower numbers come first; pages with the same number are sorted by title.

The public site shows up to 12 menu pages in its header. A page appears in the menu of a language only while its translation in that language is published.

## Pages on the public site

A page is read at `/blog/<language>/<slug>`, the same form of address as a post. The slugs of pages and posts of one language share one space, so a page and a post never have the same address. When the slug of a published page changes, the old address redirects to the new one, as it does for a [post that moved](public-site.md#posts-that-moved).

The page shows the title, the excerpt, the cover image and the content. It does not show an author, a date or a reading time. Search engines and social networks get the type `website` and structured data of the type `WebPage`.

Pages are listed in the sitemap of their language. They never appear in the list of posts, on category or tag pages, or in the RSS feed.

## Pages in the API

| Endpoint                                  | Returns                                             |
| ----------------------------------------- | --------------------------------------------------- |
| `GET /api/v1/pages`                       | Pages with their published translations, paginated. |
| `GET /api/v1/pages/{id}`                  | One page with all its published translations.       |
| `GET /api/v1/pages/by-slug/{lang}/{slug}` | The same, looked up by the slug of one translation. |

The list accepts `lang`, `fallback`, `page`, `per_page` and `content_format` as the [list of posts](api.md#listing-posts) does, and `menu=true` to return only the pages that have a place in the menu. Pages with a place in the menu come first, in the order of the menu; the others follow by title.

A page has `id`, `cover`, `menu_order`, `published_at`, `updated_at` and `translations`. A translation of a page has the fields of a translation of a post without `tags`.

The post endpoints never return a page, and the page endpoints never return a post. An API key that is limited to categories does not see pages, because a page has no category.

## Webhooks

Pages send their own events: `page.published`, `page.updated`, `page.unpublished`, `page.hidden`, `page.unhidden` and `page.deleted`. Their body has `page_id` instead of `post_id`. See [Webhooks](webhooks.md).
