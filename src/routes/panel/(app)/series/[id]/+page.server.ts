import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { PANEL_ROUTES } from '#lib/constants/routes.ts';
import { requireActor } from '#lib/server/auth/actor.ts';
import { createAuthRequest } from '#lib/server/auth/auth-request.ts';
import { deleteSeries, findSeries, updateSeries } from '#lib/server/series/series.ts';
import { readSeriesTranslations } from '#lib/server/series/series-form.ts';
import { readFormFields } from '#lib/server/http/form.ts';
import { defaultLanguageCode, listContentLanguages } from '#lib/server/languages/languages.ts';
import { requirePermission } from '#lib/server/permissions/permissions.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

const seriesIdSchema = z.uuid();

function manager(event: Pick<RequestEvent, 'locals'>) {
	const { user } = requireActor(event.locals);

	requirePermission(user, 'series.manage', null);

	return user;
}

function seriesId(event: Pick<RequestEvent, 'params'>): string {
	const parsed = seriesIdSchema.safeParse(event.params.id);

	if (!parsed.success) {
		error(404, 'Not found');
	}

	return parsed.data;
}

export const load: PageServerLoad = (event) => {
	manager(event);

	const { db } = getRuntime();
	const series = findSeries(db, seriesId(event));

	if (series === null) {
		error(404, 'Not found');
	}

	return {
		series,
		languages: listContentLanguages(db),
		defaultLanguage: defaultLanguageCode(db)
	};
};

export const actions: Actions = {
	update: async (event) => {
		const user = manager(event);
		const id = seriesId(event);
		const runtime = getRuntime();
		const translations = readSeriesTranslations(
			await readFormFields(event.request),
			listContentLanguages(runtime.db)
		);

		if (translations === null) {
			return fail(400, { error: 'invalid_input' as const, languageCode: null });
		}

		const result = updateSeries(runtime, createAuthRequest(event), user, id, translations);

		if (result.status === 'not_found') {
			error(404, 'Not found');
		}

		if (result.status === 'saved') {
			return { saved: true };
		}

		if ('languageCode' in result) {
			return fail(400, { error: result.status, languageCode: result.languageCode });
		}

		return fail(400, { error: result.status, languageCode: null });
	},
	delete: async (event) => {
		const user = manager(event);
		const result = deleteSeries(getRuntime(), createAuthRequest(event), user, seriesId(event));

		if (result === 'not_found') {
			error(404, 'Not found');
		}

		if (result === 'in_use') {
			return fail(400, { error: result, languageCode: null });
		}

		redirect(303, PANEL_ROUTES.series);
	}
};
