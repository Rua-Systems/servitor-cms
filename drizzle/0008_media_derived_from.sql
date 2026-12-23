ALTER TABLE `media` ADD `derived_from_id` text REFERENCES media(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `media_derived_from` ON `media` (`derived_from_id`);