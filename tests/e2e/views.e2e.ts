import { expect, test, type Browser, type Page } from '@playwright/test';
import { editorContent, fillPublishFields, newPost } from './posts-support';
import { newClient, openPublicPage } from './support';

const BROWSER_AGENT =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

const CRAWLER_AGENT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

async function visitor(browser: Browser, address: string, userAgent: string): Promise<Page> {
	const context = await browser.newContext({
		userAgent,
		extraHTTPHeaders: { 'x-forwarded-for': address }
	});

	return context.newPage();
}

test('views are counted once per visitor and day, without bots and signed-in users', async ({
	browser
}) => {
	const founder = await newClient(browser, true);
	const stamp = Date.now();
	const title = `Counted ${stamp}`;
	const path = `/blog/en/counted-${stamp}`;
	const block = (stamp % 200) + 1;

	await newPost(founder);
	await founder.getByPlaceholder('Post title').fill(title);
	await editorContent(founder).click();
	await founder.keyboard.type('A post that is read twice.');
	await fillPublishFields(founder, `Summary of ${title}`);
	await founder.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(founder).toHaveURL(/\?workflow=published$/);

	const first = await visitor(browser, `10.222.${block}.1`, BROWSER_AGENT);

	await openPublicPage(first, path);
	await expect(first.getByRole('heading', { level: 1, name: title })).toBeVisible();
	await first.reload();
	await openPublicPage(first, path);

	const second = await visitor(browser, `10.222.${block}.2`, BROWSER_AGENT);

	await openPublicPage(second, path);

	const crawler = await visitor(browser, `10.222.${block}.3`, CRAWLER_AGENT);

	await openPublicPage(crawler, path);
	await openPublicPage(founder, path);

	const otherBrowser = await visitor(
		browser,
		`10.222.${block}.1`,
		`${BROWSER_AGENT} Edg/140.0.0.0`
	);

	await openPublicPage(otherBrowser, path);

	const signedIn = await browser.newContext({
		userAgent: BROWSER_AGENT,
		extraHTTPHeaders: { 'x-forwarded-for': `10.222.${block}.4` },
		storageState: await founder.context().storageState()
	});
	const signedInPage = await signedIn.newPage();

	await openPublicPage(signedInPage, path);
	await signedInPage.goto('/panel');
	await expect(signedInPage).toHaveURL(/\/panel$/);
	expect((await second.request.head(path)).status()).toBe(200);
	expect((await second.request.get(`${path}-missing`)).status()).toBe(404);

	await founder.goto(`/panel/posts?q=${stamp}`);
	await expect(founder.getByTestId('post-list').getByTestId('post-views')).toHaveText('Views: 2');

	await founder.goto('/panel');

	const mostViewed = founder.getByTestId('most-viewed').locator('li', { hasText: title });

	await expect(mostViewed).toContainText('Views: 2');
	await expect(first.locator('body')).not.toContainText('Views');
});
