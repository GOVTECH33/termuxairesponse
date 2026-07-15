const API_BASE = '';
let authToken = localStorage.getItem('schollora_token');
let currentUser = null;
let usageChartInstance = null;

document.addEventListener('DOMContentLoaded', () => {
    setupAuthListeners();
    checkAuth();

    document.getElementById('btn-restart').addEventListener('click', restartBrowser);
    document.getElementById('btn-generate-key').addEventListener('click', generateKey);
    const btnAddProvider = document.getElementById('btn-add-provider-key');
    if (btnAddProvider) btnAddProvider.addEventListener('click', addProviderKey);
    document.getElementById('btn-send-test').addEventListener('click', sendTestMessage);
    document.getElementById('btn-logout').addEventListener('click', logout);
    
    // Modal events
    const btnSaveProvider = document.getElementById('btn-save-provider');
    if (btnSaveProvider) btnSaveProvider.addEventListener('click', saveProviderEdit);
    const btnCancelEdit = document.getElementById('btn-cancel-edit');
    if (btnCancelEdit) btnCancelEdit.addEventListener('click', closeEditProviderModal);
    
    // Tab switching for Main Menu
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', (e) => {
            document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
            document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
            
            const targetId = e.currentTarget.dataset.tab;
            e.currentTarget.classList.add('active');
            document.getElementById(targetId).classList.add('active');
        });
    });

    // Tab switching for Dev Docs
    document.querySelectorAll('.doc-tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            document.querySelectorAll('.doc-tab').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.doc-content').forEach(c => c.classList.remove('active'));
            e.target.classList.add('active');
            document.getElementById(e.target.dataset.target).classList.add('active');
        });
    });

    // Update dynamic URLs in docs
    document.querySelectorAll('.base-url-display').forEach(el => {
        el.innerText = window.location.origin;
    });
});

// --- Auth Logic ---

function setupAuthListeners() {
    document.getElementById('btn-login').addEventListener('click', handleLogin);
    document.getElementById('btn-register').addEventListener('click', handleRegister);
}

function checkAuth() {
    const userStr = localStorage.getItem('schollora_user');
    if (authToken && userStr) {
        currentUser = JSON.parse(userStr);
        document.getElementById('auth-overlay').style.display = 'none';
        
        // Update Profile Section
        document.getElementById('profile-name').innerText = currentUser.username;
        document.getElementById('profile-id').innerText = currentUser.accountId;
        document.getElementById('profile-avatar').innerText = currentUser.username.charAt(0).toUpperCase();
        
        // Update Dev Docs snippets to show real accountId
        document.querySelectorAll('.doc-userid').forEach(el => {
            el.innerText = currentUser.accountId;
        });
        
        // Start app
        pollStatus();
        loadKeys();
        loadProviderKeys();
        setInterval(pollStatus, 3000);
    } else {
        document.getElementById('auth-overlay').style.display = 'flex';
    }
}

