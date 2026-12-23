import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AI_DEFAULT_MODEL } from '../../constants/ai';
import type { AuthUser } from '../auth/auth';
import { aiSettings, auditLog } from '../db/schema';
import { TestCookieJar } from '../testing/cookie-jar';
import { createTestRuntime } from '../testing/runtime';
import { aiCredentials, loadAiSettings, updateAiSettings } from './ai-settings';
import type { AiSettingsInput } from './ai-settings.interfaces';

const PASSWORD = 'Kx7-quiet-harbor-19';

const KEY = 'test-key-that-is-not-a-real-credential-0001';

let harness: ReturnType<typeof createTestRuntime>;

let founder: AuthUser;

let jar: TestCookieJar;

let address = 0;

function save(input: Partial<AiSettingsInput>, password = PASSWORD, actor = founder) {
	address += 1;

	return updateAiSettings(
		harness.runtime,
		harness.request(jar, `198.51.100.${address}`),
		actor,
		{ enabled: false, model: AI_DEFAULT_MODEL, apiKey: null, removeKey: false, ...input },
		{ password, totpCode: null }
	);
}

function storedCiphertext(): string | null {
	return harness.runtime.db.select().from(aiSettings).get()?.apiKeyCiphertext ?? null;
}

beforeEach(async () => {
	harness = createTestRuntime();
	address = 0;
	await harness.createUser({ email: 'founder@example.com', password: PASSWORD, role: 'founder' });
	await harness.createUser({ email: 'admin@example.com', password: PASSWORD, role: 'admin' });

	const session = await harness.signIn('founder@example.com', PASSWORD);

	founder = session.actor;
	jar = session.jar;
});

afterEach(() => {
	harness.dispose();
});

describe('the AI settings', () => {
	it('start off, without a key', () => {
		expect(loadAiSettings(harness.runtime.db)).toEqual({
			enabled: false,
			model: AI_DEFAULT_MODEL,
			hasKey: false
		});
		expect(aiCredentials(harness.runtime)).toEqual({ status: 'disabled' });
	});

	it('are changed only by a founder who confirms with the password', async () => {
		const admin = (await harness.signIn('admin@example.com', PASSWORD)).actor;

		await expect(save({ enabled: true, apiKey: KEY }, PASSWORD, admin)).rejects.toThrow();
		expect(await save({ enabled: true, apiKey: KEY }, 'not-the-password')).toBe(
			'invalid_password'
		);
		expect(storedCiphertext()).toBeNull();
		expect(await save({ enabled: true, apiKey: KEY })).toBe('updated');
		expect(loadAiSettings(harness.runtime.db)).toEqual({
			enabled: true,
			model: AI_DEFAULT_MODEL,
			hasKey: true
		});
	});

	it('cannot be turned on without a key', async () => {
		expect(await save({ enabled: true })).toBe('key_required');
		expect(await save({ enabled: true, apiKey: KEY })).toBe('updated');
		expect(await save({ enabled: true, removeKey: true })).toBe('key_required');
		expect(loadAiSettings(harness.runtime.db).hasKey).toBe(true);
	});

	it('store the key encrypted and keep it out of the audit log', async () => {
		expect(await save({ enabled: true, apiKey: KEY, model: 'claude-sonnet-5-6' })).toBe(
			'updated'
		);

		const entry = harness.runtime.db
			.select()
			.from(auditLog)
			.where(eq(auditLog.action, 'ai.settings_updated'))
			.get();

		expect(storedCiphertext()).not.toContain(KEY);
		expect(JSON.stringify(entry)).not.toContain(KEY);
		expect(entry?.details).toEqual({ enabled: true, model: 'claude-sonnet-5-6', key: 'set' });
		expect(aiCredentials(harness.runtime)).toEqual({
			status: 'ready',
			apiKey: KEY,
			model: 'claude-sonnet-5-6'
		});
	});

	it('keep the key when the form leaves it empty, and ask for nothing when nothing changes', async () => {
		expect(await save({ enabled: true, apiKey: KEY })).toBe('updated');

		const before = storedCiphertext();

		expect(await save({ enabled: true }, 'not-the-password')).toBe('unchanged');
		expect(await save({ enabled: true, model: 'claude-haiku-5-5' })).toBe('updated');
		expect(storedCiphertext()).toBe(before);
		expect(aiCredentials(harness.runtime)).toMatchObject({ apiKey: KEY });
	});

	it('remove the key together with turning the feature off', async () => {
		expect(await save({ enabled: true, apiKey: KEY })).toBe('updated');
		expect(await save({ enabled: false, removeKey: true })).toBe('updated');
		expect(storedCiphertext()).toBeNull();
		expect(aiCredentials(harness.runtime)).toEqual({ status: 'disabled' });
	});

	it('report a key that can no longer be opened instead of failing', async () => {
		expect(await save({ enabled: true, apiKey: KEY })).toBe('updated');
		harness.runtime.db
			.update(aiSettings)
			.set({ apiKeyCiphertext: 'v2.1.AAAA.BBBB.CCCC' })
			.where(eq(aiSettings.id, 1))
			.run();

		expect(aiCredentials(harness.runtime)).toEqual({ status: 'key_unreadable' });
	});
});
