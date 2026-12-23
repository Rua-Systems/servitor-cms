import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { PUBLIC_RELATED_SIZE } from '../../constants/public';
import type {
	PublicRelatedPost,
	PublicSeriesView
} from '../../modules/interfaces/public.interfaces';
import type { DatabaseExecutor } from '../db';
import { postRevisions, postTranslations, posts, seriesTranslations } from '../db/schema';
import { defaultLanguageCode } from '../languages/languages';
import { relatedTranslationIds } from '../posts/related-posts';
import { publiclyVisible } from './visibility';

export function findPostSeries(
	db: DatabaseExecutor,
	postId: string,
	languageCode: string
): PublicSeriesView | null {
	const membership = db
		.select({ seriesId: posts.seriesId })
		.from(posts)
		.where(eq(posts.id, postId))
		.get();

	if (membership === undefined || membership.seriesId === null) {
		return null;
	}

	const name = seriesName(db, membership.seriesId, languageCode);
	const parts = db
		.select({
			postId: postTranslations.postId,
			slug: postTranslations.slug,
			title: postRevisions.title
		})
		.from(postTranslations)
		.innerJoin(posts, eq(posts.id, postTranslations.postId))
		.innerJoin(postRevisions, eq(postRevisions.id, postTranslations.liveRevisionId))
		.where(
			and(
				publiclyVisible(db),
				eq(postTranslations.languageCode, languageCode),
				eq(posts.seriesId, membership.seriesId)
			)
		)
		.orderBy(
			sql`${posts.seriesPosition} is null`,
			asc(posts.seriesPosition),
			asc(postTranslations.publishedAt),
			asc(postTranslations.id)
		)
		.all()
		.map((row) => ({ slug: row.slug ?? '', title: row.title, current: row.postId === postId }));
	const index = parts.findIndex((part) => part.current);

	if (name === null || index < 0 || parts.length < 2) {
		return null;
	}

	return {
		name,
		position: index + 1,
		total: parts.length,
		parts,
		previous: parts[index - 1] ?? null,
		next: parts[index + 1] ?? null
	};
}

export function listRelatedPosts(
	db: DatabaseExecutor,
	postId: string,
	languageCode: string,
	limit: number = PUBLIC_RELATED_SIZE
): PublicRelatedPost[] {
	const ids = relatedTranslationIds(db, publiclyVisible(db), postId, languageCode, limit);

	if (ids.length === 0) {
		return [];
	}

	const rows = new Map(
		db
			.select({
				translationId: postTranslations.id,
				slug: postTranslations.slug,
				publishedAt: postTranslations.publishedAt,
				title: postRevisions.title,
				excerpt: postRevisions.excerpt
			})
			.from(postTranslations)
			.innerJoin(postRevisions, eq(postRevisions.id, postTranslations.liveRevisionId))
			.where(and(publiclyVisible(db), inArray(postTranslations.id, ids)))
			.all()
			.map((row) => [row.translationId, row])
	);

	return ids.flatMap((id) => {
		const row = rows.get(id);

		if (row === undefined) {
			return [];
		}

		return [
			{
				slug: row.slug ?? '',
				title: row.title,
				excerpt: row.excerpt,
				publishedAt: row.publishedAt
			}
		];
	});
}

function seriesName(db: DatabaseExecutor, seriesId: string, languageCode: string): string | null {
	const names = new Map(
		db
			.select({
				languageCode: seriesTranslations.languageCode,
				name: seriesTranslations.name
			})
			.from(seriesTranslations)
			.where(eq(seriesTranslations.seriesId, seriesId))
			.all()
			.map((row) => [row.languageCode, row.name])
	);

	return names.get(languageCode) ?? names.get(defaultLanguageCode(db) ?? '') ?? null;
}
