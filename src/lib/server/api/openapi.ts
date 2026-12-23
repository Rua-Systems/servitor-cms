import {
	API_CARD_FIELD_SORT_PATTERN,
	API_CARD_FILTER_VALUE_MAX_LENGTH,
	API_CONTENT_FORMATS,
	API_DEFAULT_PER_PAGE,
	API_DRAFT_CONTENT_FORMATS,
	API_FALLBACK_MODES,
	API_MAX_CARD_FIELD_FILTERS,
	API_MAX_LANGUAGE_FILTERS,
	API_MAX_RELATED_POSTS,
	API_RELATED_POSTS,
	API_MAX_PAGE,
	API_MAX_PER_PAGE,
	API_PREFIX,
	API_SEARCH_MAX_LENGTH,
	API_POST_SORT_FIELDS,
	API_SORT_FIELDS,
	API_VIEW_SORT_DAYS,
	API_SORT_ORDERS,
	API_WRITE_CONTENT_FORMATS
} from '../../constants/api';
import {
	MAX_TAGS_PER_TRANSLATION,
	META_DESCRIPTION_MAX_LENGTH,
	META_TITLE_MAX_LENGTH,
	POST_EXCERPT_MAX_LENGTH,
	POST_TITLE_MAX_LENGTH,
	TAG_NAME_MAX_LENGTH,
	TRANSLATION_STATUSES
} from '../../constants/content';
import { CARD_FIELD_KINDS } from '../../constants/cards';
import { MEDIA_VARIANTS } from '../../constants/media';
import { MAX_SLUG_LENGTH } from '../content/slugs';

const JSON_TYPE = 'application/json';

function ref(kind: 'schemas' | 'parameters' | 'responses' | 'headers', name: string) {
	return { $ref: `#/components/${kind}/${name}` };
}

function jsonContent(schema: Record<string, unknown>) {
	return { [JSON_TYPE]: { schema } };
}

function listOf(item: string) {
	return {
		type: 'object',
		required: ['data', 'meta'],
		properties: {
			data: { type: 'array', items: ref('schemas', item) },
			meta: ref('schemas', 'ListMeta')
		}
	};
}

function itemOf(item: string) {
	return { type: 'object', required: ['data'], properties: { data: ref('schemas', item) } };
}

const successHeaders = {
	ETag: ref('headers', 'ETag'),
	'Last-Modified': ref('headers', 'LastModified'),
	'RateLimit-Limit': ref('headers', 'RateLimitLimit'),
	'RateLimit-Remaining': ref('headers', 'RateLimitRemaining'),
	'RateLimit-Reset': ref('headers', 'RateLimitReset')
};

const errorResponses = {
	'304': ref('responses', 'NotModified'),
	'400': ref('responses', 'BadRequest'),
	'401': ref('responses', 'Unauthorized'),
	'429': ref('responses', 'TooManyRequests')
};

function operation(
	operationId: string,
	summary: string,
	parameters: Record<string, unknown>[],
	schema: Record<string, unknown>,
	notFound: boolean
) {
	const responses: Record<string, unknown> = {
		'200': { description: summary, headers: successHeaders, content: jsonContent(schema) },
		...errorResponses
	};

	if (notFound) {
		responses['404'] = ref('responses', 'NotFound');
	}

	return { get: { operationId, summary, tags: ['Content'], parameters, responses } };
}

function queryParameter(name: string, description: string, schema: Record<string, unknown>) {
	return { name, in: 'query', required: false, description, schema };
}

function pathParameter(name: string, description: string, schema: Record<string, unknown>) {
	return { name, in: 'path', required: true, description, schema };
}

const nullableString = { type: ['string', 'null'] };

const dateTime = { type: 'string', format: 'date-time' };

const nullableMedia = { oneOf: [ref('schemas', 'Media'), { type: 'null' }] };

