import { requireActor } from '#lib/server/auth/actor.ts';
import { requireBackupAccess } from '#lib/server/backups/backup-access.ts';
import {
	appendUpload,
	cancelUpload,
	UPLOAD_CHUNK_BYTES
} from '#lib/server/backups/backup-uploads.ts';
import { requireSameOrigin } from '#lib/server/http/same-origin.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = async ({ locals, params, request, url }) => {
	const { user } = requireActor(locals);
	const runtime = getRuntime();

	requireSameOrigin(request, runtime.env.ORIGIN);

	const offset = Number(url.searchParams.get('offset'));
	const declared = Number(request.headers.get('content-length'));

	if (!Number.isSafeInteger(offset) || offset < 0 || declared > UPLOAD_CHUNK_BYTES) {
		return Response.json({ status: 'out_of_order' }, { status: 400 });
	}

	const chunk = new Uint8Array(await request.arrayBuffer());
	const result = await appendUpload(runtime, user, params.id, offset, chunk);

	if (result.status === 'received') {
		return Response.json(result);
	}

	if (result.status === 'not_found') {
		return Response.json(result, { status: 404 });
	}

	if (result.status === 'two_factor_required') {
		return Response.json(result, { status: 403 });
	}

	return Response.json(result, { status: 409 });
};

export const DELETE: RequestHandler = async ({ locals, params, request }) => {
	const { user } = requireActor(locals);

	requireSameOrigin(request, getRuntime().env.ORIGIN);
	requireBackupAccess(user);

	if (await cancelUpload(user, params.id)) {
		return new Response(null, { status: 204 });
	}

	return Response.json({ status: 'not_found' }, { status: 404 });
};
