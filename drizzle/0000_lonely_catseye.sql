CREATE TABLE `records` (
	`rev` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner` text NOT NULL,
	`k` text NOT NULL,
	`data` text NOT NULL,
	`stamp` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `owner_key` ON `records` (`owner`,`k`);--> statement-breakpoint
CREATE INDEX `owner_rev` ON `records` (`owner`,`rev`);