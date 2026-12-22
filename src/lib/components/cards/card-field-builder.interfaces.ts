import type { CardFieldKind } from '#lib/constants/cards.ts';
import type { CardFieldDefinition } from '#lib/modules/interfaces/cards.interfaces.ts';

export interface CardFieldBuilderProps {
	fields: CardFieldDefinition[];
}

export interface CardFieldRow {
	id: string;
	key: string;
	keyEdited: boolean;
	label: string;
	kind: CardFieldKind;
	required: boolean;
	translatable: boolean;
	optionsText: string;
	currency: string;
}
