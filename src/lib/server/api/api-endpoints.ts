import type { RequestEvent } from '@sveltejs/kit';
import { API_DRAFTS_PATH } from '../../constants/api';
import type { Runtime } from '../runtime.interfaces';
import { isValidSlug } from '../content/slugs';
import { ApiError, apiErrorResponse, notFoundError } from './api-errors';
import { cardQueryValues } from './api-card-fields';
import { findApiCard, findApiCardBySlug, listApiCardTypes, listApiCards } from './api-cards';
import { createApiDraft, listApiDrafts, readApiDraft, saveApiDraft } from './api-drafts';
import { handleApiRequest, handleApiWrite, languageInScope, writeContext } from './api-handler';
import { findApiPage, findApiPageBySlug, listApiPages } from './api-pages';
import { listApiRelatedPosts, listApiSeries } from './api-series';
import { findApiPost, findApiPostBySlug, listApiPosts } from './api-posts';
import { parseBody, parseQuery, parseQueryValues, rejectKeyInQuery } from './api-query';
import { listApiAuthors, listApiCategories, listApiLanguages, listApiTags } from './api-resources';
import { apiJson, apiPrivateJson } from './api-response';
import {
	CARD_LIST_QUERY,
	CARD_LIST_REPEATABLE,
	DRAFT_CREATE_BODY,
	DRAFT_LANGUAGE_PARAM,
	DRAFT_LIST_QUERY,
	DRAFT_QUERY,
	DRAFT_SAVE_BODY,
	EMPTY_QUERY,
	LIST_QUERY,
	PAGE_LIST_QUERY,
	PAGE_LIST_REPEATABLE,
	POST_ID_PARAM,
	RELATED_QUERY,
	POST_LIST_QUERY,
	POST_LIST_REPEATABLE,
	POST_QUERY,
	TAG_LIST_QUERY
} from './api-schemas';
import type { ApiRequestContext } from './api.interfaces';
import { openApiDocument } from './openapi';

type ApiEvent = Pick<RequestEvent, 'request' | 'url' | 'locals'>;

function unavailableLanguage(value: string): ApiError {
	return new ApiError(
		400,
		'invalid_query',
		`Invalid value for "lang": the language "${value}" is not available.`
	);
}

function requestedLanguages(
	context: ApiRequestContext,
	values: string[] | undefined
): string[] | null {
	if (values === undefined) {
		return null;
	}

	return values.map((value) => {
		const code = languageInScope(context, value);

		if (code === null) {
			throw unavailableLanguage(value);
		}

		return code;
	});
}

