import { json } from '@sveltejs/kit';
import { requireActor } from '#lib/server/auth/actor.ts';
import { requireBackupAccess } from '#lib/server/backups/backup-access.ts';
import { backupJobs } from '#lib/server/backups/backup-jobs.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	const { user } = requireActor(locals);

	requireBackupAccess(user);

	const { current } = backupJobs(getRuntime()).state();

	return json({ running: current !== null }, { headers: { 'cache-control': 'no-store' } });
};
