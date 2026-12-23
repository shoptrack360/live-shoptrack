-- Migration 0008: workforce_events, safety_events, and full schema catch-up
-- Adds every table defined in schema.ts that was not yet in the DB,
-- plus ALTER TABLE statements for columns added to existing tables.

-- ── New columns on existing tables ───────────────────────────────────────────

-- users: tenant_id (backfill default 1), hire_date, department
ALTER TABLE `users` ADD `tenant_id` int NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `users` ADD `hire_date` varchar(32);
--> statement-breakpoint
ALTER TABLE `users` ADD `department` varchar(128);
--> statement-breakpoint

-- employee_training: tenant_id (backfill default 1), email, department, task_number, mfg_wo, course_name
ALTER TABLE `employee_training` ADD `tenant_id` int NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `employee_training` ADD `email` varchar(255);
--> statement-breakpoint
ALTER TABLE `employee_training` ADD `department` varchar(128);
--> statement-breakpoint
ALTER TABLE `employee_training` ADD `task_number` varchar(64);
--> statement-breakpoint
ALTER TABLE `employee_training` ADD `mfg_wo` varchar(64);
--> statement-breakpoint
ALTER TABLE `employee_training` ADD `course_name` varchar(255);
--> statement-breakpoint

-- task_timesheets: task_rev_level, qa_status (added after 0007)
ALTER TABLE `task_timesheets` ADD `task_rev_level` varchar(32);
--> statement-breakpoint
ALTER TABLE `task_timesheets` ADD `qa_status` varchar(16) NOT NULL DEFAULT 'PENDING_QA';
--> statement-breakpoint

-- wo_tracker: tenant_id, ncr_number, qa_status (added after 0007)
ALTER TABLE `wo_tracker` ADD `tenant_id` int NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `wo_tracker` ADD `ncr_number` varchar(32);
--> statement-breakpoint
ALTER TABLE `wo_tracker` ADD `qa_status` varchar(16) NOT NULL DEFAULT 'PENDING_QA';
--> statement-breakpoint

-- tooling_certifications: tenant_id (added after 0007)
ALTER TABLE `tooling_certifications` ADD `tenant_id` int NOT NULL DEFAULT 1;
--> statement-breakpoint

-- ── New tables ────────────────────────────────────────────────────────────────

CREATE TABLE `tenants` (
	`id` int AUTO_INCREMENT NOT NULL,
	`slug` varchar(64) NOT NULL,
	`name` varchar(128) NOT NULL,
	`plan` varchar(32) NOT NULL DEFAULT 'starter',
	`planned_productivity` int NOT NULL DEFAULT 85,
	`ncr_counter_seed` int NOT NULL DEFAULT 0,
	`rncr_counter_seed` int NOT NULL DEFAULT 0,
	`wo_counter_seed` int NOT NULL DEFAULT 0,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `tenants_id` PRIMARY KEY(`id`),
	CONSTRAINT `tenants_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint

CREATE TABLE `wo_timesheets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`log_id` varchar(64) NOT NULL,
	`name` varchar(128) NOT NULL,
	`stamp_number` varchar(32) NOT NULL,
	`work_order` varchar(64) NOT NULL,
	`step_number` varchar(32) NOT NULL,
	`rework` boolean NOT NULL DEFAULT false,
	`date_time_in` timestamp NOT NULL,
	`date_time_out` timestamp,
	`total_hours` decimal(8,2),
	`status` varchar(32) NOT NULL DEFAULT 'COMPLETED',
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `wo_timesheets_id` PRIMARY KEY(`id`),
	CONSTRAINT `wo_timesheets_log_id_unique` UNIQUE(`log_id`)
);
--> statement-breakpoint
CREATE INDEX `idx_wo_timesheets_tenant` ON `wo_timesheets` (`tenant_id`);
--> statement-breakpoint

