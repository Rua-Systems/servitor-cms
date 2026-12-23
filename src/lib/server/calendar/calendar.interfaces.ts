import type { TranslationStatus } from '../../constants/content';
import type { PostKind } from '../posts/posts.interfaces';

export interface CalendarMonth {
	year: number;
	month: number;
}

export interface CalendarEntry {
	translationId: string;
	postId: string;
	languageCode: string;
	kind: PostKind;
	status: TranslationStatus;
	at: Date | null;
	title: string;
	ownerName: string;
	own: boolean;
	hidden: boolean;
}

export interface CalendarUndated {
	items: CalendarEntry[];
	total: number;
}
