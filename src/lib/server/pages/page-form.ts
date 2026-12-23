import { z } from 'zod';
import { PAGE_MENU_ORDER_MAX } from '../../constants/pages';
import type { PageSettingsInput } from './pages.interfaces';

const settingsSchema = z.object({
	coverMediaId: z.union([z.literal(''), z.uuid()]).default(''),
	menuOrder: z
		.union([
			z.literal(''),
			z
				.string()
				.regex(/^[0-9]{1,4}$/)
				.transform(Number)
				.pipe(z.number().max(PAGE_MENU_ORDER_MAX))
		])
		.default('')
});

export function readPageSettings(
	fields: Record<string, string | undefined>
): PageSettingsInput | null {
	const parsed = settingsSchema.safeParse(fields);

	if (!parsed.success) {
		return null;
	}

	let coverMediaId: string | null = null;
	let menuOrder: number | null = null;

	if (parsed.data.coverMediaId !== '') {
		coverMediaId = parsed.data.coverMediaId;
	}

	if (parsed.data.menuOrder !== '') {
		menuOrder = parsed.data.menuOrder;
	}

	return { coverMediaId, menuOrder };
}
