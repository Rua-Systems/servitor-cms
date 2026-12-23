import { and, count, desc, eq, gte, isNull, lt, or, type SQL } from 'drizzle-orm';
import { CALENDAR_MAX_YEAR, CALENDAR_MIN_YEAR } from '../../constants/calendar';
import type { AuthUser } from '../auth/auth';
import type { DatabaseExecutor } from '../db';
import { postTranslations, posts, user } from '../db/schema';
import { kindOf } from '../posts/post-kind';
import { listFilter, summarizeTranslations } from '../posts/posts';
import type { CalendarEntry, CalendarMonth, CalendarUndated } from './calendar.interfaces';

const MONTH_PATTERN = /^([0-9]{4})-(0[1-9]|1[0-2])$/;

const DAY_MS = 86_400_000;

const RANGE_MARGIN_DAYS = 7;

const ENTRY_LIMIT = 500;

export function readCalendarMonth(value: string | null, now: Date): CalendarMonth {
	const match = MONTH_PATTERN.exec(value ?? '');

	if (match !== null) {
		const year = Number(match[1]);

		if (year >= CALENDAR_MIN_YEAR && year <= CALENDAR_MAX_YEAR) {
			return { year, month: Number(match[2]) };
		}
	}

	return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
}

export function listCalendarEntries(
	db: DatabaseExecutor,
	actor: AuthUser,
	includeOthers: boolean,
	month: CalendarMonth
): CalendarEntry[] {
	const from = new Date(Date.UTC(month.year, month.month - 1, 1) - RANGE_MARGIN_DAYS * DAY_MS);
	const to = new Date(Date.UTC(month.year, month.month, 1) + RANGE_MARGIN_DAYS * DAY_MS);
	const planned = and(
		or(eq(postTranslations.status, 'scheduled'), eq(postTranslations.status, 'pending_review')),
		gte(postTranslations.scheduledAt, from),
		lt(postTranslations.scheduledAt, to)
	);
	const published = and(
		eq(postTranslations.status, 'published'),
		gte(postTranslations.publishedAt, from),
		lt(postTranslations.publishedAt, to)
	);

	return selectEntries(
		db,
		actor,
		and(listFilter(actor, includeOthers), or(planned, published)),
		ENTRY_LIMIT
	);
}

export function listUndatedEntries(
	db: DatabaseExecutor,
	actor: AuthUser,
	includeOthers: boolean,
	limit: number
): CalendarUndated {
	const where = and(
		listFilter(actor, includeOthers),
		or(
			eq(postTranslations.status, 'draft'),
			and(eq(postTranslations.status, 'pending_review'), isNull(postTranslations.scheduledAt))
		)
	);
	const total =
		db
			.select({ total: count() })
			.from(postTranslations)
			.innerJoin(posts, eq(posts.id, postTranslations.postId))
			.where(where)
			.get()?.total ?? 0;

	return { items: selectEntries(db, actor, where, limit), total };
}

function selectEntries(
	db: DatabaseExecutor,
	actor: AuthUser,
	where: SQL | undefined,
	limit: number
): CalendarEntry[] {
	const rows = db
		.select({
			id: postTranslations.id,
			postId: postTranslations.postId,
			languageCode: postTranslations.languageCode,
			status: postTranslations.status,
			slug: postTranslations.slug,
			workingRevisionId: postTranslations.workingRevisionId,
			pendingRevisionId: postTranslations.pendingRevisionId,
			liveRevisionId: postTranslations.liveRevisionId,
			scheduledAt: postTranslations.scheduledAt,
			publishedAt: postTranslations.publishedAt,
			updatedAt: postTranslations.updatedAt,
			ownerId: posts.ownerId,
			ownerName: user.name,
			cardTypeId: posts.cardTypeId,
			isPage: posts.isPage,
			hidden: posts.hiddenByModerator
		})
		.from(postTranslations)
		.innerJoin(posts, eq(posts.id, postTranslations.postId))
		.innerJoin(user, eq(user.id, posts.ownerId))
		.where(where)
		.orderBy(desc(postTranslations.updatedAt), desc(postTranslations.id))
		.limit(limit)
		.all();
	const summaries = summarizeTranslations(db, rows);

	return rows.map((row, index): CalendarEntry => {
		let at = row.scheduledAt;

		if (row.status === 'published') {
			at = row.publishedAt;
		}

		return {
			translationId: row.id,
			postId: row.postId,
			languageCode: row.languageCode,
			kind: kindOf(row),
			status: row.status,
			at,
			title: summaries[index].title,
			ownerName: row.ownerName,
			own: row.ownerId === actor.id,
			hidden: row.hidden
		};
	});
}
