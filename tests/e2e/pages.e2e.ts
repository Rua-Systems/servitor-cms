import { expect, test } from '@playwright/test';
import { authorPage, editorContent, openSettingsTab } from './posts-support';
import { newClient, openPublicPage } from './support';

test('staff write a page that joins the menu and stays out of the lists of posts', async ({
	browser
}) => {
	const founder = await newClient(browser, true);
	const stamp = Date.now();
	const title = `About ${stamp}`;
	const slug = `about-${stamp}`;

	await founder.goto('/panel');
	await founder.getByRole('link', { name: 'Pages', exact: true }).click();
	await expect(founder).toHaveURL(/\/panel\/pages$/);
	await founder.getByRole('button', { name: 'New page' }).click();
	await expect(founder).toHaveURL(/\/panel\/posts\/[0-9a-f-]{36}\/en$/);
	await expect(founder.getByRole('link', { name: 'Back to pages' })).toBeVisible();
	await expect(founder.getByLabel('Tags')).toHaveCount(0);
	await expect(founder.getByRole('link', { name: 'Pages', exact: true })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(founder.getByRole('button', { name: 'Delete page' })).toBeVisible();
	await founder.reload();
	await expect(editorContent(founder)).toBeVisible();
	await expect(founder.getByRole('link', { name: 'Pages', exact: true })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(founder.getByRole('link', { name: 'Posts', exact: true })).not.toHaveAttribute(
		'aria-current',
		'page'
	);

	await founder.getByPlaceholder('Page title').fill(title);
	await editorContent(founder).click();
	await founder.keyboard.type('Who we are and what we do');
	await expect(founder.getByText('Fill in these fields to publish:')).toHaveCount(0);

	await openSettingsTab(founder, 'Settings');
	await expect(founder.getByLabel('Category')).toHaveCount(0);
	await founder.getByLabel('Place in the menu').fill('3');
	await founder.getByRole('button', { name: 'Save settings' }).click();
	await expect(founder.getByText('The page settings were saved.')).toBeVisible();

	await founder.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(founder).toHaveURL(/\?workflow=published$/);

	await founder.goto('/panel/pages');
	await expect(founder.getByTestId('page-list')).toContainText(title);
	await expect(founder.getByTestId('page-list')).toContainText('In the menu, place 3');
	await founder.goto(`/panel/posts?q=${stamp}`);
	await expect(founder.getByText('Nothing matches these filters.')).toBeVisible();

	const reader = await newClient(browser, false);

	await openPublicPage(reader, '/blog/en');

	const menu = reader.getByRole('navigation', { name: 'Pages' });

	await expect(menu.getByRole('link', { name: title })).toBeVisible();
	await expect(reader.getByRole('main')).not.toContainText(title);
	await menu.getByRole('link', { name: title }).click();
	await expect(reader).toHaveURL(new RegExp(`/blog/en/${slug}$`));
	await openPublicPage(reader, `/blog/en/${slug}`);
	await expect(reader.getByRole('heading', { level: 1, name: title })).toBeVisible();
	await expect(reader.getByRole('main')).toContainText('Who we are and what we do');
	await expect(reader.getByRole('main')).not.toContainText('min read');
	await expect(reader.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website');

	await expect(async () => {
		const sitemap = await reader.request.get('/blog/en/sitemap.xml');
		const feed = await reader.request.get('/blog/en/rss.xml');

		expect(sitemap.status()).toBe(200);
		expect(feed.status()).toBe(200);
		expect(await sitemap.text()).toContain(`/blog/en/${slug}`);
		expect(await feed.text()).not.toContain(slug);
	}).toPass({ intervals: [1_000], timeout: 45_000 });
});

test('authors cannot list or create pages', async ({ browser }) => {
	const author = await authorPage(browser, 'page-author');

	await expect(author.getByRole('link', { name: 'Pages', exact: true })).toHaveCount(0);
	expect((await author.goto('/panel/pages'))?.status()).toBe(403);

	const created = await author.request.post('/panel/pages?/create', {
		headers: { 'x-sveltekit-action': 'true' },
		form: { languageCode: 'en' }
	});

	expect(created.status()).toBe(403);
});
