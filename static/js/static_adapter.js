/* Client-side API adapter used ONLY on static hosts (Netlify / GitHub Pages).
 * Mirrors the Flask REST API & auth session semantics via localStorage.
 */
window.__APOLLO_STATIC__ = true;

(function () {
    const KEY = "apollocare_static_db_v1";
    const SESSION_KEY = "apollocare_static_session_v1";
    const VALID_STATUSES = ["Waiting", "In Consultation", "Completed", "Cancelled"];

    async function hashPw(pw) {
        if (window.crypto && window.crypto.subtle) {
            const buf = new TextEncoder().encode("apollocare-salt:" + pw);
            const digest = await window.crypto.subtle.digest("SHA-256", buf);
            return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
        }
        return "plain:" + pw;
    }

    function todayISO() {
        return new Date().toISOString().split("T")[0];
    }

    async function createSeedDb() {
        const today = todayISO();
        return {
            hospitals: [
                { id: 1, name: "Apollo Main Hospital", area: "Greams Road, Chennai", distance_km: 2.4, services: "24/7 Emergency", phone: "+91 44 2829 3333", hours: "24/7 Open" },
                { id: 2, name: "Apollo Speciality Hospital", area: "Teynampet, Chennai", distance_km: 3.8, services: "Cardiac & Neuro", phone: "+91 44 2433 6119", hours: "24/7 Open" },
                { id: 3, name: "Apollo Spectra Hospital", area: "Alwarpet, Chennai", distance_km: 4.6, services: "Day Care & Ortho", phone: "+91 44 6686 2000", hours: "7 AM - 10 PM" },
                { id: 4, name: "Apollo Children's Hospital", area: "Thousand Lights, Chennai", distance_km: 2.9, services: "Pediatric ICU", phone: "+91 44 2829 8282", hours: "24/7 Open" },
            ],
            doctors: [
                { id: 1, name: "Dr. Arvind Swaminathan", specialty: "Cardiology", experience_years: 18, hospital: "Apollo Main, Greams Road", fee: 1000, rating: 4.9, available_today: true },
                { id: 2, name: "Dr. Priya Venkatesh", specialty: "Neurology", experience_years: 14, hospital: "Apollo Speciality, Teynampet", fee: 900, rating: 4.8, available_today: true },
                { id: 3, name: "Dr. Karthik Ramanathan", specialty: "Orthopedics", experience_years: 12, hospital: "Apollo Spectra, Alwarpet", fee: 750, rating: 4.7, available_today: true },
                { id: 4, name: "Dr. Meera Subramanian", specialty: "Pediatrics", experience_years: 10, hospital: "Apollo Children's, Thousand Lights", fee: 600, rating: 4.9, available_today: true },
                { id: 5, name: "Dr. Suresh Babu", specialty: "Dermatology", experience_years: 9, hospital: "Apollo Clinic, Adyar", fee: 650, rating: 4.6, available_today: true },
                { id: 6, name: "Dr. Ananya Krishnan", specialty: "General Medicine", experience_years: 11, hospital: "Apollo Hospital, OMR", fee: 500, rating: 4.8, available_today: true },
            ],
            appointments: [
                { id: 1, token_no: "T-101", patient_name: "Ramesh Kumar", patient_phone: "9840112233", doctor_id: 1, appointment_date: today, time_slot: "09:30 AM", payment_method: "UPI (GPay / PhonePe)", payment_status: "Paid", fee: 1000, status: "In Consultation" },
                { id: 2, token_no: "T-102", patient_name: "Divya Sundar", patient_phone: "9840556677", doctor_id: 2, appointment_date: today, time_slot: "10:30 AM", payment_method: "Credit / Debit Card", payment_status: "Paid", fee: 900, status: "Waiting" },
                { id: 3, token_no: "T-103", patient_name: "Vikram Natarajan", patient_phone: "9444001122", doctor_id: 4, appointment_date: today, time_slot: "11:30 AM", payment_method: "UPI (GPay / PhonePe)", payment_status: "Paid", fee: 600, status: "Waiting" },
            ],
            medical_records: [
                { id: 1, patient_name: "Ramesh Kumar", doctor_name: "Dr. Arvind Swaminathan", diagnosis: "Mild Hypertension", prescription: "Tab. Telmisartan 40mg OD after breakfast. Low-sodium diet & daily 30-min walk.", visit_date: "2026-12-10" },
                { id: 2, patient_name: "Divya Sundar", doctor_name: "Dr. Priya Venkatesh", diagnosis: "Tension Headache", prescription: "Tab. Naproxen 250mg SOS (max 2/day). Hydration & ergonomic screen breaks.", visit_date: "2026-12-14" },
            ],
            reviews: [
                { id: 1, doctor_id: 1, patient_name: "Lakshmi N.", rating: 5, comment: "Very clear diagnosis and minimal waiting time with the digital token." },
                { id: 2, doctor_id: 2, patient_name: "Senthil V.", rating: 5, comment: "Thorough neurological evaluation and compassionate follow-up." },
                { id: 3, doctor_id: 4, patient_name: "Kavitha R.", rating: 5, comment: "Wonderful with kids and explained the medication schedule clearly." },
            ],
            users: [
                { id: 1, name: "Ramesh Kumar", email: "patient@apollocare.in", phone: "9840112233", password_hash: await hashPw("patient123"), role: "patient" },
                { id: 2, name: "Dr. Arvind Swaminathan", email: "doctor@apollocare.in", phone: "9840223344", password_hash: await hashPw("doctor123"), role: "doctor" },
                { id: 3, name: "Apollo Admin", email: "admin@apollocare.in", phone: "04428293333", password_hash: await hashPw("admin123"), role: "admin" },
            ],
        };
    }

    async function loadDb() {
        const raw = localStorage.getItem(KEY);
        if (raw) {
            try { return JSON.parse(raw); } catch { /* re-seed */ }
        }
        const seed = await createSeedDb();
        localStorage.setItem(KEY, JSON.stringify(seed));
        return seed;
    }

    function saveDb(db) {
        localStorage.setItem(KEY, JSON.stringify(db));
    }

    function nextId(list) {
        return list.reduce((m, x) => Math.max(m, x.id || 0), 0) + 1;
    }

    function jsonRes(data, status = 200) {
        return new Response(JSON.stringify(data), {
            status,
            headers: { "Content-Type": "application/json" },
        });
    }

    function publicUser(u) {
        return { id: u.id, name: u.name, email: u.email, phone: u.phone || "", role: u.role };
    }

    function getSession() {
        try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { return null; }
    }

    function setSession(u) {
        if (u) localStorage.setItem(SESSION_KEY, JSON.stringify(u));
        else localStorage.removeItem(SESSION_KEY);
    }

    function enrichAppts(db) {
        const docMap = Object.fromEntries(db.doctors.map(d => [d.id, d]));
        return [...db.appointments].sort((a, b) => b.id - a.id).map(a => {
            const d = docMap[a.doctor_id] || {};
            return { ...a, doctor_name: d.name || "Doctor", specialty: d.specialty || "", hospital: d.hospital || "" };
        });
    }

    const origFetch = window.fetch.bind(window);
    window.fetch = async function (input, init = {}) {
        const rawUrl = typeof input === "string" ? input : input.url;
        if (!rawUrl.startsWith("/api/")) {
            return origFetch(input, init);
        }

        const u = new URL(rawUrl, window.location.origin);
        const path = u.pathname;
        const method = (init.method || "GET").toUpperCase();
        const body = init.body ? JSON.parse(init.body) : {};
        const db = await loadDb();

        // Health
        if (path === "/api/health" && method === "GET") {
            return jsonRes({ status: "ok", database: "local-storage", timestamp: new Date().toISOString() });
        }

        // Auth
        if (path === "/api/auth/me" && method === "GET") {
            const user = getSession();
            return jsonRes({ authenticated: !!user, user });
        }
        if (path === "/api/auth/logout" && method === "POST") {
            setSession(null);
            return jsonRes({ message: "Signed out successfully" });
        }
        if (path === "/api/auth/register" && method === "POST") {
            const name = (body.name || "").trim();
            const email = (body.email || "").trim().toLowerCase();
            const phone = (body.phone || "").trim();
            const password = body.password || "";
            if (!name || !email || password.length < 6) {
                return jsonRes({ error: "Full name, valid email, and password (6+ characters) are required" }, 400);
            }
            if (db.users.some(x => x.email.toLowerCase() === email)) {
                return jsonRes({ error: "An account with this email already exists" }, 409);
            }
            const user = { id: nextId(db.users), name, email, phone, password_hash: await hashPw(password), role: "patient" };
            db.users.push(user);
            saveDb(db);
            const pub = publicUser(user);
            setSession(pub);
            return jsonRes({ message: "Account created successfully", user: pub }, 201);
        }
        if (path === "/api/auth/login" && method === "POST") {
            const email = (body.email || "").trim().toLowerCase();
            const password = body.password || "";
            const reqRole = (body.role || "").trim().toLowerCase();
            const user = db.users.find(x => x.email.toLowerCase() === email);
            if (!user || user.password_hash !== (await hashPw(password))) {
                return jsonRes({ error: "Invalid email or password" }, 401);
            }
            if (["patient", "doctor", "admin"].includes(reqRole) && user.role !== reqRole) {
                return jsonRes({ error: `This account is registered as '${user.role[0].toUpperCase() + user.role.slice(1)}'. Please switch tabs.` }, 403);
            }
            const pub = publicUser(user);
            setSession(pub);
            return jsonRes({ message: `Welcome back, ${pub.name}`, user: pub });
        }

        // Hospitals
        if (path === "/api/hospitals" && method === "GET") {
            return jsonRes([...db.hospitals].sort((a, b) => a.distance_km - b.distance_km));
        }

        // Doctors
        if (path === "/api/doctors" && method === "GET") {
            const spec = u.searchParams.get("specialty") || "";
            const search = (u.searchParams.get("search") || "").trim().toLowerCase();
            const availOnly = ["1", "true", "yes"].includes((u.searchParams.get("available_only") || "").toLowerCase());
            let list = db.doctors.map(d => ({
                ...d,
                review_count: db.reviews.filter(r => r.doctor_id === d.id).length,
            }));
            if (spec && spec !== "All") list = list.filter(d => d.specialty === spec);
            if (availOnly) list = list.filter(d => d.available_today);
            if (search) list = list.filter(d =>
                d.name.toLowerCase().includes(search) ||
                d.specialty.toLowerCase().includes(search) ||
                d.hospital.toLowerCase().includes(search)
            );
            list.sort((a, b) => (b.available_today - a.available_today) || (b.rating - a.rating) || a.name.localeCompare(b.name));
            return jsonRes(list);
        }
        if (path === "/api/doctors" && method === "POST") {
            const name = (body.name || "").trim();
            const specialty = (body.specialty || "").trim();
            const hospital = (body.hospital || "").trim();
            const exp = parseInt(body.experience_years, 10);
            const fee = parseFloat(body.fee);
            if (!name || !specialty || !hospital || isNaN(exp) || isNaN(fee) || fee <= 0) {
                return jsonRes({ error: "All specialist fields with valid fee > 0 are required" }, 400);
            }
            const doc = { id: nextId(db.doctors), name, specialty, experience_years: exp, hospital, fee, rating: 4.8, available_today: true };
            db.doctors.push(doc);
            saveDb(db);
            return jsonRes({ message: "Doctor added successfully", doctor: doc }, 201);
        }
        const availMatch = path.match(/^\/api\/doctors\/(\d+)\/availability$/);
        if (availMatch && method === "PUT") {
            const id = parseInt(availMatch[1], 10);
            const doc = db.doctors.find(d => d.id === id);
            if (!doc) return jsonRes({ error: "Doctor not found" }, 404);
            doc.available_today = !!body.available_today;
            saveDb(db);
            return jsonRes({ message: "Doctor availability updated", doctor_id: id, available_today: doc.available_today });
        }

        // Appointments
        if (path === "/api/appointments" && method === "GET") {
            return jsonRes(enrichAppts(db));
        }
        if (path === "/api/appointments" && method === "POST") {
            const doctor_id = parseInt(body.doctor_id, 10);
            const doc = db.doctors.find(d => d.id === doctor_id);
            if (!doc) return jsonRes({ error: "Selected doctor does not exist" }, 404);
            if (!doc.available_today) return jsonRes({ error: "Selected doctor is currently unavailable" }, 400);
            const appt_date = (body.appointment_date || todayISO()).trim();
            let maxNum = 100;
            db.appointments.filter(a => a.appointment_date === appt_date).forEach(a => {
                if (String(a.token_no).startsWith("T-")) {
                    const n = parseInt(a.token_no.slice(2), 10);
                    if (!isNaN(n)) maxNum = Math.max(maxNum, n);
                }
            });
            const token_no = `T-${maxNum + 1}`;
            const ahead = db.appointments.filter(a =>
                a.appointment_date === appt_date && a.doctor_id === doctor_id && ["Waiting", "In Consultation"].includes(a.status)
            ).length;
            const appt = {
                id: nextId(db.appointments),
                token_no,
                patient_name: (body.patient_name || "").trim(),
                patient_phone: (body.patient_phone || "").trim(),
                doctor_id,
                appointment_date: appt_date,
                time_slot: (body.time_slot || "").trim(),
                payment_method: body.payment_method || "UPI (GPay / PhonePe)",
                payment_status: "Paid",
                fee: Number(doc.fee),
                status: "Waiting",
            };
            db.appointments.push(appt);
            saveDb(db);
            return jsonRes({
                ...appt,
                doctor_name: doc.name,
                specialty: doc.specialty,
                hospital: doc.hospital,
                patients_ahead: ahead,
                est_wait_minutes: ahead * 12,
                message: "Appointment booked successfully",
            }, 201);
        }
        const tokMatch = path.match(/^\/api\/appointments\/token\/(.+)$/);
        if (tokMatch && method === "GET") {
            const clean = decodeURIComponent(tokMatch[1]).trim().toUpperCase();
            const found = enrichAppts(db).find(a => a.token_no.toUpperCase() === clean);
            if (!found) return jsonRes({ error: `Token ${clean} not found` }, 404);
            const ahead = found.status === "Waiting"
                ? db.appointments.filter(a =>
                    a.appointment_date === found.appointment_date &&
                    a.doctor_id === found.doctor_id &&
                    ["Waiting", "In Consultation"].includes(a.status) &&
                    a.id < found.id
                ).length
                : 0;
            return jsonRes({ ...found, patients_ahead: ahead, est_wait_minutes: ahead * 12 });
        }
        const stMatch = path.match(/^\/api\/appointments\/(\d+)\/status$/);
        if (stMatch && method === "PUT") {
            const id = parseInt(stMatch[1], 10);
            if (!VALID_STATUSES.includes(body.status)) return jsonRes({ error: "Invalid status" }, 400);
            const appt = db.appointments.find(a => a.id === id);
            if (!appt) return jsonRes({ error: "Appointment not found" }, 404);
            appt.status = body.status;
            saveDb(db);
            return jsonRes({ message: "Status updated", id, status: appt.status });
        }
        const delMatch = path.match(/^\/api\/appointments\/(\d+)$/);
        if (delMatch && method === "DELETE") {
            const id = parseInt(delMatch[1], 10);
            const idx = db.appointments.findIndex(a => a.id === id);
            if (idx === -1) return jsonRes({ error: "Appointment not found" }, 404);
            db.appointments.splice(idx, 1);
            saveDb(db);
            return jsonRes({ message: "Appointment deleted", id });
        }

        // Records
        if (path === "/api/records" && method === "GET") {
            const q = (u.searchParams.get("search") || "").trim().toLowerCase();
            let list = [...db.medical_records].sort((a, b) => (b.visit_date || "").localeCompare(a.visit_date || "") || b.id - a.id);
            if (q) list = list.filter(r =>
                r.patient_name.toLowerCase().includes(q) ||
                r.doctor_name.toLowerCase().includes(q) ||
                r.diagnosis.toLowerCase().includes(q)
            );
            return jsonRes(list);
        }
        if (path === "/api/records" && method === "POST") {
            const rec = {
                id: nextId(db.medical_records),
                patient_name: (body.patient_name || "").trim(),
                doctor_name: (body.doctor_name || "").trim(),
                diagnosis: (body.diagnosis || "").trim(),
                prescription: (body.prescription || "").trim(),
                visit_date: (body.visit_date || todayISO()).trim(),
            };
            db.medical_records.push(rec);
            saveDb(db);
            return jsonRes({ id: rec.id, message: "Medical record saved" }, 201);
        }

        // Reviews
        if (path === "/api/reviews" && method === "GET") {
            const docMap = Object.fromEntries(db.doctors.map(d => [d.id, d]));
            return jsonRes([...db.reviews].sort((a, b) => b.id - a.id).map(r => ({
                ...r,
                doctor_name: docMap[r.doctor_id]?.name || "Doctor",
                specialty: docMap[r.doctor_id]?.specialty || "",
            })));
        }
        if (path === "/api/reviews" && method === "POST") {
            const doc = db.doctors.find(d => d.id === parseInt(body.doctor_id, 10));
            const rating = parseInt(body.rating, 10);
            if (!doc || isNaN(rating) || rating < 1 || rating > 5) {
                return jsonRes({ error: "Valid doctor and rating (1-5) required" }, 400);
            }
            db.reviews.push({
                id: nextId(db.reviews),
                doctor_id: doc.id,
                patient_name: (body.patient_name || "").trim(),
                rating,
                comment: (body.comment || "").trim(),
            });
            const docRevs = db.reviews.filter(r => r.doctor_id === doc.id);
            const avg = Math.round((docRevs.reduce((s, r) => s + r.rating, 0) / docRevs.length) * 100) / 100;
            doc.rating = avg;
            saveDb(db);
            return jsonRes({ message: "Review added", doctor_rating: avg }, 201);
        }

        // Admin Stats
        if (path === "/api/admin/stats" && method === "GET") {
            const appts = db.appointments;
            const total_revenue = appts.filter(a => a.status !== "Cancelled").reduce((s, a) => s + Number(a.fee || 0), 0);
            const avg_rating = db.doctors.length
                ? Math.round((db.doctors.reduce((s, d) => s + Number(d.rating || 0), 0) / db.doctors.length) * 100) / 100
                : 0;
            return jsonRes({
                total_appointments: appts.length,
                total_revenue,
                waiting_count: appts.filter(a => a.status === "Waiting").length,
                in_consultation_count: appts.filter(a => a.status === "In Consultation").length,
                completed_count: appts.filter(a => a.status === "Completed").length,
                cancelled_count: appts.filter(a => a.status === "Cancelled").length,
                total_doctors: db.doctors.length,
                active_doctors: db.doctors.filter(d => d.available_today).length,
                avg_rating,
                total_records: db.medical_records.length,
                total_reviews: db.reviews.length,
                database: "local-storage",
            });
        }

        return jsonRes({ error: "Endpoint not found" }, 404);
    };
})();
