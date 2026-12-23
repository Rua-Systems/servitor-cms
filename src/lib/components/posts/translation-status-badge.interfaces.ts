import type { TranslationStatus } from '#lib/constants/content.ts';

export interface TranslationStatusBadgeProps {
	status: TranslationStatus;
	pendingChanges?: boolean;
}
