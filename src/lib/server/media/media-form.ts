import { z } from 'zod';
import {
	MAX_MEDIA_ALT_TEXT_LENGTH,
	MEDIA_EDIT_LIMITS,
	MEDIA_EDIT_MIN_CROP,
	MEDIA_EDIT_ROTATIONS,
	MEDIA_USAGE_FILTERS
} from '../../constants/media';
import type { ContentLanguageView } from '../languages/languages.interfaces';
import type { ImageEdit } from './image-editing.interfaces';
import type {
	MediaAltTextInput,
	MediaItemView,
	MediaListFilters
} from './media-library.interfaces';

const MAX_PAGE = 100_000;

const pageSchema = z.coerce.number().int().min(1).max(MAX_PAGE);

const idSchema = z.uuid();

const altTextSchema = z.string().max(MAX_MEDIA_ALT_TEXT_LENGTH);

const usageSchema = z.enum(MEDIA_USAGE_FILTERS);

const CROP_TOLERANCE = 0.0001;

const fraction = z.coerce.number().min(0).max(1);

const checkbox = z
	.literal('on')
	.optional()
	.transform((value) => value === 'on');

const cropSchema = z
	.object({
		left: fraction,
		top: fraction,
		width: fraction.min(MEDIA_EDIT_MIN_CROP),
		height: fraction.min(MEDIA_EDIT_MIN_CROP)
	})
	.refine(
		(crop) =>
			crop.left + crop.width <= 1 + CROP_TOLERANCE &&
			crop.top + crop.height <= 1 + CROP_TOLERANCE
	);

const editSchema = z.object({
	rotation: z.coerce
		.number()
		.refine((value): value is (typeof MEDIA_EDIT_ROTATIONS)[number] =>
			MEDIA_EDIT_ROTATIONS.some((rotation) => rotation === value)
		),
	flipHorizontal: checkbox,
	flipVertical: checkbox,
	grayscale: checkbox,
	brightness: z.coerce
		.number()
		.min(MEDIA_EDIT_LIMITS.brightness.min)
		.max(MEDIA_EDIT_LIMITS.brightness.max),
	contrast: z.coerce
		.number()
		.min(MEDIA_EDIT_LIMITS.contrast.min)
		.max(MEDIA_EDIT_LIMITS.contrast.max),
	saturation: z.coerce
		.number()
		.min(MEDIA_EDIT_LIMITS.saturation.min)
		.max(MEDIA_EDIT_LIMITS.saturation.max)
});

export function readPageNumber(value: string | null): number {
	const parsed = pageSchema.safeParse(value ?? undefined);

	if (!parsed.success) {
		return 1;
	}

	return parsed.data;
}

export function readMediaId(value: string | undefined): string | null {
	const parsed = idSchema.safeParse(value);

	if (!parsed.success) {
		return null;
	}

	return parsed.data;
}

export function readAltTexts(
	fields: Record<string, string | undefined>,
	languages: ContentLanguageView[]
): MediaAltTextInput[] | null {
	const entries: MediaAltTextInput[] = [];

	for (const language of languages) {
		const parsed = altTextSchema.safeParse(fields[`alt:${language.code}`] ?? '');

		if (!parsed.success) {
			return null;
		}

		entries.push({ languageCode: language.code, altText: parsed.data });
	}

	return entries;
}

export function altTextFor(
	item: MediaItemView,
	languageCode: string,
	defaultLanguage: string | null
): string {
	const own = item.altTexts[languageCode];

	if (own !== undefined) {
		return own;
	}

	if (defaultLanguage !== null) {
		return item.altTexts[defaultLanguage] ?? '';
	}

	return '';
}

export function readMediaListFilters(params: URLSearchParams): MediaListFilters {
	const usage = usageSchema.safeParse(params.get('usage'));
	const filters: MediaListFilters = {
		usage: 'any',
		postId: readMediaId(params.get('post') ?? undefined)
	};

	if (usage.success) {
		filters.usage = usage.data;
	}

	return filters;
}

export function mediaListParams(
	filters: MediaListFilters,
	showAll: boolean
): Record<string, string> {
	const params: Record<string, string> = {};

	if (showAll) {
		params.scope = 'all';
	}

	if (filters.postId !== null) {
		params.post = filters.postId;
	} else if (filters.usage !== 'any') {
		params.usage = filters.usage;
	}

	return params;
}

export function readImageEdit(fields: Record<string, string | undefined>): ImageEdit | null {
	const parsed = editSchema.safeParse(fields);

	if (!parsed.success) {
		return null;
	}

	const edit: ImageEdit = { ...parsed.data, crop: null };

	if (fields.cropWidth === undefined || fields.cropWidth === '') {
		return edit;
	}

	const crop = cropSchema.safeParse({
		left: fields.cropLeft,
		top: fields.cropTop,
		width: fields.cropWidth,
		height: fields.cropHeight
	});

	if (!crop.success) {
		return null;
	}

	if (crop.data.width < 1 - CROP_TOLERANCE || crop.data.height < 1 - CROP_TOLERANCE) {
		edit.crop = crop.data;
	}

	return edit;
}
