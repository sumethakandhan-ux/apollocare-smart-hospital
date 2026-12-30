from datetime import date, datetime
import os
import sqlite3
from flask import Flask, jsonify, redirect, render_template, request, session, url_for
from flask_cors import CORS
from werkzeug.security import check_password_hash, generate_password_hash

try:
    import mysql.connector
except ImportError:
    mysql = None

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "apollocare-smart-hospital-dev-key-2026")
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
)
CORS(app, supports_credentials=True)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_SQLITE_PATH = (
    "/tmp/apollocare.db"
    if os.environ.get("VERCEL") or not os.access(BASE_DIR, os.W_OK)
    else os.path.join(BASE_DIR, "apollocare.db")
)
SQLITE_PATH = os.environ.get("SQLITE_PATH", DEFAULT_SQLITE_PATH)

# Database configuration:
# Set DB_BACKEND=mysql (or provide DB_PASSWORD) to use MySQL.
# Defaults to SQLite for zero-configuration local execution.
def _detect_backend():
    explicit = os.environ.get("DB_BACKEND", "").strip().lower()
    if explicit in ("mysql", "sqlite"):
        return explicit
    if os.environ.get("DB_PASSWORD") and os.environ.get("DB_HOST"):
        return "mysql"
    return "sqlite"

DB_BACKEND = _detect_backend()
MYSQL_CONFIG = {
    "host": os.environ.get("DB_HOST", "localhost"),
    "user": os.environ.get("DB_USER", "root"),
    "password": os.environ.get("DB_PASSWORD", ""),
    "database": os.environ.get("DB_NAME", "apollocare_db"),
}

VALID_STATUSES = {"Waiting", "In Consultation", "Completed", "Cancelled"}
VALID_PAYMENT_METHODS = {
    "UPI (GPay / PhonePe)",
    "UPI",
    "Credit / Debit Card",
    "Net Banking",
}


class Database:
    """Thin database adapter supporting both MySQL and SQLite transparently."""

    def __init__(self, backend):
        self.backend = backend
        if backend == "mysql":
            if mysql is None:
                raise RuntimeError("mysql-connector-python is not installed")
            self.conn = mysql.connector.connect(**MYSQL_CONFIG)
            self.cursor = self.conn.cursor(dictionary=True)
        else:
            self.conn = sqlite3.connect(SQLITE_PATH)
            self.conn.row_factory = sqlite3.Row
            self.conn.execute("PRAGMA foreign_keys = ON")
            self.cursor = self.conn.cursor()

    def _adapt_query(self, query):
        if self.backend == "sqlite":
            return query.replace("%s", "?")
        return query

    def execute(self, query, params=None):
        sql = self._adapt_query(query)
        self.cursor.execute(sql, params or ())
        return self.cursor

    def fetchall(self):
        rows = self.cursor.fetchall()
        if self.backend == "sqlite":
            return [dict(row) for row in rows]
        return rows

    def fetchone(self):
        row = self.cursor.fetchone()
        if row is None:
            return None
        return dict(row) if self.backend == "sqlite" else row

    @property
    def lastrowid(self):
        return self.cursor.lastrowid

    def commit(self):
        self.conn.commit()

    def close(self):
        self.cursor.close()
        self.conn.close()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        if exc_type is not None:
            self.conn.rollback()
        self.close()


def _serialize_row(row):
    """Convert non-JSON-friendly DB values (Decimal, date/datetime, SQLite bools)."""
    out = {}
    for k, v in row.items():
        if isinstance(v, (datetime, date)):
            out[k] = v.isoformat()
        elif hasattr(v, "quantize"):  # Decimal
            out[k] = float(v)
        elif k == "available_today":
            out[k] = bool(v)
        else:
            out[k] = v
    return out


