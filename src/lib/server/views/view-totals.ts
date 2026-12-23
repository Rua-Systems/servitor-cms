import { eq, inArray, sum } from 'drizzle-orm';
import type { DatabaseExecutor } from '../db';
import { postTranslations, postViewDays } from '../db/schema';

export function totalViewsByPost(db: DatabaseExecutor, postIds: string[]): Map<string, number> {
	if (postIds.length === 0) {
		return new Map();
	}

	return new Map(
		db
			.select({ postId: postTranslations.postId, views: sum(postViewDays.views) })
			.from(postViewDays)
			.innerJoin(postTranslations, eq(postTranslations.id, postViewDays.translationId))
			.where(inArray(postTranslations.postId, postIds))
			.groupBy(postTranslations.postId)
			.all()
			.map((row) => [row.postId, Number(row.views ?? 0)])
	);
}
