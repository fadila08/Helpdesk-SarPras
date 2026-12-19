CREATE TABLE users (
  user_id INT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  role ENUM('coordinator','technician','reporter') NOT NULL,
  skills VARCHAR(255) NOT NULL DEFAULT '',
  email VARCHAR(180) NOT NULL UNIQUE,
  can_override_workload BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE technician_capacities (
  technician_id INT PRIMARY KEY,
  capacity INT NOT NULL CHECK (capacity > 0),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (technician_id) REFERENCES users(user_id)
);

CREATE TABLE issues_report (
  report_id INT PRIMARY KEY,
  report_code VARCHAR(40) NOT NULL UNIQUE,
  reporter_id INT NOT NULL,
  category VARCHAR(100) NOT NULL,
  location VARCHAR(160) NOT NULL,
  priority ENUM('low','medium','high') NOT NULL DEFAULT 'medium',
  status ENUM('new','verified','assigned','in_progress','resolved') NOT NULL DEFAULT 'new',
  description TEXT NOT NULL,
  asset_code VARCHAR(50),
  asset_name VARCHAR(120),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (reporter_id) REFERENCES users(user_id)
);

CREATE TABLE assignments (
  assignment_id INT AUTO_INCREMENT PRIMARY KEY,
  report_id INT NOT NULL,
  technician_id INT NOT NULL,
  status ENUM('active','in_progress','completed','cancelled') NOT NULL DEFAULT 'active',
  assigned_by INT NOT NULL,
  assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  notification_status ENUM('PENDING','CREATED','FAILED') NOT NULL DEFAULT 'PENDING',
  active_report_key INT GENERATED ALWAYS AS (CASE WHEN status IN ('active','in_progress') THEN report_id ELSE NULL END) STORED,
  UNIQUE KEY uq_one_active_report (active_report_key),
  INDEX ix_technician_status (technician_id,status),
  FOREIGN KEY (report_id) REFERENCES issues_report(report_id),
  FOREIGN KEY (technician_id) REFERENCES users(user_id),
  FOREIGN KEY (assigned_by) REFERENCES users(user_id)
);

CREATE TABLE assignment_logs (
  log_id INT AUTO_INCREMENT PRIMARY KEY,
  report_id INT NOT NULL,
  assignment_id INT DEFAULT NULL,
  actor_id INT NOT NULL,
  event VARCHAR(80) NOT NULL,
  detail JSON DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_report_history (report_id, created_at),
  FOREIGN KEY (report_id) REFERENCES issues_report(report_id),
  FOREIGN KEY (assignment_id) REFERENCES assignments(assignment_id),
  FOREIGN KEY (actor_id) REFERENCES users(user_id)
);

CREATE TABLE notifications (
  notification_id INT AUTO_INCREMENT PRIMARY KEY,
  recipient_id INT NOT NULL,
  report_id INT DEFAULT NULL,
  assignment_id INT DEFAULT NULL,
  type VARCHAR(80) NOT NULL,
  message VARCHAR(500) NOT NULL,
  read_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_assignment_notification (assignment_id,type),
  FOREIGN KEY (recipient_id) REFERENCES users(user_id),
  FOREIGN KEY (report_id) REFERENCES issues_report(report_id),
  FOREIGN KEY (assignment_id) REFERENCES assignments(assignment_id)
);

INSERT INTO users (user_id, name, role, skills, email, can_override_workload) VALUES
  (1, 'Admin Sarpras', 'coordinator', '', 'admin@sarpras.local', TRUE),
  (2, 'Koordinator Sarpras', 'coordinator', '', 'koordinator@sarpras.local', FALSE),
  (25, 'Rizky Maulana', 'technician', 'AC, HVAC', 'rizky@sarpras.local', FALSE),
  (26, 'Dedi Kurniawan', 'technician', 'Kelistrikan, AC', 'dedi@sarpras.local', FALSE),
  (27, 'Andi Pratama', 'technician', 'AC, Kelistrikan', 'andi@sarpras.local', FALSE),
  (28, 'Fajar Hidayat', 'technician', 'Plumbing, Umum', 'fajar@sarpras.local', FALSE),
  (10, 'Budi Santoso', 'reporter', '', 'budi@sarpras.local', FALSE);

INSERT INTO technician_capacities (technician_id, capacity) VALUES (25,5),(26,5),(27,5),(28,5);

INSERT INTO issues_report (report_id, report_code, reporter_id, category, location, priority, status, description, asset_code, asset_name, created_at) VALUES
  (101,'LP-2025-0148',10,'AC','Ruang Kelas A101','high','verified','AC di ruang kelas A101 tidak menyala sejak pagi. Suhu ruangan terasa panas dan mengganggu kegiatan belajar.','AC-A101','AC Ruang Kelas A101','2025-01-20 02:15:00'),
  (102,'LP-2025-0147',10,'Kelistrikan','Laboratorium B203','high','assigned','Lampu dan stop kontak di laboratorium perlu diperiksa.','EL-B203','Instalasi listrik B203','2025-01-19 07:20:00'),
  (103,'LP-2025-0146',10,'AC','Ruang Rapat C301','medium','verified','Unit AC mengeluarkan suara bising dan perlu pemeriksaan teknisi.','AC-C301','AC Ruang Rapat C301','2025-01-19 04:05:00'),
  (104,'LP-2025-0145',10,'AC','Ruang D101','medium','assigned','Pemeriksaan unit AC.','AC-D101','AC D101','2025-01-18 03:00:00'),
  (105,'LP-2025-0144',10,'AC','Ruang D102','medium','assigned','Pemeriksaan unit AC.','AC-D102','AC D102','2025-01-18 03:00:00'),
  (106,'LP-2025-0143',10,'Kelistrikan','Ruang D103','medium','assigned','Pemeriksaan instalasi.','EL-D103','Instalasi D103','2025-01-17 03:00:00'),
  (107,'LP-2025-0142',10,'Kelistrikan','Ruang D104','medium','assigned','Pemeriksaan instalasi.','EL-D104','Instalasi D104','2025-01-17 03:00:00'),
  (108,'LP-2025-0141',10,'AC','Ruang E101','medium','assigned','Pemeriksaan unit AC.','AC-E101','AC E101','2025-01-16 03:00:00'),
  (109,'LP-2025-0140',10,'AC','Ruang E102','medium','assigned','Pemeriksaan unit AC.','AC-E102','AC E102','2025-01-16 03:00:00'),
  (110,'LP-2025-0139',10,'Kelistrikan','Ruang E103','medium','assigned','Pemeriksaan instalasi.','EL-E103','Instalasi E103','2025-01-16 02:00:00'),
  (111,'LP-2025-0138',10,'AC','Ruang E104','medium','assigned','Pemeriksaan unit AC.','AC-E104','AC E104','2025-01-15 03:00:00'),
  (112,'LP-2025-0137',10,'AC','Ruang F101','medium','assigned','Pemeriksaan unit AC.','AC-F101','AC F101','2025-01-15 03:00:00'),
  (113,'LP-2025-0136',10,'Kelistrikan','Ruang F102','medium','assigned','Pemeriksaan instalasi.','EL-F102','Instalasi F102','2025-01-14 03:00:00'),
  (114,'LP-2025-0135',10,'Plumbing','Toilet F1','medium','assigned','Pemeriksaan saluran air.','PL-F1','Saluran air F1','2025-01-14 03:00:00');

INSERT INTO assignments (assignment_id, report_id, technician_id, status, assigned_by, notification_status) VALUES
  (400,102,25,'active',1,'CREATED'),(401,104,26,'active',1,'CREATED'),
  (402,105,26,'active',1,'CREATED'),(403,106,26,'active',1,'CREATED'),
  (404,107,26,'active',1,'CREATED'),(405,110,26,'active',1,'CREATED'),
  (406,108,25,'active',1,'CREATED'),(407,109,25,'active',1,'CREATED'),
  (408,111,26,'active',1,'CREATED'),(409,112,27,'active',1,'CREATED'),
  (410,113,27,'active',1,'CREATED'),(411,114,28,'active',1,'CREATED');

INSERT INTO assignment_logs (report_id, assignment_id, actor_id, event, detail)
SELECT report_id, assignment_id, assigned_by, 'ASSIGNMENT_CREATED', JSON_OBJECT('technicianId', technician_id) FROM assignments;
INSERT INTO notifications (recipient_id,report_id,assignment_id,type,message,read_at)
SELECT technician_id,report_id,assignment_id,'ASSIGNMENT_CREATED','Anda mendapat penugasan laporan sarana dan prasarana.',CURRENT_TIMESTAMP FROM assignments;
