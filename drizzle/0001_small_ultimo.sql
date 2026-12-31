CREATE TABLE `translations` (
	`owner` text NOT NULL,
	`cache_key` text NOT NULL,
	`answer` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `translation_lookup` ON `translations` (`owner`,`cache_key`);--> statement-breakpoint
CREATE INDEX `translation_expiry` ON `translations` (`owner`,`expires`);