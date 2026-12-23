import type { RequestEvent } from '@sveltejs/kit';
import { and, desc, eq, gte, sql, sum } from 'drizzle-orm';
import type { AuthUser } from '../auth/auth';
import { carriesSessionCookie } from '../auth/auth-cookies';
import type { DatabaseExecutor } from '../db';
import { postTranslations, postViewDays, posts } from '../db/schema';
import { requestMetadata } from '../http/client-address';
import { listFilter, summarizeTranslations } from '../posts/posts';
import type { Runtime } from '../runtime.interfaces';
import { firstViewDay, viewDay } from './view-day';
import { visitorAddress } from './visitor-address';
import type { MostViewedEntry, ViewRequest } from './views.interfaces';

const AUTOMATED_AGENT =
	/bot|crawl|spider|slurp|scrap|fetch|monitor|uptime|pingdom|headless|lighthouse|preview|curl|wget|python|okhttp|go-http|java\/|axios|node|httpclient|feed|facebookexternalhit|whatsapp|validator|archiver/i;

const SPECULATIVE_PURPOSE = /prefetch|prerender|preview/i;

export function viewRequest(event: RequestEvent): ViewRequest {
	const { headers } = event.request;
	const metadata = requestMetadata(event);

	return {
		method: event.request.method,
		ip: metadata.ip,
		userAgent: metadata.userAgent,
		purpose: headers.get('sec-purpose') ?? headers.get('purpose') ?? headers.get('x-moz'),
		signedIn: event.locals.user !== null || carriesSessionCookie(headers.get('cookie'))
	};
}

export function countsAsView(request: ViewRequest): boolean {
	if (request.method !== 'GET' || request.signedIn || request.ip === null) {
		return false;
	}

	if (request.purpose !== null && SPECULATIVE_PURPOSE.test(request.purpose)) {
		return false;
	}

	const agent = request.userAgent?.trim() ?? '';

	return agent !== '' && !AUTOMATED_AGENT.test(agent);
}

export function recordPostView(
	runtime: Runtime,
	request: ViewRequest,
	translationId: string,
	now: Date = new Date()
): boolean {
	if (!countsAsView(request) || request.ip === null) {
		return false;
	}

	const day = viewDay(now);

	if (!runtime.views.firstOnDay(day, visitorAddress(request.ip), translationId)) {
		return false;
	}

	try {
		runtime.db
			.insert(postViewDays)
			.values({ translationId, day, views: 1 })
			.onConflictDoUpdate({
				target: [postViewDays.translationId, postViewDays.day],
				set: { views: sql`${postViewDays.views} + 1` }
			})
			.run();

		return true;
	} catch (cause) {
		runtime.logger.warn({ err: cause, translationId }, 'A view could not be counted');

		return false;
	}
}

export function recentViewsByTranslation(
	db: DatabaseExecutor,
	days: number,
	now: Date = new Date()
): Map<string, number> {
	return new Map(
		db
			.select({ translationId: postViewDays.translationId, views: sum(postViewDays.views) })
			.from(postViewDays)
			.where(gte(postViewDays.day, firstViewDay(now, days)))
			.groupBy(postViewDays.translationId)
			.all()
			.map((row) => [row.translationId, Number(row.views ?? 0)])
	);
}

export function listMostViewed(
	db: DatabaseExecutor,
	actor: AuthUser,
	includeOthers: boolean,
	days: number,
	limit: number,
	now: Date = new Date()
): MostViewedEntry[] {
	const views = sum(postViewDays.views);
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
			views
		})
		.from(postViewDays)
		.innerJoin(postTranslations, eq(postTranslations.id, postViewDays.translationId))
		.innerJoin(posts, eq(posts.id, postTranslations.postId))
		.where(
			and(listFilter(actor, includeOthers), gte(postViewDays.day, firstViewDay(now, days)))
		)
		.groupBy(postTranslations.id)
		.orderBy(desc(views), desc(postTranslations.publishedAt), desc(postTranslations.id))
		.limit(limit)
		.all();
	const summaries = summarizeTranslations(db, rows);

	return rows.map((row, index) => ({
		translationId: row.id,
		postId: row.postId,
		languageCode: row.languageCode,
		title: summaries[index].title,
		views: Number(row.views ?? 0)
	}));
}
