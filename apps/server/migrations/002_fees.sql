-- School fees. Students and families are opaque codes; amounts in minor units.

CREATE TABLE IF NOT EXISTS students (
  code VARCHAR(32) NOT NULL PRIMARY KEY,
  school VARCHAR(32) NOT NULL,
  family VARCHAR(32) NOT NULL,
  grade CHAR(2) NOT NULL,
  options JSON NOT NULL,
  bursary_bps INT NOT NULL DEFAULT 0,
  bursary_reason VARCHAR(16) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  KEY idx_student_family (school, family)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoices (
  id CHAR(36) NOT NULL PRIMARY KEY,
  school VARCHAR(32) NOT NULL,
  student VARCHAR(32) NOT NULL,
  term CHAR(7) NOT NULL,
  term_start DATE NOT NULL,
  lines JSON NOT NULL,
  total BIGINT NOT NULL,
  plan ENUM('FULL', 'THREE', 'MONTHLY') NOT NULL DEFAULT 'THREE',
  plan_discount BIGINT NOT NULL DEFAULT 0,
  instalments JSON NOT NULL,
  UNIQUE KEY uq_invoice_term (student, term),
  CONSTRAINT fk_invoice_student FOREIGN KEY (student) REFERENCES students (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS receipts (
  id CHAR(36) NOT NULL PRIMARY KEY,
  school VARCHAR(32) NOT NULL,
  number VARCHAR(48) NOT NULL,
  invoice_id CHAR(36) NOT NULL,
  student VARCHAR(32) NOT NULL,
  amount BIGINT NOT NULL,
  method ENUM('CASH', 'BANK', 'MOBILE') NOT NULL,
  received_on DATE NOT NULL,
  allocation JSON NOT NULL,
  cashier VARCHAR(64) NOT NULL,
  UNIQUE KEY uq_receipt_number (number),
  CONSTRAINT fk_receipt_invoice FOREIGN KEY (invoice_id) REFERENCES invoices (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Gapless receipt numbering per school and year.
CREATE TABLE IF NOT EXISTS receipt_sequences (
  school VARCHAR(32) NOT NULL,
  year CHAR(4) NOT NULL,
  last_no INT UNSIGNED NOT NULL,
  PRIMARY KEY (school, year)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
