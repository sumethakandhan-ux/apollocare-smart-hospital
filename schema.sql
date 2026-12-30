CREATE DATABASE IF NOT EXISTS apollocare_db;
USE apollocare_db;

CREATE TABLE IF NOT EXISTS hospitals (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    area VARCHAR(140) NOT NULL,
    distance_km DECIMAL(4, 1) NOT NULL,
    services VARCHAR(120) NOT NULL,
    phone VARCHAR(30) DEFAULT '+91 44 2829 3333',
    hours VARCHAR(60) DEFAULT '24/7 Open'
);

CREATE TABLE IF NOT EXISTS doctors (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    specialty VARCHAR(80) NOT NULL,
    experience_years INT NOT NULL,
    hospital VARCHAR(120) NOT NULL,
    fee DECIMAL(10, 2) NOT NULL,
    rating DECIMAL(3, 2) DEFAULT 4.8,
    available_today BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS appointments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    token_no VARCHAR(20) NOT NULL,
    patient_name VARCHAR(100) NOT NULL,
    patient_phone VARCHAR(20) NOT NULL,
    doctor_id INT NOT NULL,
    appointment_date DATE NOT NULL,
    time_slot VARCHAR(30) NOT NULL,
    payment_method VARCHAR(40) DEFAULT 'UPI',
    payment_status ENUM('Pending', 'Paid') DEFAULT 'Paid',
    fee DECIMAL(10, 2) NOT NULL,
    status ENUM('Waiting', 'In Consultation', 'Completed', 'Cancelled') DEFAULT 'Waiting',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS medical_records (
    id INT AUTO_INCREMENT PRIMARY KEY,
    patient_name VARCHAR(100) NOT NULL,
    doctor_name VARCHAR(100) NOT NULL,
    diagnosis VARCHAR(255) NOT NULL,
    prescription TEXT NOT NULL,
    visit_date DATE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reviews (
    id INT AUTO_INCREMENT PRIMARY KEY,
    doctor_id INT NOT NULL,
    patient_name VARCHAR(100) NOT NULL,
    rating INT CHECK (rating BETWEEN 1 AND 5),
    comment TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    phone VARCHAR(20) DEFAULT '',
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('patient', 'doctor', 'admin') NOT NULL DEFAULT 'patient',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Seed Hospitals (Chennai)
INSERT INTO hospitals (name, area, distance_km, services, phone, hours) VALUES
('Apollo Main Hospital', 'Greams Road, Chennai', 2.4, '24/7 Emergency', '+91 44 2829 3333', '24/7 Open'),
('Apollo Speciality Hospital', 'Teynampet, Chennai', 3.8, 'Cardiac & Neuro', '+91 44 2433 6119', '24/7 Open'),
('Apollo Spectra Hospital', 'Alwarpet, Chennai', 4.6, 'Day Care & Ortho', '+91 44 6686 2000', '7 AM - 10 PM'),
('Apollo Children''s Hospital', 'Thousand Lights, Chennai', 2.9, 'Pediatric ICU', '+91 44 2829 8282', '24/7 Open');

-- Seed Doctors
INSERT INTO doctors (name, specialty, experience_years, hospital, fee, rating, available_today) VALUES
('Dr. Arvind Swaminathan', 'Cardiology', 18, 'Apollo Main, Greams Road', 1000.00, 4.9, TRUE),
('Dr. Priya Venkatesh', 'Neurology', 14, 'Apollo Speciality, Teynampet', 900.00, 4.8, TRUE),
('Dr. Karthik Ramanathan', 'Orthopedics', 12, 'Apollo Spectra, Alwarpet', 750.00, 4.7, TRUE),
('Dr. Meera Subramanian', 'Pediatrics', 10, 'Apollo Children''s, Thousand Lights', 600.00, 4.9, TRUE),
('Dr. Suresh Babu', 'Dermatology', 9, 'Apollo Clinic, Adyar', 650.00, 4.6, TRUE),
('Dr. Ananya Krishnan', 'General Medicine', 11, 'Apollo Hospital, OMR', 500.00, 4.8, TRUE);

-- Seed Medical Records (EHR)
INSERT INTO medical_records (patient_name, doctor_name, diagnosis, prescription, visit_date) VALUES
('Ramesh Kumar', 'Dr. Arvind Swaminathan', 'Mild Hypertension', 'Tab. Telmisartan 40mg OD after breakfast. Low-sodium diet & daily 30-min walk.', '2026-12-10'),
('Divya Sundar', 'Dr. Priya Venkatesh', 'Tension Headache', 'Tab. Naproxen 250mg SOS (max 2/day). Hydration & ergonomic screen breaks.', '2026-12-14');

-- Seed Patient Reviews
INSERT INTO reviews (doctor_id, patient_name, rating, comment) VALUES
(1, 'Lakshmi N.', 5, 'Very clear diagnosis and minimal waiting time with the digital token.'),
(2, 'Senthil V.', 5, 'Thorough neurological evaluation and compassionate follow-up.'),
(4, 'Kavitha R.', 5, 'Wonderful with kids and explained the medication schedule clearly.');
