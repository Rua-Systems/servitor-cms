import { API_DRAFTS_PATH, API_PREFIX, CORS_MAX_AGE_SECONDS } from '../../constants/api';
import { MCP_PATH } from '../../constants/mcp';
import { reportSecurityEvent } from '../security/security-events';
import { ApiError, apiErrorResponse } from './api-errors';

const ALLOWED_METHODS = 'GET, HEAD, OPTIONS';

const WRITE_ROUTES: readonly { method: string; path: RegExp }[] = [
	{ method: 'POST', path: new RegExp(`^${API_DRAFTS_PATH}/?$`) },
	{ method: 'POST', path: new RegExp(`^${MCP_PATH}/?$`) },
	{ method: 'PUT', path: new RegExp(`^${API_DRAFTS_PATH}/[^/]+/[^/]+/?$`) }
];

const ALLOWED_HEADERS = 'Authorization, If-None-Match, If-Modified-Since';

const LOGGED_ORIGIN_MAX_LENGTH = 200;

const EXPOSED_HEADERS =
	'ETag, Last-Modified, RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset, Retry-After';

export function isApiPath(pathname: string): boolean {
	return pathname === API_PREFIX || pathname.startsWith(`${API_PREFIX}/`);
}

export function isReadMethod(method: string): boolean {
	return method === 'GET' || method === 'HEAD';
}

function writeMethods(pathname: string): string[] {
	return WRITE_ROUTES.filter((route) => route.path.test(pathname)).map((route) => route.method);
}

export function isAllowedMethod(method: string, pathname: string): boolean {
	return isReadMethod(method) || writeMethods(pathname).includes(method);
}

export function preflightResponse(
	allowedOrigin: string | null,
	requestOrigin: string | null = null
): Response {
	const headers = new Headers({ Vary: 'Origin' });

	if (allowedOrigin === null) {
		if (requestOrigin !== null) {
			reportSecurityEvent({
				type: 'cors_origin_rejected',
				origin: requestOrigin.slice(0, LOGGED_ORIGIN_MAX_LENGTH)
			});
		}

		return new Response(null, { status: 403, headers });
	}

	headers.set('Access-Control-Allow-Origin', allowedOrigin);
	headers.set('Access-Control-Allow-Methods', ALLOWED_METHODS);
	headers.set('Access-Control-Allow-Headers', ALLOWED_HEADERS);
	headers.set('Access-Control-Max-Age', String(CORS_MAX_AGE_SECONDS));

	return new Response(null, { status: 204, headers });
}

export function methodNotAllowedResponse(pathname: string): Response {
	return apiErrorResponse(
		new ApiError(405, 'method_not_allowed', 'This path does not accept this method.', {
			Allow: [ALLOWED_METHODS, ...writeMethods(pathname)].join(', ')
		})
	);
}

export function applyCorsHeaders(headers: Headers, allowedOrigin: string | null): void {
	headers.append('Vary', 'Origin');

	if (allowedOrigin === null) {
		return;
	}

	headers.set('Access-Control-Allow-Origin', allowedOrigin);
	headers.set('Access-Control-Expose-Headers', EXPOSED_HEADERS);
}
