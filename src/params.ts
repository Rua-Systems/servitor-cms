import { defineParams } from '@sveltejs/kit/params';
import { ARCHIVE_NAME_PATTERN } from '#lib/constants/backups.ts';

function matchArchive(param: string): string | undefined {
	if (ARCHIVE_NAME_PATTERN.test(param)) {
		return param;
	}

	return undefined;
}

export const params = defineParams({
	archive: matchArchive
});
