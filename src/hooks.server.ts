import { redirect } from '@sveltejs/kit';
import { building, dev } from '$app/env';

import {
	sequence,
	type Handle,
	type HandleServerError,
	type ServerInit
} from '@sveltejs/kit/hooks';

import { isDocsPath, isMediaPath, isPanelPath } from '#lib/constants/routes.ts';
import { contentUiLocale, resolveUiLocale } from '#lib/i18n/locale-resolution.ts';
import { getTextDirection } from '#lib/paraglide/runtime.js';
import { contentLanguageOfPath, isPublicPath } from '#lib/public/paths.ts';
import { isAllowedOrigin } from '#lib/server/api/cors.ts';
import {
	applyCorsHeaders,
	isAllowedMethod,
	isApiPath,
	methodNotAllowedResponse,
	preflightResponse
} from '#lib/server/api/cors-headers.ts';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { resolvePanelRedirect } from '#lib/server/auth/access-gate.ts';
import { createAuthRequest } from '#lib/server/auth/auth-request.ts';
import { loadActiveSession } from '#lib/server/auth/sessions.ts';
import { requiresTwoFactorEnrollment } from '#lib/server/auth/two-factor-policy.ts';
import { reportServerError } from '#lib/server/errors/server-error.ts';
import { notModifiedResponse } from '#lib/server/http/not-modified.ts';
import { applyPanelCachePolicy, applySecurityHeaders } from '#lib/server/http/security-headers.ts';
import {
	registerRequestLocaleStrategy,
	rememberRequestLocale
} from '#lib/server/i18n/request-locale.ts';
import {
	mirrorPreferenceCookies,
	readLocaleCookie,
	readThemeCookie
} from '#lib/server/preferences/preference-cookies.ts';
import { DEFAULT_THEME, loadPreferences, panelTheme } from '#lib/server/preferences/preferences.ts';
import { getLogger, getRuntime, startRuntime } from '#lib/server/runtime.ts';
import { dataPaths } from '#lib/server/operations/backup.ts';
import { markInstanceRunning } from '#lib/server/operations/instance.ts';
import { inMaintenance } from '#lib/server/operations/restart.ts';
import { startBackupScheduler } from '#lib/server/backups/backup-scheduler.ts';
import { startWebhookWorker } from '#lib/server/webhooks/delivery-worker.ts';
import { startScheduler } from '#lib/server/workflow/scheduler.ts';

registerRequestLocaleStrategy();

export const init: ServerInit = async () => {
	if (building) {
		return;
	}

	const runtime = await startRuntime();

	markInstanceRunning(dataPaths(runtime.env).dataDir);
	startScheduler(runtime);
	startWebhookWorker(runtime);
	startBackupScheduler(runtime);
};

const MAINTENANCE_RETRY_SECONDS = '15';

const INTERNAL_ERROR_STATUS = 500;

const handleMaintenance: Handle = ({ event, resolve }) => {
	if (!inMaintenance()) {
		return resolve(event);
	}

	return new Response('Servitor CMS is restarting to restore a backup. Try again in a moment.', {
		status: 503,
		headers: {
			'content-type': 'text/plain; charset=utf-8',
			'cache-control': 'no-store',
			'retry-after': MAINTENANCE_RETRY_SECONDS
		}
	});
};

const handleRequestContext: Handle = ({ event, resolve }) => {
	event.locals.requestId = crypto.randomUUID();
	event.locals.user = null;
	event.locals.session = null;
	event.locals.preferences = null;

	return resolve(event);
};

const handleSecurityHeaders: Handle = async ({ event, resolve }) => {
	const resolved = await resolve(event);
	const response = notModifiedResponse(event.request, resolved) ?? resolved;

	applySecurityHeaders(response.headers, !dev, event.url.pathname);
	applyPanelCachePolicy(response.headers, event.url.pathname);

	return response;
};

