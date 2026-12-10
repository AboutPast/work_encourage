CREATE DATABASE IF NOT EXISTS `work_encourage`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `work_encourage`;

CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `username` VARCHAR(100) NOT NULL COMMENT '用户名称（显示用）',
  `account` VARCHAR(100) NOT NULL COMMENT '登录账号（唯一）',
  `password_hash` VARCHAR(255) NOT NULL COMMENT 'bcrypt 加密后的密码',
  `data_json` LONGTEXT COMMENT '用户全部应用数据的 JSON 字符串',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_account` (`account`),
  KEY `idx_updated_at` (`updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='上班鼓励器用户表，一人一条数据';
