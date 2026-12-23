export const AI_PROVIDER_BASE_URL = 'https://api.anthropic.com';

export const AI_DEFAULT_MODEL = 'claude-opus-5-6';

export const AI_MODEL_PATTERN = /^claude-[a-z0-9][a-z0-9.-]{0,60}$/;

export const AI_API_KEY_MAX_LENGTH = 400;

export const AI_REQUEST_TIMEOUT_MS = 240_000;

export const AI_MAX_OUTPUT_TOKENS = 64_000;

export const AI_SOURCE_MAX_LENGTH = 60_000;

export const AI_FAILURE_DETAIL_MAX_LENGTH = 300;

export const AI_TRANSLATION_RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 20 } as const;

export const AI_TRANSLATION_FAILURES = [
	'invalid_key',
	'rate_limited',
	'overloaded',
	'timeout',
	'unreachable',
	'request_rejected',
	'too_long',
	'refused',
	'bad_output'
] as const;

export type AiTranslationFailure = (typeof AI_TRANSLATION_FAILURES)[number];
