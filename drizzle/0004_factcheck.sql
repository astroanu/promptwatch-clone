CREATE TABLE `evidence` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`group_id` integer NOT NULL,
	`page_id` integer NOT NULL,
	`sentence_id` integer NOT NULL,
	`stance` text NOT NULL,
	`lean` text NOT NULL,
	`quote` text NOT NULL,
	`start` integer NOT NULL,
	`end` integer NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `claim_groups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sentence_id`) REFERENCES `sentences`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `evidence_group_idx` ON `evidence` (`group_id`);--> statement-breakpoint
CREATE TABLE `source_verdicts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`group_id` integer NOT NULL,
	`page_id` integer NOT NULL,
	`verdict` text NOT NULL,
	`needs_update` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `claim_groups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `source_verdicts_group_idx` ON `source_verdicts` (`group_id`);--> statement-breakpoint
CREATE INDEX `source_verdicts_page_idx` ON `source_verdicts` (`page_id`);--> statement-breakpoint
ALTER TABLE `claim_groups` ADD `outcome` text;--> statement-breakpoint
ALTER TABLE `claim_groups` ADD `lean` text;--> statement-breakpoint
ALTER TABLE `claim_groups` ADD `check_note` text;--> statement-breakpoint
ALTER TABLE `claim_groups` ADD `check_error` text;--> statement-breakpoint
ALTER TABLE `claim_groups` ADD `checked_at` integer;--> statement-breakpoint
ALTER TABLE `projects` ADD `check_status` text DEFAULT 'idle' NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `check_error` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `check_note` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `check_updated_at` integer;