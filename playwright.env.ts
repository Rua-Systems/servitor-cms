const DEFAULT_E2E_PORT = '4173';

export const E2E_PORT_VARIABLE = 'SERVITOR_E2E_PORT';

export const E2E_PORT = process.env[E2E_PORT_VARIABLE] ?? DEFAULT_E2E_PORT;

export const E2E_ORIGIN = `http://127.0.0.1:${E2E_PORT}`;

export const E2E_DATA_DIR_VARIABLE = 'SERVITOR_E2E_DATA_DIR';

export const E2E_FOUNDER = {
	email: 'founder@example.com',
	name: 'E2E Founder',
	password: 'e2e-Founder-Passphrase-2026',
	rotatedPassword: 'e2e-Rotated-Passphrase-2026'
} as const;
