import { and, asc, count, eq, ne } from 'drizzle-orm';
import { recordAuditEntry } from '../audit/audit-log';
import type { AuthUser } from '../auth/auth';
import type { AuthRequest } from '../auth/auth-request.interfaces';
import { slugFromText, slugOrShortId, withNumericSuffix } from '../content/slugs';
import type { AppDatabase, DatabaseExecutor } from '../db';
import { series, seriesTranslations, contentLanguages, posts } from '../db/schema';
import { defaultLanguageCode } from '../languages/languages';
import { requirePermission } from '../permissions/permissions';
import type { Runtime } from '../runtime.interfaces';
import type {
	SeriesDeleteResult,
	SeriesSaveResult,
	SeriesTranslationInput,
	SeriesTranslationView,
	SeriesView,
	SlugResolution
} from './series.interfaces';

const MAX_SLUG_ATTEMPTS = 50;

export function listSeries(db: AppDatabase): SeriesView[] {
	const translations = groupTranslations(
		db.select().from(seriesTranslations).orderBy(asc(seriesTranslations.languageCode)).all()
	);
	const usage = new Map(
		db
			.select({ seriesId: posts.seriesId, total: count() })
			.from(posts)
			.groupBy(posts.seriesId)
			.all()
			.map((row) => [row.seriesId, row.total])
	);

	return db
		.select()
		.from(series)
		.orderBy(asc(series.createdAt))
		.all()
		.map((row) => ({
			id: row.id,
			translations: translations.get(row.id) ?? [],
			postCount: usage.get(row.id) ?? 0,
			createdAt: row.createdAt
		}));
}

export function findSeries(db: AppDatabase, id: string): SeriesView | null {
	return listSeries(db).find((entry) => entry.id === id) ?? null;
}

export function createSeries(
	runtime: Runtime,
	request: AuthRequest,
	actor: AuthUser,
	input: SeriesTranslationInput[]
): SeriesSaveResult {
	requirePermission(actor, 'series.manage', null);

	const id = crypto.randomUUID();

	return saveSeries(runtime, request, actor, id, input, 'created');
}

export function updateSeries(
	runtime: Runtime,
	request: AuthRequest,
	actor: AuthUser,
	id: string,
	input: SeriesTranslationInput[]
): SeriesSaveResult {
	requirePermission(actor, 'series.manage', null);

	if (!seriesExists(runtime.db, id)) {
		return { status: 'not_found' };
	}

	return saveSeries(runtime, request, actor, id, input, 'updated');
}

export function deleteSeries(
	runtime: Runtime,
	request: AuthRequest,
	actor: AuthUser,
	id: string
): SeriesDeleteResult {
	requirePermission(actor, 'series.manage', null);

	const existing = findSeries(runtime.db, id);

	if (existing === null) {
		return 'not_found';
	}

	if (existing.postCount > 0) {
		return 'in_use';
	}

	runtime.db.transaction((tx) => {
		tx.delete(series).where(eq(series.id, id)).run();
		recordAuditEntry(tx, {
			actorType: 'user',
			actorId: actor.id,
			action: 'series.deleted',
			targetType: 'series',
			targetId: id,
			details: { names: namesOf(existing.translations) },
			ip: request.ip,
			userAgent: request.userAgent
		});
	});

	return 'deleted';
}

function saveSeries(
	runtime: Runtime,
	request: AuthRequest,
	actor: AuthUser,
	id: string,
	input: SeriesTranslationInput[],
	change: 'created' | 'updated'
): SeriesSaveResult {
	const entries = input.filter((entry) => entry.name.trim() !== '');
	const known = new Set(
		runtime.db
			.select({ code: contentLanguages.code })
			.from(contentLanguages)
			.all()
			.map((row) => row.code)
	);
	const unknown = entries.find((entry) => !known.has(entry.languageCode));

	if (unknown !== undefined) {
		return { status: 'unknown_language', languageCode: unknown.languageCode };
	}

	const defaultCode = defaultLanguageCode(runtime.db);

	if (!entries.some((entry) => entry.languageCode === defaultCode)) {
		return { status: 'missing_default_name' };
	}

	const resolved: SeriesTranslationView[] = [];

	for (const entry of entries) {
		const slug = resolveSlug(runtime.db, id, entry);

		if (slug.status !== 'ok') {
			return { status: slug.status, languageCode: entry.languageCode };
		}

		resolved.push({
			languageCode: entry.languageCode,
			name: entry.name.trim(),
			slug: slug.slug
		});
	}

	runtime.db.transaction((tx) => {
		if (change === 'created') {
			tx.insert(series).values({ id }).run();
		} else {
			tx.update(series).set({ updatedAt: new Date() }).where(eq(series.id, id)).run();
			tx.delete(seriesTranslations).where(eq(seriesTranslations.seriesId, id)).run();
		}

		tx.insert(seriesTranslations)
			.values(resolved.map((translation) => ({ seriesId: id, ...translation })))
			.run();
		recordAuditEntry(tx, {
			actorType: 'user',
			actorId: actor.id,
			action: `series.${change}`,
			targetType: 'series',
			targetId: id,
			details: { names: namesOf(resolved) },
			ip: request.ip,
			userAgent: request.userAgent
		});
	});

	return { status: 'saved', id };
}

function resolveSlug(
	db: DatabaseExecutor,
	seriesId: string,
	entry: SeriesTranslationInput
): SlugResolution {
	if (entry.slug !== null && entry.slug.trim() !== '') {
		const requested = slugFromText(entry.slug, entry.languageCode);

		if (requested === '') {
			return { status: 'invalid_slug' };
		}

		if (slugTaken(db, seriesId, entry.languageCode, requested)) {
			return { status: 'slug_taken' };
		}

		return { status: 'ok', slug: requested };
	}

	const base = slugOrShortId(entry.name, entry.languageCode);

	for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt += 1) {
		let candidate = base;

		if (attempt > 1) {
			candidate = withNumericSuffix(base, attempt);
		}

		if (!slugTaken(db, seriesId, entry.languageCode, candidate)) {
			return { status: 'ok', slug: candidate };
		}
	}

	return { status: 'slug_taken' };
}

function slugTaken(
	db: DatabaseExecutor,
	seriesId: string,
	languageCode: string,
	slug: string
): boolean {
	const row = db
		.select({ seriesId: seriesTranslations.seriesId })
		.from(seriesTranslations)
		.where(
			and(
				eq(seriesTranslations.languageCode, languageCode),
				eq(seriesTranslations.slug, slug),
				ne(seriesTranslations.seriesId, seriesId)
			)
		)
		.get();

	return row !== undefined;
}

function seriesExists(db: AppDatabase, id: string): boolean {
	return db.select({ id: series.id }).from(series).where(eq(series.id, id)).get() !== undefined;
}

function groupTranslations(
	rows: (typeof seriesTranslations.$inferSelect)[]
): Map<string, SeriesTranslationView[]> {
	const grouped = new Map<string, SeriesTranslationView[]>();

	for (const row of rows) {
		const list = grouped.get(row.seriesId) ?? [];

		list.push({ languageCode: row.languageCode, name: row.name, slug: row.slug });
		grouped.set(row.seriesId, list);
	}

	return grouped;
}

function namesOf(translations: SeriesTranslationView[]): Record<string, string> {
	return Object.fromEntries(
		translations.map((translation) => [translation.languageCode, translation.name])
	);
}
