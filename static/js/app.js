const state = {
    doctors: [],
    allDoctors: [],
    hospitals: [],
    appointments: [],
    records: [],
    reviews: [],
    stats: null,
    selectedSpecialty: "All",
    searchQuery: "",
    adminSearch: "",
    adminStatus: "All",
    doctorQueueFilter: "",
    recordSearch: "",
    reviewRating: 5,
    currentUser: null,
};

function getLoginUrl() {
    return window.__APOLLO_STATIC__ ? "./login.html" : "/login";
}

function escapeHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function initials(name) {
    const cleaned = name.replace(/^Dr\.\s*/i, "").trim();
    const parts = cleaned.split(/\s+/);
    return (parts[0]?.[0] || "D") + (parts[1]?.[0] || "");
}

function avatarClass(specialty) {
    const map = {
        Cardiology: "avatar-cardiology",
        Neurology: "avatar-neurology",
        Orthopedics: "avatar-orthopedics",
        Pediatrics: "avatar-pediatrics",
        Dermatology: "avatar-dermatology",
        "General Medicine": "avatar-general",
    };
    return map[specialty] || "avatar-general";
}

function statusBadge(status) {
    const cfg = {
        Waiting: { cls: "status-waiting", icon: "bi-hourglass-split" },
        "In Consultation": { cls: "status-consultation", icon: "bi-activity" },
        Completed: { cls: "status-completed", icon: "bi-check-circle-fill" },
        Cancelled: { cls: "status-cancelled", icon: "bi-x-circle" },
    }[status] || { cls: "status-waiting", icon: "bi-dot" };
    return `<span class="status-badge ${cfg.cls}"><i class="bi ${cfg.icon}"></i>${escapeHtml(status)}</span>`;
}

