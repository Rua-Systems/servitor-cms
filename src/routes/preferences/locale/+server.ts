import { error, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { UI_LOCALES } from '#lib/constants/preferences.ts';
import { PANEL_ROUTES } from '#lib/constants/routes.ts';
import { readFormFields } from '#lib/server/http/form.ts';
import { sameOriginPath } from '#lib/server/http/redirect-target.ts';
import { can } from '#lib/server/permissions/permissions.ts';
import { writeLocaleCookie } from '#lib/server/preferences/preference-cookies.ts';
import { setUiLocale } from '#lib/server/preferences/preferences.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { RequestHandler } from './$types';

const localeSchema = z.object({
	locale: z.enum(UI_LOCALES),
	redirectTo: z.string().max(2048).optional()
});

export const POST: RequestHandler = async (event) => {
	const form = localeSchema.safeParse(await readFormFields(event.request));

	if (!form.success) {
		error(400, { message: 'Invalid language' });
	}

	const user = event.locals.user;

	if (user !== null && can(user, 'account.manage', null)) {
		setUiLocale(getRuntime().db, user.id, form.data.locale);
	}

	writeLocaleCookie(event.cookies, form.data.locale, event.url.protocol === 'https:');
	redirect(303, sameOriginPath(form.data.redirectTo, event.url, PANEL_ROUTES.login));
};
