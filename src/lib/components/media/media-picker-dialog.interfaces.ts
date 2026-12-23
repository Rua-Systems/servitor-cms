import type { MediaPickerItem } from '#lib/modules/interfaces/media.interfaces.ts';

export interface MediaPickerDialogProps {
	open: boolean;
	languageCode: string;
	onSelect: (item: MediaPickerItem) => void;
}
