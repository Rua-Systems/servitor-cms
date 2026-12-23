import { PANEL_ROUTES } from '#lib/constants/routes.ts';
import { createAuthRequest } from '#lib/server/auth/auth-request.ts';
import { signOut } from '#lib/server/auth/sessions.ts';
import { CLEAR_SITE_DATA } from '#lib/server/http/security-headers.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const actor = event.locals.user;

	if (actor !== null) {
		await signOut(getRuntime(), createAuthRequest(event), actor);
	}

	return new Response(null, {
		status: 303,
		headers: { Location: PANEL_ROUTES.login, 'Clear-Site-Data': CLEAR_SITE_DATA }
	});
};
