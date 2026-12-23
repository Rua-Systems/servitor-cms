import { and, count, desc, eq, inArray, ne, type SQL } from 'drizzle-orm';
import type { DatabaseExecutor } from '../db';
import { postRevisionTags, postTranslations, posts } from '../db/schema';
import type { RelatedCandidate } from './related-posts.interfaces';

const SHARED_TAG_WEIGHT = 2;

const SAME_CATEGORY_WEIGHT = 1;

const SAME_CATEGORY_POOL = 50;

export function relatedTranslationIds(
	db: DatabaseExecutor,
	visible: SQL | undefined,
	postId: string,
	languageCode: string,
	limit: number
): string[] {
	const own = db
		.select({ revisionId: postTranslations.liveRevisionId, categoryId: posts.categoryId })
		.from(postTranslations)
		.innerJoin(posts, eq(posts.id, postTranslations.postId))
		.where(
			and(
				eq(postTranslations.postId, postId),
				eq(postTranslations.languageCode, languageCode)
			)
		)
		.get();

	if (own === undefined || own.revisionId === null) {
		return [];
	}

	const others = and(
		visible,
		eq(postTranslations.languageCode, languageCode),
		ne(postTranslations.postId, postId)
	);
	const candidates = new Map<string, RelatedCandidate>();
	const tagIds = db
		.select({ tagId: postRevisionTags.tagId })
		.from(postRevisionTags)
		.where(eq(postRevisionTags.revisionId, own.revisionId))
		.all()
		.map((row) => row.tagId);

	if (tagIds.length > 0) {
		for (const row of db
			.select({
				translationId: postTranslations.id,
				publishedAt: postTranslations.publishedAt,
				shared: count()
			})
			.from(postRevisionTags)
			.innerJoin(
				postTranslations,
				eq(postTranslations.liveRevisionId, postRevisionTags.revisionId)
			)
			.innerJoin(posts, eq(posts.id, postTranslations.postId))
			.where(and(others, inArray(postRevisionTags.tagId, tagIds)))
			.groupBy(postTranslations.id)
			.all()) {
			candidates.set(row.translationId, {
				translationId: row.translationId,
				publishedAt: row.publishedAt,
				score: row.shared * SHARED_TAG_WEIGHT
			});
		}
	}

	if (own.categoryId !== null) {
		for (const row of db
			.select({
				translationId: postTranslations.id,
				publishedAt: postTranslations.publishedAt
			})
			.from(postTranslations)
			.innerJoin(posts, eq(posts.id, postTranslations.postId))
			.where(and(others, eq(posts.categoryId, own.categoryId)))
			.orderBy(desc(postTranslations.publishedAt), desc(postTranslations.id))
			.limit(SAME_CATEGORY_POOL)
			.all()) {
			const known = candidates.get(row.translationId);

			candidates.set(row.translationId, {
				translationId: row.translationId,
				publishedAt: row.publishedAt,
				score: (known?.score ?? 0) + SAME_CATEGORY_WEIGHT
			});
		}
	}

	return [...candidates.values()]
		.sort(byScoreThenDate)
		.slice(0, limit)
		.map((candidate) => candidate.translationId);
}

function byScoreThenDate(first: RelatedCandidate, second: RelatedCandidate): number {
	if (first.score !== second.score) {
		return second.score - first.score;
	}

	const firstTime = first.publishedAt?.getTime() ?? 0;
	const secondTime = second.publishedAt?.getTime() ?? 0;

	if (firstTime !== secondTime) {
		return secondTime - firstTime;
	}

	return first.translationId.localeCompare(second.translationId);
}
