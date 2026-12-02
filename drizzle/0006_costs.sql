ALTER TABLE `llm_calls` ADD `group_id` integer REFERENCES claim_groups(id);--> statement-breakpoint
ALTER TABLE `projects` ADD `claims_cost_usd` real;--> statement-breakpoint
ALTER TABLE `projects` ADD `check_cost_usd` real;