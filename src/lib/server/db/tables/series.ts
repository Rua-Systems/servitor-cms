import { primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createdAt, updatedAt, uuidPrimaryKey } from './columns';
import { contentLanguages } from './languages';

export const series = sqliteTable('series', {
	id: uuidPrimaryKey(),
	createdAt: createdAt(),
	updatedAt: updatedAt()
});

export const seriesTranslations = sqliteTable(
	'series_translations',
	{
		seriesId: text('series_id')
			.notNull()
			.references(() => series.id, { onDelete: 'cascade' }),
		languageCode: text('language_code')
			.notNull()
			.references(() => contentLanguages.code, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		slug: text('slug').notNull(),
		updatedAt: updatedAt()
	},
	(table) => [
		primaryKey({ columns: [table.seriesId, table.languageCode] }),
		uniqueIndex('series_translations_language_slug').on(table.languageCode, table.slug)
	]
);
