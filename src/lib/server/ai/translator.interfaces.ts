import type { AiTranslationFailure } from '../../constants/ai';

export interface TranslatableFields {
	title: string;
	excerpt: string;
	metaTitle: string;
	metaDescription: string;
	html: string;
}

export interface TranslationLanguage {
	code: string;
	name: string;
}

export interface TranslationRequest {
	apiKey: string;
	model: string;
	source: TranslationLanguage;
	target: TranslationLanguage;
	fields: TranslatableFields;
}

export type TranslationOutcome =
	| { status: 'translated'; fields: TranslatableFields }
	| { status: 'failed'; reason: AiTranslationFailure; detail: string | null };

export interface DraftTranslator {
	translate: (request: TranslationRequest) => Promise<TranslationOutcome>;
}
