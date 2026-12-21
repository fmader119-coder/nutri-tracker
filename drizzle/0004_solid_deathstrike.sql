CREATE TABLE `nutrition_history` (
	`date` text PRIMARY KEY NOT NULL,
	`energy` real,
	`protein` real,
	`carbs` real,
	`fat` real,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`dirty` integer DEFAULT true NOT NULL
);
