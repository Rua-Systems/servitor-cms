import { z } from 'zod';
import {
	API_CARD_FIELD_SORT_PATTERN,
	API_CARD_FILTER_VALUE_MAX_LENGTH,
	API_CONTENT_FORMATS,
	API_DRAFT_CONTENT_FORMATS,
	API_WRITE_CONTENT_FORMATS,
	API_DEFAULT_PER_PAGE,
	API_FALLBACK_MODES,
	API_MAX_CARD_FILTER_VALUES,
	API_MAX_LANGUAGE_FILTERS,
	API_MAX_RELATED_POSTS,
	API_RELATED_POSTS,
	API_MAX_PAGE,
	API_MAX_PER_PAGE,
	API_SEARCH_MAX_LENGTH,
	API_POST_SORT_FIELDS,
	API_SORT_FIELDS,
	API_SORT_ORDERS
} from '../../constants/api';
import {
	CARD_FIELD_KEY_PATTERN,
	CARD_TYPE_KEY_MAX_LENGTH,
	CARD_TYPE_KEY_PATTERN
} from '../../constants/cards';
import {
	MAX_TAGS_PER_TRANSLATION,
	META_DESCRIPTION_MAX_LENGTH,
	META_TITLE_MAX_LENGTH,
	POST_EXCERPT_MAX_LENGTH,
	POST_TITLE_MAX_LENGTH,
	TAG_NAME_MAX_LENGTH
} from '../../constants/content';
import { MAX_SLUG_LENGTH } from '../content/slugs';
import { isLanguageTag, MAX_LANGUAGE_TAG_LENGTH } from '../languages/language-tags';

const DATE_ONLY_LENGTH = 10;

const TAG_WITHOUT_SEPARATOR = /^[^,،、，;]+$/u;

const languageTag = z
	.string()
	.max(MAX_LANGUAGE_TAG_LENGTH)
	.refine(isLanguageTag, 'must be a language tag such as en or pt-BR');

const page = z.coerce.number().int().min(1).max(API_MAX_PAGE).default(1);

const perPage = z.coerce.number().int().min(1).max(API_MAX_PER_PAGE).default(API_DEFAULT_PER_PAGE);

const contentFormat = z.enum(API_CONTENT_FORMATS).default('html');

function dateBoundary(time: string) {
	return z.union([z.iso.date(), z.iso.datetime({ offset: true })]).transform((value) => {
		if (value.length === DATE_ONLY_LENGTH) {
			return new Date(`${value}T${time}Z`);
		}

		return new Date(value);
	});
}

export const POST_LIST_QUERY = z.strictObject({
	lang: z.array(languageTag).min(1).max(API_MAX_LANGUAGE_FILTERS).optional(),
	category: z.uuid().optional(),
	series: z.uuid().optional(),
	tag: z.uuid().optional(),
	author: z.uuid().optional(),
	q: z.string().trim().min(1).max(API_SEARCH_MAX_LENGTH).optional(),
	published_from: dateBoundary('00:00:00.000').optional(),
	published_to: dateBoundary('23:59:59.999').optional(),
	sort: z.enum(API_POST_SORT_FIELDS).default('published_at'),
	order: z.enum(API_SORT_ORDERS).default('desc'),
	page,
	per_page: perPage,
	fallback: z.enum(API_FALLBACK_MODES).default('none'),
	content_format: contentFormat
});

export const POST_LIST_REPEATABLE = ['lang'] as const;

export const POST_QUERY = z.strictObject({ content_format: contentFormat });

const filterValue = z.string().max(API_CARD_FILTER_VALUE_MAX_LENGTH);

const cardFieldFilter = z.strictObject({
	values: z.array(filterValue).max(API_MAX_CARD_FILTER_VALUES),
	min: filterValue.nullable(),
	max: filterValue.nullable()
});

