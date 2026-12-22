import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { authorPage, editorContent, newPost, saveExplicitly } from './posts-support';
import { createUser, newClient, signIn, uniqueEmail } from './support';

const PASSWORD = 'e2e-Media-Passphrase-2026';

async function pngImage(width: number, height: number): Promise<Buffer> {
	return sharp({ create: { width, height, channels: 3, background: '#3366cc' } })
		.png()
		.toBuffer();
}

test('authors upload, describe and delete images in their files', async ({ browser }) => {
	const email = uniqueEmail('media-author');

	await createUser(browser, { name: 'Media Author', email, role: 'Author', password: PASSWORD });

	const page = await newClient(browser);

	await signIn(page, email, PASSWORD);
	await expect(page).toHaveURL(/\/panel$/);

	await page.goto('/panel/media');
	await expect(page.getByText('You have not uploaded any images yet.')).toBeVisible();

	await page.getByLabel('Image file').setInputFiles({
		name: 'photo.png',
		mimeType: 'image/png',
		buffer: await pngImage(800, 600)
	});
	await page.getByRole('button', { name: 'Upload', exact: true }).click();

	await expect(page.getByText('The image was uploaded.')).toBeVisible();

	const grid = page.getByTestId('media-grid');
	const image = grid.locator('img');

	await expect(image).toHaveCount(1);

	const src = await image.getAttribute('src');

	expect(src).toMatch(/^\/media\/[0-9a-f-]{36}\/480\.webp$/);

	const served = await page.request.get(src ?? '');

	expect(served.status()).toBe(200);
	expect(served.headers()['content-type']).toBe('image/webp');
	expect(served.headers()['x-content-type-options']).toBe('nosniff');
	expect(served.headers()['cache-control']).toContain('immutable');
	expect(served.headers()['content-disposition']).toMatch(
		/^inline; filename="[0-9a-f-]{36}-480\.webp"$/
	);

	await grid.getByRole('link', { name: 'Open image, 800 × 600' }).click();
	await expect(page).toHaveURL(/\/panel\/media\/[0-9a-f-]{36}$/);
	await expect(page.getByText('This image is not used anywhere.')).toBeVisible();
	await page.getByLabel('English').fill('A blue square');
	await page.getByRole('button', { name: 'Save alt text' }).click();

	await expect(page.getByText('The alt text was saved.')).toBeVisible();
	await expect(page.getByTestId('media-preview')).toHaveAttribute('alt', 'A blue square');

	await page.getByRole('link', { name: 'Back to files' }).click();
	await expect(image).toHaveAttribute('alt', 'A blue square');

	await page.getByLabel('Image file').setInputFiles({
		name: 'disguised.png',
		mimeType: 'image/png',
		buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>')
	});
	await page.getByRole('button', { name: 'Upload', exact: true }).click();

	await expect(
		page.getByText('Only JPEG, PNG, WebP, GIF and AVIF images can be uploaded.')
	).toBeVisible();
	await expect(image).toHaveCount(1);

	await grid.getByRole('link', { name: 'Open image, 800 × 600' }).click();
	await page.getByRole('button', { name: 'Delete' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete image' }).click();

	await expect(page.getByText('The image was deleted.')).toBeVisible();
	await expect(page.getByText('You have not uploaded any images yet.')).toBeVisible();
	expect((await page.request.get(src ?? '')).status()).toBe(404);
});

test('files are found by the post that uses them and edited into a new image', async ({
	browser
}) => {
	const page = await authorPage(browser, 'files-author');
	const title = `Gallery walk ${Date.now()}`;

	await page.goto('/panel/media');
	await expect(page.getByRole('button', { name: "Everyone's files" })).toHaveCount(0);
	await page.getByLabel('Image file').setInputFiles({
		name: 'wide.png',
		mimeType: 'image/png',
		buffer: await pngImage(600, 300)
	});
	await page.getByRole('button', { name: 'Upload', exact: true }).click();
	await expect(page.getByText('The image was uploaded.')).toBeVisible();

	const postId = await newPost(page);

	await page.getByPlaceholder('Post title').fill(title);
	await editorContent(page).click();
	await page.getByRole('button', { name: 'Image', exact: true }).click();
	await page
		.getByRole('dialog', { name: 'Media library' })
		.getByRole('button', { name: 'Insert this image' })
		.first()
		.click();
	await saveExplicitly(page);

	await page.getByRole('main').getByRole('link', { name: 'Files', exact: true }).click();
	await expect(page).toHaveURL(new RegExp(`/panel/media\\?post=${postId}$`));
	await expect(page.getByRole('heading', { name: `Files of ${title}` })).toBeVisible();

	const grid = page.getByTestId('media-grid');

	await expect(grid.locator('img')).toHaveCount(1);

	await page.getByRole('link', { name: 'Show all files' }).click();
	await page.getByRole('button', { name: 'Not used' }).click();
	await expect(page.getByText('No files match this filter.')).toBeVisible();
	await page.getByRole('button', { name: 'In posts' }).click();
	await expect(
		page.getByTestId('media-folders').getByRole('link', { name: title })
	).toBeVisible();

	await grid.getByRole('link', { name: 'Open image, 600 × 300' }).click();
	await expect(page).toHaveURL(/\/panel\/media\/[0-9a-f-]{36}$/);

	const originalUrl = page.url();
	const usages = page.getByTestId('media-usages');

	await expect(usages.getByRole('link', { name: title })).toBeVisible();
	await expect(usages.getByText('Post · In the text')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Delete' })).toBeDisabled();

	await page.getByRole('link', { name: 'Edit image' }).click();
	await expect(page.getByRole('button', { name: 'Save as a new image' })).toBeDisabled();
	await page.getByRole('button', { name: 'Turn right' }).click();
	await expect(page.getByTestId('image-editor-result')).toHaveText('New image: 300 × 600');
	await page.getByRole('button', { name: '1:1' }).click();
	await expect(page.getByTestId('image-editor-result')).toHaveText('New image: 300 × 300');
	await page.getByLabel('Black and white').check();
	await page.getByRole('button', { name: 'Save as a new image' }).click();

	await expect(page).toHaveURL(/\/panel\/media\/[0-9a-f-]{36}\?edited=1$/);
	expect(page.url()).not.toContain(new URL(originalUrl).pathname);
	await expect(page.getByText('The edited image was saved as a new file.')).toBeVisible();
	await expect(page.getByText('300 × 300')).toBeVisible();
	await expect(page.getByText('This image is not used anywhere.')).toBeVisible();

	const editedUrl = new URL(page.url()).pathname;
	const preview = await page.getByTestId('media-preview').getAttribute('src');
	const pixels = await sharp(await (await page.request.get(preview ?? '')).body())
		.raw()
		.toBuffer({ resolveWithObject: true });

	expect([pixels.info.width, pixels.info.height]).toEqual([300, 300]);
	expect(Math.abs(pixels.data[0] - pixels.data[2])).toBeLessThan(4);

	await page.getByRole('link', { name: 'Open the original' }).click();
	await expect(page).toHaveURL(originalUrl);
	await expect(page.getByText('600 × 300')).toBeVisible();

	const founder = await newClient(browser, true);

	await founder.goto('/panel/media');
	await founder.getByRole('button', { name: "Everyone's files" }).click();
	await expect(
		founder.getByTestId('media-grid').getByText('Uploaded by files-author writer').first()
	).toBeVisible();
	await founder.goto(editedUrl);
	await expect(founder.getByText('Only its owner can change or delete it.')).toBeVisible();
	await expect(founder.getByRole('link', { name: 'Edit image' })).toHaveCount(0);
	await expect(founder.getByRole('button', { name: 'Save alt text' })).toHaveCount(0);
	expect((await founder.goto(`${editedUrl}/edit`))?.status()).toBe(403);

	const stranger = await authorPage(browser, 'files-stranger');

	expect((await stranger.goto(editedUrl))?.status()).toBe(404);
	expect((await stranger.goto('/panel/media?scope=all'))?.status()).toBe(200);
	await expect(stranger.getByText('You have not uploaded any images yet.')).toBeVisible();
	expect((await stranger.goto(`/panel/media?post=${postId}`))?.status()).toBe(200);
	await expect(stranger.getByRole('heading', { name: `Files of ${title}` })).toHaveCount(0);
});

test('the media route only serves valid ids and variants', async ({ request }) => {
	const unknown = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

	for (const path of [
		'/media/not-a-uuid/480.webp',
		`/media/${unknown}/480.webp`,
		`/media/${unknown}/999.webp`,
		`/media/${unknown.toUpperCase()}/480.webp`,
		'/media/..%2F..%2Fetc%2Fpasswd/480.webp'
	]) {
		expect((await request.get(path)).status(), path).toBe(404);
	}
});
