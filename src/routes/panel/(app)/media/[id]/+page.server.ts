import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { requireActor } from '#lib/server/auth/actor.ts';
import { readFormFields } from '#lib/server/http/form.ts';
import { defaultLanguageCode, listEnabledLanguages } from '#lib/server/languages/languages.ts';
import { readAltTexts, readMediaId } from '#lib/server/media/media-form.ts';
import {
	deleteMedia,
	loadMediaItem,
	updateMediaAltTexts
} from '#lib/server/media/media-library.ts';
import { requirePermission } from '#lib/server/permissions/permissions.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

function libraryUser(event: Pick<RequestEvent, 'locals'>) {
	const { user } = requireActor(event.locals);

	requirePermission(user, 'media.upload', null);

	return user;
}

function mediaId(event: Pick<RequestEvent, 'params'>): string {
	const id = readMediaId(event.params.id);

	if (id === null) {
		error(404, 'Not found');
	}

	return id;
}

export const load: PageServerLoad = (event) => {
	const user = libraryUser(event);
	const { db } = getRuntime();
	const item = loadMediaItem(db, user, mediaId(event));

	if (item === null) {
		error(404, 'Not found');
	}

	let source: { id: string; width: number; height: number } | null = null;

	if (item.derivedFromId !== null) {
		const original = loadMediaItem(db, user, item.derivedFromId);

		if (original !== null) {
			source = { id: original.id, width: original.width, height: original.height };
		}
	}

	return {
		item,
		source,
		edited: event.url.searchParams.get('edited') === '1',
		languages: listEnabledLanguages(db),
		defaultLanguage: defaultLanguageCode(db)
	};
};

export const actions: Actions = {
	altTexts: async (event) => {
		const user = libraryUser(event);
		const runtime = getRuntime();
		const entries = readAltTexts(
			await readFormFields(event.request),
			listEnabledLanguages(runtime.db)
		);

		if (entries === null) {
			return fail(400, { error: 'invalid_input' as const });
		}

		const result = updateMediaAltTexts(runtime, user, mediaId(event), entries);

		if (result !== 'saved') {
			return fail(400, { error: result });
		}

		return { saved: true };
	},
	delete: async (event) => {
		const user = libraryUser(event);
		const result = await deleteMedia(getRuntime(), user, mediaId(event));

		if (result !== 'deleted') {
			return fail(400, { error: result });
		}

		redirect(303, `${resolve('panel/media')}?deleted=1`);
	}
};
