'use strict';

// ── State ────────────────────────────────────────────────────
let allProjects  = [];
let filterStyle  = 'all';
let searchQuery  = '';
let currentView  = 'grid';
let floorsCount  = 1;
let sortOrder    = '-updatedAt';
const isDemoMode = () => localStorage.getItem('token') === 'demo-token';

// ── Init ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initUser();
  loadProjects();
  initEventListeners();
});

function initUser() {
  const user = getUser();
  if (!user) return;
  const nameEl = document.getElementById('userName');
  const avatarEl = document.getElementById('userAvatar');
  if (nameEl) nameEl.textContent = user.name?.split(' ')[0] || 'User';
  if (avatarEl) avatarEl.textContent = (user.name || 'U')[0].toUpperCase();
}

function initEventListeners() {
  // Close dropdowns on outside click
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.user-menu')) {
      document.getElementById('userDropdown')?.classList.remove('open');
    }
    document.querySelectorAll('.card-dropdown').forEach(d => {
      if (!e.target.closest('.project-card-menu-btn')) d.classList.remove('open');
    });
  });

  // Search
  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.addEventListener('input', debounce((e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      renderProjects();
    }, 250));
  }

  // Sort
  const sortSelect = document.getElementById('sortSelect');
  if (sortSelect) {
    sortSelect.addEventListener('change', (e) => {
      sortOrder = e.target.value;
      renderProjects();
    });
  }
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ── Load Projects ─────────────────────────────────────────────
async function loadProjects() {
  showLoadingState();
  try {
    if (isDemoMode()) {
      allProjects = getDemoProjects();
    } else {
      const data = await ProjectAPI.getAll();
      allProjects = data.projects || [];
    }
    updateStatCards();
    renderProjects();
  } catch (err) {
    document.getElementById('projectsContainer').innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon"><i class="fas fa-exclamation-triangle"></i></div>
        <h3>Could not load projects</h3>
        <p>${err.message}</p>
        <button class="btn-primary" onclick="loadProjects()"><i class="fas fa-sync"></i> Retry</button>
      </div>`;
  }
}

function showLoadingState() {
  document.getElementById('projectsContainer').innerHTML = `
    <div class="loading-state">
      <div class="spinner" style="width:36px;height:36px;border-width:3px;border-color:var(--border);border-top-color:var(--primary);margin:0 auto 1rem;border-radius:50%;animation:spin 0.7s linear infinite;"></div>
      <p>Loading your projects...</p>
    </div>`;
}

// ── Stats ─────────────────────────────────────────────────────
function updateStatCards() {
  const totalRooms  = allProjects.reduce((s, p) => s + (p.metadata?.roomsCount || 0), 0);
  const totalFloors = allProjects.reduce((s, p) => s + (p.metadata?.floorsCount || 1), 0);
  const totalArea   = allProjects.reduce((s, p) => s + (p.metadata?.totalArea || 0), 0);

  setEl('statTotalProjects', allProjects.length);
  setEl('statTotalRooms', totalRooms);
  setEl('statTotalFloors', totalFloors);
  setEl('statTotalArea', totalArea.toFixed(0) + ' m²');
}

function setEl(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

// ── Render Projects ───────────────────────────────────────────
function renderProjects() {
  const container = document.getElementById('projectsContainer');
  const countEl   = document.getElementById('projectCount');

  // Filter
  let filtered = allProjects.filter(p => {
    const matchStyle  = filterStyle === 'all' || p.style === filterStyle;
    const matchSearch = !searchQuery ||
      p.name.toLowerCase().includes(searchQuery) ||
      (p.description || '').toLowerCase().includes(searchQuery);
    return matchStyle && matchSearch;
  });

  // Sort
  filtered.sort((a, b) => {
    if (sortOrder === '-updatedAt') return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
    if (sortOrder === 'name')       return a.name.localeCompare(b.name);
    if (sortOrder === '-createdAt') return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    return 0;
  });

  if (countEl) countEl.textContent = `${filtered.length} of ${allProjects.length} project${allProjects.length !== 1 ? 's' : ''}`;

  if (!filtered.length) {
    container.className = 'projects-container';
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon"><i class="fas fa-drafting-compass"></i></div>
        <h3>${allProjects.length ? 'No matching projects' : 'No projects yet'}</h3>
        <p>${allProjects.length ? 'Try a different filter or search term.' : 'Start designing your dream home!'}</p>
        ${!allProjects.length ? `<button class="btn-primary" onclick="showNewProjectModal()"><i class="fas fa-plus"></i> Create Project</button>` : ''}
      </div>`;
    return;
  }

  container.className = `projects-container ${currentView}-view`;
  container.innerHTML = filtered.map(p =>
    currentView === 'grid' ? renderGridCard(p) : renderListItem(p)
  ).join('');

  // Generate mini previews for grid view
  if (currentView === 'grid') {
    filtered.forEach(p => {
      setTimeout(() => renderMiniPreview(p), 0);
    });
  }
}

