import { expect, test } from '@playwright/test';
import { E2E_FOUNDER } from '../../playwright.env';
import { newPost } from './posts-support';
import { confirmedAction, ensureContentLanguage, newClient } from './support';

const PLACEHOLDER_KEY = 'e2e-placeholder-that-is-not-a-credential';

test('a founder turns AI translation on and off, and the editor follows', async ({ browser }) => {
	const founder = await newClient(browser, true);

	await ensureContentLanguage(founder, 'de', 'Deutsch');
	await founder.goto('/panel/settings');
	await expect(founder.getByTestId('ai-summary')).toContainText('No text leaves this server');
	await founder.getByRole('link', { name: 'Set up AI translation' }).click();
	await expect(founder).toHaveURL(/\/panel\/settings\/ai$/);
	await expect(founder.getByText('are sent to Anthropic')).toBeVisible();

	await confirmedAction(
		founder,
		async () => {
			await founder.goto('/panel/settings/ai');
			await founder.getByLabel('Offer AI translation in the editor').check();
			await founder.getByLabel('Password').fill(E2E_FOUNDER.rotatedPassword);
			await founder.getByRole('button', { name: 'Save settings' }).click();
		},
		'Enter an API key to turn this on.'
	);
	await confirmedAction(
		founder,
		async () => {
			await founder.goto('/panel/settings/ai');
			await founder.getByLabel('Offer AI translation in the editor').check();
			await founder.getByLabel('Anthropic API key').fill(PLACEHOLDER_KEY);
			await founder.getByLabel('Password').fill(E2E_FOUNDER.rotatedPassword);
			await founder.getByRole('button', { name: 'Save settings' }).click();
		},
		'The AI settings are saved.'
	);
	await expect(founder.getByLabel('Anthropic API key')).toHaveValue('');
	await expect(founder.getByText('A key is stored.')).toBeVisible();
	expect(await founder.content()).not.toContain(PLACEHOLDER_KEY);

	await founder.goto('/panel/settings');
	await expect(founder.getByTestId('ai-summary')).toContainText('claude-opus-5-6');

	await newPost(founder);
	await expect(founder.getByTestId('translate-with-ai')).toBeVisible();

	const editorUrl = founder.url();

	await confirmedAction(
		founder,
		async () => {
			await founder.goto('/panel/settings/ai');
			await founder.getByLabel('Offer AI translation in the editor').uncheck();
			await founder.getByLabel('Remove the stored key').check();
			await founder.getByLabel('Password').fill(E2E_FOUNDER.rotatedPassword);
			await founder.getByRole('button', { name: 'Save settings' }).click();
		},
		'The AI settings are saved.'
	);
	await founder.goto(editorUrl);
	await expect(founder.getByRole('button', { name: 'Add translation' })).toBeVisible();
	await expect(founder.getByTestId('translate-with-ai')).toHaveCount(0);
});
