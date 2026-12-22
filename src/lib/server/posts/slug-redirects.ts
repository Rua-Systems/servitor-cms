import { and, asc, eq, inArray, type SQL } from 'drizzle-orm';
import type { DatabaseExecutor } from '../db';
import { postSlugRedirects, postTranslations } from '../db/schema';

export function recordSlugChange(
	tx: DatabaseExecutor,
	translationId: string,
	languageCode: string,
	previousSlug: string | null,
	slug: string,
	now: Date
): void {
	tx.delete(postSlugRedirects)
		.where(
			and(eq(postSlugRedirects.languageCode, languageCode), eq(postSlugRedirects.slug, slug))
		)
		.run();

	if (previousSlug === null || previousSlug === slug) {
		return;
	}

	tx.insert(postSlugRedirects)
		.values({ languageCode, slug: previousSlug, translationId, createdAt: now })
		.onConflictDoUpdate({
			target: [postSlugRedirects.languageCode, postSlugRedirects.slug],
			set: { translationId, createdAt: now }
		})
		.run();
}

export function redirectedFrom(db: DatabaseExecutor, languageCode: string, slug: string): SQL {
	return inArray(
		postTranslations.id,
		db
			.select({ id: postSlugRedirects.translationId })
			.from(postSlugRedirects)
			.where(
				and(
					eq(postSlugRedirects.languageCode, languageCode),
					eq(postSlugRedirects.slug, slug)
				)
			)
	);
}

export function previousSlugs(
	db: DatabaseExecutor,
	translationIds: string[]
): Map<string, string[]> {
	const result = new Map<string, string[]>();

	if (translationIds.length === 0) {
		return result;
	}

	for (const row of db
		.select({ translationId: postSlugRedirects.translationId, slug: postSlugRedirects.slug })
		.from(postSlugRedirects)
		.where(inArray(postSlugRedirects.translationId, translationIds))
		.orderBy(asc(postSlugRedirects.createdAt), asc(postSlugRedirects.slug))
		.all()) {
		result.set(row.translationId, [...(result.get(row.translationId) ?? []), row.slug]);
	}

	return result;
}
