import { defineParams } from '@sveltejs/kit/params';
import { ARCHIVE_NAME_PATTERN } from '#lib/constants/backups.ts';

const matchArchive = (param: string) => ARCHIVE_NAME_PATTERN.test(param);

export const params = defineParams({
	archive: (param) => (matchArchive(param) ? param : undefined)
});
