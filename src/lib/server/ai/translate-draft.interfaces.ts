import type { AiTranslationFailure } from '../../constants/ai';

export type AiTranslationRefusal =
	| 'not_found'
	| 'unknown_language'
	| 'exists'
	| 'unavailable'
	| 'key_unreadable'
	| 'not_supported'
	| 'source_empty'
	| 'source_too_long'
	| 'too_many'
	| 'unusable';

export type AiTranslationResult =
	| { status: 'translated'; languageCode: string }
	| { status: AiTranslationRefusal }
	| { status: 'failed'; reason: AiTranslationFailure; detail: string | null };
