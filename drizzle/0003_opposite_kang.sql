CREATE TABLE `planning_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`entity_type` varchar(16) NOT NULL,
	`entity_id` int NOT NULL,
	`entity_ref` varchar(128) NOT NULL,
	`action` varchar(32) NOT NULL,
	`field` varchar(64),
	`old_value` varchar(255),
	`new_value` varchar(255),
	`changed_at` timestamp DEFAULT (now()),
	CONSTRAINT `planning_history_id` PRIMARY KEY(`id`)
);