const draftWriteProperties = {
	title: { type: 'string', maxLength: POST_TITLE_MAX_LENGTH },
	slug: {
		type: 'string',
		maxLength: MAX_SLUG_LENGTH,
		description: 'Left out or empty: made from the title.'
	},
	excerpt: { type: 'string', maxLength: POST_EXCERPT_MAX_LENGTH },
	meta_title: { type: ['string', 'null'], maxLength: META_TITLE_MAX_LENGTH },
	meta_description: { type: ['string', 'null'], maxLength: META_DESCRIPTION_MAX_LENGTH },
	tags: {
		type: 'array',
		maxItems: MAX_TAGS_PER_TRANSLATION,
		items: { type: 'string', maxLength: TAG_NAME_MAX_LENGTH }
	},
	content_format: { type: 'string', enum: [...API_WRITE_CONTENT_FORMATS], default: 'html' },
	content: {
		description:
			'A string of HTML or Markdown, or with the format json the document as an object. What the editor does not know is left out; images must already be in the media library of the user the key writes as.',
		oneOf: [{ type: 'string' }, { type: 'object' }]
	}
};

const translationProperties = {
	id: { type: 'string', format: 'uuid' },
	language: { type: 'string' },
	slug: { type: 'string' },
	previous_slugs: {
		type: 'array',
		items: { type: 'string' },
		description:
			'Slugs this translation was published under before, oldest first. Redirect them to the current slug.'
	},
	title: { type: 'string' },
	excerpt: { type: 'string' },
	meta_title: nullableString,
	meta_description: nullableString,
	og_image: nullableMedia,
	tags: { type: 'array', items: ref('schemas', 'Tag') },
	published_at: { type: ['string', 'null'], format: 'date-time' },
	updated_at: dateTime,
	content_html: {
		type: 'string',
		description: 'Sanitized HTML. Present unless content_format is json.'
	},
	content_json: {
		type: 'object',
		description: 'Editor document. Present when content_format is json or both.'
	}
};

const pageTranslationProperties = Object.fromEntries(
	Object.entries(translationProperties).filter(([name]) => name !== 'tags')
);

const translationRequired = [
	'id',
	'language',
	'slug',
	'previous_slugs',
	'title',
	'excerpt',
	'meta_title',
	'meta_description',
	'og_image',
	'tags',
	'published_at',
	'updated_at'
];

