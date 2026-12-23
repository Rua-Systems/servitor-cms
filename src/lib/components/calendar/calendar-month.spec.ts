import { describe, expect, it } from 'vitest';
import { dayKey, groupByDay, monthParam, monthWeeks, shiftMonth } from './calendar-month';

describe('dayKey', () => {
	it('names the day an instant falls on in a time zone', () => {
		const lateEvening = new Date('2026-12-31T22:30:00Z');

		expect(dayKey(lateEvening, 'UTC')).toBe('2026-12-31');
		expect(dayKey(lateEvening, 'Europe/Istanbul')).toBe('2027-01-01');
		expect(dayKey(lateEvening, 'America/Los_Angeles')).toBe('2026-12-31');
		expect(dayKey(new Date('2027-01-01T03:00:00Z'), 'America/Los_Angeles')).toBe('2026-12-31');
	});

	it('follows the clock change of a zone', () => {
		expect(dayKey(new Date('2026-03-28T23:30:00Z'), 'Europe/Berlin')).toBe('2026-03-29');
		expect(dayKey(new Date('2026-03-29T21:59:00Z'), 'Europe/Berlin')).toBe('2026-03-29');
		expect(dayKey(new Date('2026-03-29T22:00:00Z'), 'Europe/Berlin')).toBe('2026-03-30');
		expect(dayKey(new Date('2026-10-24T22:00:00Z'), 'Europe/Berlin')).toBe('2026-10-25');
		expect(dayKey(new Date('2026-10-25T22:59:00Z'), 'Europe/Berlin')).toBe('2026-10-25');
		expect(dayKey(new Date('2026-10-25T23:00:00Z'), 'Europe/Berlin')).toBe('2026-10-26');
	});
});

describe('monthWeeks', () => {
	it('lays a month out in weeks that start on Monday', () => {
		const weeks = monthWeeks({ year: 2026, month: 12 });

		expect(weeks).toHaveLength(5);
		expect(weeks[0]).toEqual([
			'2026-11-30',
			'2026-12-01',
			'2026-12-02',
			'2026-12-03',
			'2026-12-04',
			'2026-12-05',
			'2026-12-06'
		]);
		expect(weeks[4][6]).toBe('2027-01-03');
	});

	it('covers a month that starts on Monday, one that starts on Sunday and a short February', () => {
		expect(monthWeeks({ year: 2027, month: 2 })).toHaveLength(4);
		expect(monthWeeks({ year: 2027, month: 2 })[0][0]).toBe('2027-02-01');
		expect(monthWeeks({ year: 2026, month: 11 })).toHaveLength(6);
		expect(monthWeeks({ year: 2026, month: 11 })[0]).toContain('2026-11-01');
		expect(monthWeeks({ year: 2026, month: 11 })[0][0]).toBe('2026-10-26');
		expect(monthWeeks({ year: 2028, month: 2 }).flat()).toContain('2028-02-29');
	});
});

describe('shiftMonth and monthParam', () => {
	it('moves across the turn of the year', () => {
		expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
		expect(shiftMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
		expect(shiftMonth({ year: 2026, month: 6 }, -18)).toEqual({ year: 2024, month: 12 });
		expect(monthParam({ year: 2027, month: 1 })).toBe('2027-01');
	});
});

describe('groupByDay', () => {
	it('puts each entry on its day in the zone, earliest first, and skips entries without a time', () => {
		const entries = [
			{ name: 'evening', at: new Date('2026-12-31T22:30:00Z') },
			{ name: 'undated', at: null },
			{ name: 'morning', at: '2026-12-31T06:00:00.000Z' },
			{ name: 'next', at: new Date('2027-01-01T09:00:00Z') }
		];
		const names = (zone: string) =>
			[...groupByDay(entries, zone)].map(([day, list]) => [
				day,
				list.map((entry) => entry.name)
			]);

		expect(names('UTC')).toEqual([
			['2026-12-31', ['morning', 'evening']],
			['2027-01-01', ['next']]
		]);
		expect(names('Europe/Istanbul')).toEqual([
			['2026-12-31', ['morning']],
			['2027-01-01', ['evening', 'next']]
		]);
	});
});
