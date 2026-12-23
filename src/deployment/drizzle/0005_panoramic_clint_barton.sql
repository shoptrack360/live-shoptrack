ALTER TABLE `users` MODIFY COLUMN `stamp_number` varchar(32);--> statement-breakpoint
ALTER TABLE `users` ADD `badge_number` varchar(32) NOT NULL;