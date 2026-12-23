const DAY_MS = 86_400_000;

export function viewDay(instant: Date): string {
	return instant.toISOString().slice(0, 10);
}

export function firstViewDay(now: Date, days: number): string {
	return viewDay(new Date(now.getTime() - (days - 1) * DAY_MS));
}
