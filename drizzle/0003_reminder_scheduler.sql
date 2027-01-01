CREATE TABLE `reminder_scheduler` (
	`trigger` text PRIMARY KEY NOT NULL,
	`last_run` integer NOT NULL
);