def init_sqlite_db():
    """Create schema and seed realistic data if SQLite database is empty."""
    conn = sqlite3.connect(SQLITE_PATH)
    conn.execute("PRAGMA foreign_keys = ON")
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS hospitals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            area TEXT NOT NULL,
            distance_km REAL NOT NULL,
            services TEXT NOT NULL,
            phone TEXT DEFAULT '+91 44 2829 3333',
            hours TEXT DEFAULT '24/7 Open'
        );

        CREATE TABLE IF NOT EXISTS doctors (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            specialty TEXT NOT NULL,
            experience_years INTEGER NOT NULL,
            hospital TEXT NOT NULL,
            fee REAL NOT NULL,
            rating REAL DEFAULT 4.8,
            available_today INTEGER DEFAULT 1,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS appointments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            token_no TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            patient_phone TEXT NOT NULL,
            doctor_id INTEGER NOT NULL,
            appointment_date TEXT NOT NULL,
            time_slot TEXT NOT NULL,
            payment_method TEXT DEFAULT 'UPI',
            payment_status TEXT DEFAULT 'Paid',
            fee REAL NOT NULL,
            status TEXT DEFAULT 'Waiting' CHECK (status IN ('Waiting', 'In Consultation', 'Completed', 'Cancelled')),
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS medical_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            patient_name TEXT NOT NULL,
            doctor_name TEXT NOT NULL,
            diagnosis TEXT NOT NULL,
            prescription TEXT NOT NULL,
            visit_date TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS reviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            doctor_id INTEGER NOT NULL,
            patient_name TEXT NOT NULL,
            rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
            comment TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            phone TEXT DEFAULT '',
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'patient' CHECK (role IN ('patient', 'doctor', 'admin')),
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        """
    )

    # Seed only when empty
    cur.execute("SELECT COUNT(*) FROM hospitals")
    if cur.fetchone()[0] == 0:
        cur.executemany(
            "INSERT INTO hospitals (name, area, distance_km, services, phone, hours) VALUES (?, ?, ?, ?, ?, ?)",
            [
                ("Apollo Main Hospital", "Greams Road, Chennai", 2.4, "24/7 Emergency", "+91 44 2829 3333", "24/7 Open"),
                ("Apollo Speciality Hospital", "Teynampet, Chennai", 3.8, "Cardiac & Neuro", "+91 44 2433 6119", "24/7 Open"),
                ("Apollo Spectra Hospital", "Alwarpet, Chennai", 4.6, "Day Care & Ortho", "+91 44 6686 2000", "7 AM - 10 PM"),
                ("Apollo Children's Hospital", "Thousand Lights, Chennai", 2.9, "Pediatric ICU", "+91 44 2829 8282", "24/7 Open"),
            ],
        )

    cur.execute("SELECT COUNT(*) FROM doctors")
    if cur.fetchone()[0] == 0:
        cur.executemany(
            "INSERT INTO doctors (name, specialty, experience_years, hospital, fee, rating, available_today) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [
                ("Dr. Arvind Swaminathan", "Cardiology", 18, "Apollo Main, Greams Road", 1000.00, 4.9, 1),
                ("Dr. Priya Venkatesh", "Neurology", 14, "Apollo Speciality, Teynampet", 900.00, 4.8, 1),
                ("Dr. Karthik Ramanathan", "Orthopedics", 12, "Apollo Spectra, Alwarpet", 750.00, 4.7, 1),
                ("Dr. Meera Subramanian", "Pediatrics", 10, "Apollo Children's, Thousand Lights", 600.00, 4.9, 1),
                ("Dr. Suresh Babu", "Dermatology", 9, "Apollo Clinic, Adyar", 650.00, 4.6, 1),
                ("Dr. Ananya Krishnan", "General Medicine", 11, "Apollo Hospital, OMR", 500.00, 4.8, 1),
            ],
        )

    cur.execute("SELECT COUNT(*) FROM medical_records")
    if cur.fetchone()[0] == 0:
        cur.executemany(
            "INSERT INTO medical_records (patient_name, doctor_name, diagnosis, prescription, visit_date) VALUES (?, ?, ?, ?, ?)",
            [
                (
                    "Ramesh Kumar",
                    "Dr. Arvind Swaminathan",
                    "Mild Hypertension",
                    "Tab. Telmisartan 40mg OD after breakfast. Low-sodium diet & daily 30-min walk.",
                    "2026-12-10",
                ),
                (
                    "Divya Sundar",
                    "Dr. Priya Venkatesh",
                    "Tension Headache",
                    "Tab. Naproxen 250mg SOS (max 2/day). Hydration & ergonomic screen breaks.",
                    "2026-12-14",
                ),
            ],
        )

    cur.execute("SELECT COUNT(*) FROM reviews")
    if cur.fetchone()[0] == 0:
        cur.executemany(
            "INSERT INTO reviews (doctor_id, patient_name, rating, comment) VALUES (?, ?, ?, ?)",
            [
                (1, "Lakshmi N.", 5, "Very clear diagnosis and minimal waiting time with the digital token."),
                (2, "Senthil V.", 5, "Thorough neurological evaluation and compassionate follow-up."),
                (4, "Kavitha R.", 5, "Wonderful with kids and explained the medication schedule clearly."),
            ],
        )

    cur.execute("SELECT COUNT(*) FROM appointments")
    if cur.fetchone()[0] == 0:
        today = date.today().isoformat()
        cur.executemany(
            """
            INSERT INTO appointments
            (token_no, patient_name, patient_phone, doctor_id, appointment_date, time_slot, payment_method, payment_status, fee, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                ("T-101", "Ramesh Kumar", "9840112233", 1, today, "09:30 AM", "UPI (GPay / PhonePe)", "Paid", 1000.00, "In Consultation"),
                ("T-102", "Divya Sundar", "9840556677", 2, today, "10:30 AM", "Credit / Debit Card", "Paid", 900.00, "Waiting"),
                ("T-103", "Vikram Natarajan", "9444001122", 4, today, "11:30 AM", "UPI (GPay / PhonePe)", "Paid", 600.00, "Waiting"),
            ],
        )

    cur.execute("SELECT COUNT(*) FROM users")
    if cur.fetchone()[0] == 0:
        cur.executemany(
            "INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)",
            [
                ("Ramesh Kumar", "patient@apollocare.in", "9840112233", generate_password_hash("patient123"), "patient"),
                ("Dr. Arvind Swaminathan", "doctor@apollocare.in", "9840223344", generate_password_hash("doctor123"), "doctor"),
                ("Apollo Admin", "admin@apollocare.in", "04428293333", generate_password_hash("admin123"), "admin"),
            ],
        )

    conn.commit()
    conn.close()


