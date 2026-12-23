import { error, fail } from '@sveltejs/kit';
import { API_KEY_NAME_MAX_LENGTH } from '#lib/constants/api.ts';
import { readApiKeyConfirmation, readApiKeyForm } from '#lib/server/api/api-key-form.ts';
import { canWriteAs, createApiKey, listApiKeys, revokeApiKey } from '#lib/server/api/api-keys.ts';
import { requireActor } from '#lib/server/auth/actor.ts';
import { createAuthRequest } from '#lib/server/auth/auth-request.ts';
import { listCategories } from '#lib/server/categories/categories.ts';
import { defaultLanguageCode, listContentLanguages } from '#lib/server/languages/languages.ts';
import { requirePermission } from '#lib/server/permissions/permissions.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import { API_RATE_LIMIT_RANGE, loadSystemSettings } from '#lib/server/settings/system-settings.ts';
import { listManagedUsers } from '#lib/server/users/user-management.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const { user } = requireActor(locals);

	requirePermission(user, 'api_key.manage', null);

	const { db } = getRuntime();
	const defaultLanguage = defaultLanguageCode(db);

	return {
		keys: listApiKeys(db),
		languages: listContentLanguages(db).map((language) => ({
			code: language.code,
			name: language.nativeName
		})),
		categories: listCategories(db).map((category) => ({
			id: category.id,
			name:
				category.translations.find((entry) => entry.languageCode === defaultLanguage)
					?.name ??
				category.translations[0]?.name ??
				category.id
		})),
		writers: listManagedUsers(db)
			.filter((entry) => entry.status === 'active' && canWriteAs(user, entry))
			.map((entry) => ({ value: entry.id, label: `${entry.name} (${entry.email})` })),
		defaultRateLimit: loadSystemSettings(db).defaultApiRateLimit,
		actorTwoFactorEnabled: user.twoFactorEnabled === true,
		limits: { name: API_KEY_NAME_MAX_LENGTH, rateLimit: API_RATE_LIMIT_RANGE }
	};
};

export const actions: Actions = {
	create: async (event) => {
		const { user } = requireActor(event.locals);

		requirePermission(user, 'api_key.manage', null);

		const form = readApiKeyForm(await event.request.formData());

		if (form.status !== 'ok') {
			return fail(400, { error: form.status });
		}

		const result = await createApiKey(
			getRuntime(),
			createAuthRequest(event),
			user,
			form.input,
			form.confirmation
		);

		if (result.status !== 'created') {
			return fail(400, { error: result.status });
		}

		return { created: { name: form.input.name, key: result.key } };
	},
	revoke: async (event) => {
		const { user } = requireActor(event.locals);

		requirePermission(user, 'api_key.manage', null);

		const form = readApiKeyConfirmation(await event.request.formData());

		if (form === null) {
			return fail(400, { error: 'invalid_input' as const });
		}

		const result = await revokeApiKey(
			getRuntime(),
			createAuthRequest(event),
			user,
			form.id,
			form.confirmation
		);

		if (result === 'not_found') {
			error(404, 'Not found');
		}

		if (result !== 'revoked') {
			return fail(400, { error: result });
		}

		return { revoked: true };
	}
};
