import type { AiTranslationFailure } from '../../constants/ai';
import type { AiTranslationRefusal, AiTranslationResult } from './translate-draft.interfaces';

const REFUSAL_CODES = {
	not_found: 'ai_unusable',
	unknown_language: 'unknown_language',
	exists: 'exists',
	unavailable: 'ai_unavailable',
	key_unreadable: 'ai_key_unreadable',
	not_supported: 'ai_not_supported',
	source_empty: 'ai_source_empty',
	source_too_long: 'ai_too_long',
	too_many: 'ai_too_many',
	unusable: 'ai_unusable'
} as const satisfies Record<AiTranslationRefusal, string>;

const FAILURE_CODES = {
	invalid_key: 'ai_invalid_key',
	rate_limited: 'ai_rate_limited',
	overloaded: 'ai_unreachable',
	unreachable: 'ai_unreachable',
	timeout: 'ai_timeout',
	request_rejected: 'ai_rejected',
	too_long: 'ai_too_long',
	refused: 'ai_refused',
	bad_output: 'ai_unusable'
} as const satisfies Record<AiTranslationFailure, string>;

export type AiFailureCode =
	(typeof REFUSAL_CODES)[AiTranslationRefusal] | (typeof FAILURE_CODES)[AiTranslationFailure];

export interface AiFailureView {
	error: AiFailureCode;
	aiDetail: string | null;
}

export function aiFailureView(
	result: Exclude<AiTranslationResult, { status: 'translated' }>,
	showDetail: boolean
): AiFailureView {
	if (result.status !== 'failed') {
		return { error: REFUSAL_CODES[result.status], aiDetail: null };
	}

	let aiDetail: string | null = null;

	if (showDetail) {
		aiDetail = result.detail;
	}

	return { error: FAILURE_CODES[result.reason], aiDetail };
}