function formatCurrency(val) {
    return `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function showToast(message, type = "success") {
    const container = document.getElementById("toastContainer");
    const icon = type === "danger" ? "bi-exclamation-triangle-fill" : "bi-check-circle-fill";
    const bg = type === "danger" ? "text-bg-danger" : type === "info" ? "text-bg-primary" : "text-bg-dark";
    const el = document.createElement("div");
    el.className = `toast align-items-center ${bg} border-0`;
    el.setAttribute("role", "alert");
    el.innerHTML = `
        <div class="d-flex">
            <div class="toast-body d-flex align-items-center gap-2">
                <i class="bi ${icon}"></i><span>${escapeHtml(message)}</span>
            </div>
            <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
        </div>
    `;
    container.appendChild(el);
    const toast = new bootstrap.Toast(el, { delay: 3200 });
    el.addEventListener("hidden.bs.toast", () => el.remove());
    toast.show();
}

async function apiFetch(url, options = {}) {
    const res = await fetch(url, {
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", ...(options.headers || {}) },
        ...options,
    });
    let payload = null;
    try {
        payload = await res.json();
    } catch {
        payload = null;
    }
    if (!res.ok) {
        throw new Error(payload?.error || `Request failed (${res.status})`);
    }
    return payload;
}

/* ==================== Auth & Data Loading ==================== */
async function loadAuthSession() {
    const slot = document.getElementById("authSlot");
    try {
        const data = await apiFetch("/api/auth/me");
        state.currentUser = data.authenticated ? data.user : null;
    } catch {
        state.currentUser = null;
    }

    if (!slot) return;
    if (state.currentUser) {
        slot.innerHTML = `
            <span class="user-chip">
                <i class="bi bi-person-circle text-primary"></i>
                <span class="d-none d-sm-inline">${escapeHtml(state.currentUser.name)}</span>
                <span class="role-tag">${escapeHtml(state.currentUser.role)}</span>
            </span>
            <button type="button" class="btn btn-sm btn-outline-secondary fw-semibold" id="logoutBtn" title="Sign out">
                <i class="bi bi-box-arrow-right"></i><span class="d-none d-md-inline ms-1">Sign Out</span>
            </button>
        `;
        document.getElementById("logoutBtn").addEventListener("click", async () => {
            try {
                await apiFetch("/api/auth/logout", { method: "POST" });
            } catch {
                // proceed to login anyway
            }
            window.location.href = getLoginUrl();
        });

        // Pre-fill patient fields for signed-in users
        const patName = document.getElementById("patientName");
        const patPhone = document.getElementById("patientPhone");
        const revPatient = document.getElementById("revPatient");
        if (patName && !patName.value) patName.value = state.currentUser.name;
        if (patPhone && !patPhone.value && state.currentUser.phone) patPhone.value = state.currentUser.phone;
        if (revPatient && !revPatient.value) revPatient.value = state.currentUser.name;
    } else {
        slot.innerHTML = `
            <a href="${getLoginUrl()}" class="btn btn-sm btn-outline-primary fw-semibold" id="navSignInBtn">
                <i class="bi bi-box-arrow-in-right me-1"></i>Sign In
            </a>
        `;
    }
}

async function loadHealth() {
    try {
        const data = await apiFetch("/api/health");
        const badge = document.getElementById("dbBackendBadge");
        badge.innerHTML = `<i class="bi bi-database-check"></i><span>${escapeHtml(data.database.toUpperCase())} Live</span>`;
    } catch {
        const badge = document.getElementById("dbBackendBadge");
        badge.innerHTML = `<i class="bi bi-exclamation-circle"></i><span>Offline</span>`;
    }
}

async function loadHospitals() {
    state.hospitals = await apiFetch("/api/hospitals");
    document.getElementById("heroHospitals").textContent = state.hospitals.length;
    renderHospitals();
}

async function loadAllDoctors() {
    state.allDoctors = await apiFetch("/api/doctors");
    populateDoctorDropdowns();
    renderAvailabilityPanel();
    renderAdminDoctors();
}

async function loadFilteredDoctors() {
    const params = new URLSearchParams();
    if (state.selectedSpecialty && state.selectedSpecialty !== "All") {
        params.set("specialty", state.selectedSpecialty);
    }
    if (state.searchQuery.trim()) {
        params.set("search", state.searchQuery.trim());
    }
    const qs = params.toString();
    state.doctors = await apiFetch(`/api/doctors${qs ? `?${qs}` : ""}`);
    renderDoctors();
}

async function loadAppointments() {
    state.appointments = await apiFetch("/api/appointments");
    renderDoctorQueue();
    renderAdminAppointments();
}

async function loadRecords() {
    const qs = state.recordSearch.trim() ? `?search=${encodeURIComponent(state.recordSearch.trim())}` : "";
    state.records = await apiFetch(`/api/records${qs}`);
    renderRecords();
}

async function loadReviews() {
    state.reviews = await apiFetch("/api/reviews");
    renderReviews();
}

async function loadAdminStats() {
    state.stats = await apiFetch("/api/admin/stats");
    renderAdminStats();
}

async function refreshAll() {
    await Promise.all([
        loadAllDoctors(),
        loadFilteredDoctors(),
        loadAppointments(),
        loadRecords(),
        loadReviews(),
        loadAdminStats(),
    ]);
}

/* ==================== Renderers ==================== */
function renderDoctors() {
    const grid = document.getElementById("doctorGrid");
    document.getElementById("doctorCountLabel").textContent =
        `${state.doctors.length} specialist${state.doctors.length === 1 ? "" : "s"} found`;

    if (state.doctors.length === 0) {
        grid.innerHTML = `
            <div class="col-12">
                <div class="surface-card p-5 text-center text-muted">
                    <i class="bi bi-search fs-2 d-block mb-2 opacity-50"></i>
                    No specialists match your search criteria. Try clearing filters.
                </div>
            </div>
        `;
        return;
    }

    grid.innerHTML = state.doctors.map(d => `
        <div class="col-md-6 col-lg-4">
            <div class="doctor-card p-3 h-100 d-flex flex-column justify-content-between">
                <div>
                    <div class="d-flex align-items-start gap-3 mb-3">
                        <span class="doc-avatar ${avatarClass(d.specialty)}">${escapeHtml(initials(d.name))}</span>
                        <div class="flex-grow-1 min-w-0">
                            <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                                <span class="badge bg-primary-subtle text-primary">${escapeHtml(d.specialty)}</span>
                                <span class="badge ${d.available_today ? "bg-success-subtle text-success" : "bg-secondary-subtle text-secondary"}">
                                    ${d.available_today ? "Available" : "Unavailable"}
                                </span>
                            </div>
                            <h3 class="h6 fw-bold mb-0 text-truncate">${escapeHtml(d.name)}</h3>
                            <div class="text-muted small">${d.experience_years} yrs exp &middot; <span class="text-warning fw-semibold">★ ${Number(d.rating).toFixed(1)}</span> <span class="opacity-75">(${d.review_count || 0})</span></div>
                        </div>
                    </div>
                    <div class="small text-muted mb-3">
                        <i class="bi bi-geo-alt me-1 text-primary"></i>${escapeHtml(d.hospital)}
                    </div>
                </div>
                <div class="d-flex align-items-center justify-content-between pt-2 border-top">
                    <div>
                        <div class="text-muted" style="font-size: 0.7rem;">Consultation</div>
                        <div class="fw-bold text-primary">${formatCurrency(d.fee)}</div>
                    </div>
                    <button class="btn btn-primary btn-sm px-3" ${d.available_today ? "" : "disabled"} onclick="openBookingModal(${d.id})">
                        <i class="bi bi-calendar-plus me-1"></i>Book Token
                    </button>
                </div>
            </div>
        </div>
    `).join("");
}

function renderHospitals() {
    document.getElementById("hospitalGrid").innerHTML = state.hospitals.map(h => `
        <div class="col-md-6 col-lg-3">
            <div class="hospital-card p-3 h-100 d-flex flex-column justify-content-between">
                <div>
                    <div class="d-flex justify-content-between align-items-start mb-1">
                        <span class="badge bg-primary-subtle text-primary">${Number(h.distance_km).toFixed(1)} km</span>
                        <small class="text-muted">${escapeHtml(h.hours)}</small>
                    </div>
                    <h3 class="h6 fw-bold mb-1">${escapeHtml(h.name)}</h3>
                    <p class="text-muted small mb-2">${escapeHtml(h.area)}</p>
                    <p class="small text-success fw-semibold mb-2"><i class="bi bi-shield-plus me-1"></i>${escapeHtml(h.services)}</p>
                </div>
                <button class="btn btn-sm btn-outline-primary w-100 mt-1 branch-filter-btn" data-branch="${escapeHtml(h.area.split(',')[0])}">
                    View doctors here
                </button>
            </div>
        </div>
    `).join("");
    document.querySelectorAll(".branch-filter-btn").forEach(btn => {
        btn.addEventListener("click", () => filterByBranch(btn.dataset.branch));
    });
}

function filterByBranch(areaKeyword) {
    state.searchQuery = areaKeyword;
    state.selectedSpecialty = "All";
    document.getElementById("searchInput").value = areaKeyword;
    document.getElementById("specialtyFilter").value = "All";
    syncSpecialtyPills();
    loadFilteredDoctors();
    document.getElementById("doctorGrid").scrollIntoView({ behavior: "smooth", block: "start" });
}

function syncSpecialtyPills() {
    document.querySelectorAll(".specialty-pill").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.spec === state.selectedSpecialty);
    });
}

function populateDoctorDropdowns() {
    const revSel = document.getElementById("revDoctorId");
    const queueSel = document.getElementById("doctorQueueFilter");
    const recSel = document.getElementById("recDoctor");

    const prevRev = revSel.value;
    const prevQueue = queueSel.value;
    const prevRec = recSel.value;

    revSel.innerHTML = `<option value="">Select doctor...</option>` +
        state.allDoctors.map(d => `<option value="${d.id}">${escapeHtml(d.name)} (${escapeHtml(d.specialty)})</option>`).join("");
    queueSel.innerHTML = `<option value="">All Doctors</option>` +
        state.allDoctors.map(d => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join("");
    recSel.innerHTML = state.allDoctors.map(d => `<option value="${escapeHtml(d.name)}">${escapeHtml(d.name)}</option>`).join("");

    if (prevRev) revSel.value = prevRev;
    if (prevQueue) queueSel.value = prevQueue;
    if (prevRec) recSel.value = prevRec;
}

function renderDoctorQueue() {
    const filtered = state.doctorQueueFilter
        ? state.appointments.filter(a => String(a.doctor_id) === state.doctorQueueFilter)
        : state.appointments;

    document.getElementById("docStatWaiting").textContent = filtered.filter(a => a.status === "Waiting").length;
    document.getElementById("docStatConsult").textContent = filtered.filter(a => a.status === "In Consultation").length;
    document.getElementById("docStatDone").textContent = filtered.filter(a => a.status === "Completed").length;
    document.getElementById("docStatAvailable").textContent = state.allDoctors.filter(d => d.available_today).length;

    const tbody = document.getElementById("doctorQueueTable");
    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-4">No appointments in this queue.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map(a => `
        <tr>
            <td><span class="token-badge">${escapeHtml(a.token_no)}</span></td>
            <td>
                <div class="fw-semibold">${escapeHtml(a.patient_name)}</div>
                <div class="small text-muted">${escapeHtml(a.patient_phone)}</div>
            </td>
            <td>
                <div>${escapeHtml(a.doctor_name)}</div>
                <div class="small text-muted">${escapeHtml(a.specialty)}</div>
            </td>
            <td class="small">
                <div>${escapeHtml(a.appointment_date)}</div>
                <div class="text-muted">${escapeHtml(a.time_slot)}</div>
            </td>
            <td>${statusBadge(a.status)}</td>
            <td class="text-end text-nowrap">
                <button class="btn btn-sm btn-outline-primary me-1" onclick="updateAppointmentStatus(${a.id}, 'In Consultation')" ${a.status === "In Consultation" || a.status === "Cancelled" ? "disabled" : ""} title="Call patient">
                    Call
                </button>
                <button class="btn btn-sm btn-outline-success me-1" onclick="updateAppointmentStatus(${a.id}, 'Completed')" ${a.status === "Completed" || a.status === "Cancelled" ? "disabled" : ""} title="Mark completed">
                    Done
                </button>
                <button class="btn btn-sm btn-outline-secondary me-1" onclick="prefillPrescriptionById(${a.id})" title="Write prescription">
                    <i class="bi bi-prescription2"></i>
                </button>
                <button class="btn btn-sm btn-outline-danger" onclick="updateAppointmentStatus(${a.id}, 'Cancelled')" ${a.status === "Cancelled" || a.status === "Completed" ? "disabled" : ""} title="Cancel">
                    <i class="bi bi-x-lg"></i>
                </button>
            </td>
        </tr>
    `).join("");
}

function prefillPrescriptionById(apptId) {
    const appt = state.appointments.find(a => a.id === apptId);
    if (!appt) return;
    document.getElementById("recPatient").value = appt.patient_name;
    document.getElementById("recDoctor").value = appt.doctor_name;
    document.getElementById("recDiagnosis").focus();
    document.getElementById("recordForm").scrollIntoView({ behavior: "smooth", block: "center" });
}

function renderAvailabilityPanel() {
    document.getElementById("doctorAvailabilityList").innerHTML = state.allDoctors.map(d => `
        <div class="d-flex align-items-center justify-content-between py-2 border-bottom">
            <div>
                <div class="fw-semibold small">${escapeHtml(d.name)}</div>
                <div class="text-muted" style="font-size: 0.74rem;">${escapeHtml(d.specialty)} &middot; ${escapeHtml(d.hospital)}</div>
            </div>
            <div class="form-check form-switch m-0">
                <input class="form-check-input" type="checkbox" role="switch" id="availSwitch-${d.id}" ${d.available_today ? "checked" : ""} onchange="toggleDoctorAvailability(${d.id}, this.checked)">
            </div>
        </div>
    `).join("");
}

function renderRecords() {
    const el = document.getElementById("recordsList");
    if (state.records.length === 0) {
        el.innerHTML = `<div class="surface-card p-4 text-center text-muted small">No medical records found.</div>`;
        return;
    }
    el.innerHTML = state.records.map(r => `
        <div class="record-item">
            <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                <strong class="small">${escapeHtml(r.patient_name)} &mdash; ${escapeHtml(r.diagnosis)}</strong>
                <span class="badge bg-light text-muted border">${escapeHtml(r.visit_date)}</span>
            </div>
            <div class="small text-primary fw-medium mb-1"><i class="bi bi-person-badge me-1"></i>${escapeHtml(r.doctor_name)}</div>
            <div class="small text-muted"><strong>Rx:</strong> ${escapeHtml(r.prescription)}</div>
        </div>
    `).join("");
}

function renderReviews() {
    const el = document.getElementById("reviewsList");
    if (state.reviews.length === 0) {
        el.innerHTML = `<div class="surface-card p-4 text-center text-muted small">No reviews yet. Be the first to review!</div>`;
        return;
    }
    el.innerHTML = state.reviews.map(r => `
        <div class="review-item">
            <div class="d-flex justify-content-between align-items-center mb-1">
                <strong class="small">${escapeHtml(r.doctor_name)}</strong>
                <span class="text-warning small" aria-label="${r.rating} out of 5 stars">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</span>
            </div>
            <p class="small mb-1 text-secondary">${escapeHtml(r.comment)}</p>
            <div class="text-muted" style="font-size: 0.74rem;">&mdash; ${escapeHtml(r.patient_name)}</div>
        </div>
    `).join("");
}

function renderAdminStats() {
    if (!state.stats) return;
    const s = state.stats;
    document.getElementById("statAppointments").textContent = s.total_appointments;
    document.getElementById("statRevenue").textContent = formatCurrency(s.total_revenue);
    document.getElementById("statDoctors").textContent = `${s.active_doctors} / ${s.total_doctors}`;
    document.getElementById("statRecords").textContent = s.total_records;
    document.getElementById("statAvgRating").textContent = `★ ${Number(s.avg_rating || 0).toFixed(2)} avg`;

    // Update hero summary too
    document.getElementById("heroActiveDoctors").textContent = s.active_doctors;
    document.getElementById("heroActiveQueue").textContent = (s.waiting_count || 0) + (s.in_consultation_count || 0);

    const total = Math.max(s.total_appointments || 0, 1);
    const items = [
        { label: "Waiting", count: s.waiting_count || 0, color: "#0ea5e9" },
        { label: "In Consultation", count: s.in_consultation_count || 0, color: "#f59e0b" },
        { label: "Completed", count: s.completed_count || 0, color: "#10b981" },
        { label: "Cancelled", count: s.cancelled_count || 0, color: "#94a3b8" },
    ];
    document.getElementById("statusDistribution").innerHTML = items.map(it => {
        const pct = Math.round((it.count / total) * 100);
        return `
            <div class="col-6 col-md-3">
                <div class="d-flex justify-content-between small mb-1">
                    <span class="fw-semibold">${it.label}</span>
                    <span class="text-muted">${it.count} (${pct}%)</span>
                </div>
                <div class="dist-bar-track">
                    <div class="dist-bar-fill" style="width: ${pct}%; background-color: ${it.color};"></div>
                </div>
            </div>
        `;
    }).join("");
}

function renderAdminAppointments() {
    const search = state.adminSearch.trim().toLowerCase();
    const filtered = state.appointments.filter(a => {
        const matchesStatus = state.adminStatus === "All" || a.status === state.adminStatus;
        const matchesSearch = !search ||
            a.token_no.toLowerCase().includes(search) ||
            a.patient_name.toLowerCase().includes(search) ||
            a.doctor_name.toLowerCase().includes(search);
        return matchesStatus && matchesSearch;
    });

    const tbody = document.getElementById("adminAppointmentsTable");
    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-4">No matching appointments found.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map(a => `
        <tr>
            <td><span class="token-badge">${escapeHtml(a.token_no)}</span></td>
            <td>
                <div class="fw-semibold">${escapeHtml(a.patient_name)}</div>
                <div class="small text-muted">${escapeHtml(a.patient_phone)}</div>
            </td>
            <td class="small">
                <div>${escapeHtml(a.doctor_name)}</div>
                <div class="text-muted">${escapeHtml(a.specialty)}</div>
            </td>
            <td class="small">${escapeHtml(a.appointment_date)}<br><span class="text-muted">${escapeHtml(a.time_slot)}</span></td>
            <td class="small">
                <div class="fw-semibold">${formatCurrency(a.fee)}</div>
                <div class="text-muted">${escapeHtml(a.payment_method)}</div>
            </td>
            <td>${statusBadge(a.status)}</td>
            <td class="text-end text-nowrap">
                <select class="form-select form-select-sm d-inline-block w-auto me-1" onchange="updateAppointmentStatus(${a.id}, this.value)" aria-label="Change status">
                    ${["Waiting", "In Consultation", "Completed", "Cancelled"].map(st =>
                        `<option value="${st}" ${a.status === st ? "selected" : ""}>${st}</option>`
                    ).join("")}
                </select>
                <button class="btn btn-sm btn-outline-danger" onclick="deleteAppointment(${a.id})" title="Delete appointment">
                    <i class="bi bi-trash3"></i>
                </button>
            </td>
        </tr>
    `).join("");
}

function renderAdminDoctors() {
    document.getElementById("adminDoctorsTable").innerHTML = state.allDoctors.map(d => `
        <tr>
            <td class="fw-semibold">${escapeHtml(d.name)}<div class="small text-muted fw-normal">${d.experience_years} yrs experience</div></td>
            <td><span class="badge bg-primary-subtle text-primary">${escapeHtml(d.specialty)}</span></td>
            <td class="small text-muted">${escapeHtml(d.hospital)}</td>
            <td class="fw-semibold">${formatCurrency(d.fee)}</td>
            <td class="text-warning fw-semibold">★ ${Number(d.rating).toFixed(1)}</td>
            <td class="text-end">
                <div class="form-check form-switch d-inline-flex align-items-center gap-2 m-0">
                    <span class="small ${d.available_today ? "text-success" : "text-muted"}">${d.available_today ? "Active" : "Offline"}</span>
                    <input class="form-check-input m-0" type="checkbox" role="switch" ${d.available_today ? "checked" : ""} onchange="toggleDoctorAvailability(${d.id}, this.checked)">
                </div>
            </td>
        </tr>
    `).join("");
}

/* ==================== Mutations / Actions ==================== */
function openBookingModal(doctorId) {
    const doc = state.allDoctors.find(d => d.id === doctorId);
    if (!doc) return;
    document.getElementById("modalDoctorId").value = doc.id;
    document.getElementById("modalDoctorName").textContent = `${doc.name} — ${doc.specialty}`;
    document.getElementById("modalDoctorHospital").textContent = doc.hospital;
    document.getElementById("modalFee").textContent = formatCurrency(doc.fee);
    document.getElementById("apptDate").value = new Date().toISOString().split("T")[0];
    bootstrap.Modal.getOrCreateInstance(document.getElementById("bookingModal")).show();
}

async function submitBooking(e) {
    e.preventDefault();
    const btn = document.getElementById("confirmBookingBtn");
    btn.disabled = true;
    try {
        const res = await apiFetch("/api/appointments", {
            method: "POST",
            body: JSON.stringify({
                doctor_id: parseInt(document.getElementById("modalDoctorId").value, 10),
                patient_name: document.getElementById("patientName").value.trim(),
                patient_phone: document.getElementById("patientPhone").value.trim(),
                appointment_date: document.getElementById("apptDate").value,
                time_slot: document.getElementById("apptSlot").value,
                payment_method: document.getElementById("paymentMethod").value,
            }),
        });

        bootstrap.Modal.getInstance(document.getElementById("bookingModal")).hide();
        document.getElementById("bookingForm").reset();

        document.getElementById("confirmedTokenNo").textContent = res.token_no;
        document.getElementById("confirmedDetails").innerHTML = `
            <div class="d-flex justify-content-between mb-1"><span class="text-muted">Doctor</span><strong>${escapeHtml(res.doctor_name)}</strong></div>
            <div class="d-flex justify-content-between mb-1"><span class="text-muted">Branch</span><span>${escapeHtml(res.hospital)}</span></div>
            <div class="d-flex justify-content-between mb-1"><span class="text-muted">Date &amp; Slot</span><span>${escapeHtml(res.appointment_date)} &middot; ${escapeHtml(res.time_slot)}</span></div>
            <div class="d-flex justify-content-between mb-1"><span class="text-muted">Amount Paid</span><strong class="text-success">${formatCurrency(res.fee)} (${escapeHtml(res.payment_method)})</strong></div>
            <div class="d-flex justify-content-between"><span class="text-muted">Estimated Wait</span><strong>${res.patients_ahead} ahead (~${res.est_wait_minutes} min)</strong></div>
        `;
        bootstrap.Modal.getOrCreateInstance(document.getElementById("tokenModal")).show();
        showToast(`Token ${res.token_no} confirmed!`);
        await Promise.all([loadAppointments(), loadAdminStats()]);
    } catch (err) {
        showToast(err.message, "danger");
    } finally {
        btn.disabled = false;
    }
}

async function trackTokenSubmit(e) {
    e.preventDefault();
    const token = document.getElementById("tokenSearchInput").value.trim();
    const box = document.getElementById("tokenTrackerResult");
    if (!token) return;
    box.classList.remove("d-none");
    try {
        const t = await apiFetch(`/api/appointments/token/${encodeURIComponent(token)}`);
        box.className = "tracker-result";
        box.innerHTML = `
            <div class="d-flex justify-content-between align-items-center mb-1">
                <strong class="text-primary">${escapeHtml(t.token_no)} &middot; ${escapeHtml(t.patient_name)}</strong>
                ${statusBadge(t.status)}
            </div>
            <div class="text-muted">${escapeHtml(t.doctor_name)} &middot; ${escapeHtml(t.time_slot)}</div>
            <div class="mt-1 fw-semibold">
                ${t.status === "Waiting"
                    ? `${t.patients_ahead} patient(s) ahead &middot; Est. wait ~${t.est_wait_minutes} min`
                    : t.status === "In Consultation"
                    ? "Please proceed to the consultation room."
                    : `Appointment is ${escapeHtml(t.status.toLowerCase())}.`}
            </div>
        `;
    } catch (err) {
        box.className = "tracker-result text-danger";
        box.innerHTML = `<i class="bi bi-info-circle me-1"></i>${escapeHtml(err.message)}`;
    }
}

async function updateAppointmentStatus(id, status) {
    try {
        await apiFetch(`/api/appointments/${id}/status`, {
            method: "PUT",
            body: JSON.stringify({ status }),
        });
        showToast(`Appointment updated to "${status}"`);
        await Promise.all([loadAppointments(), loadAdminStats()]);
    } catch (err) {
        showToast(err.message, "danger");
    }
}

async function deleteAppointment(id) {
    if (!confirm("Delete this appointment permanently?")) return;
    try {
        await apiFetch(`/api/appointments/${id}`, { method: "DELETE" });
        showToast("Appointment deleted", "info");
        await Promise.all([loadAppointments(), loadAdminStats()]);
    } catch (err) {
        showToast(err.message, "danger");
    }
}

async function toggleDoctorAvailability(doctorId, isAvailable) {
    try {
        await apiFetch(`/api/doctors/${doctorId}/availability`, {
            method: "PUT",
            body: JSON.stringify({ available_today: isAvailable }),
        });
        showToast(`Availability set to ${isAvailable ? "Available" : "Unavailable"}`);
        await Promise.all([loadAllDoctors(), loadFilteredDoctors(), loadAdminStats()]);
    } catch (err) {
        showToast(err.message, "danger");
    }
}

async function submitRecord(e) {
    e.preventDefault();
    try {
        await apiFetch("/api/records", {
            method: "POST",
            body: JSON.stringify({
                patient_name: document.getElementById("recPatient").value.trim(),
                doctor_name: document.getElementById("recDoctor").value,
                diagnosis: document.getElementById("recDiagnosis").value.trim(),
                prescription: document.getElementById("recRx").value.trim(),
                visit_date: document.getElementById("recDate").value,
            }),
        });
        e.target.reset();
        document.getElementById("recDate").value = new Date().toISOString().split("T")[0];
        showToast("Medical record saved to EHR");
        await Promise.all([loadRecords(), loadAdminStats()]);
    } catch (err) {
        showToast(err.message, "danger");
    }
}

async function submitReview(e) {
    e.preventDefault();
    const doctorId = document.getElementById("revDoctorId").value;
    if (!doctorId) {
        showToast("Please select a doctor first", "danger");
        return;
    }
    try {
        const res = await apiFetch("/api/reviews", {
            method: "POST",
            body: JSON.stringify({
                doctor_id: parseInt(doctorId, 10),
                patient_name: document.getElementById("revPatient").value.trim(),
                rating: state.reviewRating,
                comment: document.getElementById("revComment").value.trim(),
            }),
        });
        e.target.reset();
        setStarRating(5);
        showToast(`Review submitted! Doctor rating updated to ★ ${Number(res.doctor_rating).toFixed(1)}`);
        await Promise.all([loadReviews(), loadAllDoctors(), loadFilteredDoctors(), loadAdminStats()]);
    } catch (err) {
        showToast(err.message, "danger");
    }
}

async function submitNewDoctor(e) {
    e.preventDefault();
    try {
        await apiFetch("/api/doctors", {
            method: "POST",
            body: JSON.stringify({
                name: document.getElementById("newDocName").value.trim(),
                specialty: document.getElementById("newDocSpecialty").value,
                experience_years: parseInt(document.getElementById("newDocExp").value, 10),
                fee: parseFloat(document.getElementById("newDocFee").value),
                hospital: document.getElementById("newDocHospital").value.trim(),
            }),
        });
        bootstrap.Modal.getInstance(document.getElementById("addDoctorModal")).hide();
        e.target.reset();
        showToast("New specialist added to directory");
        await Promise.all([loadAllDoctors(), loadFilteredDoctors(), loadAdminStats()]);
    } catch (err) {
        showToast(err.message, "danger");
    }
}

function setStarRating(val) {
    state.reviewRating = val;
    document.getElementById("revRating").value = val;
    document.querySelectorAll("#starPicker .star-btn").forEach(btn => {
        btn.classList.toggle("active", parseInt(btn.dataset.val, 10) <= val);
    });
}

/* ==================== Event Wiring ==================== */
document.addEventListener("DOMContentLoaded", async () => {
    const today = new Date().toISOString().split("T")[0];
    document.getElementById("apptDate").value = today;
    document.getElementById("recDate").value = today;

    let searchTimer;
    document.getElementById("searchInput").addEventListener("input", e => {
        state.searchQuery = e.target.value;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(loadFilteredDoctors, 180);
    });

    document.getElementById("specialtyFilter").addEventListener("change", e => {
        state.selectedSpecialty = e.target.value;
        syncSpecialtyPills();
        loadFilteredDoctors();
    });

    document.querySelectorAll(".specialty-pill").forEach(btn => {
        btn.addEventListener("click", () => {
            state.selectedSpecialty = btn.dataset.spec;
            document.getElementById("specialtyFilter").value = btn.dataset.spec;
            syncSpecialtyPills();
            loadFilteredDoctors();
        });
    });

    document.getElementById("clearFiltersBtn").addEventListener("click", () => {
        state.selectedSpecialty = "All";
        state.searchQuery = "";
        document.getElementById("searchInput").value = "";
        document.getElementById("specialtyFilter").value = "All";
        syncSpecialtyPills();
        loadFilteredDoctors();
    });

    document.getElementById("recordSearchInput").addEventListener("input", e => {
        state.recordSearch = e.target.value;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(loadRecords, 200);
    });

    document.getElementById("doctorQueueFilter").addEventListener("change", e => {
        state.doctorQueueFilter = e.target.value;
        renderDoctorQueue();
    });

    document.getElementById("refreshDoctorQueueBtn").addEventListener("click", async () => {
        await Promise.all([loadAppointments(), loadAdminStats()]);
        showToast("Queue refreshed", "info");
    });

    document.getElementById("adminSearchInput").addEventListener("input", e => {
        state.adminSearch = e.target.value;
        renderAdminAppointments();
    });

    document.getElementById("adminStatusFilter").addEventListener("change", e => {
        state.adminStatus = e.target.value;
        renderAdminAppointments();
    });

    document.querySelectorAll("#starPicker .star-btn").forEach(btn => {
        btn.addEventListener("click", () => setStarRating(parseInt(btn.dataset.val, 10)));
    });

    document.getElementById("bookingForm").addEventListener("submit", submitBooking);
    document.getElementById("tokenTrackerForm").addEventListener("submit", trackTokenSubmit);
    document.getElementById("recordForm").addEventListener("submit", submitRecord);
    document.getElementById("reviewForm").addEventListener("submit", submitReview);
    document.getElementById("addDoctorForm").addEventListener("submit", submitNewDoctor);

    try {
        await loadAuthSession();
        const params = new URLSearchParams(window.location.search);
        const targetPortal = params.get("portal") || state.currentUser?.role || "patient";
        const tabBtn = document.getElementById(`tab-${targetPortal}`);
        if (tabBtn) {
            bootstrap.Tab.getOrCreateInstance(tabBtn).show();
        }
        await loadHealth();
        await loadHospitals();
        await refreshAll();
    } catch (err) {
        showToast(`Failed to initialize data: ${err.message}`, "danger");
    }
});
