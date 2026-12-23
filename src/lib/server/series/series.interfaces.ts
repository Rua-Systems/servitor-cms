export interface SeriesTranslationInput {
	languageCode: string;
	name: string;
	slug: string | null;
}

export interface SeriesTranslationView {
	languageCode: string;
	name: string;
	slug: string;
}

export interface SeriesView {
	id: string;
	translations: SeriesTranslationView[];
	postCount: number;
	createdAt: Date;
}

export type SeriesSaveResult =
	| { status: 'saved'; id: string }
	| { status: 'not_found' }
	| { status: 'missing_default_name' }
	| { status: 'unknown_language'; languageCode: string }
	| { status: 'invalid_slug'; languageCode: string }
	| { status: 'slug_taken'; languageCode: string };

export type SeriesDeleteResult = 'deleted' | 'not_found' | 'in_use';

export type SlugResolution =
	{ status: 'ok'; slug: string } | { status: 'invalid_slug' | 'slug_taken' };
