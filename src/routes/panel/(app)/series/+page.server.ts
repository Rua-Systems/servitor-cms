import { fail } from '@sveltejs/kit';
import { requireActor } from '#lib/server/auth/actor.ts';
import { createAuthRequest } from '#lib/server/auth/auth-request.ts';
import { createSeries, listSeries } from '#lib/server/series/series.ts';
import { readSeriesTranslations } from '#lib/server/series/series-form.ts';
import { readFormFields } from '#lib/server/http/form.ts';
import { defaultLanguageCode, listContentLanguages } from '#lib/server/languages/languages.ts';
import { requirePermission } from '#lib/server/permissions/permissions.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const { user } = requireActor(locals);

	requirePermission(user, 'series.manage', null);

	const { db } = getRuntime();

	return {
		series: listSeries(db),
		languages: listContentLanguages(db),
		defaultLanguage: defaultLanguageCode(db)
	};
};

export const actions: Actions = {
	create: async (event) => {
		const { user } = requireActor(event.locals);

		requirePermission(user, 'series.manage', null);

		const runtime = getRuntime();
		const translations = readSeriesTranslations(
			await readFormFields(event.request),
			listContentLanguages(runtime.db)
		);

		if (translations === null) {
			return fail(400, { error: 'invalid_input' as const, languageCode: null });
		}

		const result = createSeries(runtime, createAuthRequest(event), user, translations);

		if (result.status === 'saved') {
			return { created: true };
		}

		if ('languageCode' in result) {
			return fail(400, { error: result.status, languageCode: result.languageCode });
		}

		return fail(400, { error: result.status, languageCode: null });
	}
};
