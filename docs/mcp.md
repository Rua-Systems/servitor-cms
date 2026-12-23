# MCP server

Servitor has a [Model Context Protocol](https://modelcontextprotocol.io) server built in. An AI assistant that speaks MCP can search and read your published posts and, when you allow it, write drafts for you. It never publishes: you review a draft in the panel and publish it yourself.

The server is the address `/api/v1/mcp` of your site. It uses the [API keys](api.md#api-keys) of the REST API and follows the same rules.

## What an assistant can do

| Tool              | What it does                                                           | Key         |
| ----------------- | ---------------------------------------------------------------------- | ----------- |
| `list_languages`  | Lists the content languages of the key.                                | any         |
| `list_categories` | Lists the categories of the key with their names per language.         | any         |
| `search_posts`    | Lists published posts, with full-text search, without their content.   | any         |
| `get_post`        | Returns a published post with the HTML of its translations.            | any         |
| `list_drafts`     | Lists the posts of the user the key writes as, with every status.      | that writes |
| `get_draft`       | Returns the working drafts of one of those posts.                      | that writes |
| `create_draft`    | Creates a post with a first translation as a draft.                    | that writes |
| `save_draft`      | Saves the working draft of a language, or adds a language to the post. | that writes |

There is no tool that publishes, schedules, submits for review, deletes or uploads. A key that only reads is not shown the last four tools, and gets `read_only_key` when it calls one.

Everything in [Writing drafts](api.md#writing-drafts) applies, because the tools call the same code as the REST API:

- A key writes as one user with the rights of an author. It reaches the posts of that user only.
- A key keeps its language and category limits.
- `save_draft` needs the `version` that `get_draft` returned. When you changed the draft in the panel in the meantime, the save is refused and the assistant has to read the draft again.
- Saving the draft of a published post does not change what readers see.
- A key may call the write tools 30 times a minute, within its limit of requests.

## Setting it up

1. In the panel, open **Integrations → API keys** and create a key. To let the assistant write drafts, choose yourself in **Writes drafts as**. Leave **Nobody** for an assistant that should only read.
2. Limit the key to the languages and categories the assistant needs, and give it an expiry date if you like.
3. Copy the key and add the server to your assistant:
   - **Address**: `https://cms.example.com/api/v1/mcp`, with the address of your site.
   - **Transport**: Streamable HTTP.
   - **Header**: `Authorization: Bearer svt_your_key`.

Any client that speaks MCP over Streamable HTTP and can send a request header works. Two examples:

**Claude Code**, from a terminal:

```bash
claude mcp add --transport http servitor https://cms.example.com/api/v1/mcp --header "Authorization: Bearer svt_your_key"
```

Or in the `.mcp.json` of a project, with the key in an environment variable so that it stays out of the file:

```json
{
  "mcpServers": {
    "servitor": {
      "type": "http",
      "url": "https://cms.example.com/api/v1/mcp",
      "headers": { "Authorization": "Bearer ${SERVITOR_KEY}" }
    }
  }
}
```

**Claude on the web and in the desktop app**: add a custom connector with the address above, without sign-in, and a request header named `authorization` with the value `Bearer svt_your_key`. These connections come from the servers of the provider and not from your computer, so the site has to be reachable from the internet.

The menus of these products change; their own documentation has the current steps.

Revoke the key under **Integrations → API keys** to cut an assistant off at once.

## What to keep in mind

- **Give a writing key only to an assistant you trust.** It can overwrite the working drafts of its user. Each save is a revision, so you can go back in the history of the post, but the history keeps a limited number of revisions.
- **An assistant reads what it is given.** A post or a draft can contain text that tries to steer the assistant. The server tells assistants to treat post text as content, and the limits above hold whatever the assistant is told: it cannot publish or reach other people's content.
- **The key is a password.** Keep it in the configuration of the assistant, not in a prompt or a shared document.
- Creating a post or adding a language is recorded in the audit log with the ID of the key.

## Technical details

- Protocol revisions `2025-11-25`, `2025-06-18` and `2025-03-26`, over Streamable HTTP. A client that asks for another revision is offered `2025-11-25`. The revision `2026-07-28`, which works without the `initialize` handshake, is not supported yet.
- The server keeps no sessions and opens no event stream: every `POST` is answered with one JSON object, a notification with `202`. `GET` and `DELETE` get `405`. A batch (an array of messages) is accepted only from a client of the revision `2025-03-26`, which is the one revision that has batches: it holds up to 20 messages, is answered with an array, and every message in it counts against the rate limit of the key.
- Tool input is checked against the schema of the tool. A refused call comes back as a tool result with `isError`, with the same error codes as the REST API, for example `conflict: …` or `read_only_key: …`. An unknown tool is a protocol error.
- There is no OAuth: the key in the `Authorization` header is the only way in. A missing or wrong key is answered with `401`.
- A browser on another site cannot use the server. A request with an `Origin` header that is neither the site itself nor on the list under **Integrations → CORS** is answered with `403`, and the preflight does not allow `POST` in any case.
- The rate limit of the key counts every request; the answer carries the `RateLimit-*` headers of the [REST API](api.md#rate-limits).
