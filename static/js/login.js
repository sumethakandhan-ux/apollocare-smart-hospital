function getDashboardUrl() {
    return window.__APOLLO_STATIC__ ? "./dashboard.html" : "/dashboard";
}

function showAuthError(message) {
    const alert = document.getElementById("authAlert");
    alert.textContent = message;
    alert.classList.remove("d-none");
}

function clearAuthError() {
    const alert = document.getElementById("authAlert");
    alert.textContent = "";
    alert.classList.add("d-none");
}

async function authFetch(url, options = {}) {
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

function setRole(role) {
    const valid = ["patient", "doctor", "admin"].includes(role) ? role : "patient";
    document.getElementById("loginRole").value = valid;
    document.querySelectorAll("#roleSelector .role-pill").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.role === valid);
    });
}

function switchAuthMode(mode) {
    clearAuthError();
    const isLogin = mode === "login";
    document.getElementById("loginForm").classList.toggle("d-none", !isLogin);
    document.getElementById("registerForm").classList.toggle("d-none", isLogin);
    document.getElementById("modeSignInBtn").classList.toggle("active", isLogin);
    document.getElementById("modeRegisterBtn").classList.toggle("active", !isLogin);
    document.getElementById("modeSignInBtn").setAttribute("aria-selected", String(isLogin));
    document.getElementById("modeRegisterBtn").setAttribute("aria-selected", String(!isLogin));
}

document.addEventListener("DOMContentLoaded", () => {
    const params = new URLSearchParams(window.location.search);
    const requestedRole = params.get("role");
    if (requestedRole) setRole(requestedRole);
    if (params.get("mode") === "register") switchAuthMode("register");

    const guestLink = document.getElementById("guestLink");
    if (guestLink) {
        guestLink.href = `${getDashboardUrl()}?guest=1`;
    }

    document.getElementById("modeSignInBtn").addEventListener("click", () => switchAuthMode("login"));
    document.getElementById("modeRegisterBtn").addEventListener("click", () => switchAuthMode("register"));

    document.querySelectorAll("#roleSelector .role-pill").forEach(btn => {
        btn.addEventListener("click", () => {
            clearAuthError();
            setRole(btn.dataset.role);
        });
    });

    document.querySelectorAll(".demo-chip").forEach(chip => {
        chip.addEventListener("click", () => {
            clearAuthError();
            setRole(chip.dataset.role);
            document.getElementById("loginEmail").value = chip.dataset.email;
            document.getElementById("loginPassword").value = chip.dataset.pw;
        });
    });

    document.querySelectorAll(".toggle-pw-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const input = document.getElementById(btn.dataset.target);
            const icon = btn.querySelector("i");
            const isHidden = input.type === "password";
            input.type = isHidden ? "text" : "password";
            icon.className = isHidden ? "bi bi-eye-slash" : "bi bi-eye";
        });
    });

    document.getElementById("loginForm").addEventListener("submit", async e => {
        e.preventDefault();
        clearAuthError();
        const btn = document.getElementById("loginSubmitBtn");
        const email = document.getElementById("loginEmail").value.trim();
        const password = document.getElementById("loginPassword").value;
        const role = document.getElementById("loginRole").value;
        if (!email || !password) {
            showAuthError("Please enter both your email address and password.");
            return;
        }
        btn.disabled = true;
        try {
            const data = await authFetch("/api/auth/login", {
                method: "POST",
                body: JSON.stringify({ email, password, role }),
            });
            window.location.href = `${getDashboardUrl()}?portal=${encodeURIComponent(data.user.role)}`;
        } catch (err) {
            showAuthError(err.message);
        } finally {
            btn.disabled = false;
        }
    });

    document.getElementById("registerForm").addEventListener("submit", async e => {
        e.preventDefault();
        clearAuthError();
        const btn = document.getElementById("registerSubmitBtn");
        const name = document.getElementById("regName").value.trim();
        const email = document.getElementById("regEmail").value.trim();
        const phone = document.getElementById("regPhone").value.trim();
        const password = document.getElementById("regPassword").value;

        if (!name || !email || password.length < 6) {
            showAuthError("Please provide your name, a valid email, and a password of at least 6 characters.");
            return;
        }
        btn.disabled = true;
        try {
            await authFetch("/api/auth/register", {
                method: "POST",
                body: JSON.stringify({ name, email, phone, password }),
            });
            window.location.href = `${getDashboardUrl()}?portal=patient`;
        } catch (err) {
            showAuthError(err.message);
        } finally {
            btn.disabled = false;
        }
    });
});
