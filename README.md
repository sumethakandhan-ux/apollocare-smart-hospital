# ApolloCare+ Smart Hospital Booking System

A full-stack healthcare appointment, live digital queue, and EHR platform built with **HTML5, CSS3, JavaScript, Bootstrap 5**, **Python Flask**, and **SQLite / MySQL**.

## Included Portals & Features
- **Patient Portal**: Specialist search & specialty filter pills, branch filtering across Chennai Apollo hospitals, live token status tracker (`T-101`, `T-102`, ...), online booking with server-validated fees & confirmation slip, EHR record viewer with search, and patient ratings & reviews with interactive star picker (automatically recalculates doctor ratings).
- **Doctor Portal**: Live digital queue console (`Waiting` -> `In Consultation` -> `Completed` / `Cancelled`), queue KPI summary, per-doctor filtering, availability toggle switches, one-click prescription prefill, and digital EHR prescription entry.
- **Admin Portal**: Real-time KPI summary (appointments, revenue, active doctors, EHR records, average rating), queue status distribution bars, full appointment search/filtering/status management/deletion, specialist directory toggles, and an Add Specialist modal.

## Folder Structure
```
ApolloCare_Smart_Hospital_System_v2/
├── app.py                   # Flask REST API backend (SQLite default + MySQL support)
├── schema.sql               # MySQL database schema & seed data
├── requirements.txt         # Python dependencies
├── README.md                # Setup & API documentation
├── static/
│   ├── css/style.css        # Clinical ApolloCare+ design system & responsive styles
│   └── js/app.js            # Multi-portal frontend connected to Flask REST API
└── templates/
    └── index.html           # Bootstrap 5 UI (Patient, Doctor & Admin portals)
```

## Quick Start (Zero-Config SQLite)
1. **Install dependencies:**
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
2. **Run the server:**
   ```bash
   python app.py
   ```
   The SQLite database (`apollocare.db`) is created and seeded automatically on first launch. Open `http://127.0.0.1:5000` in your browser.

## Optional: Use MySQL Instead of SQLite
1. Import `schema.sql` into MySQL:
   ```bash
   mysql -u root -p < schema.sql
   ```
2. Set environment variables and run:
   ```bash
   export DB_BACKEND=mysql
   export DB_HOST=localhost
   export DB_USER=root
   export DB_PASSWORD=your_password
   export DB_NAME=apollocare_db
   python app.py
   ```

## Login Page & Demo Accounts
Opening `/` loads the **ApolloCare+ Login & Patient Registration** page with role selection (`Patient`, `Doctor`, `Admin`), password visibility toggle, new patient signup, and guest access.

| Role | Email | Password |
|------|-------|----------|
| Patient | `patient@apollocare.in` | `patient123` |
| Doctor | `doctor@apollocare.in` | `doctor123` |
| Admin | `admin@apollocare.in` | `admin123` |

## Deploy on Netlify (Static + Client-Side Adapter)
Netlify builds `netlify_dist/` automatically using `python3 build_netlify.py` (configured in `netlify.toml`), bundling the exact same UI with a `localStorage`-backed API & auth adapter (`static/js/static_adapter.js`).

- One-click import: https://app.netlify.com/start/deploy?repository=https://github.com/sumethakandhan-ux/apollocare-smart-hospital

## Deploy on Vercel (Full Flask + SQLite/MySQL)
Vercel detects Flask automatically from `requirements.txt` and `app.py` (no custom build command required).

1. Push this repository to GitHub.
2. Go to [vercel.com/new](https://vercel.com/new), import your GitHub repository, and click **Deploy**.
3. **Database note**: On Vercel serverless functions, the app automatically stores SQLite data at `/tmp/apollocare.db` (re-seeded on cold starts). For permanent persistence in production, attach a hosted MySQL database (e.g., PlanetScale, Aiven, Railway, or TiDB Cloud), import `schema.sql`, and set these environment variables in Vercel Project Settings:
   - `DB_BACKEND=mysql`
   - `DB_HOST=<your-host>`
   - `DB_USER=<your-user>`
   - `DB_PASSWORD=<your-password>`
   - `DB_NAME=apollocare_db`

## REST API Endpoints
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Service health & active database backend |
| `GET` | `/api/hospitals` | Nearby Apollo hospital branches |
| `GET` | `/api/doctors` | List/filter doctors (`specialty`, `search`, `available_only`) |
| `POST` | `/api/doctors` | Add a new specialist |
| `PUT` | `/api/doctors/<id>/availability` | Toggle doctor availability |
| `GET` | `/api/appointments` | List/filter appointments |
| `POST` | `/api/appointments` | Book appointment & generate sequential token |
| `GET` | `/api/appointments/token/<token_no>` | Live queue position & estimated wait time |
| `PUT` | `/api/appointments/<id>/status` | Update appointment status |
| `DELETE` | `/api/appointments/<id>` | Delete an appointment |
| `GET` | `/api/records` | List/search digital medical records (EHR) |
| `POST` | `/api/records` | Save a new prescription / EHR record |
| `GET` | `/api/reviews` | List patient reviews |
| `POST` | `/api/reviews` | Submit review & recalculate doctor rating |
| `GET` | `/api/admin/stats` | Real-time admin dashboard KPIs |
