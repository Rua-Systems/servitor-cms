import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { requireAccountActor } from '#lib/server/auth/actor.ts';
import { createAuthRequest } from '#lib/server/auth/auth-request.ts';
import { optionalCodeField, passwordField } from '#lib/server/auth/form-fields.ts';
import { changeOwnPassword } from '#lib/server/auth/password-change.ts';
import { readFormFields } from '#lib/server/http/form.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { Actions, PageServerLoad } from './$types';

const changePasswordSchema = z.object({
	currentPassword: passwordField,
	newPassword: passwordField,
	confirmPassword: z.string().max(1024),
	totpCode: optionalCodeField
});

export const load: PageServerLoad = ({ locals }) => {
	const { user } = requireAccountActor(locals);

	return {
		forced: user.mustChangePassword === true,
		twoFactorEnabled: user.twoFactorEnabled === true
	};
};

export const actions: Actions = {
	default: async (event) => {
		const { user } = requireAccountActor(event.locals);
		const form = changePasswordSchema.safeParse(await readFormFields(event.request));

		if (!form.success) {
			return fail(400, { error: 'invalid_input' as const });
		}

		if (form.data.newPassword !== form.data.confirmPassword) {
			return fail(400, { error: 'mismatch' as const });
		}

		const result = await changeOwnPassword(getRuntime(), createAuthRequest(event), user, {
			currentPassword: form.data.currentPassword,
			newPassword: form.data.newPassword,
			totpCode: form.data.totpCode
		});

		if (result === 'changed') {
			return { success: true };
		}

		if (result === 'rate_limited') {
			return fail(429, { error: result });
		}

		return fail(400, { error: result });
	}
};