CREATE TABLE `indirect_hours` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`log_id` varchar(64) NOT NULL,
	`name` varchar(128) NOT NULL,
	`stamp_number` varchar(32) NOT NULL,
	`category` varchar(64) NOT NULL,
	`date_time_in` timestamp NOT NULL,
	`date_time_out` timestamp,
	`total_hours` decimal(8,6),
	`status` varchar(32) NOT NULL DEFAULT 'IN PROGRESS',
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `indirect_hours_id` PRIMARY KEY(`id`),
	CONSTRAINT `indirect_hours_log_id_unique` UNIQUE(`log_id`)
);
--> statement-breakpoint
CREATE INDEX `idx_indirect_hours_tenant` ON `indirect_hours` (`tenant_id`);
--> statement-breakpoint

CREATE TABLE `stockroom_movement` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`inventory_id` int NOT NULL,
	`action` varchar(32) NOT NULL,
	`quantity` int NOT NULL DEFAULT 0,
	`moved_by` varchar(128) NOT NULL,
	`date_time` timestamp NOT NULL,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `stockroom_movement_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_stockroom_movement_tenant` ON `stockroom_movement` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `idx_stockroom_movement_inventory` ON `stockroom_movement` (`inventory_id`);
--> statement-breakpoint

CREATE TABLE `qa_inspections` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`inspection_id` varchar(64) NOT NULL,
	`inspector_name` varchar(128) NOT NULL,
	`inspector_stamp` varchar(32) NOT NULL,
	`inspection_type` varchar(16) NOT NULL,
	`aircraft_sn` varchar(64),
	`task_number` varchar(64),
	`work_order_number` varchar(64),
	`step_number` varchar(64),
	`result` varchar(16) NOT NULL,
	`ncr_required` boolean NOT NULL DEFAULT false,
	`ncr_type` varchar(16),
	`notes` text,
	`photo_url` varchar(512),
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `qa_inspections_id` PRIMARY KEY(`id`),
	CONSTRAINT `qa_inspections_inspection_id_unique` UNIQUE(`inspection_id`)
);
--> statement-breakpoint
CREATE INDEX `idx_qa_inspections_tenant` ON `qa_inspections` (`tenant_id`);
--> statement-breakpoint

CREATE TABLE `ncr_sequences` (
	`tenant_id` varchar(36) NOT NULL,
	`year` int NOT NULL,
	`prefix` varchar(8) NOT NULL,
	`last_seq` int NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_ncr_sequences_pk` ON `ncr_sequences` (`tenant_id`, `year`, `prefix`);
--> statement-breakpoint

CREATE TABLE `receiving_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`log_id` varchar(64) NOT NULL,
	`ri_number` varchar(32),
	`inspector_name` varchar(128) NOT NULL,
	`inspector_stamp` varchar(32) NOT NULL,
	`po_number` varchar(64) NOT NULL,
	`kit_number` varchar(64),
	`part_number` varchar(64) NOT NULL,
	`part_description` varchar(255),
	`quantity` int NOT NULL DEFAULT 1,
	`lot_number` varchar(64),
	`serial_number` varchar(64),
	`condition_notes` text,
	`result` varchar(8) NOT NULL,
	`rncr_number` varchar(32),
	`stocked_at` timestamp,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `receiving_log_id` PRIMARY KEY(`id`),
	CONSTRAINT `receiving_log_log_id_unique` UNIQUE(`log_id`)
);
--> statement-breakpoint
CREATE INDEX `idx_receiving_log_tenant` ON `receiving_log` (`tenant_id`);
--> statement-breakpoint

CREATE TABLE `stockroom_inventory` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`part_number` varchar(64),
	`kit_number` varchar(64),
	`part_description` varchar(255),
	`quantity_on_hand` int NOT NULL DEFAULT 0,
	`reorder_threshold` int NOT NULL DEFAULT 3,
	`location` varchar(128),
	`updated_at` timestamp DEFAULT (now()),
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `stockroom_inventory_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_stockroom_inventory_tenant` ON `stockroom_inventory` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `idx_stockroom_inventory_part` ON `stockroom_inventory` (`tenant_id`, `part_number`);
--> statement-breakpoint
CREATE INDEX `idx_stockroom_inventory_kit` ON `stockroom_inventory` (`tenant_id`, `kit_number`);
--> statement-breakpoint

