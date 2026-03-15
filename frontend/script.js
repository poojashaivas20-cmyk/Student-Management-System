(function () {
    console.log("EduFlow Script: IIFE Started");

    let supabase = null;
    let currentUser = null;
    let currentUserRole = 'student'; // Default fallback
    let currentModule = 'dashboard';
    const state = { students: [], courses: [], faculty: [], attendance: [], results: [], fees: [] };

    function showToast(msg, type = 'success') {
        const container = document.getElementById('toastContainer');
        if (!container) {
            console.warn("Toast container not found for message:", msg);
            return;
        }
        const t = document.createElement('div');
        t.className = `toast ${type}`;
        t.innerText = msg;
        container.appendChild(t);
        setTimeout(() => { t.style.animation = 'fadeOut 0.3s forwards'; setTimeout(() => t.remove(), 300); }, 3000);
    }

    async function init() {
        console.log("EduFlow Script: init() called");
        try {
            console.log("EduFlow Script: Fetching system config...");
            const resp = await fetch('/config');
            const config = await resp.json();
            const { url, key } = config;

            if (!url || !key) {
                console.error("EduFlow Error: Supabase credentials missing in .env!");
                showToast("System setup incomplete. Please update .env file.", "error");
                return;
            }

            if (!window.supabase) {
                console.error("EduFlow Error: Supabase library not found!");
                return;
            }

            supabase = window.supabase.createClient(url, key);
            console.log("EduFlow Script: Supabase client ready.");

            setupAuthListeners();
            checkSession();
        } catch (err) {
            console.error("EduFlow Error: Initialization failed", err);
        }
    }

    // ── Auth helper ──────────────────────────────────────────────
    async function getAuthHeaders() {
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.access_token) {
                return { 'Authorization': `Bearer ${session.access_token}`, 'Content-Type': 'application/json' };
            }
        } catch (e) { }
        return { 'Content-Type': 'application/json' };
    }

    async function checkSession() {
        try {
            const { data: { session }, error } = await supabase.auth.getSession();
            if (session) {
                handleAuthSuccess(session.user);
            } else {
                showAuth();
            }
        } catch (err) {
            console.error("EduFlow Error: Session check failed", err);
            showAuth();
        }
    }

    function handleAuthSuccess(user) {
        currentUser = user;
        console.log("EduFlow Script: User authenticated", user.email);
        const overlay = document.getElementById('authOverlay');
        const layout = document.getElementById('appLayout');
        if (overlay) overlay.style.display = 'none';
        if (layout) layout.style.display = 'flex';
        setupApp();
    }

    function showAuth() {
        const overlay = document.getElementById('authOverlay');
        const layout = document.getElementById('appLayout');
        if (overlay) overlay.style.display = 'flex';
        if (layout) layout.style.display = 'none';
    }

    function setupAuthListeners() {
        console.log("EduFlow Script: Attaching auth listeners...");

        const showSignupBtn = document.getElementById('showSignup');
        const showLoginBtn = document.getElementById('showLogin');
        const loginForm = document.getElementById('loginForm');
        const signupForm = document.getElementById('signupForm');
        const logoutBtn = document.getElementById('logoutBtn');

        if (showSignupBtn) {
            showSignupBtn.onclick = (e) => {
                e.preventDefault();
                document.getElementById('loginFormContainer').style.display = 'none';
                document.getElementById('signupFormContainer').style.display = 'block';
            };
        }

        if (showLoginBtn) {
            showLoginBtn.onclick = (e) => {
                e.preventDefault();
                document.getElementById('signupFormContainer').style.display = 'none';
                document.getElementById('loginFormContainer').style.display = 'block';
            };
        }

        if (loginForm) {
            loginForm.onsubmit = async (e) => {
                e.preventDefault();
                const email = loginForm.querySelector('input[type="email"]').value;
                const password = loginForm.querySelector('input[type="password"]').value;
                const { data, error } = await supabase.auth.signInWithPassword({ email, password });
                if (error) showToast(error.message, 'error');
                else handleAuthSuccess(data.user);
            };
        }

        if (signupForm) {
            signupForm.onsubmit = async (e) => {
                e.preventDefault();
                console.log("EduFlow: Signup form submission started.");

                const btn = signupForm.querySelector('button[type="submit"]');
                const originalText = btn?.innerText || "Register";

                try {
                    if (btn) {
                        btn.disabled = true;
                        btn.innerText = "Processing...";
                    }

                    const name = document.getElementById('signupName').value;
                    const email = document.getElementById('signupEmail').value;
                    const password = document.getElementById('signupPassword').value;
                    const role = document.getElementById('signupRole').value;
                    console.log("EduFlow: Form data captured:", { name, email, role });

                    if (!supabase) {
                        throw new Error("Supabase client is not initialized. Please reload.");
                    }

                    console.log("EduFlow: Calling supabase.auth.signUp...");
                    const { data, error } = await supabase.auth.signUp({
                        email,
                        password,
                        options: { data: { full_name: name, role: role } }
                    });

                    if (error) {
                        console.error("EduFlow: Supabase signup error:", error);
                        if (error.status === 429 || error.message.includes('rate limit')) {
                            const limitMsg = "Too many attempts (Rate Limit). Please wait 5-10 minutes or use a different email.";
                            showToast(limitMsg, "error");
                            alert("SUPABASE RATE LIMIT: " + limitMsg);
                        } else {
                            showToast(error.message, 'error');
                        }
                    } else {
                        console.log("EduFlow: Signup successful!", data);
                        showToast('Registration successful! Please check your email.', 'success');
                        setTimeout(() => {
                            if (showLoginBtn) showLoginBtn.click();
                        }, 2000);
                    }
                } catch (err) {
                    console.error("EduFlow: Unexpected error during signup:", err);
                    showToast("Error: " + err.message, "error");
                    alert("Unexpected Signup Error: " + err.message);
                } finally {
                    if (btn) {
                        btn.disabled = false;
                        btn.innerText = originalText;
                    }
                }
            };
        }
        if (logoutBtn) {
            logoutBtn.onclick = async () => {
                await supabase.auth.signOut();
                location.reload();
            };
        }

        document.querySelectorAll('.nav-item').forEach(item => {
            item.onclick = (e) => {
                e.preventDefault();
                switchModule(item.dataset.module);
            };
        });
    }

    async function setupApp() {
        try {
            // Fix: Get session and user first to avoid ReferenceErrors
            const { data: { session } } = await supabase.auth.getSession();
            const { data: { user } } = await supabase.auth.getUser();

            if (!user || !session) return;

            // Restore profile fetching
            const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single();

            // Extract role from token payload
            const payload = JSON.parse(atob(session.access_token.split('.')[1]));
            const tokenRole = payload.app_metadata?.role || payload.user_metadata?.role || 'student';

            // Priority: Profile Table Role > Token Role > Student
            currentUserRole = profile?.role || tokenRole || 'student';

            // Update UI elements
            const nameEl = document.getElementById('userName');
            const roleEl = document.getElementById('userRole');

            if (nameEl) {
                nameEl.innerText = profile?.full_name || user.email.split('@')[0];
            }
            if (roleEl) {
                roleEl.innerText = currentUserRole.charAt(0).toUpperCase() + currentUserRole.slice(1);
            }

            // Adjust navigation based on role
            adjustNavigation(currentUserRole);




        } catch (e) {
            console.error("EduFlow Error loading profile:", e);
        }
        switchModule('dashboard');
    }

    function adjustNavigation(role) {
        const navItems = document.querySelectorAll('.nav-item');
        navItems.forEach(item => {
            const moduleName = item.dataset.module;
            item.style.display = 'flex'; // Reset

            if (role === 'student') {
                // Students shouldn't see user management or fee management
                if (['students', 'faculty', 'reports', 'fees'].includes(moduleName)) {
                    item.style.display = 'none';
                }
            } else if (role === 'faculty') {
                // Faculty shouldn't see general user management or fees
                if (['students', 'faculty', 'reports', 'fees'].includes(moduleName)) {
                    item.style.display = 'none';
                }
            }
        });
    }

    function switchModule(module) {
        currentModule = module;
        const titleEl = document.getElementById('moduleTitle');
        if (titleEl) titleEl.innerText = module.charAt(0).toUpperCase() + module.slice(1);
        document.querySelectorAll('.nav-item').forEach(i => i.classList.toggle('active', i.dataset.module === module));
        renderModule();
    }
    window.switchModule = switchModule; // Expose for Quick Actions

    async function renderModule() {
        const content = document.getElementById('moduleContent');
        const actions = document.getElementById('headerActions');
        if (content) content.innerHTML = '<div style="text-align:center;padding:4rem;">Loading...</div>';
        if (actions) actions.innerHTML = '';

        if (currentModule === 'dashboard') {
            const stats = [
                { title: 'Total Students', table: 'students', icon: 'users' },
                { title: 'Active Courses', table: 'courses', icon: 'book-open' },
                { title: 'Faculty Members', table: 'faculty', icon: 'briefcase' },
                { title: 'Recent Results', table: 'results', icon: 'award' }
            ];

            const h = await getAuthHeaders();
            let statsHtml = `<div class="stats-grid">`;
            for (const s of stats) {
                let count = 0;
                try {
                    const r = await fetch(`/api/${s.table}`, { headers: h });
                    if (r.ok) {
                        const d = await r.json();
                        count = d.length;
                    }
                } catch (e) { console.error("Stats fetch failed", e); }

                statsHtml += `
                    <div class="stat-card">
                        <div class="stat-icon"><i data-lucide="${s.icon}"></i></div>
                        <div class="stat-info">
                            <h3>${s.title}</h3>
                            <div class="value">${count}</div>
                        </div>
                    </div>`;
            }
            statsHtml += `</div>`;

            // Fetch recent students as "Activity"
            let recent = [];
            try {
                const r = await fetch('/api/students', { headers: h });
                if (r.ok) {
                    recent = await r.json();
                    recent = recent.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 4);
                }
            } catch (e) { }
            const activityHtml = `
                <div class="dashboard-sections">
                    <div class="dashboard-card">
                        <h3><i data-lucide="activity"></i> Recent Activity</h3>
                        <div class="activity-list">
                            ${(recent || []).length ? recent.map(r => `
                                <div class="activity-item">
                                    <div class="activity-icon"><i data-lucide="user-plus"></i></div>
                                    <div class="activity-details">
                                        <p>New Student: <strong>${r.first_name} ${r.last_name}</strong></p>
                                        <span>Enrolled in ${r.department || 'General'}</span>
                                    </div>
                                </div>
                            `).join('') : '<p style="color:var(--text-muted); padding:1rem;">No recent activity found.</p>'}
                        </div>
                    </div>
                    <div class="dashboard-card">
                        <h3><i data-lucide="zap"></i> Quick Actions</h3>
                        <div class="quick-links">
                            <a href="#" class="quick-link" onclick="switchModule('students')">Manage Students <i data-lucide="chevron-right"></i></a>
                            <a href="#" class="quick-link" onclick="switchModule('attendance')">Mark Attendance <i data-lucide="chevron-right"></i></a>
                            <a href="#" class="quick-link" onclick="switchModule('fees')">Fee Management <i data-lucide="chevron-right"></i></a>
                        </div>
                    </div>
                </div>`;

            containerInnerHTML(content, statsHtml + activityHtml);
        } else if (currentModule === 'reports') {
            containerInnerHTML(content, `<div class="student-grid"><div class="student-card"><h3>Reports Hub</h3><p>Aggregate data view.</p></div></div>`);
        } else {
            await fetchAndRender(currentModule, content, actions);
        }
        if (window.lucide) window.lucide.createIcons();
    }

    function containerInnerHTML(el, html) {
        if (el) el.innerHTML = html;
    }

    async function fetchAndRender(table, containerParam, actionsParam) {
        const container = (typeof containerParam === 'string') ? document.getElementById(containerParam) : containerParam;
        const actions = (typeof actionsParam === 'string') ? document.getElementById(actionsParam) : actionsParam;
        try {
            const h = await getAuthHeaders();
            // Fetch dependencies if needed
            if (['attendance', 'results', 'fees'].includes(table)) {
                if (!state.students?.length) {
                    const sResp = await fetch('/api/students', { headers: h });
                    if (sResp.ok) state.students = await sResp.json();
                }
                if (['attendance', 'results'].includes(table) && !state.courses?.length) {
                    const cResp = await fetch('/api/courses', { headers: h });
                    if (cResp.ok) state.courses = await cResp.json();
                }
            }
            const resp = await fetch(`/api/${table}`, { headers: h });
            if (!resp.ok) {
                const err = await resp.json();
                showToast(err.error || `Error loading ${table}`, 'error');
                if (container) container.innerHTML = `<div style="text-align:center;padding:4rem;">Error: ${err.error || 'Failed to load'}</div>`;
                return;
            }
            const data = await resp.json();
            state[table] = data;
            if (actions) {
                let canAdd = (currentUserRole === 'admin') || (currentUserRole === 'faculty' && ['attendance', 'results'].includes(table));
                if (canAdd) {
                    actions.innerHTML = `<button class="btn btn-primary" id="addBtn">+ Add ${singularize(table)}</button>`;
                    document.getElementById('addBtn').onclick = () => openAddModal(table);
                }
            }
            if (!data.length) {
                containerInnerHTML(container, `<p style="text-align:center;padding:4rem;">No ${table} found.</p>`);
                return;
            }
            if (['students', 'courses', 'faculty'].includes(table)) {
                containerInnerHTML(container, `<div class="student-grid">${data.map(i => `
                    <div class="student-card">
                        <h3>${i.first_name || i.name || 'N/A'} ${i.last_name || ''}</h3>
                        <p>${i.email || i.code || i.department || 'No details'}</p>
                        ${i.phone ? `<p style="font-size:0.8rem;opacity:0.8;">${i.phone}</p>` : ''}
                    </div>
                `).join('')}</div>`);
            } else {
                const headers = Object.keys(data[0]).filter(k => k !== 'id' && k !== 'created_at');
                containerInnerHTML(container, `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;margin-top:1rem;">
                    <thead><tr style="border-bottom:1px solid var(--glass-border);text-align:left;">
                        ${headers.map(hk => `<th style="padding:1rem;">${hk.toUpperCase()}</th>`).join('')}
                    </tr></thead>
                    <tbody>
                        ${data.map(row => `<tr style="border-bottom:1px solid var(--glass-border);">${headers.map(hk => `<td style="padding:1rem;">${row[hk] || '-'}</td>`).join('')}</tr>`).join('')}
                    </tbody>
                </table></div>`);
            }
        } catch (err) {
            console.error("Fetch error:", err);
            showToast(`Error loading ${table}`, 'error');
            if (container) container.innerHTML = `<div style="text-align:center;padding:4rem;">Fatal Error loading ${table}</div>`;
        }
    }

    function singularize(table) {
        if (table === 'faculty') return 'Faculty Member';
        if (table === 'attendance') return 'Attendance Record';
        if (table === 'results') return 'Result';
        if (table === 'fees') return 'Fee Record';
        return table.charAt(0).toUpperCase() + table.slice(1, -1);
    }

    function openAddModal(table) {
        const modal = document.getElementById('genericModal');
        const title = document.getElementById('genericModalTitle');
        const form = document.getElementById('genericForm');
        if (!modal || !form) return;

        title.innerText = `Add New ${singularize(table)}`;
        form.innerHTML = '';

        let fields = [];
        if (table === 'students') {
            fields = [
                { label: 'First Name', name: 'first_name', type: 'text', required: true },
                { label: 'Last Name', name: 'last_name', type: 'text', required: true },
                { label: 'Email', name: 'email', type: 'email', required: true },
                { label: 'Phone', name: 'phone', type: 'text' },
                { label: 'Enrollment Number', name: 'enrollment_number', type: 'text' },
                { label: 'Department', name: 'department', type: 'text' }
            ];
        } else if (table === 'courses') {
            fields = [
                { label: 'Course Name', name: 'name', type: 'text', required: true },
                { label: 'Course Code', name: 'code', type: 'text', required: true },
                { label: 'Department', name: 'department', type: 'text' }
            ];
        } else if (table === 'faculty') {
            fields = [
                { label: 'Name', name: 'name', type: 'text', required: true },
                { label: 'Department', name: 'department', type: 'text', required: true },
                { label: 'Designation', name: 'designation', type: 'text', required: true }
            ];
        } else if (table === 'attendance') {
            fields = [
                { label: 'Student', name: 'student_id', type: 'select', options: state.students.map(s => ({ value: s.id, label: `${s.first_name} ${s.last_name}` })), required: true },
                { label: 'Course', name: 'course_id', type: 'select', options: state.courses.map(c => ({ value: c.id, label: c.name })), required: true },
                { label: 'Date', name: 'date', type: 'date', required: true, value: new Date().toISOString().split('T')[0] },
                { label: 'Status', name: 'status', type: 'select', options: [{ value: 'Present', label: 'Present' }, { value: 'Absent', label: 'Absent' }], required: true }
            ];
        } else if (table === 'results') {
            fields = [
                { label: 'Student', name: 'student_id', type: 'select', options: state.students.map(s => ({ value: s.id, label: `${s.first_name} ${s.last_name}` })), required: true },
                { label: 'Course', name: 'course_id', type: 'select', options: state.courses.map(c => ({ value: c.id, label: c.name })), required: true },
                { label: 'Marks', name: 'marks', type: 'number', required: true },
                { label: 'Grade', name: 'grade', type: 'text', required: true }
            ];
        } else if (table === 'fees') {
            fields = [
                { label: 'Student', name: 'student_id', type: 'select', options: state.students.map(s => ({ value: s.id, label: `${s.first_name} ${s.last_name}` })), required: true },
                { label: 'Amount', name: 'amount', type: 'number', required: true },
                { label: 'Status', name: 'status', type: 'select', options: [{ value: 'Paid', label: 'Paid' }, { value: 'Unpaid', label: 'Unpaid' }], required: true },
                { label: 'Due Date', name: 'due_date', type: 'date' }
            ];
        }

        fields.forEach(f => {
            const group = document.createElement('div');
            group.className = 'form-group';
            group.innerHTML = `<label>${f.label}</label>`;

            if (f.type === 'select') {
                const sel = document.createElement('select');
                sel.name = f.name;
                sel.required = f.required;
                sel.innerHTML = `<option value="">Select ${f.label}</option>` + f.options.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
                group.appendChild(sel);
            } else {
                const inp = document.createElement('input');
                inp.type = f.type;
                inp.name = f.name;
                inp.required = f.required;
                if (f.value) inp.value = f.value;
                group.appendChild(inp);
            }
            form.appendChild(group);
        });

        const actions = document.createElement('div');
        actions.style = "display:flex; gap:1rem; margin-top:2rem;";
        actions.innerHTML = `
            <button type="submit" class="btn btn-primary" style="flex:1; justify-content:center;">Save</button>
            <button type="button" id="closeModal" class="btn btn-secondary" style="flex:1; justify-content:center; background:rgba(255,255,255,0.05);">Cancel</button>
        `;
        form.appendChild(actions);

        modal.style.display = 'flex';

        document.getElementById('closeModal').onclick = () => modal.style.display = 'none';

        form.onsubmit = async (e) => {
            e.preventDefault();
            const formData = new FormData(form);
            const entry = Object.fromEntries(formData.entries());

            const submitBtn = form.querySelector('button[type="submit"]');
            submitBtn.disabled = true;
            submitBtn.innerText = "Saving...";

            try {
                const headers = await getAuthHeaders();
                const resp = await fetch(`/api/${table}`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify(entry)
                });
                const result = await resp.json();
                if (!resp.ok) throw new Error(result.error || 'Failed to save');
                showToast(`Success! New ${singularize(table)} added.`);
                modal.style.display = 'none';
                renderModule();
            } catch (err) {
                showToast(err.message, 'error');
            } finally {
                submitBtn.disabled = false;
                submitBtn.innerText = "Save";
            }
        };
    }

    // Start
    init();

})();
