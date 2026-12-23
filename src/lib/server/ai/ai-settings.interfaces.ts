import type { ReauthenticationFailure } from '../auth/two-factor-settings.interfaces';

export interface AiSettingsView {
	enabled: boolean;
	model: string;
	hasKey: boolean;
}

export interface AiSettingsInput {
	enabled: boolean;
	model: string;
	apiKey: string | null;
	removeKey: boolean;
}

export type AiSettingsUpdateResult =
	'updated' | 'unchanged' | 'key_required' | ReauthenticationFailure;

export type AiCredentials =
	| { status: 'ready'; apiKey: string; model: string }
	| { status: 'disabled' }
	| { status: 'key_unreadable' };
