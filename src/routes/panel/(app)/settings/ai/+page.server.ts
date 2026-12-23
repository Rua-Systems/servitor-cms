import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { AI_API_KEY_MAX_LENGTH, AI_MODEL_PATTERN } from '#lib/constants/ai.ts';
import { loadAiSettings, updateAiSettings } from '#lib/server/ai/ai-settings.ts';
import { requireActor } from '#lib/server/auth/actor.ts';
import { createAuthRequest } from '#lib/server/auth/auth-request.ts';
import { optionalCodeField, passwordField } from '#lib/server/auth/form-fields.ts';
import { readFormFields } from '#lib/server/http/form.ts';
import { requirePermission } from '#lib/server/permissions/permissions.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { Actions, PageServerLoad } from './$types';

const API_KEY_PATTERN = /^[\x21-\x7e]{20,}$/;

const checkbox = z
	.literal('on')
	.optional()
	.transform((value) => value === 'on');

const aiSchema = z.object({
	enabled: checkbox,
	model: z.string().trim().regex(AI_MODEL_PATTERN),
	apiKey: z
		.string()
		.trim()
		.max(AI_API_KEY_MAX_LENGTH)
		.refine((value) => value === '' || API_KEY_PATTERN.test(value))
		.default(''),
	removeKey: checkbox,
	password: passwordField,
	totpCode: optionalCodeField
});

export const load: PageServerLoad = ({ locals }) => {
	const { user } = requireActor(locals);

	requirePermission(user, 'settings.manage', null);

	return {
		ai: loadAiSettings(getRuntime().db),
		actorTwoFactorEnabled: user.twoFactorEnabled === true,
		limits: { apiKey: AI_API_KEY_MAX_LENGTH }
	};
};

export const actions: Actions = {
	default: async (event) => {
		const { user } = requireActor(event.locals);

		requirePermission(user, 'settings.manage', null);

		const form = aiSchema.safeParse(await readFormFields(event.request));

		if (!form.success) {
			return fail(400, { error: 'invalid_input' as const });
		}

		const { password, totpCode, enabled, model, removeKey } = form.data;
		let apiKey: string | null = null;

		if (form.data.apiKey !== '') {
			apiKey = form.data.apiKey;
		}

		const result = await updateAiSettings(
			getRuntime(),
			createAuthRequest(event),
			user,
			{ enabled, model, apiKey, removeKey },
			{ password, totpCode }
		);

		if (result === 'updated' || result === 'unchanged') {
			return { result };
		}

		return fail(400, { error: result });
	}
};