const schemas = {
	Error: {
		type: 'object',
		required: ['error'],
		properties: {
			error: {
				type: 'object',
				required: ['code', 'message'],
				properties: { code: { type: 'string' }, message: { type: 'string' } }
			}
		}
	},
	ListMeta: {
		type: 'object',
		required: ['page', 'per_page', 'total', 'total_pages'],
		properties: {
			page: { type: 'integer', minimum: 1 },
			per_page: { type: 'integer', minimum: 1, maximum: API_MAX_PER_PAGE },
			total: { type: 'integer', minimum: 0 },
			total_pages: { type: 'integer', minimum: 0 }
		}
	},
	MediaVariant: {
		type: 'object',
		required: ['url', 'width', 'height'],
		properties: {
			url: { type: 'string', format: 'uri' },
			width: { type: 'integer' },
			height: { type: 'integer' }
		}
	},
	Media: {
		type: 'object',
		required: ['id', 'width', 'height', 'alt', 'variants'],
		properties: {
			id: { type: 'string', format: 'uuid' },
			width: { type: 'integer' },
			height: { type: 'integer' },
			alt: {
				type: 'object',
				description: 'Alternative text keyed by language code.',
				additionalProperties: { type: 'string' }
			},
			variants: {
				type: 'object',
				required: [...MEDIA_VARIANTS],
				properties: Object.fromEntries(
					MEDIA_VARIANTS.map((variant) => [variant, ref('schemas', 'MediaVariant')])
				)
			}
		}
	},
	Tag: {
		type: 'object',
		required: ['id', 'name', 'slug'],
		properties: {
			id: { type: 'string', format: 'uuid' },
			name: { type: 'string' },
			slug: { type: 'string' }
		}
	},
	TagSummary: {
		allOf: [
			ref('schemas', 'Tag'),
			{
				type: 'object',
				required: ['language', 'post_count'],
				properties: {
					language: { type: 'string' },
					post_count: { type: 'integer', minimum: 1 }
				}
			}
		]
	},
	CategoryTranslation: {
		type: 'object',
		required: ['language', 'name', 'slug'],
		properties: {
			language: { type: 'string' },
			name: { type: 'string' },
			slug: { type: 'string' }
		}
	},
	Category: {
		type: 'object',
		required: ['id', 'translations'],
		properties: {
			id: { type: 'string', format: 'uuid' },
			translations: { type: 'array', items: ref('schemas', 'CategoryTranslation') }
		}
	},
	DraftTranslation: {
		type: 'object',
		required: [
			'language',
			'status',
			'published',
			'has_pending_changes',
			'title',
			'slug',
			'excerpt',
			'meta_title',
			'meta_description',
			'tags',
			'content_format',
			'content',
			'reading_time_minutes',
			'version',
			'updated_at',
			'edit_url'
		],
		properties: {
			language: { type: 'string' },
			status: { type: 'string', enum: [...TRANSLATION_STATUSES] },
			published: {
				type: 'boolean',
				description:
					'Whether readers see a published version. The fields here are the working draft, which readers do not see.'
			},
			has_pending_changes: {
				type: 'boolean',
				description: 'Whether a version waits for review.'
			},
			title: { type: 'string' },
			slug: { type: 'string' },
			excerpt: { type: 'string' },
			meta_title: nullableString,
			meta_description: nullableString,
			tags: { type: 'array', items: { type: 'string' } },
			content_format: { type: 'string', enum: [...API_DRAFT_CONTENT_FORMATS] },
			content: {
				description:
					'The working draft: HTML as the editor writes it, or the document as JSON. Either can be sent back unchanged.',
				oneOf: [{ type: 'string' }, { type: 'object' }]
			},
			reading_time_minutes: { type: 'integer' },
			version: {
				type: 'integer',
				description: 'Send this back when saving, so that a change made since is not lost.'
			},
			updated_at: dateTime,
			edit_url: {
				type: 'string',
				format: 'uri',
				description: 'Where a signed-in user opens this draft in the panel.'
			}
		}
	},
	Draft: {
		type: 'object',
		required: ['id', 'category', 'created_at', 'updated_at', 'translations'],
		properties: {
			id: { type: 'string', format: 'uuid' },
			category: { type: ['string', 'null'], format: 'uuid' },
			created_at: dateTime,
			updated_at: dateTime,
			translations: { type: 'array', items: ref('schemas', 'DraftTranslation') }
		}
	},
	DraftSummary: {
		type: 'object',
		required: ['id', 'category', 'updated_at', 'translations'],
		properties: {
			id: { type: 'string', format: 'uuid' },
			category: { type: ['string', 'null'], format: 'uuid' },
			updated_at: dateTime,
			translations: {
				type: 'array',
				items: {
					type: 'object',
					required: ['language', 'status', 'has_pending_changes', 'title'],
					properties: {
						language: { type: 'string' },
						status: { type: 'string', enum: [...TRANSLATION_STATUSES] },
						has_pending_changes: { type: 'boolean' },
						title: { type: 'string' }
					}
				}
			}
		}
	},
	DraftCreate: {
		type: 'object',
		required: ['language', 'title'],
		additionalProperties: false,
		properties: {
			language: { type: 'string', description: 'Language code of the first translation.' },
			category: {
				type: ['string', 'null'],
				format: 'uuid',
				description: 'Required for a key that is limited to some categories.'
			},
			...draftWriteProperties
		}
	},
	DraftSave: {
		type: 'object',
		additionalProperties: false,
		properties: {
			version: {
				type: 'integer',
				description:
					'The version last read. Required when the translation exists; left out when the request adds the language.'
			},
			...draftWriteProperties
		}
	},
	Series: {
		type: 'object',
		required: ['id', 'translations'],
		properties: {
			id: { type: 'string', format: 'uuid' },
			translations: { type: 'array', items: ref('schemas', 'CategoryTranslation') }
		}
	},
	SeriesMembership: {
		type: 'object',
		required: ['id', 'position'],
		properties: {
			id: { type: 'string', format: 'uuid' },
			position: {
				type: ['integer', 'null'],
				minimum: 1,
				description:
					'Part number of the post in the series; null when it has none. Parts without a number come last, oldest first.'
			}
		}
	},
	Author: {
		type: 'object',
		required: ['id', 'name', 'bio', 'avatar'],
		properties: {
			id: { type: 'string', format: 'uuid' },
			name: { type: 'string' },
			bio: { type: 'string' },
			avatar: { oneOf: [ref('schemas', 'Media'), { type: 'null' }] }
		}
	},
	Language: {
		type: 'object',
		required: ['code', 'name', 'native_name', 'is_default'],
		properties: {
			code: { type: 'string' },
			name: { type: 'string' },
			native_name: { type: 'string' },
			is_default: { type: 'boolean' }
		}
	},
	Translation: {
		type: 'object',
		required: [...translationRequired, 'url', 'reading_time_minutes'],
		properties: {
			...translationProperties,
			url: {
				type: ['string', 'null'],
				format: 'uri',
				description: 'Address on the public reading site, or null in headless mode.'
			},
			reading_time_minutes: { type: 'integer', minimum: 0 }
		}
	},
	Post: {
		type: 'object',
		required: [
			'id',
			'author',
			'category',
			'series',
			'cover',
			'published_at',
			'updated_at',
			'translations'
		],
		properties: {
			id: { type: 'string', format: 'uuid' },
			author: ref('schemas', 'Author'),
			category: { oneOf: [ref('schemas', 'Category'), { type: 'null' }] },
			series: { oneOf: [ref('schemas', 'SeriesMembership'), { type: 'null' }] },
			cover: { oneOf: [ref('schemas', 'Media'), { type: 'null' }] },
			published_at: { type: ['string', 'null'], format: 'date-time' },
			updated_at: dateTime,
			translations: { type: 'array', items: ref('schemas', 'Translation') }
		}
	},
	PageTranslation: {
		type: 'object',
		required: [
			...translationRequired.filter((name) => name !== 'tags'),
			'url',
			'reading_time_minutes'
		],
		properties: {
			...pageTranslationProperties,
			url: {
				type: ['string', 'null'],
				format: 'uri',
				description: 'Address on the public reading site, or null in headless mode.'
			},
			reading_time_minutes: { type: 'integer', minimum: 0 }
		}
	},
	Page: {
		type: 'object',
		required: ['id', 'cover', 'menu_order', 'published_at', 'updated_at', 'translations'],
		properties: {
			id: { type: 'string', format: 'uuid' },
			cover: { oneOf: [ref('schemas', 'Media'), { type: 'null' }] },
			menu_order: {
				type: ['integer', 'null'],
				minimum: 0,
				description:
					'Place of the page in the menu of the site, lowest first; null when it is not in the menu.'
			},
			published_at: { type: ['string', 'null'], format: 'date-time' },
			updated_at: dateTime,
			translations: { type: 'array', items: ref('schemas', 'PageTranslation') }
		}
	},
	CardField: {
		type: 'object',
		required: ['key', 'label', 'kind', 'required', 'translatable', 'options', 'currency'],
		properties: {
			key: { type: 'string' },
			label: { type: 'string' },
			kind: { type: 'string', enum: [...CARD_FIELD_KINDS] },
			required: { type: 'boolean' },
			translatable: {
				type: 'boolean',
				description: 'Whether each translation has its own value.'
			},
			options: {
				type: 'array',
				items: { type: 'string' },
				description: 'The allowed values of a select field.'
			},
			currency: {
				type: ['string', 'null'],
				description: 'The currency of a price field, such as USD.'
			}
		}
	},
	CardTypeSummary: {
		type: 'object',
		required: ['id', 'key', 'name'],
		properties: {
			id: { type: 'string', format: 'uuid' },
			key: { type: 'string' },
			name: { type: 'string' }
		}
	},
	CardType: {
		allOf: [
			ref('schemas', 'CardTypeSummary'),
			{
				type: 'object',
				required: ['fields', 'updated_at'],
				properties: {
					fields: { type: 'array', items: ref('schemas', 'CardField') },
					updated_at: dateTime
				}
			}
		]
	},
	CardTranslation: {
		type: 'object',
		required: [...translationRequired, 'values'],
		properties: {
			...translationProperties,
			values: {
				type: 'object',
				description:
					'The fields with a value per language, keyed by field key; null when empty.',
				additionalProperties: nullableString
			}
		}
	},
	Card: {
		type: 'object',
		required: [
			'id',
			'type',
			'category',
			'cover',
			'gallery',
			'values',
			'published_at',
			'updated_at',
			'translations'
		],
		properties: {
			id: { type: 'string', format: 'uuid' },
			type: ref('schemas', 'CardTypeSummary'),
			category: { oneOf: [ref('schemas', 'Category'), { type: 'null' }] },
			cover: nullableMedia,
			gallery: { type: 'array', items: ref('schemas', 'Media') },
			values: {
				type: 'object',
				description:
					'The fields shared by all translations, keyed by field key; null when empty.',
				additionalProperties: { type: ['string', 'number', 'boolean', 'null'] }
			},
			published_at: { type: ['string', 'null'], format: 'date-time' },
			updated_at: dateTime,
			translations: { type: 'array', items: ref('schemas', 'CardTranslation') }
		}
	}
};

