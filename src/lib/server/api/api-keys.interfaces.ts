import type { UserRole } from '../../constants/users';
import type { ReauthenticationResult } from '../auth/reauthentication.interfaces';

export interface WriteUserCandidate {
	id: string;
	role: UserRole;
}

export interface ApiKeyInput {
	name: string;
	languages: string[] | null;
	categories: string[] | null;
	expiresAt: Date | null;
	rateLimitPerMinute: number | null;
	writeUserId: string | null;
}

export type ApiKeyCreateResult =
	| { status: 'created'; id: string; key: string }
	| { status: Exclude<ReauthenticationResult, 'verified'> }
	| { status: 'unknown_language' | 'unknown_category' | 'invalid_expiry' | 'unknown_user' };

export type ApiKeyRevokeResult =
	'revoked' | 'not_found' | 'already_revoked' | Exclude<ReauthenticationResult, 'verified'>;

export type ApiKeyStatus = 'active' | 'expired' | 'revoked';

export interface ApiKeyView {
	id: string;
	name: string;
	prefix: string;
	status: ApiKeyStatus;
	languages: string[] | null;
	categories: string[] | null;
	rateLimitPerMinute: number | null;
	expiresAt: Date | null;
	lastUsedAt: Date | null;
	revokedAt: Date | null;
	createdAt: Date;
	createdByName: string;
	writeUserName: string | null;
}

export interface ApiKeyContext {
	id: string;
	rateLimitPerMinute: number | null;
	languages: string[] | null;
	categories: string[] | null;
	writeUserId: string | null;
}
