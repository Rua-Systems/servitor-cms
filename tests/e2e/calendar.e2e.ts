import { expect, test } from '@playwright/test';
import { authorPage, editorContent, fillPublishFields, newPost } from './posts-support';
import { newClient } from './support';

const ZONE = 'Pacific/Auckland';

test('the calendar puts a scheduled post on its day in the time zone of the reader', async ({
	browser
}) => {
	const founder = await newClient(browser, true, true, ZONE);
	const year = new Date().getUTCFullYear() + 1;
	const title = `Night launch ${Date.now()}`;
	const month = `${year}-03`;
	const dayName = new Intl.DateTimeFormat('en', {
		weekday: 'long',
		month: 'long',
		day: 'numeric',
		timeZone: 'UTC'
	}).format(new Date(Date.UTC(year, 2, 15)));

	await newPost(founder);
	await founder.getByPlaceholder('Post title').fill(title);
	await editorContent(founder).click();
	await founder.keyboard.type('Goes out just after midnight.');
	await fillPublishFields(founder, `Summary of ${title}`);
	await founder.getByLabel('Publish at (optional)').fill(`${year}-03-15T00:30`);
	await founder.getByRole('button', { name: 'Schedule', exact: true }).click();
	await expect(founder).toHaveURL(/\?workflow=scheduled$/);

	await founder.goto('/panel');
	await founder
		.getByRole('navigation', { name: 'Main navigation' })
		.getByRole('link', { name: 'Calendar' })
		.click();
	await expect(founder).toHaveURL(/\/panel\/calendar$/);
	await founder.goto(`/panel/calendar?month=${month}`);
	await expect(founder.getByTestId('calendar-month')).toHaveText(`March ${year}`);
	await expect(founder.getByTestId('calendar-zone')).toContainText(ZONE);

	const grid = founder.getByTestId('calendar-grid');
	const day = grid.locator(`td[data-day="${year}-03-15"]`);

	await expect(day.getByRole('link', { name: title })).toBeVisible();
	await expect(day).toContainText('12:30');
	await expect(day).toContainText('Scheduled');
	await expect(grid.locator(`td[data-day="${year}-03-14"]`)).not.toContainText(title);

	await founder.getByRole('button', { name: 'Next month' }).click();
	await expect(founder).toHaveURL(new RegExp(`month=${year}-04`));
	await expect(founder.getByTestId('calendar-month')).toHaveText(`April ${year}`);
	await expect(founder.getByTestId('calendar-grid')).not.toContainText(title);
	await founder.getByRole('button', { name: 'Previous month' }).click();
	await expect(founder.getByTestId('calendar-month')).toHaveText(`March ${year}`);
	await day.getByRole('link', { name: title }).click();
	await expect(founder).toHaveURL(/\/panel\/posts\/[0-9a-f-]+\/en$/);

	const plain = await newClient(browser, true, false, ZONE);

	await plain.goto(`/panel/calendar?month=${month}`);
	await expect(plain.getByTestId('calendar-zone')).toHaveText('Days and times are in UTC.');
	await expect(
		plain.getByTestId('calendar-grid').locator(`td[data-day="${year}-03-14"]`)
	).toContainText(title);

	const phone = await newClient(browser, true, true, ZONE);

	await phone.setViewportSize({ width: 375, height: 812 });
	await phone.goto(`/panel/calendar?month=${month}`);
	await expect(phone.getByTestId('calendar-grid')).toBeHidden();
	await expect(phone.getByTestId('calendar-agenda')).toContainText(dayName);
	await expect(
		phone.getByTestId('calendar-agenda').getByRole('link', { name: title })
	).toBeVisible();

	const author = await authorPage(browser, 'calendar-author');

	for (const path of [
		`/panel/calendar?month=${month}`,
		`/panel/calendar?month=${month}&scope=all`
	]) {
		await author.goto(path);
		await expect(author.getByTestId('calendar-month')).toHaveText(`March ${year}`);
		await expect(author.getByRole('main')).not.toContainText(title);
		await expect(
			author.getByText('Nothing is scheduled or published in this month.')
		).toBeVisible();
	}

	await expect(author.getByRole('button', { name: "Everyone's" })).toHaveCount(0);
});