function errorResponse(description: string, extraHeaders: Record<string, unknown> = {}) {
	return {
		description,
		headers: extraHeaders,
		content: jsonContent(ref('schemas', 'Error'))
	};
}

const components = {
	securitySchemes: {
		apiKey: {
			type: 'http',
			scheme: 'bearer',
			description:
				'An API key created in the panel, such as svt_…, sent as a bearer token. Keys in the query string are rejected.'
		}
	},
	parameters: {
		page: queryParameter('page', 'Page number, starting at 1.', {
			type: 'integer',
			minimum: 1,
			maximum: API_MAX_PAGE,
			default: 1
		}),
		per_page: queryParameter('per_page', 'Items per page.', {
			type: 'integer',
			minimum: 1,
			maximum: API_MAX_PER_PAGE,
			default: API_DEFAULT_PER_PAGE
		}),
		content_format: queryParameter(
			'content_format',
			'Which representation of the content to return.',
			{ type: 'string', enum: [...API_CONTENT_FORMATS], default: 'html' }
		)
	},
	headers: {
		ETag: { description: 'Entity tag of the response.', schema: { type: 'string' } },
		LastModified: {
			description: 'When the returned content last changed.',
			schema: { type: 'string' }
		},
		RateLimitLimit: {
			description: 'Requests allowed per minute for this key.',
			schema: { type: 'integer' }
		},
		RateLimitRemaining: {
			description: 'Requests left in the current window.',
			schema: { type: 'integer' }
		},
		RateLimitReset: {
			description: 'Seconds until the current window ends.',
			schema: { type: 'integer' }
		},
		RetryAfter: {
			description: 'Seconds to wait before retrying.',
			schema: { type: 'integer' }
		}
	},
	responses: {
		NotModified: { description: 'The content matches If-None-Match or If-Modified-Since.' },
		BadRequest: errorResponse(
			'Unknown query parameters or fields, invalid values or a key in the query.'
		),
		Unauthorized: errorResponse('The API key is missing, invalid, expired or revoked.', {
			'WWW-Authenticate': { schema: { type: 'string' } }
		}),
		NotFound: errorResponse('The resource does not exist or is outside the key scope.'),
		TooManyRequests: errorResponse('The rate limit of the key was reached.', {
			'Retry-After': ref('headers', 'RetryAfter')
		}),
		Forbidden: errorResponse(
			'The key can only read, the user it writes as is no longer active, or the origin may not use the MCP endpoint.'
		),
		Conflict: errorResponse('The draft changed since the version that was sent.'),
		PayloadTooLarge: errorResponse('The request body is too large.'),
		UnsupportedMediaType: errorResponse('The body was not sent as application/json.'),
		Unprocessable: errorResponse(
			'The draft was refused: an unknown language or category, a slug that is taken, content that is not a valid document, an image the key may not use, or too many tags.'
		)
	},
	schemas
};

