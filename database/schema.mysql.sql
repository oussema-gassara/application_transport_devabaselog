-- MySQL 8.0.16+
-- Schéma initial de l'application de transport.
-- Les identifiants sont stables : MySQL interdit les cascades UPDATE sur les colonnes utilisées dans CHECK.
-- Le script ne supprime aucune base ni aucune table.

CREATE DATABASE IF NOT EXISTS application_transport
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE application_transport;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  role ENUM('CLIENT', 'DRIVER', 'ADMIN') NOT NULL,
  full_name VARCHAR(140) NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(32) NULL,
  password_hash VARCHAR(255) NOT NULL,
  account_status ENUM('ACTIVE', 'SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role_status (role, account_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS client_profiles (
  user_id BIGINT UNSIGNED NOT NULL,
  client_number VARCHAR(40) NOT NULL,
  phone_verified TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_client_profiles_number (client_number),
  CONSTRAINT fk_client_profiles_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS driver_profiles (
  user_id BIGINT UNSIGNED NOT NULL,
  driver_code VARCHAR(40) NOT NULL,
  availability_status ENUM('AVAILABLE', 'UNAVAILABLE', 'SUSPENDED') NOT NULL DEFAULT 'AVAILABLE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_driver_profiles_code (driver_code),
  CONSTRAINT fk_driver_profiles_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_profiles (
  user_id BIGINT UNSIGNED NOT NULL,
  admin_code VARCHAR(40) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_admin_profiles_code (admin_code),
  CONSTRAINT fk_admin_profiles_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS client_pmr_profiles (
  client_user_id BIGINT UNSIGNED NOT NULL,
  verification_status ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
  discount_rate DECIMAL(5,4) NOT NULL DEFAULT 0.0600,
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  validated_by_admin_user_id BIGINT UNSIGNED NULL,
  validated_at DATETIME NULL,
  admin_note VARCHAR(500) NULL,
  PRIMARY KEY (client_user_id),
  KEY idx_client_pmr_status (verification_status),
  CONSTRAINT chk_client_pmr_discount CHECK (discount_rate = 0.0600),
  CONSTRAINT fk_client_pmr_client
    FOREIGN KEY (client_user_id) REFERENCES client_profiles (user_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_client_pmr_admin
    FOREIGN KEY (validated_by_admin_user_id) REFERENCES admin_profiles (user_id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cities (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_cities_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS routes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  origin_city_id BIGINT UNSIGNED NOT NULL,
  destination_city_id BIGINT UNSIGNED NOT NULL,
  base_fare DECIMAL(10,2) NOT NULL,
  planned_duration_minutes SMALLINT UNSIGNED NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_routes_origin_destination (origin_city_id, destination_city_id),
  CONSTRAINT chk_routes_different_cities CHECK (origin_city_id <> destination_city_id),
  CONSTRAINT chk_routes_fare_nonnegative CHECK (base_fare >= 0),
  CONSTRAINT fk_routes_origin_city
    FOREIGN KEY (origin_city_id) REFERENCES cities (id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_routes_destination_city
    FOREIGN KEY (destination_city_id) REFERENCES cities (id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vehicles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  registration_number VARCHAR(32) NOT NULL,
  vehicle_type ENUM('BUS', 'LOUAGE') NOT NULL,
  capacity SMALLINT UNSIGNED NOT NULL,
  vehicle_status ENUM('ACTIVE', 'MAINTENANCE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_vehicles_registration (registration_number),
  CONSTRAINT chk_vehicles_capacity CHECK (capacity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vehicle_seats (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  vehicle_id BIGINT UNSIGNED NOT NULL,
  seat_number VARCHAR(12) NOT NULL,
  is_accessible TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_vehicle_seat_number (vehicle_id, seat_number),
  UNIQUE KEY uq_vehicle_seat_id_vehicle (id, vehicle_id),
  CONSTRAINT fk_vehicle_seats_vehicle
    FOREIGN KEY (vehicle_id) REFERENCES vehicles (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS driver_assignments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  vehicle_id BIGINT UNSIGNED NOT NULL,
  driver_user_id BIGINT UNSIGNED NOT NULL,
  is_temporary TINYINT(1) NOT NULL DEFAULT 0,
  valid_from DATETIME NOT NULL,
  valid_to DATETIME NULL,
  approved_by_admin_user_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_driver_assignments_vehicle_period (vehicle_id, valid_from, valid_to),
  KEY idx_driver_assignments_driver_period (driver_user_id, valid_from, valid_to),
  CONSTRAINT chk_driver_assignment_dates CHECK (valid_to IS NULL OR valid_to > valid_from),
  CONSTRAINT chk_temporary_assignment_approved CHECK (is_temporary = 0 OR approved_by_admin_user_id IS NOT NULL),
  CONSTRAINT fk_driver_assignments_vehicle
    FOREIGN KEY (vehicle_id) REFERENCES vehicles (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_driver_assignments_driver
    FOREIGN KEY (driver_user_id) REFERENCES driver_profiles (user_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_driver_assignments_admin
    FOREIGN KEY (approved_by_admin_user_id) REFERENCES admin_profiles (user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS trips (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  route_id BIGINT UNSIGNED NOT NULL,
  vehicle_id BIGINT UNSIGNED NOT NULL,
  driver_user_id BIGINT UNSIGNED NULL,
  planned_departure_at DATETIME NOT NULL,
  actual_departure_at DATETIME NULL,
  initial_eta DATETIME NULL,
  current_eta DATETIME NULL,
  actual_arrival_at DATETIME NULL,
  estimated_duration_minutes SMALLINT UNSIGNED NULL,
  actual_duration_minutes SMALLINT UNSIGNED NULL,
  trip_status ENUM('DRAFT', 'PUBLISHED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
  boarding_status ENUM('NOT_OPEN', 'OPEN', 'CLOSED') NOT NULL DEFAULT 'NOT_OPEN',
  created_by_admin_user_id BIGINT UNSIGNED NOT NULL,
  published_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_trips_id_vehicle (id, vehicle_id),
  KEY idx_trips_search (route_id, planned_departure_at, trip_status),
  KEY idx_trips_vehicle_departure (vehicle_id, planned_departure_at),
  KEY idx_trips_driver_departure (driver_user_id, planned_departure_at),
  CONSTRAINT fk_trips_route
    FOREIGN KEY (route_id) REFERENCES routes (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_trips_vehicle
    FOREIGN KEY (vehicle_id) REFERENCES vehicles (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_trips_driver
    FOREIGN KEY (driver_user_id) REFERENCES driver_profiles (user_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_trips_created_by_admin
    FOREIGN KEY (created_by_admin_user_id) REFERENCES admin_profiles (user_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS trip_proposals (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  driver_user_id BIGINT UNSIGNED NOT NULL,
  route_id BIGINT UNSIGNED NOT NULL,
  vehicle_id BIGINT UNSIGNED NOT NULL,
  proposed_departure_at DATETIME NOT NULL,
  proposal_status ENUM('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING_REVIEW',
  proposed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_by_admin_user_id BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  review_note VARCHAR(500) NULL,
  resulting_trip_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_trip_proposals_resulting_trip (resulting_trip_id),
  KEY idx_trip_proposals_status_date (proposal_status, proposed_departure_at),
  CONSTRAINT fk_trip_proposals_driver
    FOREIGN KEY (driver_user_id) REFERENCES driver_profiles (user_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_trip_proposals_route
    FOREIGN KEY (route_id) REFERENCES routes (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_trip_proposals_vehicle
    FOREIGN KEY (vehicle_id) REFERENCES vehicles (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_trip_proposals_reviewer
    FOREIGN KEY (reviewed_by_admin_user_id) REFERENCES admin_profiles (user_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_trip_proposals_trip
    FOREIGN KEY (resulting_trip_id) REFERENCES trips (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Une ligne par siège matériel disponible sur un départ.
-- Le Backend crée ces lignes depuis vehicle_seats lors de la création du départ.
CREATE TABLE IF NOT EXISTS trip_seats (
  trip_id BIGINT UNSIGNED NOT NULL,
  vehicle_id BIGINT UNSIGNED NOT NULL,
  seat_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (trip_id, seat_id),
  KEY idx_trip_seats_vehicle_seat (seat_id, vehicle_id),
  CONSTRAINT fk_trip_seats_trip_vehicle
    FOREIGN KEY (trip_id, vehicle_id) REFERENCES trips (id, vehicle_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_trip_seats_vehicle_seat
    FOREIGN KEY (seat_id, vehicle_id) REFERENCES vehicle_seats (id, vehicle_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reservations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  client_user_id BIGINT UNSIGNED NOT NULL,
  trip_id BIGINT UNSIGNED NOT NULL,
  seat_id BIGINT UNSIGNED NOT NULL,
  payment_mode ENUM('ONLINE', 'PAY_ON_SITE') NOT NULL,
  reservation_status ENUM('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
  attendance_status ENUM('PENDING', 'BOARDED', 'NO_SHOW') NOT NULL DEFAULT 'PENDING',
  fare_amount DECIMAL(10,2) NOT NULL,
  discount_rate DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
  discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  final_amount DECIMAL(10,2) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_reservations_trip_mode_status (trip_id, payment_mode, reservation_status),
  KEY idx_reservations_client_date (client_user_id, created_at),
  KEY idx_reservations_trip_seat (trip_id, seat_id),
  CONSTRAINT chk_reservations_amounts CHECK (
    fare_amount >= 0 AND discount_amount >= 0 AND final_amount >= 0
    AND discount_rate >= 0 AND discount_rate <= 0.0600
  ),
  CONSTRAINT fk_reservations_client
    FOREIGN KEY (client_user_id) REFERENCES client_profiles (user_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_reservations_trip_seat
    FOREIGN KEY (trip_id, seat_id) REFERENCES trip_seats (trip_id, seat_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS walk_in_sales (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  trip_id BIGINT UNSIGNED NOT NULL,
  seat_id BIGINT UNSIGNED NOT NULL,
  driver_user_id BIGINT UNSIGNED NOT NULL,
  passenger_name VARCHAR(140) NULL,
  passenger_phone VARCHAR(32) NULL,
  payment_method ENUM('CASH') NOT NULL DEFAULT 'CASH',
  sale_status ENUM('COMPLETED', 'CANCELLED', 'REFUNDED') NOT NULL DEFAULT 'COMPLETED',
  amount DECIMAL(10,2) NOT NULL,
  sold_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_walk_in_sales_trip_status (trip_id, sale_status),
  KEY idx_walk_in_sales_driver_date (driver_user_id, sold_at),
  CONSTRAINT chk_walk_in_sale_amount CHECK (amount >= 0),
  CONSTRAINT fk_walk_in_sales_trip_seat
    FOREIGN KEY (trip_id, seat_id) REFERENCES trip_seats (trip_id, seat_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_walk_in_sales_driver
    FOREIGN KEY (driver_user_id) REFERENCES driver_profiles (user_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Allocation active commune aux réservations et aux ventes directes.
-- Sa clé primaire interdit qu'un siège d'un départ soit attribué deux fois.
CREATE TABLE IF NOT EXISTS seat_allocations (
  trip_id BIGINT UNSIGNED NOT NULL,
  seat_id BIGINT UNSIGNED NOT NULL,
  reservation_id BIGINT UNSIGNED NULL,
  walk_in_sale_id BIGINT UNSIGNED NULL,
  allocated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (trip_id, seat_id),
  UNIQUE KEY uq_seat_allocations_reservation (reservation_id),
  UNIQUE KEY uq_seat_allocations_walk_in_sale (walk_in_sale_id),
  CONSTRAINT chk_seat_allocation_one_source CHECK (
    (reservation_id IS NOT NULL AND walk_in_sale_id IS NULL)
    OR (reservation_id IS NULL AND walk_in_sale_id IS NOT NULL)
  ),
  CONSTRAINT fk_seat_allocations_trip_seat
    FOREIGN KEY (trip_id, seat_id) REFERENCES trip_seats (trip_id, seat_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_seat_allocations_reservation
    FOREIGN KEY (reservation_id) REFERENCES reservations (id)
    ON UPDATE RESTRICT ON DELETE CASCADE,
  CONSTRAINT fk_seat_allocations_walk_in_sale
    FOREIGN KEY (walk_in_sale_id) REFERENCES walk_in_sales (id)
    ON UPDATE RESTRICT ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reservation_id BIGINT UNSIGNED NULL,
  walk_in_sale_id BIGINT UNSIGNED NULL,
  payment_method ENUM('ONLINE', 'CASH') NOT NULL,
  payment_status ENUM('PENDING', 'PAID', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'PENDING',
  amount DECIMAL(10,2) NOT NULL,
  provider_reference VARCHAR(190) NULL,
  paid_at DATETIME NULL,
  refunded_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payments_reservation (reservation_id),
  UNIQUE KEY uq_payments_walk_in_sale (walk_in_sale_id),
  KEY idx_payments_status_date (payment_status, created_at),
  CONSTRAINT chk_payment_one_source CHECK (
    (reservation_id IS NOT NULL AND walk_in_sale_id IS NULL)
    OR (reservation_id IS NULL AND walk_in_sale_id IS NOT NULL)
  ),
  CONSTRAINT chk_payment_amount CHECK (amount >= 0),
  CONSTRAINT fk_payments_reservation
    FOREIGN KEY (reservation_id) REFERENCES reservations (id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_payments_walk_in_sale
    FOREIGN KEY (walk_in_sale_id) REFERENCES walk_in_sales (id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tickets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reservation_id BIGINT UNSIGNED NULL,
  walk_in_sale_id BIGINT UNSIGNED NULL,
  qr_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  ticket_status ENUM('VALID', 'BOARDED', 'VOID') NOT NULL DEFAULT 'VALID',
  issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tickets_reservation (reservation_id),
  UNIQUE KEY uq_tickets_walk_in_sale (walk_in_sale_id),
  UNIQUE KEY uq_tickets_qr_token_hash (qr_token_hash),
  CONSTRAINT chk_ticket_one_source CHECK (
    (reservation_id IS NOT NULL AND walk_in_sale_id IS NULL)
    OR (reservation_id IS NULL AND walk_in_sale_id IS NOT NULL)
  ),
  CONSTRAINT fk_tickets_reservation
    FOREIGN KEY (reservation_id) REFERENCES reservations (id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_tickets_walk_in_sale
    FOREIGN KEY (walk_in_sale_id) REFERENCES walk_in_sales (id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS boarding_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ticket_id BIGINT UNSIGNED NOT NULL,
  driver_user_id BIGINT UNSIGNED NOT NULL,
  scanned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  result ENUM('ACCEPTED') NOT NULL DEFAULT 'ACCEPTED',
  cash_confirmed TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_boarding_records_ticket (ticket_id),
  KEY idx_boarding_records_driver_time (driver_user_id, scanned_at),
  CONSTRAINT fk_boarding_records_ticket
    FOREIGN KEY (ticket_id) REFERENCES tickets (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_boarding_records_driver
    FOREIGN KEY (driver_user_id) REFERENCES driver_profiles (user_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gps_locations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  trip_id BIGINT UNSIGNED NOT NULL,
  latitude DECIMAL(10,7) NOT NULL,
  longitude DECIMAL(10,7) NOT NULL,
  accuracy_meters DECIMAL(8,2) NULL,
  recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_gps_locations_trip_time (trip_id, recorded_at),
  CONSTRAINT fk_gps_locations_trip
    FOREIGN KEY (trip_id) REFERENCES trips (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;