const OK_STATUS = 200;

const NOT_MODIFIED_STATUS = 304;

const CONDITIONAL_METHODS = new Set(['GET', 'HEAD']);

const WEAK_PREFIX = 'W/';

const ANY_ENTITY_TAG = '*';

const KEPT_HEADERS = [
	'cache-control',
	'content-location',
	'content-security-policy',
	'date',
	'etag',
	'expires',
	'vary'
];

export function notModifiedResponse(request: Request, response: Response): Response | undefined {
	if (!CONDITIONAL_METHODS.has(request.method) || response.status !== OK_STATUS) {
		return undefined;
	}

	const entityTag = response.headers.get('etag');

	if (entityTag === null || !matchesEntityTag(request.headers.get('if-none-match'), entityTag)) {
		return undefined;
	}

	const headers = new Headers();

	for (const name of KEPT_HEADERS) {
		const value = response.headers.get(name);

		if (value !== null) {
			headers.set(name, value);
		}
	}

	for (const cookie of response.headers.getSetCookie()) {
		headers.append('set-cookie', cookie);
	}

	return new Response(null, { status: NOT_MODIFIED_STATUS, headers });
}

function matchesEntityTag(condition: string | null, entityTag: string): boolean {
	if (condition === null) {
		return false;
	}

	const expected = strongEntityTag(entityTag);

	return condition
		.split(',')
		.map((candidate) => candidate.trim())
		.some(
			(candidate) => candidate === ANY_ENTITY_TAG || strongEntityTag(candidate) === expected
		);
}

function strongEntityTag(entityTag: string): string {
	if (entityTag.startsWith(WEAK_PREFIX)) {
		return entityTag.slice(WEAK_PREFIX.length);
	}

	return entityTag;
}