const pageParameters = [ref('parameters', 'page'), ref('parameters', 'per_page')];

const draftHeaders = {
	'RateLimit-Limit': ref('headers', 'RateLimitLimit'),
	'RateLimit-Remaining': ref('headers', 'RateLimitRemaining'),
	'RateLimit-Reset': ref('headers', 'RateLimitReset')
};

const draftReadErrors = {
	'400': ref('responses', 'BadRequest'),
	'401': ref('responses', 'Unauthorized'),
	'403': ref('responses', 'Forbidden'),
	'429': ref('responses', 'TooManyRequests')
};

const draftWriteErrors = {
	...draftReadErrors,
	'413': ref('responses', 'PayloadTooLarge'),
	'415': ref('responses', 'UnsupportedMediaType'),
	'422': ref('responses', 'Unprocessable')
};

const paths = {
	'/posts': operation(
		'listPosts',
		'List published posts with their translations',
		[
			queryParameter(
				'lang',
				'Only translations in these languages. Repeat the parameter or separate codes with commas.',
				{
					type: 'array',
					items: { type: 'string' },
					maxItems: API_MAX_LANGUAGE_FILTERS
				}
			),
			queryParameter('category', 'Category ID.', { type: 'string', format: 'uuid' }),
			queryParameter('series', 'Series ID.', { type: 'string', format: 'uuid' }),
			queryParameter('tag', 'Tag ID.', { type: 'string', format: 'uuid' }),
			queryParameter('author', 'Author ID.', { type: 'string', format: 'uuid' }),
			queryParameter('q', 'Full-text search over title, excerpt and content.', {
				type: 'string',
				maxLength: API_SEARCH_MAX_LENGTH
			}),
			queryParameter('published_from', 'Earliest publication date or date-time.', {
				type: 'string'
			}),
			queryParameter('published_to', 'Latest publication date or date-time.', {
				type: 'string'
			}),
			queryParameter(
				'sort',
				`Sort field. "views" orders by the views of the last ${String(API_VIEW_SORT_DAYS)} days in the returned languages.`,
				{
					type: 'string',
					enum: [...API_POST_SORT_FIELDS],
					default: 'published_at'
				}
			),
			queryParameter('order', 'Sort direction.', {
				type: 'string',
				enum: [...API_SORT_ORDERS],
				default: 'desc'
			}),
			...pageParameters,
			queryParameter(
				'fallback',
				'With default, posts without a translation in the requested languages return their default-language translation.',
				{ type: 'string', enum: [...API_FALLBACK_MODES], default: 'none' }
			),
			ref('parameters', 'content_format')
		],
		listOf('Post'),
		false
	),
	'/posts/{id}': operation(
		'getPost',
		'Get a post with all its published translations',
		[
			pathParameter('id', 'Post ID.', { type: 'string', format: 'uuid' }),
			ref('parameters', 'content_format')
		],
		itemOf('Post'),
		true
	),
	'/posts/by-slug/{lang}/{slug}': operation(
		'getPostBySlug',
		'Get a post by the slug of one of its translations',
		[
			pathParameter('lang', 'Language code of the translation.', { type: 'string' }),
			pathParameter('slug', 'Slug of the translation.', { type: 'string' }),
			ref('parameters', 'content_format')
		],
		itemOf('Post'),
		true
	),
	'/posts/{id}/related': operation(
		'listRelatedPosts',
		'List posts related to a post in one language, most related first',
		[
			pathParameter('id', 'Post ID.', { type: 'string', format: 'uuid' }),
			queryParameter(
				'lang',
				'Language code. Related posts share tags or the category in this language.',
				{
					type: 'string'
				}
			),
			queryParameter('limit', 'Number of posts to return.', {
				type: 'integer',
				minimum: 1,
				maximum: API_MAX_RELATED_POSTS,
				default: API_RELATED_POSTS
			}),
			ref('parameters', 'content_format')
		],
		listOf('Post'),
		true
	),
	'/cards': operation(
		'listCards',
		'List published cards with their translations',
		[
			queryParameter(
				'lang',
				'Only translations in these languages. Repeat the parameter or separate codes with commas.',
				{
					type: 'array',
					items: { type: 'string' },
					maxItems: API_MAX_LANGUAGE_FILTERS
				}
			),
			queryParameter(
				'type',
				'Key of a card type. Needed for field filters and field sorting.',
				{
					type: 'string'
				}
			),
			queryParameter('category', 'Category ID.', { type: 'string', format: 'uuid' }),
			queryParameter('tag', 'Tag ID.', { type: 'string', format: 'uuid' }),
			queryParameter('q', 'Full-text search over title, excerpt and content.', {
				type: 'string',
				maxLength: API_SEARCH_MAX_LENGTH
			}),
			queryParameter('published_from', 'Earliest publication date or date-time.', {
				type: 'string'
			}),
			queryParameter('published_to', 'Latest publication date or date-time.', {
				type: 'string'
			}),
			{
				...queryParameter(
					'field',
					`Filters on shared fields of the card type: field[key]=value, with several values separated by commas, and field[key][min] and field[key][max] for numbers, prices and dates. At most ${API_MAX_CARD_FIELD_FILTERS} fields.`,
					{
						type: 'object',
						additionalProperties: {
							oneOf: [
								{ type: 'string', maxLength: API_CARD_FILTER_VALUE_MAX_LENGTH },
								{
									type: 'object',
									properties: {
										min: { type: 'string' },
										max: { type: 'string' }
									}
								}
							]
						}
					}
				),
				style: 'deepObject',
				explode: true
			},
			queryParameter(
				'sort',
				'Sort field: published_at, updated_at or field.<key> for a shared field of the card type. Cards without a value come last.',
				{
					type: 'string',
					anyOf: [
						{ enum: [...API_SORT_FIELDS] },
						{ pattern: API_CARD_FIELD_SORT_PATTERN.source }
					],
					default: 'published_at'
				}
			),
			queryParameter('order', 'Sort direction.', {
				type: 'string',
				enum: [...API_SORT_ORDERS],
				default: 'desc'
			}),
			...pageParameters,
			queryParameter(
				'fallback',
				'With default, cards without a translation in the requested languages return their default-language translation.',
				{ type: 'string', enum: [...API_FALLBACK_MODES], default: 'none' }
			),
			ref('parameters', 'content_format')
		],
		listOf('Card'),
		false
	),
	'/cards/{id}': operation(
		'getCard',
		'Get a card with all its published translations',
		[
			pathParameter('id', 'Card ID.', { type: 'string', format: 'uuid' }),
			ref('parameters', 'content_format')
		],
		itemOf('Card'),
		true
	),
	'/cards/by-slug/{lang}/{slug}': operation(
		'getCardBySlug',
		'Get a card by the slug of one of its translations',
		[
			pathParameter('lang', 'Language code of the translation.', { type: 'string' }),
			pathParameter('slug', 'Slug of the translation.', { type: 'string' }),
			ref('parameters', 'content_format')
		],
		itemOf('Card'),
		true
	),
	'/pages': operation(
		'listPages',
		'List published pages with their translations, menu pages first',
		[
			queryParameter(
				'lang',
				'Only translations in these languages. Repeat the parameter or separate codes with commas.',
				{
					type: 'array',
					items: { type: 'string' },
					maxItems: API_MAX_LANGUAGE_FILTERS
				}
			),
			queryParameter('menu', 'With true, only pages that have a place in the menu.', {
				type: 'string',
				enum: ['true', 'false'],
				default: 'false'
			}),
			...pageParameters,
			queryParameter(
				'fallback',
				'With default, pages without a translation in the requested languages return their default-language translation.',
				{ type: 'string', enum: [...API_FALLBACK_MODES], default: 'none' }
			),
			ref('parameters', 'content_format')
		],
		listOf('Page'),
		false
	),
	'/pages/{id}': operation(
		'getPage',
		'Get a page with all its published translations',
		[
			pathParameter('id', 'Page ID.', { type: 'string', format: 'uuid' }),
			ref('parameters', 'content_format')
		],
		itemOf('Page'),
		true
	),
	'/pages/by-slug/{lang}/{slug}': operation(
		'getPageBySlug',
		'Get a page by the slug of one of its translations',
		[
			pathParameter('lang', 'Language code of the translation.', { type: 'string' }),
			pathParameter('slug', 'Slug of the translation.', { type: 'string' }),
			ref('parameters', 'content_format')
		],
		itemOf('Page'),
		true
	),
	'/card-types': operation(
		'listCardTypes',
		'List card types with their fields',
		pageParameters,
		listOf('CardType'),
		false
	),
	'/languages': operation(
		'listLanguages',
		'List enabled content languages',
		pageParameters,
		listOf('Language'),
		false
	),
	'/categories': operation(
		'listCategories',
		'List categories with their names and slugs per language',
		pageParameters,
		listOf('Category'),
		false
	),
	'/series': operation(
		'listSeries',
		'List the series that have published posts, with their names and slugs per language',
		pageParameters,
		listOf('Series'),
		false
	),
	'/tags': operation(
		'listTags',
		'List the tags of a language with their post counts',
		[
			{ ...queryParameter('lang', 'Language code.', { type: 'string' }), required: true },
			...pageParameters
		],
		listOf('TagSummary'),
		false
	),
	'/authors': operation(
		'listAuthors',
		'List the public profiles of authors with published posts',
		pageParameters,
		listOf('Author'),
		false
	),
	'/drafts': {
		get: {
			operationId: 'listDrafts',
			summary: 'List the posts of the user the key writes as, with every status',
			tags: ['Drafts'],
			parameters: pageParameters,
			responses: {
				'200': {
					description: 'The posts, the one changed last first.',
					headers: draftHeaders,
					content: jsonContent(listOf('DraftSummary'))
				},
				...draftReadErrors
			}
		},
		post: {
			operationId: 'createDraft',
			summary: 'Create a post with a first translation as a draft',
			tags: ['Drafts'],
			parameters: [],
			requestBody: { required: true, content: jsonContent(ref('schemas', 'DraftCreate')) },
			responses: {
				'201': {
					description: 'The draft that was created.',
					headers: {
						...draftHeaders,
						Location: {
							description: 'Address of the draft.',
							schema: { type: 'string' }
						}
					},
					content: jsonContent(itemOf('Draft'))
				},
				...draftWriteErrors
			}
		}
	},
	'/drafts/{id}': {
		get: {
			operationId: 'getDraft',
			summary: 'Get the working drafts of a post of the user the key writes as',
			tags: ['Drafts'],
			parameters: [
				pathParameter('id', 'Post ID.', { type: 'string', format: 'uuid' }),
				queryParameter('content', 'Which representation of the content to return.', {
					type: 'string',
					enum: [...API_DRAFT_CONTENT_FORMATS],
					default: 'html'
				})
			],
			responses: {
				'200': {
					description: 'The post with the working draft of each language of the key.',
					headers: draftHeaders,
					content: jsonContent(itemOf('Draft'))
				},
				...draftReadErrors,
				'404': ref('responses', 'NotFound')
			}
		}
	},
	'/drafts/{id}/{language}': {
		put: {
			operationId: 'saveDraft',
			summary:
				'Save the working draft of a language, or add the language. Fields left out keep their value. Nothing is published.',
			tags: ['Drafts'],
			parameters: [
				pathParameter('id', 'Post ID.', { type: 'string', format: 'uuid' }),
				pathParameter('language', 'Language code.', { type: 'string' })
			],
			requestBody: { required: true, content: jsonContent(ref('schemas', 'DraftSave')) },
			responses: {
				'200': {
					description: 'The post with its working drafts after the save.',
					headers: draftHeaders,
					content: jsonContent(itemOf('Draft'))
				},
				...draftWriteErrors,
				'404': ref('responses', 'NotFound'),
				'409': ref('responses', 'Conflict')
			}
		}
	},
	'/mcp': {
		post: {
			operationId: 'callMcp',
			summary:
				'Model Context Protocol endpoint (Streamable HTTP, JSON answers only). Send one JSON-RPC 2.0 message; the tools read published posts and, for a key that writes, read and save drafts.',
			tags: ['MCP'],
			parameters: [],
			requestBody: { required: true, content: jsonContent({ type: 'object' }) },
			responses: {
				'200': {
					description: 'A JSON-RPC result or error.',
					headers: draftHeaders,
					content: jsonContent({ type: 'object' })
				},
				'202': { description: 'A notification was accepted. No body.' },
				'400': ref('responses', 'BadRequest'),
				'401': ref('responses', 'Unauthorized'),
				'403': ref('responses', 'Forbidden'),
				'413': ref('responses', 'PayloadTooLarge'),
				'415': ref('responses', 'UnsupportedMediaType'),
				'429': ref('responses', 'TooManyRequests')
			}
		}
	},
	'/openapi.json': {
		get: {
			operationId: 'getOpenApiDocument',
			summary: 'This document',
			tags: ['Documentation'],
			security: [],
			parameters: [],
			responses: {
				'200': {
					description: 'The OpenAPI document of this API.',
					content: jsonContent({ type: 'object' })
				}
			}
		}
	}
};

export function openApiDocument(origin: string) {
	return {
		openapi: '3.1.0',
		info: {
			title: 'Servitor CMS API',
			version: '1.0.0',
			description:
				'Read access to published content and, for a key that was given a user to write as, the drafts of that user. Nothing is published through this API. Every request needs an API key in the Authorization header. Errors use the shape {"error": {"code", "message"}}.'
		},
		servers: [{ url: `${origin}${API_PREFIX}` }],
		security: [{ apiKey: [] }],
		components,
		paths
	};
}
