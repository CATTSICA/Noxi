CREATE TABLE `reminder_devices` (
  `device` text PRIMARY KEY NOT NULL,
  `owner` text NOT NULL,
  `endpoint` text NOT NULL,
  `time` text NOT NULL,
  `zone` text NOT NULL,
  `sent` text NOT NULL,
  `checked` integer NOT NULL,
  `failed` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reminder_endpoint` ON `reminder_devices` (`endpoint`);
--> statement-breakpoint
CREATE INDEX `reminder_owner` ON `reminder_devices` (`owner`);