export function postsEndpoint(runtime: Runtime, event: ApiEvent): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, POST_LIST_QUERY, POST_LIST_REPEATABLE);
		const result = listApiPosts(context, {
			languages: requestedLanguages(context, query.lang),
			fallback: query.fallback === 'default',
			categoryId: query.category ?? null,
			seriesId: query.series ?? null,
			tagId: query.tag ?? null,
			authorId: query.author ?? null,
			search: query.q ?? null,
			publishedFrom: query.published_from ?? null,
			publishedTo: query.published_to ?? null,
			sort: query.sort,
			order: query.order,
			page: query.page,
			perPage: query.per_page,
			contentFormat: query.content_format
		});

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function postEndpoint(runtime: Runtime, event: ApiEvent, id: string): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, POST_QUERY);
		const postId = POST_ID_PARAM.safeParse(id);

		if (!postId.success) {
			throw notFoundError();
		}

		const result = findApiPost(context, postId.data, query.content_format);

		if (result === null) {
			throw notFoundError();
		}

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function postBySlugEndpoint(
	runtime: Runtime,
	event: ApiEvent,
	language: string,
	slug: string
): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, POST_QUERY);
		const languageCode = languageInScope(context, language);

		if (languageCode === null || !isValidSlug(slug)) {
			throw notFoundError();
		}

		const result = findApiPostBySlug(context, languageCode, slug, query.content_format);

		if (result === null) {
			throw notFoundError();
		}

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function pagesEndpoint(runtime: Runtime, event: ApiEvent): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, PAGE_LIST_QUERY, PAGE_LIST_REPEATABLE);
		const result = listApiPages(context, {
			languages: requestedLanguages(context, query.lang),
			fallback: query.fallback === 'default',
			menuOnly: query.menu === 'true',
			page: query.page,
			perPage: query.per_page,
			contentFormat: query.content_format
		});

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function pageEndpoint(runtime: Runtime, event: ApiEvent, id: string): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, POST_QUERY);
		const pageId = POST_ID_PARAM.safeParse(id);

		if (!pageId.success) {
			throw notFoundError();
		}

		const result = findApiPage(context, pageId.data, query.content_format);

		if (result === null) {
			throw notFoundError();
		}

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function pageBySlugEndpoint(
	runtime: Runtime,
	event: ApiEvent,
	language: string,
	slug: string
): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, POST_QUERY);
		const languageCode = languageInScope(context, language);

		if (languageCode === null || !isValidSlug(slug)) {
			throw notFoundError();
		}

		const result = findApiPageBySlug(context, languageCode, slug, query.content_format);

		if (result === null) {
			throw notFoundError();
		}

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function cardsEndpoint(runtime: Runtime, event: ApiEvent): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQueryValues(
			cardQueryValues(event.url, CARD_LIST_REPEATABLE),
			CARD_LIST_QUERY
		);
		const result = listApiCards(context, {
			languages: requestedLanguages(context, query.lang),
			fallback: query.fallback === 'default',
			typeKey: query.type ?? null,
			categoryId: query.category ?? null,
			tagId: query.tag ?? null,
			search: query.q ?? null,
			publishedFrom: query.published_from ?? null,
			publishedTo: query.published_to ?? null,
			fields: query.field ?? {},
			sort: query.sort,
			order: query.order,
			page: query.page,
			perPage: query.per_page,
			contentFormat: query.content_format
		});

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function cardEndpoint(runtime: Runtime, event: ApiEvent, id: string): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, POST_QUERY);
		const cardId = POST_ID_PARAM.safeParse(id);

		if (!cardId.success) {
			throw notFoundError();
		}

		const result = findApiCard(context, cardId.data, query.content_format);

		if (result === null) {
			throw notFoundError();
		}

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function cardBySlugEndpoint(
	runtime: Runtime,
	event: ApiEvent,
	language: string,
	slug: string
): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, POST_QUERY);
		const languageCode = languageInScope(context, language);

		if (languageCode === null || !isValidSlug(slug)) {
			throw notFoundError();
		}

		const result = findApiCardBySlug(context, languageCode, slug, query.content_format);

		if (result === null) {
			throw notFoundError();
		}

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function cardTypesEndpoint(runtime: Runtime, event: ApiEvent): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, LIST_QUERY);
		const result = listApiCardTypes(context, query.page, query.per_page);

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function languagesEndpoint(runtime: Runtime, event: ApiEvent): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, LIST_QUERY);
		const result = listApiLanguages(context, query.page, query.per_page);

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function categoriesEndpoint(runtime: Runtime, event: ApiEvent): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, LIST_QUERY);
		const result = listApiCategories(context, query.page, query.per_page);

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function seriesEndpoint(runtime: Runtime, event: ApiEvent): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, LIST_QUERY);
		const result = listApiSeries(context, query.page, query.per_page);

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function relatedPostsEndpoint(runtime: Runtime, event: ApiEvent, id: string): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, RELATED_QUERY);
		const postId = POST_ID_PARAM.safeParse(id);
		const languageCode = languageInScope(context, query.lang);

		if (!postId.success) {
			throw notFoundError();
		}

		if (languageCode === null) {
			throw unavailableLanguage(query.lang);
		}

		const result = listApiRelatedPosts(
			context,
			postId.data,
			languageCode,
			query.limit,
			query.content_format
		);

		if (result === null) {
			throw notFoundError();
		}

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function tagsEndpoint(runtime: Runtime, event: ApiEvent): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, TAG_LIST_QUERY);
		const languageCode = languageInScope(context, query.lang);

		if (languageCode === null) {
			throw unavailableLanguage(query.lang);
		}

		const result = listApiTags(context, languageCode, query.page, query.per_page);

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function authorsEndpoint(runtime: Runtime, event: ApiEvent): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const query = parseQuery(event.url, LIST_QUERY);
		const result = listApiAuthors(context, query.page, query.per_page);

		return apiJson(event.request, result.body, result.lastModified, headers);
	});
}

export function openApiEndpoint(runtime: Runtime, event: ApiEvent): Response {
	try {
		rejectKeyInQuery(event.url);
		parseQuery(event.url, EMPTY_QUERY);
	} catch (error) {
		if (error instanceof ApiError) {
			return apiErrorResponse(error);
		}

		throw error;
	}

	return apiJson(event.request, openApiDocument(runtime.env.ORIGIN), null, new Headers());
}

function draftId(id: string): string {
	const postId = POST_ID_PARAM.safeParse(id);

	if (!postId.success) {
		throw notFoundError();
	}

	return postId.data;
}

export function draftsEndpoint(runtime: Runtime, event: ApiEvent): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const write = writeContext(runtime, context);
		const query = parseQuery(event.url, DRAFT_LIST_QUERY);

		return apiPrivateJson(listApiDrafts(write, query.page, query.per_page), 200, headers);
	});
}

export function draftEndpoint(runtime: Runtime, event: ApiEvent, id: string): Response {
	return handleApiRequest(runtime, event, (context, headers) => {
		const write = writeContext(runtime, context);
		const query = parseQuery(event.url, DRAFT_QUERY);

		return apiPrivateJson(
			readApiDraft(runtime, write, draftId(id), query.content),
			200,
			headers
		);
	});
}

export function createDraftEndpoint(runtime: Runtime, event: ApiEvent): Promise<Response> {
	return handleApiWrite(runtime, event, (context, headers, body) => {
		parseQuery(event.url, EMPTY_QUERY);

		const result = createApiDraft(runtime, context, parseBody(body, DRAFT_CREATE_BODY));

		headers.set('Location', `${context.origin}${API_DRAFTS_PATH}/${result.data.id}`);

		return apiPrivateJson(result, 201, headers);
	});
}

export function saveDraftEndpoint(
	runtime: Runtime,
	event: ApiEvent,
	id: string,
	language: string
): Promise<Response> {
	return handleApiWrite(runtime, event, (context, headers, body) => {
		parseQuery(event.url, EMPTY_QUERY);

		const code = DRAFT_LANGUAGE_PARAM.safeParse(language);

		if (!code.success) {
			throw notFoundError();
		}

		return apiPrivateJson(
			saveApiDraft(
				runtime,
				context,
				draftId(id),
				code.data,
				parseBody(body, DRAFT_SAVE_BODY)
			),
			200,
			headers
		);
	});
}