if DB_BACKEND == "sqlite":
    init_sqlite_db()


def get_db():
    if DB_BACKEND == "sqlite" and not os.path.exists(SQLITE_PATH):
        init_sqlite_db()
    return Database(DB_BACKEND)


@app.errorhandler(404)
def handle_not_found(_):
    return jsonify({"error": "Endpoint not found"}), 404


@app.errorhandler(500)
def handle_server_error(_):
    return jsonify({"error": "Internal server error"}), 500


def _public_user(user_row):
    return {
        "id": user_row["id"],
        "name": user_row["name"],
        "email": user_row["email"],
        "phone": user_row.get("phone") or "",
        "role": user_row["role"],
    }


@app.route("/")
def index():
    if session.get("user"):
        return redirect(url_for("dashboard"))
    return render_template("login.html")


@app.route("/login")
def login_page():
    return render_template("login.html")


@app.route("/dashboard")
def dashboard():
    return render_template("index.html")


@app.route("/api/auth/me", methods=["GET"])
def auth_me():
    user = session.get("user")
    return jsonify({"authenticated": bool(user), "user": user})


@app.route("/api/auth/register", methods=["POST"])
def auth_register():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    phone = (data.get("phone") or "").strip()
    password = data.get("password") or ""

    if not name or not email or len(password) < 6:
        return jsonify({"error": "Full name, valid email, and password (6+ characters) are required"}), 400
    if "@" not in email or "." not in email.split("@")[-1]:
        return jsonify({"error": "Please enter a valid email address"}), 400

    password_hash = generate_password_hash(password)
    with get_db() as db:
        db.execute("SELECT id FROM users WHERE LOWER(email) = %s", (email,))
        if db.fetchone():
            return jsonify({"error": "An account with this email already exists"}), 409

        db.execute(
            "INSERT INTO users (name, email, phone, password_hash, role) VALUES (%s, %s, %s, %s, 'patient')",
            (name, email, phone, password_hash),
        )
        db.commit()
        user_id = db.lastrowid

    user_obj = {"id": user_id, "name": name, "email": email, "phone": phone, "role": "patient"}
    session["user"] = user_obj
    return jsonify({"message": "Account created successfully", "user": user_obj}), 201


