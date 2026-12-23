import { expect, test, type Page } from '@playwright/test';
import {
	authorPage,
	editorContent,
	fillPublishFields,
	newPost,
	openSettingsTab
} from './posts-support';
import { newClient, openNavigationGroup, openPublicPage } from './support';

async function publishPart(
	page: Page,
	title: string,
	seriesName: string,
	part: string,
	tags: string
): Promise<void> {
	await newPost(page);
	await page.getByPlaceholder('Post title').fill(title);
	await editorContent(page).click();
	await page.keyboard.type(`Text of ${title}`);
	await page.getByLabel('Tags').fill(tags);
	await fillPublishFields(page, `Summary of ${title}`);
	await openSettingsTab(page, 'Settings');
	await page.getByLabel('Series', { exact: true }).selectOption({ label: seriesName });
	await page.getByLabel('Part number').fill(part);
	await page.getByRole('button', { name: 'Save settings' }).click();
	await expect(page.getByText('The post settings were saved.')).toBeVisible();
	await page.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(page).toHaveURL(/\?workflow=published$/);
}

test('staff create a series and readers move through its parts and related posts', async ({
	browser
}) => {
	const founder = await newClient(browser, true);
	const stamp = Date.now();
	const seriesName = `Sailing ${stamp}`;
	const tag = `sail${stamp}`;

	await founder.goto('/panel');
	await openNavigationGroup(founder, 'Structure');
	await founder.getByRole('link', { name: 'Series', exact: true }).click();
	await expect(founder).toHaveURL(/\/panel\/series$/);
	await founder.locator('#new-name-en').fill(seriesName);
	await founder.getByRole('button', { name: 'Create series' }).click();
	await expect(founder.getByText('The series was created.')).toBeVisible();
	await expect(founder.getByTestId('series-list')).toContainText(`/sailing-${stamp}`);

	await publishPart(founder, `Second leg ${stamp}`, seriesName, '2', tag);
	await publishPart(founder, `First leg ${stamp}`, seriesName, '1', tag);

	await founder.goto('/panel/series');
	await expect(
		founder.getByTestId('series-list').locator('li', { hasText: seriesName })
	).toContainText('Posts: 2');

	const reader = await newClient(browser, false);

	await openPublicPage(reader, `/blog/en/first-leg-${stamp}`);

	const box = reader.getByTestId('series-box');

	await expect(box).toContainText(seriesName);
	await expect(box).toContainText('Part 1 of 2');
	await expect(box.locator('li')).toHaveText([`First leg ${stamp}`, `Second leg ${stamp}`]);
	await expect(reader.getByTestId('related-posts')).toContainText(`Second leg ${stamp}`);
	await expect(reader.getByRole('link', { name: 'Previous part' })).toHaveCount(0);
	await reader.locator('a[rel="next"]').click();
	await expect(reader).toHaveURL(new RegExp(`/blog/en/second-leg-${stamp}$`));
	await openPublicPage(reader, `/blog/en/second-leg-${stamp}`);
	await expect(reader.getByTestId('series-box')).toContainText('Part 2 of 2');
	await expect(reader.locator('a[rel="prev"]')).toContainText(`First leg ${stamp}`);
});

test('authors cannot manage series', async ({ browser }) => {
	const author = await authorPage(browser, 'series-author');

	expect((await author.goto('/panel/series'))?.status()).toBe(403);

	const created = await author.request.post('/panel/series?/create', {
		headers: { 'x-sveltekit-action': 'true' },
		form: { 'name:en': 'Mine' }
	});

	expect(created.status()).toBe(403);
});
