CREATE TABLE `daily_counters` (
	`date` text NOT NULL,
	`region` text NOT NULL,
	`key` text NOT NULL,
	`value` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`date`, `region`, `key`)
);
