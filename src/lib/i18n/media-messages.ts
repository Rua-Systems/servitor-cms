import type { MediaUsageFilter, MediaUsageRole } from '#lib/constants/media.ts';
import { m } from '#lib/paraglide/messages.js';

export function mediaErrorMessage(error: string | undefined): string | null {
	switch (error) {
		case undefined:
			return null;
		case 'empty':
			return m.media_error_empty();
		case 'too_large':
			return m.media_error_too_large();
		case 'unsupported_type':
			return m.media_error_unsupported_type();
		case 'invalid_image':
			return m.media_error_invalid_image();
		case 'too_many_pixels':
			return m.media_error_too_many_pixels();
		case 'rate_limited':
			return m.common_rate_limited_generic();
		case 'in_use':
			return m.media_error_in_use();
		case 'not_found':
			return m.media_error_not_found();
		case 'animated':
			return m.media_error_animated();
		case 'unchanged':
			return m.media_error_unchanged();
		case 'too_small':
			return m.media_error_too_small();
		case 'invalid_input':
			return m.common_invalid_input();
		case 'unknown_language':
			return m.media_error_unknown_language();
		default:
			return m.media_error_generic();
	}
}

export function mediaUsageFilterLabel(usage: MediaUsageFilter): string {
	switch (usage) {
		case 'posts':
			return m.media_usage_posts();
		case 'cards':
			return m.media_usage_cards();
		case 'pages':
			return m.media_usage_pages();
		case 'unused':
			return m.media_usage_unused();
		default:
			return m.media_usage_any();
	}
}

export function mediaUsageRoleLabel(role: MediaUsageRole): string {
	switch (role) {
		case 'cover':
			return m.media_role_cover();
		case 'social':
			return m.media_role_social();
		case 'gallery':
			return m.media_role_gallery();
		default:
			return m.media_role_content();
	}
}
