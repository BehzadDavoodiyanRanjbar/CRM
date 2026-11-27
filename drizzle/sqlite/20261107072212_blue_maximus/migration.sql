ALTER TABLE `signup_requests` ADD `sms_hash` text;--> statement-breakpoint
ALTER TABLE `signup_requests` ADD `sms_expires_at` integer;--> statement-breakpoint
ALTER TABLE `signup_requests` ADD `sms_sent_at` integer;--> statement-breakpoint
ALTER TABLE `signup_requests` ADD `sms_attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `signup_requests` ADD `phone_verified` integer DEFAULT false NOT NULL;