CREATE TABLE `training_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`emoji` text DEFAULT '🏋️' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`sessions` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`dirty` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `trainings` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`started_at` integer NOT NULL,
	`sport` text NOT NULL,
	`sport_raw` text,
	`title` text,
	`source` text NOT NULL,
	`duration_s` integer NOT NULL,
	`elapsed_s` integer,
	`distance_m` real,
	`ascent_m` real,
	`kcal_total` integer,
	`kcal_net` integer,
	`avg_hr` integer,
	`max_hr` integer,
	`zone_max_hr` integer,
	`zones` text,
	`trimp` integer,
	`hr_series` text,
	`device` text,
	`note` text,
	`assessment` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`dirty` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE INDEX `trainings_date_idx` ON `trainings` (`date`);--> statement-breakpoint
CREATE INDEX `trainings_sport_idx` ON `trainings` (`sport`,`started_at`);--> statement-breakpoint
ALTER TABLE `day_plans` ADD `training` text;