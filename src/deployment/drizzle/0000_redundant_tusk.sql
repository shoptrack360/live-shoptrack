CREATE TABLE `task_timesheets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`log_id` varchar(64) NOT NULL,
	`name` varchar(128) NOT NULL,
	`stamp_number` varchar(32) NOT NULL,
	`aircraft_number` varchar(64) NOT NULL,
	`task_number` varchar(64) NOT NULL,
	`rework` boolean NOT NULL DEFAULT false,
	`date_time_in` timestamp NOT NULL,
	`date_time_out` timestamp,
	`total_hours` decimal(6,2),
	`status` varchar(32) NOT NULL DEFAULT 'IN PROGRESS',
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `task_timesheets_id` PRIMARY KEY(`id`),
	CONSTRAINT `task_timesheets_log_id_unique` UNIQUE(`log_id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`username` varchar(64) NOT NULL,
	`stamp_number` varchar(32) NOT NULL,
	`passcode_hash` varchar(255) NOT NULL,
	`role` varchar(32) NOT NULL DEFAULT 'tech',
	`active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_username_unique` UNIQUE(`username`)
);
