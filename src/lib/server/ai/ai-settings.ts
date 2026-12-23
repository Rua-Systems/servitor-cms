import { eq } from 'drizzle-orm';
import { AI_DEFAULT_MODEL } from '../../constants/ai';
import { recordAuditEntry } from '../audit/audit-log';
import type { AuthUser } from '../auth/auth';
import type { AuthRequest } from '../auth/auth-request.interfaces';
import { reauthenticate } from '../auth/reauthentication';
import type { ProtectedActionInput } from '../auth/two-factor-settings.interfaces';
import type { DatabaseExecutor } from '../db';
import { aiSettings } from '../db/schema';
import { requirePermission } from '../permissions/permissions';
import type { Runtime } from '../runtime.interfaces';
import { secretKeys } from '../security/secret-keys';
import { decryptSecret, encryptSecret } from '../webhooks/secret-box';
import type {
	AiCredentials,
	AiSettingsInput,
	AiSettingsUpdateResult,
	AiSettingsView
} from './ai-settings.interfaces';

type KeyChange = 'set' | 'cleared' | 'unchanged';

function storedSettings(db: DatabaseExecutor) {
	return db.select().from(aiSettings).where(eq(aiSettings.id, 1)).get() ?? null;
}

export function loadAiSettings(db: DatabaseExecutor): AiSettingsView {
	const row = storedSettings(db);

	if (row === null) {
		return { enabled: false, model: AI_DEFAULT_MODEL, hasKey: false };
	}

	return { enabled: row.enabled, model: row.model, hasKey: row.apiKeyCiphertext !== null };
}

export function aiCredentials(runtime: Runtime): AiCredentials {
	const row = storedSettings(runtime.db);

	if (row === null || !row.enabled || row.apiKeyCiphertext === null) {
		return { status: 'disabled' };
	}

	const apiKey = decryptSecret(row.apiKeyCiphertext, secretKeys(runtime.env));

	if (apiKey === null) {
		return { status: 'key_unreadable' };
	}

	return { status: 'ready', apiKey, model: row.model };
}

function keyChange(current: AiSettingsView, input: AiSettingsInput): KeyChange {
	if (input.apiKey !== null) {
		return 'set';
	}

	if (input.removeKey && current.hasKey) {
		return 'cleared';
	}

	return 'unchanged';
}

function nextCiphertext(
	runtime: Runtime,
	change: KeyChange,
	input: AiSettingsInput
): string | null | undefined {
	if (change === 'set' && input.apiKey !== null) {
		return encryptSecret(input.apiKey, secretKeys(runtime.env));
	}

	if (change === 'cleared') {
		return null;
	}

	return undefined;
}

export async function updateAiSettings(
	runtime: Runtime,
	request: AuthRequest,
	actor: AuthUser,
	input: AiSettingsInput,
	confirmation: ProtectedActionInput
): Promise<AiSettingsUpdateResult> {
	requirePermission(actor, 'settings.manage', null);

	const current = loadAiSettings(runtime.db);
	const change = keyChange(current, input);
	const willHaveKey = change === 'set' || (current.hasKey && change !== 'cleared');

	if (input.enabled && !willHaveKey) {
		return 'key_required';
	}

	if (
		change === 'unchanged' &&
		current.enabled === input.enabled &&
		current.model === input.model
	) {
		return 'unchanged';
	}

	const verification = await reauthenticate(runtime, request, actor, confirmation);

	if (verification !== 'verified') {
		return verification;
	}

	const values = {
		enabled: input.enabled,
		model: input.model,
		apiKeyCiphertext: nextCiphertext(runtime, change, input),
		updatedBy: actor.id,
		updatedAt: new Date()
	};

	runtime.db.transaction((tx) => {
		tx.insert(aiSettings)
			.values({ id: 1, ...values })
			.onConflictDoUpdate({ target: aiSettings.id, set: values })
			.run();
		recordAuditEntry(tx, {
			actorType: 'user',
			actorId: actor.id,
			action: 'ai.settings_updated',
			targetType: 'settings',
			details: { enabled: input.enabled, model: input.model, key: change },
			ip: request.ip,
			userAgent: request.userAgent
		});
	});

	return 'updated';
}
