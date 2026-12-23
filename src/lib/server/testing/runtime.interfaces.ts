import type { TranslationOutcome, TranslationRequest } from '../ai/translator.interfaces';
import type { USER_ROLES } from '../../constants/users';

export interface TestRuntimeOptions {
	mail?: boolean;
	origin?: string;
}

export interface TestUserInput {
	email: string;
	password: string;
	role?: (typeof USER_ROLES)[number];
	name?: string;
	mustChangePassword?: boolean;
}

export interface FakeTranslations {
	requests: TranslationRequest[];
	next: TranslationOutcome | null;
}