async function handleLogin() {
    const username = document.getElementById('auth-username').value.trim();
    const password = document.getElementById('auth-password').value.trim();
    const errorEl = document.getElementById('auth-error');
    
    if (!username || !password) {
        return errorEl.innerText = 'Username and password required.';
    }
    
    try {
        const res = await fetch(`${API_BASE}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        const data = await res.json();
        
        if (data.success) {
            authToken = data.token;
            currentUser = { username: data.username, accountId: data.accountId };
            localStorage.setItem('schollora_token', authToken);
            localStorage.setItem('schollora_user', JSON.stringify(currentUser));
            checkAuth();
        } else {
            errorEl.innerText = data.error || 'Login failed.';
        }
    } catch (e) {
        errorEl.innerText = 'Network error. Could not connect to server.';
    }
}

async function handleRegister() {
    const username = document.getElementById('auth-username').value.trim();
    const password = document.getElementById('auth-password').value.trim();
    const errorEl = document.getElementById('auth-error');
    
    if (!username || !password) {
        return errorEl.innerText = 'Username and password required.';
    }
    
    try {
        const res = await fetch(`${API_BASE}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        const data = await res.json();
        
        if (data.success) {
            errorEl.style.color = 'var(--success)';
            errorEl.innerText = 'Registration successful! You can now log in.';
        } else {
            errorEl.style.color = 'var(--danger)';
            errorEl.innerText = data.error || 'Registration failed.';
        }
    } catch (e) {
        errorEl.style.color = 'var(--danger)';
        errorEl.innerText = 'Network error. Could not connect to server.';
    }
}

function logout() {
    localStorage.removeItem('schollora_token');
    localStorage.removeItem('schollora_user');
    location.reload();
}

function getAuthHeaders() {
    return {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
    };
}

// --- App Logic ---

async function pollStatus() {
    if (!authToken) return;
    try {
        const res = await fetch(`${API_BASE}/admin/status`, { headers: getAuthHeaders() });
        if (res.status === 401) return logout(); // Token expired
        
        const data = await res.json();
        const isRunning = data.isBrowserRunning;
        
        document.getElementById('header-dot').className = `dot ${isRunning ? 'active' : 'error'}`;
        document.getElementById('header-status-text').innerText = isRunning ? 'Service Active' : 'Browser Offline';
        
        document.getElementById('val-browser').innerText = isRunning ? 'Running' : 'Stopped';
        document.getElementById('val-browser').style.color = isRunning ? 'var(--success)' : 'var(--danger)';
        
        document.getElementById('val-port').innerText = data.port || '---';
        document.getElementById('val-users').innerText = data.activeUsers || '0';
        document.getElementById('val-msgs').innerText = data.totalMessagesSent || '0';
        
        // Format uptime
        const uptime = data.uptime || 0;
        const hours = Math.floor(uptime / 3600);
        const mins = Math.floor((uptime % 3600) / 60);
        const secs = Math.floor(uptime % 60);
        
        let uptimeStr = '';
        if (hours > 0) uptimeStr += `${hours}h `;
        if (mins > 0) uptimeStr += `${mins}m `;
        uptimeStr += `${secs}s`;
        document.getElementById('val-uptime').innerText = uptimeStr;
        
    } catch (e) {
        document.getElementById('header-dot').className = 'dot error';
        document.getElementById('header-status-text').innerText = 'Backend Offline';
    }
}

async function loadKeys() {
    try {
        const res = await fetch(`${API_BASE}/admin/keys`, { headers: getAuthHeaders() });
        const data = await res.json();
        
        const tbody = document.getElementById('keys-tbody');
        tbody.innerHTML = '';
        
        if (!data.keys || data.keys.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color: var(--text-muted);">No API keys found. Generate one below.</td></tr>';
            return;
        }
        
        data.keys.forEach(k => {
            const tr = document.createElement('tr');
            
            // Format Date
            const d = new Date(k.createdAt);
            const dateStr = d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});

            tr.innerHTML = `
                <td><strong>${escapeHTML(k.name)}</strong></td>
                <td>
                    <div style="display:flex; align-items:center; gap:0.5rem;">
                        <code>${escapeHTML(k.key)}</code>
                        <button class="btn icon-btn" style="width: 28px; height: 28px;" onclick="copyText('${k.key}')" title="Copy Key"><i data-lucide="clipboard" style="width:14px; height:14px;"></i></button>
                    </div>
                </td>
                <td><span style="background: rgba(79, 70, 229, 0.1); padding: 0.2rem 0.6rem; border-radius: 12px; color: var(--primary); font-weight: 600;">${k.usageCount}</span></td>
                <td style="color: var(--text-muted);">${dateStr}</td>
                <td>
                    <button class="btn icon-btn" style="width: 28px; height: 28px; border-color: var(--danger); color: var(--danger);" onclick="deleteKey('${k.key}')" title="Revoke Key"><i data-lucide="trash-2" style="width:14px; height:14px;"></i></button>
                </td>
            `;
            tbody.appendChild(tr);
        });
        
        // Render Chart
        renderUsageChart(data.keys);
        
    } catch (e) {
        console.error('Failed to load keys', e);
    }
}

