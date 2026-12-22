import type { UiLocale } from '#lib/constants/preferences.ts';

export interface LocaleSources {
	preference: UiLocale | null;
	cookie: string | undefined;
	acceptLanguage: string | null;
}
