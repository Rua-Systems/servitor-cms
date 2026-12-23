import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { postTranslations } from './posts';

export const postViewDays = sqliteTable(
	'post_view_days',
	{
		translationId: text('translation_id')
			.notNull()
			.references(() => postTranslations.id, { onDelete: 'cascade' }),
		day: text('day').notNull(),
		views: integer('views').notNull().default(0)
	},
	(table) => [
		primaryKey({ columns: [table.translationId, table.day] }),
		index('post_view_days_day').on(table.day)
	]
);
