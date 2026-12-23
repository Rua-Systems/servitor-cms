import {
	CALENDAR_MAX_YEAR,
	CALENDAR_MIN_YEAR,
	CALENDAR_UNDATED_LIMIT
} from '#lib/constants/calendar.ts';
import { monthParam, shiftMonth } from '#lib/components/calendar/calendar-month.ts';
import { requireActor } from '#lib/server/auth/actor.ts';
import {
	listCalendarEntries,
	listUndatedEntries,
	readCalendarMonth
} from '#lib/server/calendar/calendar.ts';
import type { CalendarMonth } from '#lib/server/calendar/calendar.interfaces.ts';
import { can, requirePermission } from '#lib/server/permissions/permissions.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { PageServerLoad } from './$types';

function neighbour(month: CalendarMonth, by: number): string | null {
	const shifted = shiftMonth(month, by);

	if (shifted.year < CALENDAR_MIN_YEAR || shifted.year > CALENDAR_MAX_YEAR) {
		return null;
	}

	return monthParam(shifted);
}

export const load: PageServerLoad = ({ locals, url }) => {
	const { user } = requireActor(locals);

	requirePermission(user, 'post.list', null);

	const { db } = getRuntime();
	const now = new Date();
	const canListAll = can(user, 'post.list_all', null);
	const showAll = canListAll && url.searchParams.get('scope') === 'all';
	const month = readCalendarMonth(url.searchParams.get('month'), now);

	return {
		month,
		previous: neighbour(month, -1),
		next: neighbour(month, 1),
		current: monthParam(readCalendarMonth(null, now)),
		now,
		showAll,
		canListAll,
		entries: listCalendarEntries(db, user, showAll, month),
		undated: listUndatedEntries(db, user, showAll, CALENDAR_UNDATED_LIMIT)
	};
};
