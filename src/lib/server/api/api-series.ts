import { and, eq, inArray, isNotNull, max } from 'drizzle-orm';
import type { ApiContentFormat } from '../../constants/api';
import { postTranslations, posts, series, seriesTranslations } from '../db/schema';
import { relatedTranslationIds } from '../posts/related-posts';
import {
	buildPosts,
	groupByPost,
	modifiedAt,
	scopeConditions,
	selectCandidates
} from './api-posts';
import { paginate } from './api-resources';
import { latestDate } from './api-response';
import type { ApiList, ApiPost, ApiRequestContext, ApiResult, ApiSeries } from './api.interfaces';

export function listApiSeries(
	context: ApiRequestContext,
	page: number,
	perPage: number
): ApiResult<ApiList<ApiSeries>> {
	const { db } = context;
	const used = db
		.selectDistinct({ seriesId: posts.seriesId })
		.from(postTranslations)
		.innerJoin(posts, eq(posts.id, postTranslations.postId))
		.where(and(...scopeConditions(context), isNotNull(posts.seriesId)))
		.all()
		.flatMap((row) => row.seriesId ?? []);

	if (used.length === 0) {
		return { body: paginate([], page, perPage), lastModified: null };
	}

	const languageCodes = context.languages.map((language) => language.code);
	const languageOrder = new Map(languageCodes.map((code, index) => [code, index]));
	const translations = db
		.select()
		.from(seriesTranslations)
		.where(
			and(
				inArray(seriesTranslations.seriesId, used),
				inArray(seriesTranslations.languageCode, languageCodes)
			)
		)
		.all()
		.sort(
			(first, second) =>
				(languageOrder.get(first.languageCode) ?? 0) -
				(languageOrder.get(second.languageCode) ?? 0)
		);
	const items = used
		.map((id): ApiSeries => ({
			id,
			translations: translations
				.filter((row) => row.seriesId === id)
				.map((row) => ({ language: row.languageCode, name: row.name, slug: row.slug }))
		}))
		.filter((entry) => entry.translations.length > 0)
		.sort(
			(first, second) =>
				first.translations[0].name.localeCompare(second.translations[0].name) ||
				first.id.localeCompare(second.id)
		);
	const updated = db
		.select({ updatedAt: max(series.updatedAt) })
		.from(series)
		.where(inArray(series.id, used))
		.get();
	const translated = db
		.select({ updatedAt: max(seriesTranslations.updatedAt) })
		.from(seriesTranslations)
		.where(inArray(seriesTranslations.seriesId, used))
		.get();

	return {
		body: paginate(items, page, perPage),
		lastModified: latestDate([updated?.updatedAt ?? null, translated?.updatedAt ?? null])
	};
}

export function listApiRelatedPosts(
	context: ApiRequestContext,
	postId: string,
	languageCode: string,
	limit: number,
	contentFormat: ApiContentFormat
): ApiResult<ApiList<ApiPost>> | null {
	const own = selectCandidates(context, [
		eq(postTranslations.postId, postId),
		eq(postTranslations.languageCode, languageCode)
	]);

	if (own.length === 0) {
		return null;
	}

	const ids = relatedTranslationIds(
		context.db,
		and(...scopeConditions(context)),
		postId,
		languageCode,
		limit
	);
	const rows = selectCandidates(context, [inArray(postTranslations.id, ['', ...ids])]);
	const rank = new Map(ids.map((id, index) => [id, index]));
	const entries = [...groupByPost(rows)].sort(
		([, first], [, second]) =>
			(rank.get(first[0].translationId) ?? 0) - (rank.get(second[0].translationId) ?? 0)
	);
	const data = buildPosts(context, entries, contentFormat);

	return {
		body: {
			data,
			meta: { page: 1, per_page: limit, total: data.length, total_pages: 1 }
		},
		lastModified: latestDate([...own, ...rows].map(modifiedAt))
	};
}