CREATE TABLE `stockroom_movements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`part_number` varchar(64),
	`kit_number` varchar(64),
	`movement_type` varchar(16) NOT NULL,
	`quantity` int NOT NULL,
	`quantity_after` int NOT NULL,
	`reference_po` varchar(64),
	`reference_ri_id` varchar(64),
	`reference_wo` varchar(64),
	`reference_task` varchar(64),
	`reference_ac_sn` varchar(64),
	`performed_by` varchar(128) NOT NULL,
	`notes` varchar(512),
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `stockroom_movements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_stockroom_movements_tenant` ON `stockroom_movements` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `idx_stockroom_movements_part` ON `stockroom_movements` (`tenant_id`, `part_number`);
--> statement-breakpoint
CREATE INDEX `idx_stockroom_movements_created` ON `stockroom_movements` (`created_at`);
--> statement-breakpoint

CREATE TABLE `task_rev_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`task_number` varchar(32) NOT NULL,
	`rev_level` varchar(16) NOT NULL,
	`effective_from_sn` varchar(32) NOT NULL,
	`changed_by` varchar(64),
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `task_rev_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_task_rev_history_tenant` ON `task_rev_history` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `idx_task_rev_history_task` ON `task_rev_history` (`task_number`);
--> statement-breakpoint

CREATE TABLE `task_planning` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`aircraft_number` varchar(64) NOT NULL,
	`task_number` varchar(32) NOT NULL,
	`rev_level` varchar(32),
	`team` varchar(64),
	`actual_hours` varchar(16) NOT NULL DEFAULT '0:00:00',
	`status` varchar(64) NOT NULL DEFAULT 'Not Started',
	`qa_status` varchar(64) NOT NULL DEFAULT 'Not Started',
	`qa_state` varchar(64),
	`rework_hours` varchar(16) NOT NULL DEFAULT '0:00:00',
	`non_rework_hours` varchar(16) NOT NULL DEFAULT '0:00:00',
	`planned_hours` varchar(16) NOT NULL DEFAULT '0:00:00',
	`productivity` varchar(16),
	`planned_productivity` varchar(16),
	`target` varchar(16) NOT NULL DEFAULT '90.00%',
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `task_planning_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_task_planning_tenant` ON `task_planning` (`tenant_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_task_planning_key` ON `task_planning` (`tenant_id`, `aircraft_number`, `task_number`);
--> statement-breakpoint

CREATE TABLE `team_hours` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`wo_number` varchar(32),
	`rev_level` varchar(32),
	`team` varchar(64),
	`aircraft_number` varchar(64),
	`actual_hours` varchar(16) NOT NULL DEFAULT '0:00:00',
	`planned_hours` varchar(16) NOT NULL DEFAULT '0:00:00',
	`target` varchar(16),
	`planned_productivity` varchar(16),
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `team_hours_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_team_hours_tenant` ON `team_hours` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `idx_team_hours_wo_number` ON `team_hours` (`tenant_id`, `wo_number`);
--> statement-breakpoint

CREATE TABLE `aircraft_summary` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`aircraft_number` varchar(64) NOT NULL,
	`productivity_per_sn` varchar(16),
	`ncr_count` int NOT NULL DEFAULT 0,
	`qa_inspector` int NOT NULL DEFAULT 0,
	`mfg_eng` int NOT NULL DEFAULT 0,
	`mrb_eng` int NOT NULL DEFAULT 0,
	`mfg_eng_plan` int NOT NULL DEFAULT 0,
	`correction_by` int NOT NULL DEFAULT 0,
	`qa_approval` int NOT NULL DEFAULT 0,
	`closed_ncrs` int NOT NULL DEFAULT 0,
	`inv_in_stock` int NOT NULL DEFAULT 0,
	`inv_temp_unavailable` int NOT NULL DEFAULT 0,
	`inv_repurchase_needed` int NOT NULL DEFAULT 0,
	`inv_stock_room` int NOT NULL DEFAULT 0,
	`inv_shop` int NOT NULL DEFAULT 0,
	`inv_staging` int NOT NULL DEFAULT 0,
	`inv_moved_to_shop` int NOT NULL DEFAULT 0,
	`inv_quarantine` int NOT NULL DEFAULT 0,
	`promise_delivery_date` varchar(16) NOT NULL DEFAULT '05-10-2026',
	`total_actual_hours` decimal(10,2) NOT NULL DEFAULT '0',
	`total_rework_hours` decimal(10,2) NOT NULL DEFAULT '0',
	`total_planned_hours` decimal(10,2) NOT NULL DEFAULT '0',
	`created_at` timestamp DEFAULT (now()),
	`updated_at` timestamp DEFAULT (now()),
	CONSTRAINT `aircraft_summary_id` PRIMARY KEY(`id`),
	CONSTRAINT `aircraft_summary_aircraft_number_unique` UNIQUE(`aircraft_number`)
);
--> statement-breakpoint
CREATE INDEX `idx_aircraft_summary_tenant` ON `aircraft_summary` (`tenant_id`);
--> statement-breakpoint

