import { eq, inArray, isNotNull, type SQL } from 'drizzle-orm';
import type { ApiContentFormat } from '../../constants/api';
import { postTranslations, posts } from '../db/schema';
import {
	buildPosts,
	chooseTranslations,
	findBySlug,
	groupByPost,
	modifiedAt,
	selectCandidates
} from './api-posts';
import { latestDate } from './api-response';
import type {
	ApiItem,
	ApiList,
	ApiPage,
	ApiPageFilters,
	ApiPageTranslation,
	ApiRequestContext,
	ApiResult,
	ApiTranslation,
	TranslationCandidate
} from './api.interfaces';

export function listApiPages(
	context: ApiRequestContext,
	filters: ApiPageFilters
): ApiResult<ApiList<ApiPage>> {
	const conditions: SQL[] = [];

	if (filters.menuOnly) {
		conditions.push(isNotNull(posts.menuOrder));
	}

	const groups = chooseTranslations(
		context,
		groupByPost(selectCandidates(context, conditions, 'page')),
		filters,
		'page'
	);
	const entries = [...groups];
	const ordered = buildPages(context, entries, filters.contentFormat).sort(byMenuThenTitle);
	const start = (filters.page - 1) * filters.perPage;

	return {
		body: {
			data: ordered.slice(start, start + filters.perPage),
			meta: {
				page: filters.page,
				per_page: filters.perPage,
				total: ordered.length,
				total_pages: Math.ceil(ordered.length / filters.perPage)
			}
		},
		lastModified: latestDate(entries.flatMap(([, rows]) => rows.map(modifiedAt)))
	};
}

export function findApiPage(
	context: ApiRequestContext,
	pageId: string,
	contentFormat: ApiContentFormat
): ApiResult<ApiItem<ApiPage>> | null {
	const rows = selectCandidates(context, [eq(postTranslations.postId, pageId)], 'page');
	const [page] = buildPages(context, [[pageId, rows]], contentFormat);

	if (rows.length === 0 || page === undefined) {
		return null;
	}

	return { body: { data: page }, lastModified: latestDate(rows.map(modifiedAt)) };
}

export function findApiPageBySlug(
	context: ApiRequestContext,
	languageCode: string,
	slug: string,
	contentFormat: ApiContentFormat
): ApiResult<ApiItem<ApiPage>> | null {
	const match = findBySlug(context, languageCode, slug, 'page');

	if (match === null) {
		return null;
	}

	return findApiPage(context, match.postId, contentFormat);
}

function buildPages(
	context: ApiRequestContext,
	entries: [string, TranslationCandidate[]][],
	contentFormat: ApiContentFormat
): ApiPage[] {
	const built = buildPosts(context, entries, contentFormat);

	if (built.length === 0) {
		return [];
	}

	const menuOrders = new Map(
		context.db
			.select({ id: posts.id, menuOrder: posts.menuOrder })
			.from(posts)
			.where(
				inArray(
					posts.id,
					built.map((post) => post.id)
				)
			)
			.all()
			.map((row) => [row.id, row.menuOrder])
	);

	return built.map((post) => ({
		id: post.id,
		cover: post.cover,
		menu_order: menuOrders.get(post.id) ?? null,
		published_at: post.published_at,
		updated_at: post.updated_at,
		translations: post.translations.map(withoutTags)
	}));
}

function withoutTags(translation: ApiTranslation): ApiPageTranslation {
	return {
		id: translation.id,
		language: translation.language,
		slug: translation.slug,
		previous_slugs: translation.previous_slugs,
		url: translation.url,
		title: translation.title,
		excerpt: translation.excerpt,
		meta_title: translation.meta_title,
		meta_description: translation.meta_description,
		og_image: translation.og_image,
		reading_time_minutes: translation.reading_time_minutes,
		published_at: translation.published_at,
		updated_at: translation.updated_at,
		...contentOf(translation)
	};
}

function contentOf(
	translation: ApiTranslation
): Pick<ApiTranslation, 'content_html' | 'content_json'> {
	const content: Pick<ApiTranslation, 'content_html' | 'content_json'> = {};

	if (translation.content_html !== undefined) {
		content.content_html = translation.content_html;
	}

	if (translation.content_json !== undefined) {
		content.content_json = translation.content_json;
	}

	return content;
}

function byMenuThenTitle(first: ApiPage, second: ApiPage): number {
	const firstOrder = first.menu_order ?? Number.MAX_SAFE_INTEGER;
	const secondOrder = second.menu_order ?? Number.MAX_SAFE_INTEGER;

	if (firstOrder !== secondOrder) {
		return firstOrder - secondOrder;
	}

	const firstTitle = first.translations[0]?.title ?? '';
	const secondTitle = second.translations[0]?.title ?? '';

	return firstTitle.localeCompare(secondTitle) || first.id.localeCompare(second.id);
}
