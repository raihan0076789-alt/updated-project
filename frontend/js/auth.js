'use strict';

const API_BASE = 'http://localhost:5000/api';

// ── Route Guard ───────────────────────────────────────────────
(function routeGuard() {
  const page       = window.location.pathname.split('/').pop() || 'index.html';
  const token      = localStorage.getItem('token');
  const isProtected= ['dashboard.html','architect.html'].includes(page);
  const isAuthPage = ['index.html',''].includes(page);

  if (isProtected && !token) {
    window.location.replace('index.html');
    return;
  }
  if (isAuthPage && token) {
    window.location.replace('dashboard.html');
  }
})();

// ── Tab Switcher ──────────────────────────────────────────────
function switchTab(tab) {
  document.querySelectorAll('.auth-tab').forEach((t, i) =>
    t.classList.toggle('active', (i === 0 && tab === 'login') || (i === 1 && tab === 'register'))
  );
  document.getElementById('loginForm').classList.toggle('active', tab === 'login');
  document.getElementById('registerForm').classList.toggle('active', tab === 'register');
  document.getElementById('authError')?.classList.add('hidden');
}

// ── Toggle Password ───────────────────────────────────────────
function togglePassword(id) {
  const input = document.getElementById(id);
  if (!input) return;
  const btn  = input.parentElement.querySelector('.toggle-password i');
  input.type = input.type === 'password' ? 'text' : 'password';
  if (btn) btn.className = input.type === 'password' ? 'fas fa-eye' : 'fas fa-eye-slash';
}

// ── Login ─────────────────────────────────────────────────────
async function handleLogin(e) {
  e.preventDefault();
  const email    = document.getElementById('loginEmail')?.value.trim();
  const password = document.getElementById('loginPassword')?.value;
  const btn      = document.getElementById('loginBtn');

  if (!email || !password) return showAuthError('Please fill in all fields.');

  setAuthLoading(btn, true, 'Signing in...');
  clearAuthError();

  // Demo bypass
  if (email === 'demo@smartarch.com' && password === 'demo123') {
    localStorage.setItem('token', 'demo-token');
    localStorage.setItem('user', JSON.stringify({
      id: 'demo', name: 'Demo User', email, role: 'user'
    }));
    showToast('Welcome to the demo! 👋', 'success');
    setTimeout(() => window.location.replace('dashboard.html'), 800);
    return;
  }

  try {
    const res  = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Login failed');

    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    showToast('Welcome back!', 'success');
    setTimeout(() => window.location.replace('dashboard.html'), 600);
  } catch (err) {
    showAuthError(err.message === 'Failed to fetch'
      ? 'Cannot connect to server. Is the backend running on port 5000?'
      : err.message
    );
  } finally {
    setAuthLoading(btn, false);
  }
}

// ── Register ──────────────────────────────────────────────────
async function handleRegister(e) {
  e.preventDefault();
  const name     = document.getElementById('regName')?.value.trim();
  const email    = document.getElementById('regEmail')?.value.trim();
  const password = document.getElementById('regPassword')?.value;
  const btn      = document.getElementById('registerBtn');

  if (!name || !email || !password) return showAuthError('Please fill in all fields.');
  if (password.length < 6) return showAuthError('Password must be at least 6 characters.');

  setAuthLoading(btn, true, 'Creating account...');
  clearAuthError();

  try {
    const res  = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Registration failed');

    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    showToast('Account created! Redirecting...', 'success');
    setTimeout(() => window.location.replace('dashboard.html'), 600);
  } catch (err) {
    showAuthError(err.message === 'Failed to fetch'
      ? 'Cannot connect to server. Is the backend running on port 5000?'
      : err.message
    );
  } finally {
    setAuthLoading(btn, false);
  }
}

// ── Logout ────────────────────────────────────────────────────
function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.replace('index.html');
}

// ── Helpers ───────────────────────────────────────────────────
function getUser() {
  try { return JSON.parse(localStorage.getItem('user')); }
  catch { return null; }
}

function getToken() { return localStorage.getItem('token'); }

function setAuthLoading(btn, loading, label = '') {
  if (!btn) return;
  if (loading) {
    btn.disabled = true;
    btn.dataset.original = btn.innerHTML;
    btn.innerHTML = `<span class="spinner"></span> ${label}`;
  } else {
    btn.disabled = false;
    btn.innerHTML = btn.dataset.original || btn.innerHTML;
  }
}

function showAuthError(msg) {
  const el = document.getElementById('authError');
  if (el) { el.textContent = msg; el.classList.remove('hidden'); }
}

function clearAuthError() {
  document.getElementById('authError')?.classList.add('hidden');
}

function showToast(msg, type = 'info', duration = 3500) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.style.cssText = `
      position:fixed;bottom:1.5rem;right:1.5rem;z-index:9999;
      display:flex;flex-direction:column;gap:0.5rem;
    `;
    document.body.appendChild(container);
  }

  const icons  = { success:'check-circle', error:'times-circle', info:'info-circle', warning:'exclamation-circle' };
  const colors = { success:'#38ef7d', error:'#e05555', info:'#5b7cfa', warning:'#f6ad55' };

  const toast  = document.createElement('div');
  toast.style.cssText = `
    background:#161b27;border:1px solid #252d42;
    border-left:3px solid ${colors[type]||colors.info};
    color:#e2e8f0;padding:0.75rem 1.1rem;border-radius:8px;
    font-size:0.85rem;font-weight:500;
    display:flex;align-items:center;gap:0.6rem;
    animation:slideInRight 0.25s ease;max-width:300px;
    box-shadow:0 4px 20px rgba(0,0,0,0.4);
  `;
  toast.innerHTML = `<i class="fas fa-${icons[type]||'info-circle'}" style="color:${colors[type]||colors.info}"></i><span>${msg}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(110%)';
    toast.style.transition = '0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ── Expose globally ───────────────────────────────────────────
window.switchTab      = switchTab;
window.togglePassword = togglePassword;
window.handleLogin    = handleLogin;
window.handleRegister = handleRegister;
window.logout         = logout;
window.getUser        = getUser;
window.getToken       = getToken;
window.showToast      = showToast;