@app.route("/api/auth/login", methods=["POST"])
def auth_login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    requested_role = (data.get("role") or "").strip().lower()

    if not email or not password:
        return jsonify({"error": "Email and password are required"}), 400

    with get_db() as db:
        db.execute("SELECT * FROM users WHERE LOWER(email) = %s", (email,))
        user = db.fetchone()

    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Invalid email or password"}), 401

    if requested_role in ("patient", "doctor", "admin") and user["role"] != requested_role:
        return jsonify(
            {
                "error": f"This account is registered as '{user['role'].title()}'. Please switch to the {user['role'].title()} tab."
            }
        ), 403

    user_obj = _public_user(user)
    session["user"] = user_obj
    return jsonify({"message": f"Welcome back, {user_obj['name']}", "user": user_obj})


@app.route("/api/auth/logout", methods=["POST"])
def auth_logout():
    session.pop("user", None)
    return jsonify({"message": "Signed out successfully"})


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "database": DB_BACKEND, "timestamp": datetime.now().isoformat()})


# --- Hospitals API ---
@app.route("/api/hospitals", methods=["GET"])
def get_hospitals():
    with get_db() as db:
        db.execute("SELECT * FROM hospitals ORDER BY distance_km ASC")
        hospitals = [_serialize_row(r) for r in db.fetchall()]
    return jsonify(hospitals)


# --- Doctors API ---
@app.route("/api/doctors", methods=["GET"])
def get_doctors():
    specialty = (request.args.get("specialty") or "").strip()
    search = (request.args.get("search") or "").strip()
    available_only = request.args.get("available_only", "").lower() in ("1", "true", "yes")

    query = """
        SELECT d.*,
               COUNT(r.id) AS review_count
        FROM doctors d
        LEFT JOIN reviews r ON r.doctor_id = d.id
        WHERE 1=1
    """
    params = []
    if specialty and specialty != "All":
        query += " AND d.specialty = %s"
        params.append(specialty)
    if available_only:
        query += " AND d.available_today = %s"
        params.append(1 if DB_BACKEND == "sqlite" else True)
    if search:
        query += " AND (d.name LIKE %s OR d.specialty LIKE %s OR d.hospital LIKE %s)"
        like = f"%{search}%"
        params.extend([like, like, like])
    query += " GROUP BY d.id ORDER BY d.available_today DESC, d.rating DESC, d.name ASC"

    with get_db() as db:
        db.execute(query, tuple(params))
        doctors = [_serialize_row(r) for r in db.fetchall()]
    return jsonify(doctors)


@app.route("/api/doctors", methods=["POST"])
def add_doctor():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    specialty = (data.get("specialty") or "").strip()
    hospital = (data.get("hospital") or "").strip()
    try:
        exp = int(data.get("experience_years", 0))
        fee = float(data.get("fee", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "experience_years and fee must be numeric"}), 400

    if not name or not specialty or not hospital or exp < 0 or fee <= 0:
        return jsonify({"error": "name, specialty, hospital, valid experience_years, and fee > 0 are required"}), 400

    available = 1 if data.get("available_today", True) else 0
    if DB_BACKEND == "mysql":
        available = bool(available)

    with get_db() as db:
        db.execute(
            """
            INSERT INTO doctors (name, specialty, experience_years, hospital, fee, rating, available_today)
            VALUES (%s, %s, %s, %s, %s, 4.8, %s)
            """,
            (name, specialty, exp, hospital, fee, available),
        )
        db.commit()
        new_id = db.lastrowid
        db.execute("SELECT * FROM doctors WHERE id = %s", (new_id,))
        doc = _serialize_row(db.fetchone())
    return jsonify({"message": "Doctor added successfully", "doctor": doc}), 201


@app.route("/api/doctors/<int:doctor_id>/availability", methods=["PUT"])
def toggle_availability(doctor_id):
    data = request.get_json(silent=True) or {}
    if "available_today" not in data:
        return jsonify({"error": "available_today boolean is required"}), 400

    val = bool(data["available_today"])
    db_val = 1 if (val and DB_BACKEND == "sqlite") else (0 if DB_BACKEND == "sqlite" else val)

    with get_db() as db:
        db.execute("SELECT id FROM doctors WHERE id = %s", (doctor_id,))
        if not db.fetchone():
            return jsonify({"error": "Doctor not found"}), 404
        db.execute("UPDATE doctors SET available_today = %s WHERE id = %s", (db_val, doctor_id))
        db.commit()
    return jsonify({"message": "Doctor availability updated", "doctor_id": doctor_id, "available_today": val})