// ── Mini Thumbnail Preview ────────────────────────────────────
function renderMiniPreview(project) {
  const canvas = document.getElementById(`thumb-${project._id || project.id}`);
  if (!canvas || !canvas.getContext) return;

  const ctx = canvas.getContext('2d');
  const W = canvas.width = canvas.offsetWidth;
  const H = canvas.height = canvas.offsetHeight;

  const floors = project.floors || [];
  const rooms  = floors.flatMap(f => f.rooms || []);

  if (!rooms.length) {
    ctx.fillStyle = '#1c2236';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#3d4a66';
    ctx.font = '24px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🏠', W/2, H/2);
    return;
  }

  // BG
  const bgColors = { modern: '#0f1420', minimalist: '#f0f2f5', traditional: '#1a120a', luxury: '#06060a' };
  ctx.fillStyle = bgColors[project.style] || '#0f1420';
  ctx.fillRect(0, 0, W, H);

  // Compute bounds
  const minX = Math.min(...rooms.map(r => r.x || 0));
  const minY = Math.min(...rooms.map(r => r.y || r.z || 0));
  const maxX = Math.max(...rooms.map(r => (r.x || 0) + (r.width || 0)));
  const maxY = Math.max(...rooms.map(r => (r.y || r.z || 0) + (r.height || r.depth || 0)));

  const pad  = 10;
  const scX  = (W - pad*2) / Math.max(1, maxX - minX);
  const scY  = (H - pad*2) / Math.max(1, maxY - minY);
  const scale = Math.min(scX, scY, 4);

  const offX = (W - (maxX - minX) * scale) / 2 - minX * scale;
  const offY = (H - (maxY - minY) * scale) / 2 - minY * scale;

  const ROOM_COLORS_MINI = {
    livingRoom: { fill: 'rgba(91,124,250,0.3)',  stroke: '#5b7cfa' },
    bedroom:    { fill: 'rgba(56,239,125,0.25)', stroke: '#38ef7d' },
    bathroom:   { fill: 'rgba(86,204,242,0.3)',  stroke: '#56ccf2' },
    kitchen:    { fill: 'rgba(255,193,7,0.3)',   stroke: '#ffc107' },
    dining:     { fill: 'rgba(156,136,255,0.3)', stroke: '#9c88ff' },
    office:     { fill: 'rgba(116,185,255,0.3)', stroke: '#74b9ff' },
    garage:     { fill: 'rgba(130,140,155,0.3)', stroke: '#828c9b' },
  };

  const wt = Math.max(1.5, 8 * scale / 40);

  rooms.forEach(room => {
    const rx = (room.x || 0) * scale + offX;
    const ry = (room.y || room.z || 0) * scale + offY;
    const rw = (room.width || 0) * scale;
    const rh = (room.height || room.depth || 0) * scale;

    if (rw < 2 || rh < 2) return;

    const cfg = ROOM_COLORS_MINI[room.type] || { fill: 'rgba(100,100,100,0.2)', stroke: '#555' };
    ctx.fillStyle = cfg.fill;
    ctx.fillRect(rx, ry, rw, rh);

    ctx.strokeStyle = '#2d3748';
    ctx.lineWidth = wt;
    ctx.strokeRect(rx + wt/2, ry + wt/2, rw - wt, rh - wt);

    if (rw > 25 && rh > 20) {
      ctx.fillStyle = cfg.stroke;
      ctx.font = `bold ${Math.min(8, rw * 0.15)}px Inter,sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((room.name || room.type || '').substring(0, 10), rx + rw/2, ry + rh/2);
    }
  });
}

// ── Card Renderers ────────────────────────────────────────────
function renderGridCard(p) {
  const id    = p._id || p.id;
  const date  = formatDate(p.updatedAt || p.createdAt);
  const rooms = p.metadata?.roomsCount || p.floors?.reduce((s,f) => s+(f.rooms?.length||0), 0) || 0;
  const floors= p.metadata?.floorsCount || p.floors?.length || 1;
  const area  = p.metadata?.totalArea ? p.metadata.totalArea.toFixed(1) : '—';
  const style = p.style || 'modern';

  return `
  <div class="project-card" onclick="openProject('${id}')">
    <div class="project-thumb">
      <canvas id="thumb-${id}" class="project-thumb-canvas"></canvas>
      <span class="style-badge-thumb badge-${style}">${style}</span>
      <div class="project-thumb-overlay">
        <button class="open-btn" onclick="event.stopPropagation();openProject('${id}')">
          <i class="fas fa-edit"></i> Open Studio
        </button>
      </div>
    </div>
    <div class="project-card-body">
      <div class="project-card-header">
        <span class="project-card-name" title="${escHtml(p.name)}">${escHtml(p.name)}</span>
        <button class="project-card-menu-btn" onclick="event.stopPropagation();toggleCardMenu('${id}')">
          <i class="fas fa-ellipsis-v"></i>
        </button>
      </div>
      <div class="project-card-meta">
        <span><i class="fas fa-door-open"></i> ${rooms} room${rooms !== 1 ? 's' : ''}</span>
        <span><i class="fas fa-layer-group"></i> ${floors} floor${floors !== 1 ? 's' : ''}</span>
        <span><i class="fas fa-ruler-combined"></i> ${area} m²</span>
        <span><i class="fas fa-clock"></i> ${date}</span>
      </div>
      <div class="project-card-actions">
        <button class="card-action-btn" onclick="event.stopPropagation();openProject('${id}')">
          <i class="fas fa-edit"></i> Edit
        </button>
        <button class="card-action-btn" onclick="event.stopPropagation();duplicateProject('${id}')">
          <i class="fas fa-copy"></i> Copy
        </button>
        <button class="card-action-btn danger" onclick="event.stopPropagation();confirmDelete('${id}','${escHtml(p.name)}')">
          <i class="fas fa-trash"></i>
        </button>
      </div>
    </div>
  </div>`;
}

function renderListItem(p) {
  const id    = p._id || p.id;
  const date  = formatDate(p.updatedAt || p.createdAt);
  const rooms = p.metadata?.roomsCount || 0;
  const style = p.style || 'modern';

  return `
  <div class="project-list-item" onclick="openProject('${id}')">
    <div class="list-item-icon"><i class="fas fa-home"></i></div>
    <div class="list-item-info">
      <div class="list-item-name">${escHtml(p.name)}</div>
      <div class="list-item-meta">${style} · ${rooms} rooms · ${date}</div>
    </div>
    <div class="list-item-actions" onclick="event.stopPropagation()">
      <button class="list-action-btn" onclick="openProject('${id}')" title="Edit"><i class="fas fa-edit"></i></button>
      <button class="list-action-btn" onclick="duplicateProject('${id}')" title="Duplicate"><i class="fas fa-copy"></i></button>
      <button class="list-action-btn danger" onclick="confirmDelete('${id}','${escHtml(p.name)}')" title="Delete"><i class="fas fa-trash"></i></button>
    </div>
  </div>`;
}

// ── Actions ───────────────────────────────────────────────────
function openProject(id) {
  window.location.href = `architect.html?id=${id}`;
}

function showNewProjectModal() {
  floorsCount = 1;
  setEl('floorsCountDisplay', '1');
  document.getElementById('newProjectModal').classList.remove('hidden');
  setTimeout(() => document.getElementById('newProjectName')?.focus(), 50);
}

function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
}

function changeFloors(delta) {
  floorsCount = Math.max(1, Math.min(5, floorsCount + delta));
  setEl('floorsCountDisplay', floorsCount);
}

async function createProject() {
  const name = document.getElementById('newProjectName')?.value.trim();
  if (!name) return showToast('Please enter a project name', 'error');

  const style  = document.querySelector('input[name="newStyle"]:checked')?.value || 'modern';
  const desc   = document.getElementById('newProjectDesc')?.value.trim() || '';

  const floors = Array.from({ length: floorsCount }, (_, i) => ({
    id: i,
    name: ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'][i] || `Floor ${i+1}`,
    height: 280,
    rooms: [],
    stairs: []
  }));

  const projectData = { name, description: desc, style, floors };

  const createBtn = document.getElementById('createProjectBtn');
  if (createBtn) createBtn.disabled = true;

  try {
    let project;
    if (isDemoMode()) {
      project = {
        ...projectData,
        _id: 'demo-' + Date.now(),
        id:  'demo-' + Date.now(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        metadata: { totalArea: 0, floorsCount, roomsCount: 0 }
      };
      const demos = getDemoProjects();
      demos.unshift(project);
      saveDemoProjects(demos);
      allProjects = demos;
    } else {
      const data = await ProjectAPI.create(projectData);
      project = data.project;
      allProjects.unshift(project);
    }

    closeModal('newProjectModal');
    updateStatCards();
    renderProjects();
    showToast('Project created!', 'success');

    setTimeout(() => openProject(project._id || project.id), 600);
  } catch (err) {
    showToast('Failed to create project: ' + err.message, 'error');
  } finally {
    if (createBtn) createBtn.disabled = false;
  }
}

function confirmDelete(id, name) {
  const modal = document.getElementById('deleteModal');
  if (!modal) return;
  document.getElementById('deleteProjectName').textContent = name;
  modal.dataset.deleteId = id;
  modal.classList.remove('hidden');
}

async function confirmDeleteAction() {
  const modal = document.getElementById('deleteModal');
  const id    = modal?.dataset.deleteId;
  if (!id) return;

  try {
    if (isDemoMode()) {
      const demos = getDemoProjects().filter(p => (p._id || p.id) !== id);
      saveDemoProjects(demos);
      allProjects = demos;
    } else {
      await ProjectAPI.delete(id);
      allProjects = allProjects.filter(p => (p._id || p.id) !== id);
    }
    closeModal('deleteModal');
    updateStatCards();
    renderProjects();
    showToast('Project deleted', 'success');
  } catch (err) {
    showToast('Delete failed: ' + err.message, 'error');
  }
}

async function duplicateProject(id) {
  try {
    let project;
    if (isDemoMode()) {
      const demos = getDemoProjects();
      const orig  = demos.find(p => (p._id || p.id) === id);
      if (!orig) return;
      project = {
        ...JSON.parse(JSON.stringify(orig)),
        _id: 'demo-' + Date.now(),
        id:  'demo-' + Date.now(),
        name: orig.name + ' (Copy)',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      demos.unshift(project);
      saveDemoProjects(demos);
      allProjects = demos;
    } else {
      const data = await ProjectAPI.duplicate(id);
      project = data.project;
      allProjects.unshift(project);
    }
    updateStatCards();
    renderProjects();
    showToast('Project duplicated!', 'success');
  } catch (err) {
    showToast('Duplicate failed: ' + err.message, 'error');
  }
}

// ── Filters / Sort ────────────────────────────────────────────
function setFilter(style) {
  filterStyle = style;
  document.querySelectorAll('.filter-chip').forEach(c =>
    c.classList.toggle('active', c.dataset.filter === style)
  );
  renderProjects();
}

function setView(view) {
  currentView = view;
  document.getElementById('gridViewBtn')?.classList.toggle('active', view === 'grid');
  document.getElementById('listViewBtn')?.classList.toggle('active', view === 'list');
  renderProjects();
}

function toggleUserMenu() {
  document.getElementById('userDropdown')?.classList.toggle('open');
}

// ── Demo helpers ──────────────────────────────────────────────
function getDemoProjects() {
  try { return JSON.parse(localStorage.getItem('demoProjects') || '[]'); }
  catch { return []; }
}

function saveDemoProjects(list) {
  localStorage.setItem('demoProjects', JSON.stringify(list));
}

// ── Utilities ─────────────────────────────────────────────────
function formatDate(str) {
  if (!str) return '—';
  const d    = new Date(str);
  const now  = new Date();
  const diff = (now - d) / 1000;
  if (diff < 60) return 'Just now';
  if (diff < 3600) return Math.floor(diff/60) + 'm ago';
  if (diff < 86400) return Math.floor(diff/3600) + 'h ago';
  if (diff < 604800) return Math.floor(diff/86400) + 'd ago';
  return d.toLocaleDateString();
}

function escHtml(str = '') {
  return String(str)
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;');
}

// ── Toast ─────────────────────────────────────────────────────
function showToast(msg, type = 'info', duration = 3500) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    document.body.appendChild(container);
  }

  const icons = { success: 'check-circle', error: 'times-circle', info: 'info-circle', warning: 'exclamation-circle' };
  const toast = document.createElement('div');
  toast.className = `toast-item ${type}`;
  toast.innerHTML = `<i class="fas fa-${icons[type] || 'info-circle'}"></i><span>${escHtml(msg)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(110%)';
    toast.style.transition = '0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}