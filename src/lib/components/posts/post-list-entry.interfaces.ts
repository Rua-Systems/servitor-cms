import type { TranslationStatus } from '#lib/constants/content.ts';

export interface PostListEntryTranslation {
	id: string;
	languageCode: string;
	status: TranslationStatus;
	title: string;
	hasPendingChanges: boolean;
}

export interface PostListEntryItem {
	id: string;
	hiddenByModerator: boolean;
	translations: PostListEntryTranslation[];
	views: number;
	updatedAt: Date;
}

export interface PostListEntryLanguage {
	code: string;
	nativeName: string;
}

export interface PostListEntryProps {
	item: PostListEntryItem;
	languages: PostListEntryLanguage[];
	detail?: string;
}