function renderUsageChart(keys) {
    const ctx = document.getElementById('usageChart').getContext('2d');
    
    // Generate last 7 days array [YYYY-MM-DD]
    const dates = [];
    const labels = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const iso = d.toISOString().split('T')[0];
        dates.push(iso);
        labels.push(d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
    }
    
    // Aggregate data
    const dailyTotals = dates.map(date => {
        let sum = 0;
        keys.forEach(k => {
            if (k.usageHistory && k.usageHistory[date]) {
                sum += k.usageHistory[date];
            }
        });
        return sum;
    });
    
    if (usageChartInstance) {
        usageChartInstance.destroy();
    }
    
    usageChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Total API Requests',
                data: dailyTotals,
                borderColor: '#4f46e5',
                backgroundColor: 'rgba(79, 70, 229, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { beginAtZero: true, ticks: { stepSize: 1 } }
            },
            plugins: {
                legend: { display: false }
            }
        }
    });
}

async function restartBrowser() {
    const btn = document.getElementById('btn-restart');
    btn.disabled = true;
    btn.innerText = 'Restarting...';
    
    try {
        const res = await fetch(`${API_BASE}/admin/browser/restart`, { method: 'POST', headers: getAuthHeaders() });
        const data = await res.json();
        if(data.success) {
            showToast('Browser restarted successfully!', 'success');
        } else {
            showToast('Failed to restart browser.', 'error');
        }
    } catch (e) {
        showToast('Error connecting to backend.', 'error');
    }
    
    setTimeout(() => {
        btn.disabled = false;
        btn.innerText = 'Restart Browser Process';
        pollStatus();
    }, 1000);
}

async function generateKey() {
    const nameInput = document.getElementById('new-key-name');
    const name = nameInput.value.trim();
    
    const btn = document.getElementById('btn-generate-key');
    btn.disabled = true;
    
    try {
        const res = await fetch(`${API_BASE}/admin/keys/generate`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ name: name || 'Unnamed Key' })
        });
        const data = await res.json();
        if(data.success && data.key) {
            nameInput.value = '';
            showToast('API Key Generated!', 'success');
            
            // Auto-fill test key for convenience
            document.getElementById('test-key').value = data.key;
            
            loadKeys();
        }
    } catch (e) {
        showToast('Error generating key.', 'error');
    }
    
    btn.disabled = false;
}

async function deleteKey(key) {
    if (!confirm('Are you sure you want to revoke and delete this API key? Applications using it will immediately fail to connect.')) {
        return;
    }
    
    try {
        const res = await fetch(`${API_BASE}/admin/keys/${key}`, { method: 'DELETE', headers: getAuthHeaders() });
        const data = await res.json();
        if(data.success) {
            showToast('Key revoked successfully.', 'success');
            loadKeys();
        } else {
            showToast('Failed to delete key.', 'error');
        }
    } catch (e) {
        showToast('Error deleting key.', 'error');
    }
}

