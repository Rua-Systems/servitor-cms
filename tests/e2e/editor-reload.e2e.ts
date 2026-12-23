import { expect, test } from '@playwright/test';
import { authorPage, editorContent, newPost, saveExplicitly } from './posts-support';

test('a post with an embedded video opens in the editor after a reload', async ({ browser }) => {
	const page = await authorPage(browser, 'reload');

	await newPost(page);
	await page.getByPlaceholder('Post title').fill(`Reload ${Date.now()}`);
	await editorContent(page).click();
	await page.keyboard.type('Before the video');
	await page.getByRole('button', { name: 'Video', exact: true }).click();

	const videoDialog = page.getByRole('dialog', { name: 'Embed a video' });

	await videoDialog.getByLabel('Video link').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
	await videoDialog.getByRole('button', { name: 'Insert video' }).click();
	await expect(videoDialog).toBeHidden();
	await expect(editorContent(page).locator('[data-node-view-wrapper]')).toHaveCount(1);
	await saveExplicitly(page);

	await page.reload();

	await expect(editorContent(page)).toBeVisible();
	await expect(editorContent(page)).toContainText('Before the video');
	await expect(editorContent(page).locator('[data-node-view-wrapper]')).toHaveCount(1);

	await editorContent(page).click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('After the reload');
	await saveExplicitly(page);
});