CREATE TABLE `wo_templates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`wo_number` varchar(32) NOT NULL,
	`work_order_number` varchar(64),
	`wo_type` varchar(32) NOT NULL DEFAULT 'mro',
	`aircraft_sn` varchar(64),
	`assembly_number` varchar(128),
	`assembly_rev_level` varchar(32),
	`task_number` varchar(64),
	`rev_level` varchar(16),
	`serial_number_effectivity` varchar(64),
	`mro_manager` varchar(128),
	`planned_date` varchar(32),
	`target_completion_date` varchar(32),
	`initiated_by` varchar(128) NOT NULL,
	`wo_description` text,
	`step1_signed_by` varchar(128),
	`step1_signed_at` timestamp,
	`scope_notes` text,
	`estimated_hours` varchar(16),
	`planned_steps` text,
	`maintenance_manual` varchar(256),
	`maintenance_manual_number` varchar(128),
	`chapters` text,
	`drawings` text,
	`special_tooling` text,
	`step2_signed_by` varchar(128),
	`step2_signed_at` timestamp,
	`parts` text,
	`parts_notes` text,
	`material_certs_required` varchar(8),
	`step3_signed_by` varchar(128),
	`step3_signed_at` timestamp,
	`step_executions` text,
	`completion_notes` text,
	`actual_hours` varchar(16),
	`tech_stamp` varchar(64),
	`step4_signed_by` varchar(128),
	`step4_signed_at` timestamp,
	`qa1_result` varchar(16),
	`qa1_notes` text,
	`qa1_stamp` varchar(64),
	`step5_signed_by` varchar(128),
	`step5_signed_at` timestamp,
	`qa_final_result` varchar(16),
	`qa_final_notes` text,
	`qa_final_stamp` varchar(64),
	`step6_signed_by` varchar(128),
	`step6_signed_at` timestamp,
	`close_out_notes` text,
	`supervisor_stamp` varchar(64),
	`step7_signed_by` varchar(128),
	`step7_signed_at` timestamp,
	`current_step` int NOT NULL DEFAULT 1,
	`wo_status` varchar(32) NOT NULL DEFAULT 'OPEN',
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `wo_templates_id` PRIMARY KEY(`id`),
	CONSTRAINT `wo_templates_wo_number_unique` UNIQUE(`wo_number`)
);
--> statement-breakpoint
CREATE INDEX `idx_wo_templates_tenant` ON `wo_templates` (`tenant_id`);
--> statement-breakpoint

CREATE TABLE `wo_steps` (
	`id` int AUTO_INCREMENT NOT NULL,
	`wo_id` int NOT NULL,
	`step_number` int NOT NULL DEFAULT 1,
	`title` varchar(255) NOT NULL,
	`description` text,
	`team` varchar(64),
	`estimated_hours` int,
	`status` varchar(32) NOT NULL DEFAULT 'planned',
	`assigned_to` varchar(128),
	`notes` text,
	`tenant_id` int NOT NULL DEFAULT 1,
	`created_at` timestamp DEFAULT (now()),
	`updated_at` timestamp DEFAULT (now()),
	CONSTRAINT `wo_steps_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_wo_steps_wo_id` ON `wo_steps` (`wo_id`);
--> statement-breakpoint
CREATE INDEX `idx_wo_steps_tenant` ON `wo_steps` (`tenant_id`, `wo_id`);
--> statement-breakpoint

CREATE TABLE `super_admins` (
	`id` int AUTO_INCREMENT NOT NULL,
	`username` varchar(64) NOT NULL,
	`passcode_hash` varchar(255) NOT NULL,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `super_admins_id` PRIMARY KEY(`id`),
	CONSTRAINT `super_admins_username_unique` UNIQUE(`username`)
);
--> statement-breakpoint

CREATE TABLE `portal_sessions` (
	`token` varchar(64) NOT NULL,
	`tenant_id` int NOT NULL,
	`username` varchar(128) NOT NULL,
	`role` varchar(32) NOT NULL,
	`expires_at` timestamp NOT NULL,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `portal_sessions_token` PRIMARY KEY(`token`)
);
--> statement-breakpoint
CREATE INDEX `idx_portal_sessions_expires` ON `portal_sessions` (`expires_at`);
--> statement-breakpoint

CREATE TABLE `baseline_snapshots` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`label` varchar(128) NOT NULL,
	`created_by` varchar(64) NOT NULL DEFAULT 'admin',
	`snapshot_at` timestamp DEFAULT (now()),
	`aircraft_count` int NOT NULL DEFAULT 0,
	`tasks_count` int NOT NULL DEFAULT 0,
	`work_orders_count` int NOT NULL DEFAULT 0,
	`task_planning_count` int NOT NULL DEFAULT 0,
	`team_hours_count` int NOT NULL DEFAULT 0,
	`payload` text NOT NULL,
	CONSTRAINT `baseline_snapshots_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_baseline_snapshots_tenant` ON `baseline_snapshots` (`tenant_id`);
--> statement-breakpoint

CREATE TABLE `workforce_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`event_type` varchar(32) NOT NULL,
	`employee_name` varchar(128) NOT NULL,
	`badge_number` varchar(32),
	`department` varchar(128),
	`event_date` varchar(32) NOT NULL,
	`notes` text,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `workforce_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_workforce_events_tenant` ON `workforce_events` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `idx_workforce_events_date` ON `workforce_events` (`tenant_id`, `event_date`);