// --- Provider Keys Logic ---
async function loadProviderKeys() {
    try {
        const res = await fetch(`${API_BASE}/admin/provider-keys`, { headers: getAuthHeaders() });
        const data = await res.json();
        
        const tbody = document.getElementById('provider-keys-tbody');
        if (!tbody) return;
        tbody.innerHTML = '';
        
        if (!data.keys || data.keys.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color: var(--text-muted);">No provider API keys configured. Scraper will be used.</td></tr>';
            return;
        }
        
        // Sort by priority before displaying
        data.keys.sort((a, b) => a.priority - b.priority);
        window.providerKeysData = data.keys; // Store for edit modal

        data.keys.forEach(k => {
            const tr = document.createElement('tr');
            
            // Mask key for security display
            const maskedKey = k.key.length > 8 ? k.key.substring(0, 4) + '...' + k.key.substring(k.key.length - 4) : '***';
            const modelBadge = k.model ? `<span style="font-size: 0.75rem; background: var(--border); padding: 2px 6px; border-radius: 4px; margin-top: 4px; display: inline-block;">${escapeHTML(k.model)}</span>` : '';
            const urlBadge = k.baseUrl ? `<br><span style="font-size: 0.7rem; color: var(--gray-400);">${escapeHTML(k.baseUrl)}</span>` : '';

            tr.innerHTML = `
                <td>
                    <strong style="text-transform: capitalize;">${escapeHTML(k.provider)}</strong>
                    ${modelBadge}
                    ${urlBadge}
                </td>
                <td><code>${escapeHTML(maskedKey)}</code></td>
                <td><span style="background: rgba(16, 185, 129, 0.1); padding: 0.2rem 0.6rem; border-radius: 12px; color: var(--success); font-weight: 600;">${k.priority}</span></td>
                <td>
                    <button class="btn icon-btn" style="width: 28px; height: 28px; border-color: var(--primary); color: var(--primary); margin-right: 4px;" onclick="openEditProviderModal('${k.id}')" title="Edit Provider Key"><i data-lucide="edit" style="width:14px; height:14px;"></i></button>
                    <button class="btn icon-btn" style="width: 28px; height: 28px; border-color: var(--danger); color: var(--danger);" onclick="deleteProviderKey('${k.id}')" title="Remove Provider Key"><i data-lucide="trash-2" style="width:14px; height:14px;"></i></button>
                </td>
            `;
            tbody.appendChild(tr);
        });
        if (window.lucide) window.lucide.createIcons();
    } catch (e) {
        console.error('Failed to load provider keys', e);
    }
}

async function addProviderKey() {
    const provider = document.getElementById('new-provider-type').value;
    const key = document.getElementById('new-provider-key').value.trim();
    const priority = document.getElementById('new-provider-priority').value;
    const baseUrl = document.getElementById('new-provider-baseurl').value.trim();
    const model = document.getElementById('new-provider-model').value.trim();
    
    if (!key) return showToast('Please enter an API Key', 'error');
    
    const btn = document.getElementById('btn-add-provider-key');
    btn.disabled = true;
    
    try {
        const res = await fetch(`${API_BASE}/admin/provider-keys`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ provider, key, priority, baseUrl, model })
        });
        const data = await res.json();
        if (data.success) {
            document.getElementById('new-provider-key').value = '';
            showToast('Provider API Key Added!', 'success');
            loadProviderKeys();
        } else {
            showToast(data.error || 'Failed to add key.', 'error');
        }
    } catch (e) {
        showToast('Error adding provider key.', 'error');
    }
    
    btn.disabled = false;
}

async function deleteProviderKey(id) {
    if (!confirm('Remove this provider API key?')) return;
    
    try {
        const res = await fetch(`${API_BASE}/admin/provider-keys/${id}`, { method: 'DELETE', headers: getAuthHeaders() });
        const data = await res.json();
        if (data.success) {
            showToast('Provider key removed.', 'success');
            loadProviderKeys();
        } else {
            showToast('Failed to remove key.', 'error');
        }
    } catch (e) {
        showToast('Error removing key.', 'error');
    }
}

function openEditProviderModal(id) {
    if (!window.providerKeysData) return;
    const keyData = window.providerKeysData.find(k => k.id === id);
    if (!keyData) return;
    
    document.getElementById('edit-provider-id').value = keyData.id;
    document.getElementById('edit-provider-type').value = keyData.provider;
    document.getElementById('edit-provider-key').value = keyData.key;
    document.getElementById('edit-provider-priority').value = keyData.priority;
    document.getElementById('edit-provider-baseurl').value = keyData.baseUrl || '';
    document.getElementById('edit-provider-model').value = keyData.model || '';
    
    document.getElementById('edit-provider-modal').style.display = 'flex';
}