# --- Appointments & Token Generation API ---
@app.route("/api/appointments", methods=["GET"])
def get_appointments():
    status = (request.args.get("status") or "").strip()
    doctor_id = (request.args.get("doctor_id") or "").strip()
    appt_date = (request.args.get("date") or "").strip()
    search = (request.args.get("search") or "").strip()

    query = """
        SELECT a.*, d.name AS doctor_name, d.specialty, d.hospital
        FROM appointments a
        JOIN doctors d ON a.doctor_id = d.id
        WHERE 1=1
    """
    params = []
    if status and status != "All":
        query += " AND a.status = %s"
        params.append(status)
    if doctor_id:
        try:
            params.append(int(doctor_id))
            query += " AND a.doctor_id = %s"
        except ValueError:
            return jsonify({"error": "Invalid doctor_id"}), 400
    if appt_date:
        query += " AND a.appointment_date = %s"
        params.append(appt_date)
    if search:
        query += " AND (a.token_no LIKE %s OR a.patient_name LIKE %s OR a.patient_phone LIKE %s OR d.name LIKE %s)"
        like = f"%{search}%"
        params.extend([like, like, like, like])

    query += " ORDER BY a.id DESC"

    with get_db() as db:
        db.execute(query, tuple(params))
        rows = [_serialize_row(r) for r in db.fetchall()]
    return jsonify(rows)


@app.route("/api/appointments/token/<token_no>", methods=["GET"])
def track_token(token_no):
    clean = token_no.strip().upper()
    with get_db() as db:
        db.execute(
            """
            SELECT a.*, d.name AS doctor_name, d.specialty, d.hospital
            FROM appointments a
            JOIN doctors d ON a.doctor_id = d.id
            WHERE UPPER(a.token_no) = %s
            ORDER BY a.id DESC
            LIMIT 1
            """,
            (clean,),
        )
        appt = db.fetchone()
        if not appt:
            return jsonify({"error": f"Token {clean} not found"}), 404

        # Calculate patients ahead in queue for same date
        db.execute(
            """
            SELECT COUNT(*) AS ahead
            FROM appointments
            WHERE appointment_date = %s
              AND doctor_id = %s
              AND status IN ('Waiting', 'In Consultation')
              AND id < %s
            """,
            (appt["appointment_date"], appt["doctor_id"], appt["id"]),
        )
        ahead = db.fetchone()["ahead"]

    result = _serialize_row(appt)
    result["patients_ahead"] = ahead if result["status"] == "Waiting" else 0
    result["est_wait_minutes"] = result["patients_ahead"] * 12
    return jsonify(result)


