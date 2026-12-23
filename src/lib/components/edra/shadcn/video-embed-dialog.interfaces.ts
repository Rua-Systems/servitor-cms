import type { VideoEmbedReference } from '#lib/modules/interfaces/content.interfaces.ts';

export interface VideoEmbedDialogProps {
	open: boolean;
	onInsert: (reference: VideoEmbedReference) => void;
}