const handleApi: Handle = async ({ event, resolve }) => {
	if (!isApiPath(event.url.pathname)) {
		return resolve(event);
	}

	const requestOrigin = event.request.headers.get('origin');
	const allowedOrigin = isAllowedOrigin(getRuntime().db, requestOrigin);

	if (event.request.method === 'OPTIONS') {
		return preflightResponse(allowedOrigin, requestOrigin);
	}

	let response = methodNotAllowedResponse(event.url.pathname);

	if (isAllowedMethod(event.request.method, event.url.pathname)) {
		response = await resolve(event);
	}

	applyCorsHeaders(response.headers, allowedOrigin);

	return response;
};

const handleAuthentication: Handle = async ({ event, resolve }) => {
	if (
		isMediaPath(event.url.pathname) ||
		isPublicPath(event.url.pathname) ||
		isApiPath(event.url.pathname)
	) {
		return resolve(event);
	}

	const runtime = getRuntime();
	const current = await loadActiveSession(runtime, createAuthRequest(event));

	if (current) {
		const preferences = loadPreferences(runtime.db, current.user.id);

		event.locals.user = current.user;
		event.locals.session = current.session;
		event.locals.preferences = preferences;
		mirrorPreferenceCookies(event.cookies, preferences, event.url.protocol === 'https:');
	}

	return resolve(event);
};

const handleLocale: Handle = ({ event, resolve }) => {
	const contentLanguage = contentLanguageOfPath(event.url.pathname);
	let locale = resolveUiLocale({
		preference: event.locals.preferences?.uiLocale ?? null,
		cookie: readLocaleCookie(event.cookies, event.url.protocol === 'https:'),
		acceptLanguage: event.request.headers.get('accept-language')
	});

	if (contentLanguage !== null) {
		locale = contentUiLocale(contentLanguage);
	}

	rememberRequestLocale(event.request, locale);

	return resolve(event);
};

const handleParaglide: Handle = ({ event, resolve }) => {
	return paraglideMiddleware(event.request, ({ locale }) => {
		return resolve(event, {
			transformPageChunk: ({ html }) => {
				return html
					.replace('%paraglide.lang%', locale)
					.replace('%paraglide.dir%', getTextDirection(locale));
			}
		});
	});
};

const handleTheme: Handle = ({ event, resolve }) => {
	let theme = DEFAULT_THEME;

	if (isPanelPath(event.url.pathname) || isDocsPath(event.url.pathname)) {
		theme = panelTheme(
			event.locals.preferences,
			readThemeCookie(event.cookies, event.url.protocol === 'https:')
		);
	}

	return resolve(event, {
		transformPageChunk: ({ html }) => {
			return html
				.replace('%servitor.palette%', theme.palette)
				.replace('%servitor.mode%', theme.mode);
		}
	});
};

const handlePanelAccess: Handle = ({ event, resolve }) => {
	const { db } = getRuntime();
	const user = event.locals.user;
	const target = resolvePanelRedirect({
		pathname: event.url.pathname,
		signedIn: user !== null,
		mustChangePassword: user?.mustChangePassword === true,
		twoFactorEnrollmentRequired: requiresTwoFactorEnrollment(db, user)
	});

	if (target !== null) {
		redirect(303, target);
	}

	return resolve(event);
};

export const handle: Handle = sequence(
	handleRequestContext,
	handleSecurityHeaders,
	handleMaintenance,
	handleApi,
	handleAuthentication,
	handleLocale,
	handleParaglide,
	handleTheme,
	handlePanelAccess
);

export const handleError: HandleServerError = (caught) => {
	let status = INTERNAL_ERROR_STATUS;

	if (caught.kind !== 'unknown') {
		status = caught.error.status;
	}

	return reportServerError(
		{
			error: caught.error,
			expected: caught.kind === 'app',
			status,
			requestId: caught.event.locals.requestId,
			method: caught.event.request.method,
			routeId: caught.event.route.id
		},
		getLogger()
	);
};
