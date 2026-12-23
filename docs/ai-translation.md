# AI translation

Servitor can draft the translation of a post or a page with Claude, the model of Anthropic. It is off until the founder turns it on and enters an Anthropic API key. Nothing is published by it: the result is a draft in the new language, which a person reads, corrects and publishes like any other draft.

## Turning it on

1. Create an API key in the [Claude Console](https://platform.claude.com/). Usage is billed by Anthropic to the organization of that key.
2. In the panel, open **Administration → Settings**, then **Set up AI translation**.
3. Tick **Offer AI translation in the editor**, enter the key, and confirm with your password.

Only the founder sees and changes these settings.

| Setting                            | Meaning                                                                                                                                         |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Offer AI translation in the editor | Shows **Translate with AI** to everyone who may edit a post.                                                                                    |
| Anthropic API key                  | Stored encrypted, never shown again and never written to the audit log or the logs. Leave the field empty to keep the stored key.               |
| Remove the stored key              | Deletes the key. The feature has to be turned off in the same step.                                                                             |
| Model                              | The model ID as Anthropic names it. The default is `claude-opus-5-6`. A cheaper and faster choice is `claude-sonnet-5-6` or `claude-haiku-5-5`. |

Anthropic requires some models, `claude-opus-5-6` among them, to run with its standard 30-day data retention. An organization with zero data retention gets an error from Anthropic for such a model; choose a model that your agreement covers.

## Translating a draft

1. Open the post or page in the language you want to translate from, and save it.
2. Next to the list of translations, choose the new language and press **Translate with AI**.
3. Wait. A long text can take a few minutes, up to five. The editor then opens the new translation.

The translation is made from the saved working draft of the language that is open. It covers the title, the excerpt, the meta title, the meta description and the content, including the alternative texts of images. Formatting, links, images, code and formulas are kept. The slug is made from the translated title. Tags are not translated; add them in the new language.

The button is there only for a language that the post does not have yet, so a translation never overwrites a text that someone wrote. Cards are not translated yet.

Read the draft before you publish it. A model can mistranslate names, terms and tone, and it does not know your house style.

## Limits

- The content of one draft may be up to 40,000 characters of HTML, which is roughly 6,000 words. A longer text is refused before anything is sent.
- One person can start 20 translations an hour.
- A request is stopped after five minutes, counted from the click to the last word of the answer, and is not retried. How long a translation takes depends on the length of the text and on the model; if long texts run into the limit, choose a faster model. If a reverse proxy in front of Servitor ends requests sooner, raise its read timeout to at least 310 seconds.
- When Anthropic refuses the key, limits the requests or cannot answer, the editor says so and no translation is added. The founder also sees the message of Anthropic; other users are told to ask the founder.

## What leaves the server

When someone presses **Translate with AI**, Servitor sends one request to `https://api.anthropic.com` with the stored key. It contains the names of the two languages and the title, excerpt, meta title, meta description and content of that one draft. It contains nothing about the author, no other post, no images and no files. Nothing is sent at any other time, and nothing is sent while the feature is off.

Because the text of an unpublished draft leaves your server, decide whether that fits the content you write and the agreements you have. [Anthropic's commercial terms and privacy policy](https://www.anthropic.com/legal) describe what Anthropic does with it.

The answer of the model is treated like text pasted by a user: it passes the same checks as any saved draft, so scripts, frames and images from other sites are removed.

The audit log records `ai.settings_updated` when the founder changes these settings, with whether a key was set or cleared, and `ai.translation_created` with the post, the two languages and the model for every translation. It never records the key or the text.