export const CARD_LIST_QUERY = z.strictObject({
	lang: z.array(languageTag).min(1).max(API_MAX_LANGUAGE_FILTERS).optional(),
	type: z
		.string()
		.max(CARD_TYPE_KEY_MAX_LENGTH)
		.regex(CARD_TYPE_KEY_PATTERN, 'must be the key of a card type')
		.optional(),
	category: z.uuid().optional(),
	tag: z.uuid().optional(),
	q: z.string().trim().min(1).max(API_SEARCH_MAX_LENGTH).optional(),
	published_from: dateBoundary('00:00:00.000').optional(),
	published_to: dateBoundary('23:59:59.999').optional(),
	field: z
		.record(
			z.string().regex(CARD_FIELD_KEY_PATTERN, 'must be the key of a card field'),
			cardFieldFilter
		)
		.optional(),
	sort: z
		.string()
		.refine(
			(value) =>
				API_SORT_FIELDS.some((field) => field === value) ||
				API_CARD_FIELD_SORT_PATTERN.test(value),
			'must be published_at, updated_at or field.<key>'
		)
		.default('published_at'),
	order: z.enum(API_SORT_ORDERS).default('desc'),
	page,
	per_page: perPage,
	fallback: z.enum(API_FALLBACK_MODES).default('none'),
	content_format: contentFormat
});

export const CARD_LIST_REPEATABLE = ['lang'] as const;

export const PAGE_LIST_QUERY = z.strictObject({
	lang: z.array(languageTag).min(1).max(API_MAX_LANGUAGE_FILTERS).optional(),
	menu: z.enum(['true', 'false']).default('false'),
	page,
	per_page: perPage,
	fallback: z.enum(API_FALLBACK_MODES).default('none'),
	content_format: contentFormat
});

export const PAGE_LIST_REPEATABLE = ['lang'] as const;

export const RELATED_QUERY = z.strictObject({
	lang: languageTag,
	limit: z.coerce.number().int().min(1).max(API_MAX_RELATED_POSTS).default(API_RELATED_POSTS),
	content_format: contentFormat
});

export const LIST_QUERY = z.strictObject({ page, per_page: perPage });

export const TAG_LIST_QUERY = z.strictObject({ lang: languageTag, page, per_page: perPage });

export const EMPTY_QUERY = z.strictObject({});

export const POST_ID_PARAM = z.uuid();

const draftFields = {
	title: z.string().trim().max(POST_TITLE_MAX_LENGTH).optional(),
	slug: z.string().trim().max(MAX_SLUG_LENGTH).optional(),
	excerpt: z.string().trim().max(POST_EXCERPT_MAX_LENGTH).optional(),
	meta_title: z.string().trim().max(META_TITLE_MAX_LENGTH).nullable().optional(),
	meta_description: z.string().trim().max(META_DESCRIPTION_MAX_LENGTH).nullable().optional(),
	tags: z
		.array(z.string().trim().min(1).max(TAG_NAME_MAX_LENGTH).regex(TAG_WITHOUT_SEPARATOR))
		.max(MAX_TAGS_PER_TRANSLATION)
		.optional(),
	content: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
	content_format: z.enum(API_WRITE_CONTENT_FORMATS).default('html')
};

export const DRAFT_CREATE_BODY = z.strictObject({
	...draftFields,
	language: languageTag,
	title: z.string().trim().min(1).max(POST_TITLE_MAX_LENGTH),
	category: z.uuid().nullable().optional()
});

export const DRAFT_SAVE_BODY = z.strictObject({
	...draftFields,
	version: z.int().min(0).optional()
});

export const DRAFT_LIST_QUERY = z.strictObject({ page, per_page: perPage });

export const DRAFT_QUERY = z.strictObject({
	content: z.enum(API_DRAFT_CONTENT_FORMATS).default('html')
});

export const DRAFT_LANGUAGE_PARAM = languageTag;

export const API_QUERY_SCHEMAS = {
	'/posts': POST_LIST_QUERY,
	'/posts/{id}': POST_QUERY,
	'/posts/by-slug/{lang}/{slug}': POST_QUERY,
	'/posts/{id}/related': RELATED_QUERY,
	'/cards': CARD_LIST_QUERY,
	'/cards/{id}': POST_QUERY,
	'/cards/by-slug/{lang}/{slug}': POST_QUERY,
	'/pages': PAGE_LIST_QUERY,
	'/pages/{id}': POST_QUERY,
	'/pages/by-slug/{lang}/{slug}': POST_QUERY,
	'/card-types': LIST_QUERY,
	'/languages': LIST_QUERY,
	'/categories': LIST_QUERY,
	'/series': LIST_QUERY,
	'/tags': TAG_LIST_QUERY,
	'/authors': LIST_QUERY,
	'/drafts': DRAFT_LIST_QUERY,
	'/drafts/{id}': DRAFT_QUERY,
	'/drafts/{id}/{language}': EMPTY_QUERY,
	'/mcp': EMPTY_QUERY,
	'/openapi.json': EMPTY_QUERY
} as const;
