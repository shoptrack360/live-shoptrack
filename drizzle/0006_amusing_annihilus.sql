CREATE TABLE `inventory_tracker` (
	`id` int AUTO_INCREMENT NOT NULL,
	`aircraft_number` varchar(64) NOT NULL,
	`item_name` varchar(128) NOT NULL,
	`po_number` varchar(64),
	`item_description` varchar(255),
	`status` varchar(64) NOT NULL DEFAULT 'In stock',
	`stock` int NOT NULL DEFAULT 0,
	`kit_state` varchar(64),
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `inventory_tracker_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ncr_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`aircraft_number` varchar(64) NOT NULL,
	`task_number` varchar(64) NOT NULL,
	`rev` varchar(16) NOT NULL DEFAULT 'A',
	`team` varchar(64),
	`kit_number` varchar(64),
	`actual_hours` decimal(8,2),
	`status` varchar(64) NOT NULL DEFAULT 'Not Started',
	`qa_approved` varchar(64),
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `ncr_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `qa_ncr_reports` (
	`id` int AUTO_INCREMENT NOT NULL,
	`aircraft_number` varchar(64) NOT NULL,
	`ncr_number` varchar(64) NOT NULL,
	`task_number` varchar(64) NOT NULL,
	`disposition` varchar(64) NOT NULL DEFAULT 'Completed',
	`mrb_engineer` varchar(128),
	`tech_stamp` varchar(64),
	`approval_date` timestamp,
	`qa_approval_stamp` varchar(128),
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `qa_ncr_reports_id` PRIMARY KEY(`id`),
	CONSTRAINT `qa_ncr_reports_ncr_number_unique` UNIQUE(`ncr_number`)
);
--> statement-breakpoint
CREATE TABLE `qa_task_approvals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`log_id` varchar(64) NOT NULL,
	`name` varchar(128) NOT NULL,
	`stamp_number` varchar(32) NOT NULL,
	`aircraft_number` varchar(64) NOT NULL,
	`task_number` varchar(64) NOT NULL,
	`ncr_number` varchar(64),
	`status` varchar(64) NOT NULL DEFAULT 'Approved',
	`date_time` timestamp NOT NULL,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `qa_task_approvals_id` PRIMARY KEY(`id`),
	CONSTRAINT `qa_task_approvals_log_id_unique` UNIQUE(`log_id`)
);
--> statement-breakpoint
CREATE TABLE `rec_ncr_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`rec_ncr_number` varchar(64) NOT NULL,
	`po_number` varchar(64) NOT NULL,
	`kit_number` varchar(64),
	`discrepancy` varchar(512),
	`qa_closing_sign` varchar(128),
	`date_closed` timestamp,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `rec_ncr_log_id` PRIMARY KEY(`id`),
	CONSTRAINT `rec_ncr_log_rec_ncr_number_unique` UNIQUE(`rec_ncr_number`)
);
--> statement-breakpoint
CREATE TABLE `receiving_inspection` (
	`id` int AUTO_INCREMENT NOT NULL,
	`log_id` varchar(64) NOT NULL,
	`name` varchar(128) NOT NULL,
	`stamp_number` varchar(32) NOT NULL,
	`po_number` varchar(64) NOT NULL,
	`kit_number` varchar(64),
	`rec_ncr_number` varchar(64),
	`status` varchar(64) NOT NULL DEFAULT 'Approved - move to Stockroom',
	`date_time` timestamp NOT NULL,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `receiving_inspection_id` PRIMARY KEY(`id`),
	CONSTRAINT `receiving_inspection_log_id_unique` UNIQUE(`log_id`)
);
--> statement-breakpoint
CREATE TABLE `work_orders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`order_number` varchar(64) NOT NULL,
	`customer_name` varchar(128),
	`description` varchar(255),
	`active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `work_orders_id` PRIMARY KEY(`id`)
);
