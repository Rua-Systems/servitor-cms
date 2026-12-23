import { createHash, randomBytes } from 'node:crypto';
import { viewDay } from './view-day';

const DEFAULT_MAX_ENTRIES = 200_000;

const SALT_BYTES = 32;

export class ViewGate {
	readonly #seen = new Set<string>();

	readonly #now: () => number;

	readonly #maxEntries: number;

	#day = '';

	#salt = '';

	constructor(now: () => number = Date.now, maxEntries: number = DEFAULT_MAX_ENTRIES) {
		this.#now = now;
		this.#maxEntries = maxEntries;
	}

	firstToday(visitor: string, subject: string): boolean {
		const day = viewDay(new Date(this.#now()));

		if (day !== this.#day) {
			this.#day = day;
			this.#salt = randomBytes(SALT_BYTES).toString('base64');
			this.#seen.clear();
		}

		const mark = createHash('sha256')
			.update(`${this.#salt}\n${subject}\n${visitor}`)
			.digest('base64');

		if (this.#seen.has(mark)) {
			return false;
		}

		if (this.#seen.size >= this.#maxEntries) {
			this.#seen.clear();
		}

		this.#seen.add(mark);

		return true;
	}
}
