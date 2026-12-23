import { describe, expect, it } from 'vitest';
import { notModifiedResponse } from './not-modified';

const PAGE_POLICY = "default-src 'self'; script-src 'self'";

function page(headers: Record<string, string> = {}): Response {
	return new Response('<p>page</p>', {
		headers: {
			'content-security-policy': PAGE_POLICY,
			'content-type': 'text/html',
			etag: '"abc"',
			...headers
		}
	});
}

function conditional(entityTags: string | null, method = 'GET'): Request {
	const headers = new Headers();

	if (entityTags !== null) {
		headers.set('if-none-match', entityTags);
	}

	return new Request('https://cms.example.com/blog/en', { method, headers });
}

describe('notModifiedResponse', () => {
	it('answers a matching entity tag with 304 and the policy of the page', () => {
		const answer = notModifiedResponse(
			conditional('"abc"'),
			page({ 'cache-control': 'private, no-cache', vary: 'Accept-Encoding' })
		);

		expect(answer?.status).toBe(304);
		expect(answer?.body).toBeNull();
		expect(answer?.headers.get('content-security-policy')).toBe(PAGE_POLICY);
		expect(answer?.headers.get('etag')).toBe('"abc"');
		expect(answer?.headers.get('cache-control')).toBe('private, no-cache');
		expect(answer?.headers.get('vary')).toBe('Accept-Encoding');
		expect(answer?.headers.has('content-type')).toBe(false);
	});

	it('keeps the cookies the page set', () => {
		const response = page();

		response.headers.append('set-cookie', 'a=1; Path=/');
		response.headers.append('set-cookie', 'b=2; Path=/');

		expect(notModifiedResponse(conditional('"abc"'), response)?.headers.getSetCookie()).toEqual(
			['a=1; Path=/', 'b=2; Path=/']
		);
	});

	it('accepts weak entity tags, lists and the wildcard', () => {
		for (const entityTags of ['W/"abc"', '"old", "abc"', '"old",W/"abc"', '*']) {
			expect(notModifiedResponse(conditional(entityTags), page())?.status).toBe(304);
		}

		expect(notModifiedResponse(conditional('"abc"'), page({ etag: 'W/"abc"' }))?.status).toBe(
			304
		);
	});

	it('leaves the response alone when the entity tag differs or is missing', () => {
		expect(notModifiedResponse(conditional('"old"'), page())).toBeUndefined();
		expect(notModifiedResponse(conditional('abc'), page())).toBeUndefined();
		expect(notModifiedResponse(conditional(null), page())).toBeUndefined();
		expect(
			notModifiedResponse(conditional('"abc"'), new Response('no entity tag'))
		).toBeUndefined();
	});

	it('only answers successful reads', () => {
		expect(notModifiedResponse(conditional('"abc"', 'POST'), page())).toBeUndefined();
		expect(
			notModifiedResponse(
				conditional('"abc"'),
				new Response('missing', { status: 404, headers: { etag: '"abc"' } })
			)
		).toBeUndefined();
		expect(notModifiedResponse(conditional('"abc"', 'HEAD'), page())?.status).toBe(304);
	});
});
