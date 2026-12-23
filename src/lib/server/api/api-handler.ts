import type { RequestEvent } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import {
	API_RATE_LIMIT_WINDOW_MS,
	API_WRITE_BODY_MAX_LENGTH,
	API_WRITE_RATE_LIMIT_PER_MINUTE
} from '../../constants/api';
import { user } from '../db/schema';
import { defaultLanguageCode } from '../languages/languages';
import { listPublicLanguages } from '../public/public-posts';
import type { Runtime } from '../runtime.interfaces';
import { loadSystemSettings } from '../settings/system-settings';
import { reportSecurityEvent } from '../security/security-events';
import { ApiError, apiErrorResponse } from './api-errors';
import { authenticateApiKey } from './api-keys';
import type { ApiKeyContext } from './api-keys.interfaces';
import { rejectKeyInQuery } from './api-query';
import type { ApiRequestContext, ApiWriteContext } from './api.interfaces';

type ApiEvent = Pick<RequestEvent, 'request' | 'url' | 'locals'>;

const BEARER_PATTERN = /^Bearer[ ]+(\S+)[ ]*$/i;

const AUTHENTICATE_HEADER = 'Bearer realm="Servitor API"';

const SECURITY_STATUSES = new Set([401, 403, 429]);

function authenticate(runtime: Runtime, header: string | null): ApiKeyContext {
	if (header === null) {
		throw new ApiError(401, 'unauthorized', 'Send an API key in the Authorization header.', {
			'WWW-Authenticate': AUTHENTICATE_HEADER
		});
	}

	const match = BEARER_PATTERN.exec(header);
	let key: ApiKeyContext | null = null;

	if (match !== null) {
		key = authenticateApiKey(runtime.db, match[1]);
	}

	if (key === null) {
		throw new ApiError(401, 'unauthorized', 'The API key is not valid.', {
			'WWW-Authenticate': `${AUTHENTICATE_HEADER}, error="invalid_token"`
		});
	}

	return key;
}

export function apiContext(runtime: Runtime, key: ApiKeyContext): ApiRequestContext {
	const settings = loadSystemSettings(runtime.db);

	return {
		db: runtime.db,
		origin: runtime.env.ORIGIN,
		key,
		publicSiteEnabled: settings.publicSiteEnabled,
		defaultLanguage: defaultLanguageCode(runtime.db),
		languages: listPublicLanguages(runtime.db).filter(
			(language) => key.languages === null || key.languages.includes(language.code)
		)
	};
}

export function consumeRequestBudget(runtime: Runtime, key: ApiKeyContext, headers: Headers): void {
	const limit = key.rateLimitPerMinute ?? loadSystemSettings(runtime.db).defaultApiRateLimit;
	const decision = runtime.rateLimiter.consume(`api:${key.id}`, {
		windowMs: API_RATE_LIMIT_WINDOW_MS,
		max: limit
	});

	headers.set('RateLimit-Limit', String(limit));
	headers.set('RateLimit-Remaining', String(decision.remaining));
	headers.set('RateLimit-Reset', String(decision.resetSeconds));

	if (!decision.allowed) {
		throw new ApiError(429, 'rate_limited', 'Too many requests. Try again later.', {
			'Retry-After': String(decision.retryAfterSeconds)
		});
	}
}

function admit(runtime: Runtime, event: ApiEvent, headers: Headers): ApiRequestContext {
	rejectKeyInQuery(event.url);

	const key = authenticate(runtime, event.request.headers.get('authorization'));

	consumeRequestBudget(runtime, key, headers);

	return apiContext(runtime, key);
}

function refuse(runtime: Runtime, event: ApiEvent, error: unknown, headers: Headers): Response {
	if (error instanceof ApiError) {
		reportRejectedRequest(error);

		return apiErrorResponse(error, headers);
	}

	runtime.logger.error(
		{ err: error, requestId: event.locals.requestId },
		'The API request failed'
	);

	return apiErrorResponse(
		new ApiError(500, 'internal_error', 'The request could not be completed.'),
		headers
	);
}

export function handleApiRequest(
	runtime: Runtime,
	event: ApiEvent,
	respond: (context: ApiRequestContext, headers: Headers) => Response
): Response {
	const headers = new Headers();

	try {
		return respond(admit(runtime, event, headers), headers);
	} catch (error) {
		return refuse(runtime, event, error, headers);
	}
}

export function writeContext(runtime: Runtime, context: ApiRequestContext): ApiWriteContext {
	const { writeUserId } = context.key;

	if (writeUserId === null) {
		throw new ApiError(403, 'read_only_key', 'This API key can only read.');
	}

	const row = runtime.db.select().from(user).where(eq(user.id, writeUserId)).get();

	if (row === undefined || row.deactivatedAt !== null) {
		throw new ApiError(
			403,
			'write_user_inactive',
			'The user this API key writes as is no longer active.'
		);
	}

	return { ...context, actor: { ...row, role: 'author', canPublishDirectly: false } };
}

async function readJsonBody(request: Request): Promise<unknown> {
	const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();

	if (type !== 'application/json') {
		throw new ApiError(
			415,
			'unsupported_media_type',
			'Send the body as JSON with the header Content-Type: application/json.'
		);
	}

	const text = await request.text();

	if (text.length > API_WRITE_BODY_MAX_LENGTH) {
		throw new ApiError(413, 'body_too_large', 'The request body is too large.');
	}

	try {
		return JSON.parse(text);
	} catch {
		throw new ApiError(400, 'invalid_body', 'The request body is not valid JSON.');
	}
}

export function consumeWriteBudget(runtime: Runtime, context: ApiRequestContext): void {
	const decision = runtime.rateLimiter.consume(`api-write:${context.key.id}`, {
		windowMs: API_RATE_LIMIT_WINDOW_MS,
		max: API_WRITE_RATE_LIMIT_PER_MINUTE
	});

	if (!decision.allowed) {
		throw new ApiError(429, 'rate_limited', 'Too many writes. Try again later.', {
			'Retry-After': String(decision.retryAfterSeconds)
		});
	}
}

export async function handleApiCall(
	runtime: Runtime,
	event: ApiEvent,
	respond: (context: ApiRequestContext, headers: Headers, body: unknown) => Response
): Promise<Response> {
	const headers = new Headers();

	try {
		const context = admit(runtime, event, headers);

		return respond(context, headers, await readJsonBody(event.request));
	} catch (error) {
		return refuse(runtime, event, error, headers);
	}
}

export async function handleApiWrite(
	runtime: Runtime,
	event: ApiEvent,
	respond: (context: ApiWriteContext, headers: Headers, body: unknown) => Response
): Promise<Response> {
	const headers = new Headers();

	try {
		const context = writeContext(runtime, admit(runtime, event, headers));

		consumeWriteBudget(runtime, context);

		return respond(context, headers, await readJsonBody(event.request));
	} catch (error) {
		return refuse(runtime, event, error, headers);
	}
}

function reportRejectedRequest(error: ApiError): void {
	if (SECURITY_STATUSES.has(error.status) || error.code === 'key_in_query') {
		reportSecurityEvent({
			type: 'api_request_rejected',
			status: error.status,
			code: error.code
		});
	}
}

export function languageInScope(context: ApiRequestContext, value: string): string | null {
	const lower = value.toLowerCase();

	return (
		context.languages.find((language) => language.code.toLowerCase() === lower)?.code ?? null
	);
}
