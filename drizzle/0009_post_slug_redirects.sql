CREATE TABLE `post_slug_redirects` (
	`language_code` text NOT NULL,
	`slug` text NOT NULL,
	`translation_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`language_code`, `slug`),
	FOREIGN KEY (`language_code`) REFERENCES `content_languages`(`code`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`translation_id`) REFERENCES `post_translations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `post_slug_redirects_translation` ON `post_slug_redirects` (`translation_id`,`created_at`);