--> statement-breakpoint

CREATE TABLE `safety_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`event_type` varchar(32) NOT NULL,
	`employee_name` varchar(128) NOT NULL,
	`badge_number` varchar(32),
	`event_date` varchar(32) NOT NULL,
	`description` text,
	`days_lost` int,
	`resolved` int NOT NULL DEFAULT 0,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `safety_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_safety_events_tenant` ON `safety_events` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `idx_safety_events_date` ON `safety_events` (`tenant_id`, `event_date`);
--> statement-breakpoint

CREATE TABLE `performance_metrics` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`metric_key` varchar(64) NOT NULL,
	`actual` varchar(64) NOT NULL DEFAULT '',
	`target` varchar(64) NOT NULL DEFAULT '',
	`trend` varchar(64) NOT NULL DEFAULT '',
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `performance_metrics_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_perf_metric` ON `performance_metrics` (`tenant_id`, `metric_key`);
--> statement-breakpoint
CREATE INDEX `idx_perf_metrics_tenant` ON `performance_metrics` (`tenant_id`);
--> statement-breakpoint

CREATE TABLE `audit_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenant_id` int NOT NULL DEFAULT 1,
	`user_id` int,
	`username` varchar(128) NOT NULL,
	`action` varchar(64) NOT NULL,
	`entity_type` varchar(64),
	`entity_id` varchar(64),
	`old_value` varchar(4096),
	`new_value` varchar(4096),
	`ip_address` varchar(64),
	`user_agent` varchar(512),
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `audit_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_audit_log_tenant` ON `audit_log` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `idx_audit_log_created` ON `audit_log` (`created_at`);
