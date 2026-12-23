import type { TranslationStatus } from '#lib/constants/content.ts';

export interface PostListToolbarProps {
	search: string;
	status: TranslationStatus | null;
	showAll: boolean;
	canListAll: boolean;
	scopeLabel: string;
	mineLabel: string;
	allLabel: string;
}
