CREATE TABLE `pages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_id` integer NOT NULL,
	`url` text NOT NULL,
	`final_url` text,
	`kind` text NOT NULL,
	`source` text NOT NULL,
	`cited_by` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`http_status` integer,
	`title` text,
	`text` text,
	`error` text,
	`fetched_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pages_project_url_idx` ON `pages` (`project_id`,`url`);--> statement-breakpoint
CREATE TABLE `sentences` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`page_id` integer NOT NULL,
	`idx` integer NOT NULL,
	`start` integer NOT NULL,
	`end` integer NOT NULL,
	`text` text NOT NULL,
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sentences_page_idx` ON `sentences` (`page_id`);--> statement-breakpoint
ALTER TABLE `projects` ADD `corpus_status` text DEFAULT 'idle' NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `corpus_error` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `corpus_updated_at` integer;