import { fail } from '@sveltejs/kit';
import { getLocale } from '#lib/paraglide/runtime.js';
import { createAuthRequest } from '#lib/server/auth/auth-request.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import { confirmEmailChange, describeEmailChange } from '#lib/server/users/email-change.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	return { change: describeEmailChange(getRuntime().db, params.token) };
};

export const actions: Actions = {
	default: (event) => {
		const result = confirmEmailChange(
			getRuntime(),
			createAuthRequest(event),
			event.params.token,
			getLocale()
		);

		if (result !== 'changed') {
			return fail(400, { error: result });
		}

		return { changed: true };
	}
};
