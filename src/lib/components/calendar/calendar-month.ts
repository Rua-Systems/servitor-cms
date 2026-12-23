import type { CalendarMonthValue, CalendarTimed } from './calendar-month.interfaces';

const DAY_MS = 86_400_000;

const DAYS_PER_WEEK = 7;

const MONDAY = 1;

const MONTHS_PER_YEAR = 12;

const formatters = new Map<string, Intl.DateTimeFormat>();

export function dayKey(instant: Date, timeZone: string): string {
	let formatter = formatters.get(timeZone);

	if (formatter === undefined) {
		formatter = new Intl.DateTimeFormat('en-US', {
			timeZone,
			calendar: 'gregory',
			numberingSystem: 'latn',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit'
		});
		formatters.set(timeZone, formatter);
	}

	const parts = new Map(formatter.formatToParts(instant).map((part) => [part.type, part.value]));

	return `${parts.get('year') ?? ''}-${parts.get('month') ?? ''}-${parts.get('day') ?? ''}`;
}

export function monthParam(month: CalendarMonthValue): string {
	return `${String(month.year).padStart(4, '0')}-${String(month.month).padStart(2, '0')}`;
}

export function shiftMonth(month: CalendarMonthValue, by: number): CalendarMonthValue {
	const index = month.year * MONTHS_PER_YEAR + (month.month - 1) + by;

	return { year: Math.floor(index / MONTHS_PER_YEAR), month: (index % MONTHS_PER_YEAR) + 1 };
}

export function monthWeeks(month: CalendarMonthValue): string[][] {
	const first = Date.UTC(month.year, month.month - 1, 1);
	const next = Date.UTC(month.year, month.month, 1);
	const lead = (new Date(first).getUTCDay() - MONDAY + DAYS_PER_WEEK) % DAYS_PER_WEEK;
	const weeks: string[][] = [];

	for (let start = first - lead * DAY_MS; start < next; start += DAYS_PER_WEEK * DAY_MS) {
		weeks.push(
			Array.from({ length: DAYS_PER_WEEK }, (_unused, offset) =>
				new Date(start + offset * DAY_MS).toISOString().slice(0, 10)
			)
		);
	}

	return weeks;
}

export function dateOfKey(key: string): Date {
	return new Date(`${key}T00:00:00.000Z`);
}

export function groupByDay<TEntry extends CalendarTimed>(
	entries: TEntry[],
	timeZone: string
): Map<string, TEntry[]> {
	const days = new Map<string, TEntry[]>();
	const timed = entries
		.flatMap((entry) => {
			if (entry.at === null) {
				return [];
			}

			return [{ entry, time: new Date(entry.at).getTime() }];
		})
		.sort((first, second) => first.time - second.time);

	for (const { entry, time } of timed) {
		const key = dayKey(new Date(time), timeZone);
		const list = days.get(key) ?? [];

		list.push(entry);
		days.set(key, list);
	}

	return days;
}
