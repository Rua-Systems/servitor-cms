CREATE TABLE `series` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `series_translations` (
	`series_id` text NOT NULL,
	`language_code` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`series_id`, `language_code`),
	FOREIGN KEY (`series_id`) REFERENCES `series`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`language_code`) REFERENCES `content_languages`(`code`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `series_translations_language_slug` ON `series_translations` (`language_code`,`slug`);--> statement-breakpoint
ALTER TABLE `posts` ADD `series_id` text REFERENCES series(id);--> statement-breakpoint
ALTER TABLE `posts` ADD `series_position` integer;--> statement-breakpoint
CREATE INDEX `posts_series` ON `posts` (`series_id`,`series_position`);--> statement-breakpoint
DROP TRIGGER `posts_page_insert`;--> statement-breakpoint
DROP TRIGGER `posts_page_update`;--> statement-breakpoint
CREATE TRIGGER `posts_kind_insert` BEFORE INSERT ON `posts`
BEGIN
	SELECT RAISE(ABORT, 'a page cannot have a card type') WHERE NEW.is_page = 1 AND NEW.card_type_id IS NOT NULL;
	SELECT RAISE(ABORT, 'a page cannot have a category') WHERE NEW.is_page = 1 AND NEW.category_id IS NOT NULL;
	SELECT RAISE(ABORT, 'only a page has a place in the menu') WHERE NEW.is_page = 0 AND NEW.menu_order IS NOT NULL;
	SELECT RAISE(ABORT, 'only a post belongs to a series') WHERE NEW.series_id IS NOT NULL AND (NEW.is_page = 1 OR NEW.card_type_id IS NOT NULL);
	SELECT RAISE(ABORT, 'a part number needs a series') WHERE NEW.series_id IS NULL AND NEW.series_position IS NOT NULL;
	SELECT RAISE(ABORT, 'a part number is a positive number') WHERE NEW.series_position IS NOT NULL AND NEW.series_position < 1;
END;
--> statement-breakpoint
CREATE TRIGGER `posts_kind_update` BEFORE UPDATE ON `posts`
BEGIN
	SELECT RAISE(ABORT, 'the kind of a post cannot change') WHERE OLD.is_page <> NEW.is_page;
	SELECT RAISE(ABORT, 'a page cannot have a card type') WHERE NEW.is_page = 1 AND NEW.card_type_id IS NOT NULL;
	SELECT RAISE(ABORT, 'a page cannot have a category') WHERE NEW.is_page = 1 AND NEW.category_id IS NOT NULL;
	SELECT RAISE(ABORT, 'only a page has a place in the menu') WHERE NEW.is_page = 0 AND NEW.menu_order IS NOT NULL;
	SELECT RAISE(ABORT, 'only a post belongs to a series') WHERE NEW.series_id IS NOT NULL AND (NEW.is_page = 1 OR NEW.card_type_id IS NOT NULL);
	SELECT RAISE(ABORT, 'a part number needs a series') WHERE NEW.series_id IS NULL AND NEW.series_position IS NOT NULL;
	SELECT RAISE(ABORT, 'a part number is a positive number') WHERE NEW.series_position IS NOT NULL AND NEW.series_position < 1;
END;
