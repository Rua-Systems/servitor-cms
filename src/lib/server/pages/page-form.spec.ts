import { describe, expect, it } from 'vitest';
import { readPageSettings } from './page-form';

const MEDIA_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

describe('readPageSettings', () => {
	it('reads an empty form as no cover and no place in the menu', () => {
		expect(readPageSettings({})).toEqual({ coverMediaId: null, menuOrder: null });
		expect(readPageSettings({ coverMediaId: '', menuOrder: '' })).toEqual({
			coverMediaId: null,
			menuOrder: null
		});
	});

	it('reads the cover and the place in the menu', () => {
		expect(readPageSettings({ coverMediaId: MEDIA_ID, menuOrder: '0' })).toEqual({
			coverMediaId: MEDIA_ID,
			menuOrder: 0
		});
		expect(readPageSettings({ menuOrder: '999' })).toEqual({
			coverMediaId: null,
			menuOrder: 999
		});
	});

	it('refuses a place that is not a whole number in range and a cover that is not an ID', () => {
		expect(readPageSettings({ menuOrder: '-1' })).toBeNull();
		expect(readPageSettings({ menuOrder: '1000' })).toBeNull();
		expect(readPageSettings({ menuOrder: '1.5' })).toBeNull();
		expect(readPageSettings({ menuOrder: 'first' })).toBeNull();
		expect(readPageSettings({ menuOrder: ' ' })).toBeNull();
		expect(readPageSettings({ coverMediaId: 'cover' })).toBeNull();
	});
});
