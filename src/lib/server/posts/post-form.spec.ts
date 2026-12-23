import { describe, expect, it } from 'vitest';
import { POST_TITLE_MAX_LENGTH } from '../../constants/content';
import { postListParams, readPostListFilters } from './post-form';

describe('readPostListFilters', () => {
	it('reads a trimmed search and a known status', () => {
		expect(readPostListFilters(new URLSearchParams('q=%20winter%20&status=scheduled'))).toEqual(
			{
				search: 'winter',
				status: 'scheduled'
			}
		);
	});

	it('falls back to no filter for missing and unknown values', () => {
		expect(readPostListFilters(new URLSearchParams())).toEqual({ search: '', status: null });
		expect(readPostListFilters(new URLSearchParams('status=deleted')).status).toBeNull();
		expect(readPostListFilters(new URLSearchParams('status=')).status).toBeNull();
	});

	it('cuts a search that is longer than a title can be', () => {
		const filters = readPostListFilters(
			new URLSearchParams({ q: 'a'.repeat(POST_TITLE_MAX_LENGTH + 50) })
		);

		expect(filters.search).toHaveLength(POST_TITLE_MAX_LENGTH);
	});
});

describe('postListParams', () => {
	it('keeps only what differs from the plain list', () => {
		expect(postListParams({ search: '', status: null }, false)).toEqual({});
		expect(postListParams({ search: 'winter', status: 'draft' }, true)).toEqual({
			scope: 'all',
			q: 'winter',
			status: 'draft'
		});
	});
});
