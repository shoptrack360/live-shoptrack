CREATE TABLE `aircraft` (
	`id` int AUTO_INCREMENT NOT NULL,
	`serial_number` varchar(64) NOT NULL,
	`model` varchar(128),
	`description` varchar(255),
	`active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `aircraft_id` PRIMARY KEY(`id`),
	CONSTRAINT `aircraft_serial_number_unique` UNIQUE(`serial_number`)
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`task_number` varchar(32) NOT NULL,
	`rev_level` varchar(16) NOT NULL DEFAULT 'Rev A',
	`description` varchar(255),
	`active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `tasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `user_module_access` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`module` varchar(64) NOT NULL,
	`approved` boolean NOT NULL DEFAULT false,
	`updated_at` timestamp DEFAULT (now()),
	CONSTRAINT `user_module_access_id` PRIMARY KEY(`id`)
);
