import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { requireActor } from '#lib/server/auth/actor.ts';
import { readFormFields } from '#lib/server/http/form.ts';
import { editMedia } from '#lib/server/media/media-editing.ts';
import { readImageEdit, readMediaId } from '#lib/server/media/media-form.ts';
import { loadMediaItem } from '#lib/server/media/media-library.ts';
import { requirePermission } from '#lib/server/permissions/permissions.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

function editableItem(event: Pick<RequestEvent, 'locals' | 'params'>) {
	const { user } = requireActor(event.locals);

	requirePermission(user, 'media.upload', null);

	const id = readMediaId(event.params.id);

	if (id === null) {
		error(404, 'Not found');
	}

	const item = loadMediaItem(getRuntime().db, user, id);

	if (item === null) {
		error(404, 'Not found');
	}

	requirePermission(user, 'media.edit', { ownerId: item.ownerId });

	return { user, item };
}

export const load: PageServerLoad = (event) => {
	const { item } = editableItem(event);

	if (item.animated) {
		redirect(303, resolve(`panel/media/${item.id}`));
	}

	return { item: { id: item.id, width: item.width, height: item.height } };
};

export const actions: Actions = {
	default: async (event) => {
		const { user, item } = editableItem(event);
		const edit = readImageEdit(await readFormFields(event.request));

		if (edit === null) {
			return fail(400, { error: 'invalid_input' as const });
		}

		const result = await editMedia(getRuntime(), user, item.id, edit);

		if (result.status !== 'created') {
			return fail(400, { error: result.status });
		}

		redirect(303, `${resolve(`panel/media/${result.id}`)}?edited=1`);
	}
};