@app.route("/api/appointments", methods=["POST"])
def book_appointment():
    data = request.get_json(silent=True) or {}
    patient_name = (data.get("patient_name") or "").strip()
    patient_phone = (data.get("patient_phone") or "").strip()
    appt_date = (data.get("appointment_date") or "").strip()
    time_slot = (data.get("time_slot") or "").strip()
    payment_method = (data.get("payment_method") or "UPI (GPay / PhonePe)").strip()

    try:
        doctor_id = int(data.get("doctor_id"))
    except (TypeError, ValueError):
        return jsonify({"error": "Valid doctor_id is required"}), 400

    if not patient_name or not patient_phone or not appt_date or not time_slot:
        return jsonify({"error": "patient_name, patient_phone, appointment_date, and time_slot are required"}), 400

    if payment_method not in VALID_PAYMENT_METHODS:
        payment_method = "UPI (GPay / PhonePe)"

    with get_db() as db:
        db.execute("SELECT id, name, specialty, hospital, fee, available_today FROM doctors WHERE id = %s", (doctor_id,))
        doc = db.fetchone()
        if not doc:
            return jsonify({"error": "Selected doctor does not exist"}), 404
        if not bool(doc["available_today"]):
            return jsonify({"error": "Selected doctor is currently unavailable"}), 400

        # Generate sequential daily token using max existing number to avoid duplicates after deletions
        db.execute("SELECT token_no FROM appointments WHERE appointment_date = %s", (appt_date,))
        max_num = 100
        for row in db.fetchall():
            tok = str(row["token_no"])
            if tok.startswith("T-") and tok[2:].isdigit():
                max_num = max(max_num, int(tok[2:]))
        token_no = f"T-{max_num + 1}"

        # Also count waiting patients ahead for this doctor today
        db.execute(
            """
            SELECT COUNT(*) AS ahead
            FROM appointments
            WHERE appointment_date = %s AND doctor_id = %s AND status IN ('Waiting', 'In Consultation')
            """,
            (appt_date, doctor_id),
        )
        ahead = db.fetchone()["ahead"]

        server_fee = float(doc["fee"])
        db.execute(
            """
            INSERT INTO appointments
            (token_no, patient_name, patient_phone, doctor_id, appointment_date, time_slot, payment_method, payment_status, fee, status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, 'Paid', %s, 'Waiting')
            """,
            (token_no, patient_name, patient_phone, doctor_id, appt_date, time_slot, payment_method, server_fee),
        )
        db.commit()
        new_id = db.lastrowid

    return (
        jsonify(
            {
                "id": new_id,
                "token_no": token_no,
                "doctor_name": doc["name"],
                "specialty": doc["specialty"],
                "hospital": doc["hospital"],
                "fee": server_fee,
                "patients_ahead": ahead,
                "est_wait_minutes": ahead * 12,
                "appointment_date": appt_date,
                "time_slot": time_slot,
                "payment_method": payment_method,
                "message": "Appointment booked successfully",
            }
        ),
        201,
    )


@app.route("/api/appointments/<int:appt_id>/status", methods=["PUT"])
def update_status(appt_id):
    data = request.get_json(silent=True) or {}
    new_status = (data.get("status") or "").strip()
    if new_status not in VALID_STATUSES:
        return jsonify({"error": f"Status must be one of: {', '.join(sorted(VALID_STATUSES))}"}), 400

    with get_db() as db:
        db.execute("SELECT id FROM appointments WHERE id = %s", (appt_id,))
        if not db.fetchone():
            return jsonify({"error": "Appointment not found"}), 404
        db.execute("UPDATE appointments SET status = %s WHERE id = %s", (new_status, appt_id))
        db.commit()
    return jsonify({"message": "Status updated", "id": appt_id, "status": new_status})


@app.route("/api/appointments/<int:appt_id>", methods=["DELETE"])
def delete_appointment(appt_id):
    with get_db() as db:
        db.execute("SELECT id FROM appointments WHERE id = %s", (appt_id,))
        if not db.fetchone():
            return jsonify({"error": "Appointment not found"}), 404
        db.execute("DELETE FROM appointments WHERE id = %s", (appt_id,))
        db.commit()
    return jsonify({"message": "Appointment deleted", "id": appt_id})


# --- Digital Medical Records (EHR) API ---
@app.route("/api/records", methods=["GET"])
def get_records():
    search = (request.args.get("search") or "").strip()
    query = "SELECT * FROM medical_records WHERE 1=1"
    params = []
    if search:
        query += " AND (patient_name LIKE %s OR doctor_name LIKE %s OR diagnosis LIKE %s)"
        like = f"%{search}%"
        params.extend([like, like, like])
    query += " ORDER BY visit_date DESC, id DESC"

    with get_db() as db:
        db.execute(query, tuple(params))
        records = [_serialize_row(r) for r in db.fetchall()]
    return jsonify(records)