function closeEditProviderModal() {
    document.getElementById('edit-provider-modal').style.display = 'none';
}

async function saveProviderEdit() {
    const id = document.getElementById('edit-provider-id').value;
    const provider = document.getElementById('edit-provider-type').value;
    const key = document.getElementById('edit-provider-key').value.trim();
    const priority = document.getElementById('edit-provider-priority').value;
    const baseUrl = document.getElementById('edit-provider-baseurl').value.trim();
    const model = document.getElementById('edit-provider-model').value.trim();
    
    if (!key) return showToast('API Key is required', 'error');
    
    const btn = document.getElementById('btn-save-provider');
    btn.disabled = true;
    
    try {
        const res = await fetch(`${API_BASE}/admin/provider-keys/${id}`, {
            method: 'PUT',
            headers: getAuthHeaders(),
            body: JSON.stringify({ provider, key, priority, baseUrl, model })
        });
        const data = await res.json();
        if (data.success) {
            showToast('Provider Configuration Updated!', 'success');
            closeEditProviderModal();
            loadProviderKeys();
        } else {
            showToast(data.error || 'Failed to update configuration.', 'error');
        }
    } catch (e) {
        showToast('Error updating provider key.', 'error');
    }
    
    btn.disabled = false;
}


function copyText(text) {
    if (navigator.clipboard) {
        navigator.clipboard.writeText(text)
            .then(() => showToast('Copied to clipboard!', 'success'))
            .catch(() => fallbackCopyText(text));
    } else {
        fallbackCopyText(text);
    }
}

function fallbackCopyText(text) {
    const input = document.createElement('input');
    input.value = text;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
    showToast('Copied to clipboard!', 'success');
}

async function sendTestMessage() {
    const key = document.getElementById('test-key').value.trim();
    const msg = document.getElementById('test-msg').value.trim();
    const btn = document.getElementById('btn-send-test');
    const responseBox = document.getElementById('test-response');
    
    if(!key) return showToast('Please enter an API Key', 'error');
    if(!msg) return showToast('Please enter a message', 'error');
    
    btn.disabled = true;
    btn.innerText = 'Sending...';
    responseBox.style.display = 'none';
    
    try {
        const res = await fetch(`${API_BASE}/api/generate`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Schollora-Api-Key': key
            },
            // Auto inject the current user's account ID as userId
            body: JSON.stringify({ message: msg, userId: currentUser.accountId })
        });
        
        const data = await res.json();
        responseBox.style.display = 'block';
        
        if(res.ok) {
            responseBox.innerHTML = `<strong>Reply:</strong><br>${data.reply.replace(/\n/g, '<br>')}`;
            responseBox.style.borderColor = 'var(--success)';
            showToast('Message sent successfully!', 'success');
            
            // Reload keys to show updated usage count
            loadKeys();
        } else {
            responseBox.innerHTML = `<strong>Error:</strong> ${data.error || 'Unknown error'}`;
            responseBox.style.borderColor = 'var(--danger)';
        }
    } catch (e) {
        responseBox.style.display = 'block';
        responseBox.innerHTML = `<strong>Error:</strong> Could not connect to backend.`;
        responseBox.style.borderColor = 'var(--danger)';
    }
    
    btn.disabled = false;
    btn.innerText = 'Send Request';
}

function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    toast.innerText = message;
    
    toast.className = 'toast show';
    if (type === 'success') {
        toast.style.borderLeftColor = 'var(--success)';
    } else if (type === 'error') {
        toast.style.borderLeftColor = 'var(--danger)';
    } else {
        toast.style.borderLeftColor = 'var(--primary)';
    }
    
    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

function escapeHTML(str) {
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
