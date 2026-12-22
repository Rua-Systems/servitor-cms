import { defineEnvVars } from '@sveltejs/kit/env';

function passedOnUnchecked(value: string | undefined): string | undefined {
	return value;
}

export const variables = defineEnvVars({
	ORIGIN: { schema: passedOnUnchecked },
	BETTER_AUTH_SECRET: { schema: passedOnUnchecked },
	BETTER_AUTH_SECRET_FILE: { schema: passedOnUnchecked },
	BETTER_AUTH_PREVIOUS_SECRETS: { schema: passedOnUnchecked },
	BETTER_AUTH_PREVIOUS_SECRETS_FILE: { schema: passedOnUnchecked },
	DATABASE_PATH: { schema: passedOnUnchecked },
	UPLOADS_DIR: { schema: passedOnUnchecked },
	FOUNDER_EMAIL: { schema: passedOnUnchecked },
	FOUNDER_NAME: { schema: passedOnUnchecked },
	FOUNDER_PASSWORD: { schema: passedOnUnchecked },
	FOUNDER_PASSWORD_FILE: { schema: passedOnUnchecked },
	DEFAULT_CONTENT_LANGUAGE: { schema: passedOnUnchecked },
	SMTP_HOST: { schema: passedOnUnchecked },
	SMTP_PORT: { schema: passedOnUnchecked },
	SMTP_USER: { schema: passedOnUnchecked },
	SMTP_PASSWORD: { schema: passedOnUnchecked },
	SMTP_PASSWORD_FILE: { schema: passedOnUnchecked },
	SMTP_FROM: { schema: passedOnUnchecked },
	SMTP_SECURE: { schema: passedOnUnchecked },
	WEBHOOK_ALLOW_PRIVATE: { schema: passedOnUnchecked },
	ADDRESS_HEADER: { schema: passedOnUnchecked },
	XFF_DEPTH: { schema: passedOnUnchecked },
	LOG_LEVEL: { schema: passedOnUnchecked }
});