@app.route("/api/records", methods=["POST"])
def add_record():
    data = request.get_json(silent=True) or {}
    patient_name = (data.get("patient_name") or "").strip()
    doctor_name = (data.get("doctor_name") or "").strip()
    diagnosis = (data.get("diagnosis") or "").strip()
    prescription = (data.get("prescription") or "").strip()
    visit_date = (data.get("visit_date") or date.today().isoformat()).strip()

    if not patient_name or not doctor_name or not diagnosis or not prescription:
        return jsonify({"error": "patient_name, doctor_name, diagnosis, and prescription are required"}), 400

    with get_db() as db:
        db.execute(
            """
            INSERT INTO medical_records (patient_name, doctor_name, diagnosis, prescription, visit_date)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (patient_name, doctor_name, diagnosis, prescription, visit_date),
        )
        db.commit()
        new_id = db.lastrowid
    return jsonify({"id": new_id, "message": "Medical record saved"}), 201


# --- Reviews API ---
@app.route("/api/reviews", methods=["GET"])
def get_reviews():
    with get_db() as db:
        db.execute(
            """
            SELECT r.*, d.name AS doctor_name, d.specialty
            FROM reviews r
            JOIN doctors d ON r.doctor_id = d.id
            ORDER BY r.id DESC
            """
        )
        reviews = [_serialize_row(r) for r in db.fetchall()]
    return jsonify(reviews)


@app.route("/api/reviews", methods=["POST"])
def add_review():
    data = request.get_json(silent=True) or {}
    patient_name = (data.get("patient_name") or "").strip()
    comment = (data.get("comment") or "").strip()
    try:
        doctor_id = int(data.get("doctor_id"))
        rating = int(data.get("rating"))
    except (TypeError, ValueError):
        return jsonify({"error": "Valid doctor_id and integer rating (1-5) are required"}), 400

    if not patient_name or not comment or rating < 1 or rating > 5:
        return jsonify({"error": "patient_name, comment, and rating between 1 and 5 are required"}), 400

    with get_db() as db:
        db.execute("SELECT id FROM doctors WHERE id = %s", (doctor_id,))
        if not db.fetchone():
            return jsonify({"error": "Doctor not found"}), 404

        db.execute(
            "INSERT INTO reviews (doctor_id, patient_name, rating, comment) VALUES (%s, %s, %s, %s)",
            (doctor_id, patient_name, rating, comment),
        )
        # Recompute doctor's average rating
        db.execute("SELECT ROUND(AVG(rating), 2) AS avg_rating FROM reviews WHERE doctor_id = %s", (doctor_id,))
        avg_rating = db.fetchone()["avg_rating"] or 4.8
        db.execute("UPDATE doctors SET rating = %s WHERE id = %s", (avg_rating, doctor_id))
        db.commit()
    return jsonify({"message": "Review added", "doctor_rating": float(avg_rating)}), 201


# --- Admin Stats API ---
@app.route("/api/admin/stats", methods=["GET"])
def admin_stats():
    with get_db() as db:
        db.execute(
            """
            SELECT
                COUNT(*) AS total_appointments,
                COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN fee ELSE 0 END), 0) AS total_revenue,
                COALESCE(SUM(CASE WHEN status = 'Waiting' THEN 1 ELSE 0 END), 0) AS waiting_count,
                COALESCE(SUM(CASE WHEN status = 'In Consultation' THEN 1 ELSE 0 END), 0) AS in_consultation_count,
                COALESCE(SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed_count,
                COALESCE(SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_count
            FROM appointments
            """
        )
        appt_stats = _serialize_row(db.fetchone())

        if DB_BACKEND == "sqlite":
            doc_query = """
                SELECT
                    COUNT(*) AS total_doctors,
                    COALESCE(SUM(CASE WHEN available_today = 1 THEN 1 ELSE 0 END), 0) AS active_doctors,
                    COALESCE(ROUND(AVG(rating), 2), 0) AS avg_rating
                FROM doctors
            """
        else:
            doc_query = """
                SELECT
                    COUNT(*) AS total_doctors,
                    COALESCE(SUM(available_today), 0) AS active_doctors,
                    COALESCE(ROUND(AVG(rating), 2), 0) AS avg_rating
                FROM doctors
            """
        db.execute(doc_query)
        doc_stats = _serialize_row(db.fetchone())

        db.execute("SELECT COUNT(*) AS total_records FROM medical_records")
        rec_stats = _serialize_row(db.fetchone())

        db.execute("SELECT COUNT(*) AS total_reviews FROM reviews")
        rev_stats = _serialize_row(db.fetchone())

    return jsonify({**appt_stats, **doc_stats, **rec_stats, **rev_stats, "database": DB_BACKEND})


if __name__ == "__main__":
    debug_mode = os.environ.get("FLASK_DEBUG", "0").lower() in ("1", "true", "yes")
    port = int(os.environ.get("PORT", "5000"))
    host = os.environ.get("HOST", "127.0.0.1")
    app.run(host=host, debug=debug_mode, port=port)
