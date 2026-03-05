/**
 * architect.js — Main Architect Studio Controller
 *
 * Tabs:  Floor Plan | Exterior 3D | Interior 3D | Split View
 * View IDs expected in HTML:
 *   viewFloorPlan, viewExterior3D, viewInterior3D, viewSplitView
 * Container IDs expected:
 *   floorCanvas             — 2D canvas element
 *   threeExteriorContainer  — div for exterior Three.js canvas
 *   threeInteriorContainer  — div for interior Three.js canvas
 *   threeSplitLeftContainer — div for split-left (exterior) canvas
 *   threeSplitRightContainer— div for split-right (interior) canvas  [optional]
 */

'use strict';

let currentProjectId  = null;
let currentProject    = null;
let currentFloorIndex = 0;
let currentView       = 'floorplan'; // 'floorplan' | 'exterior3d' | 'interior3d' | 'split'

/* ══════════════════════════════════════════════════════════
   BOOT
══════════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', async () => {

  /* ── 2D canvas ─────────────────────────────────────────── */
  if (typeof FloorPlan2D !== 'undefined') {
    window.fp2d = new FloorPlan2D('floorCanvas');
    fp2d.saveHistory();
  } else {
    console.error('[Architect] FloorPlan2D class not found');
  }

  /* ── 3D renderers (lazy — init on first activation) ─────── */
  if (typeof FloorPlan3D !== 'undefined') {
    window.fp3dExterior = new FloorPlan3D('threeExteriorContainer', 'exterior');
    window.fp3dInterior = new FloorPlan3D('threeInteriorContainer', 'interior');
    /* split-view shares same instances but rendered into split containers */
    window.fp3dSplitExt = new FloorPlan3D('threeSplitLeftContainer',  'exterior');
    window.fp3dSplitInt = new FloorPlan3D('threeSplitRightContainer', 'interior');
  } else {
    console.error('[Architect] FloorPlan3D class not found');
  }

  /* ── Load project from URL ──────────────────────────────── */
  const params = new URLSearchParams(window.location.search);
  currentProjectId = params.get('id');

  if (currentProjectId) {
    await loadProject(currentProjectId);
  } else {
    const titleEl = document.getElementById('projectTitle');
    if (titleEl) titleEl.textContent = 'New Project';
    if (window.fp2d) {
      fp2d.loadTemplate('twobed');
      fp2d.centerView();
    }
  }

  /* ── Keyboard shortcuts ─────────────────────────────────── */
  document.addEventListener('keydown', handleKeyboardShortcuts);

  /* ── Auto-save every 2 minutes ──────────────────────────── */
  setInterval(() => saveProject(true), 120_000);

  /* ── Initial UI sync ────────────────────────────────────── */
  if (window.fp2d) fp2d.updateStats?.();
  updateFloorSelector();
});

/* ══════════════════════════════════════════════════════════
   VIEW SWITCHING — the primary fix
══════════════════════════════════════════════════════════ */

/**
 * switchView(view)
 *  view: 'floorplan' | 'exterior3d' | 'interior3d' | 'split'
 *
 * HTML tab buttons should call e.g.:
 *   onclick="switchView('exterior3d')"
 *
 * Corresponding view container IDs:
 *   viewFloorPlan | viewExterior3D | viewInterior3D | viewSplitView
 */
function switchView(view) {
  currentView = view;

  /* ── Activate tab ─────────────────────────────────────── */
  document.querySelectorAll('.view-tab').forEach(t => t.classList.remove('active'));
  // Try both data-view="exterior3d" and data-view="exterior 3d" etc.
  const tabEl = document.querySelector(`[data-view="${view}"]`);
  if (tabEl) tabEl.classList.add('active');

  /* ── Show correct container ────────────────────────────── */
  document.querySelectorAll('.view-container').forEach(c => c.classList.remove('active'));

  const containerMap = {
    'floorplan':  'viewFloorPlan',
    'exterior3d': 'viewExterior3D',
    'interior3d': 'viewInterior3D',
    'split':      'viewSplitView',
    // legacy / alternative spellings
    '2d':        'viewFloorPlan',
    'exterior':  'viewExterior3D',
    'interior':  'viewInterior3D',
    'splitview': 'viewSplitView'
  };

  const containerId = containerMap[view.toLowerCase()] || `view${view}`;
  const viewEl = document.getElementById(containerId);
  if (viewEl) {
    viewEl.classList.add('active');
  } else {
    /* Fallback: try common naming conventions */
    const fallbacks = [
      `view-${view}`, `view_${view}`,
      `${view}View`, `${view}-view`,
      `panel-${view}`
    ];
    for (const fb of fallbacks) {
      const el = document.getElementById(fb);
      if (el) { el.classList.add('active'); break; }
    }
  }

  /* ── Activate 3D renderers as needed ───────────────────── */
  switch (view.toLowerCase()) {

    case 'floorplan':
    case '2d':
      if (window.fp2d) fp2d.render();
      break;

    case 'exterior3d':
    case 'exterior': {
      const inst = window.fp3dExterior;
      if (!inst) break;
      // Wait for container to be visible (display:block) before init
      requestAnimationFrame(() => {
        if (!inst.initialized) inst.init();
        _buildInstance(inst);
        inst.onResize();
      });
      showToast('Exterior 3D — drag to orbit · right-drag to pan · scroll to zoom', 'info', 3000);
      break;
    }

    case 'interior3d':
    case 'interior': {
      const inst = window.fp3dInterior;
      if (!inst) break;
      requestAnimationFrame(() => {
        if (!inst.initialized) inst.init();
        _buildInstance(inst);
        inst.onResize();
      });
      showToast('Interior 3D — WASD to walk · drag to look around', 'info', 3000);
      break;
    }

    case 'split':
    case 'splitview': {
      /* Init both split renderers */
      requestAnimationFrame(() => {
        [window.fp3dSplitExt, window.fp3dSplitInt].forEach(inst => {
          if (!inst) return;
          if (!inst.initialized) inst.init();
          _buildInstance(inst);
          inst.onResize();
        });
        /* Keep 2D in sync if split shows 2D+3D layout */
        if (window.fp2d) fp2d.render();
      });
      showToast('Split view active', 'info', 2000);
      break;
    }
  }
}

/**
 * Build a 3D instance from current fp2d data.
 */
function _buildInstance(inst) {
  if (!inst || !window.fp2d) return;
  const data        = fp2d.getData();
  const floorHeight = currentProject?.floors?.[currentFloorIndex]?.height || 280;
  inst.build(data.rooms || [], data.stairs || [], floorHeight, currentFloorIndex);
}

/* ══════════════════════════════════════════════════════════
   PROJECT LOAD / SAVE / EXPORT
══════════════════════════════════════════════════════════ */

async function loadProject(id) {
  try {
    let project;
    if (localStorage.getItem('token') === 'demo-token') {
      const demos = JSON.parse(localStorage.getItem('demoProjects') || '[]');
      project = demos.find(p => (p._id || p.id) === id);
    } else {
      if (typeof ProjectAPI === 'undefined') throw new Error('ProjectAPI not available');
      const data = await ProjectAPI.get(id);
      project = data.project;
    }

    if (!project) {
      showToast('Project not found, starting fresh', 'warning');
      return;
    }

    currentProject = project;
    const titleEl = document.getElementById('projectTitle');
    if (titleEl) titleEl.textContent = project.name || 'Untitled';

    if (project.floors && project.floors.length > 0) {
      const floor = project.floors[currentFloorIndex] || project.floors[0];
      if (window.fp2d) fp2d.loadData({ rooms: floor.rooms || [], stairs: floor.stairs || [] });
      updateFloorSelector(project.floors);
    }

    const sfEl = document.getElementById('statFloors');
    if (sfEl) sfEl.textContent = project.floors?.length || 1;

    showToast('Project loaded', 'success', 1500);
  } catch (err) {
    console.error('[loadProject]', err);
    showToast('Failed to load project: ' + err.message, 'error');
  }
}

async function saveProject(silent = false) {
  if (!window.fp2d) return;

  const titleEl   = document.getElementById('projectTitle');
  const title     = titleEl ? titleEl.textContent.trim() : 'Untitled';
  const floorData = fp2d.getData();

  const floors = currentProject?.floors
    ? currentProject.floors.map((f, i) =>
        i === currentFloorIndex
          ? { ...f, rooms: floorData.rooms, stairs: floorData.stairs || [] }
          : f
      )
    : [{
        id: 0, name: 'Ground Floor', height: 280,
        rooms: floorData.rooms, stairs: floorData.stairs || []
      }];

  const projectData = {
    name: title,
    floors,
    metadata: {
      totalArea:    _calcArea(),
      roomsCount:   fp2d.rooms.length,
      floorsCount:  floors.length,
      lastModified: new Date().toISOString()
    }
  };

  try {
    if (localStorage.getItem('token') === 'demo-token') {
      const demos = JSON.parse(localStorage.getItem('demoProjects') || '[]');
      const idx   = demos.findIndex(p => (p._id || p.id) === currentProjectId);
      if (idx >= 0) {
        demos[idx] = { ...demos[idx], ...projectData, updatedAt: new Date().toISOString() };
        localStorage.setItem('demoProjects', JSON.stringify(demos));
        currentProject = demos[idx];
      } else {
        const nid = 'demo-' + Date.now();
        const np  = { ...projectData, _id: nid, id: nid, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        demos.unshift(np);
        localStorage.setItem('demoProjects', JSON.stringify(demos));
        currentProject   = np;
        currentProjectId = nid;
        history.replaceState(null, '', `architect.html?id=${nid}`);
      }
    } else {
      if (typeof ProjectAPI === 'undefined') throw new Error('ProjectAPI not available');
      if (currentProjectId) {
        const data = await ProjectAPI.update(currentProjectId, projectData);
        currentProject = data.project;
      } else {
        const data = await ProjectAPI.create(projectData);
        currentProject   = data.project;
        currentProjectId = data.project._id;
        history.replaceState(null, '', `architect.html?id=${currentProjectId}`);
      }
    }
    if (!silent) showToast('Project saved!', 'success');
  } catch (err) {
    console.error('[saveProject]', err);
    showToast('Save failed: ' + err.message, 'error');
  }
}

function exportProject() {
  if (!window.fp2d) return;
  const data = fp2d.getData();
  const name = document.getElementById('projectTitle')?.textContent || 'floorplan';

  const exportData = {
    name,
    exportedAt: new Date().toISOString(),
    floors: [{ name: 'Ground Floor', rooms: data.rooms, stairs: data.stairs }],
    statistics: { totalArea: _calcArea().toFixed(2) + ' m²', roomCount: fp2d.rooms.length }
  };

  /* PNG */
  const link = document.createElement('a');
  link.download = `${name.replace(/\s+/g, '_')}_floorplan.png`;
  link.href = fp2d.canvas.toDataURL('image/png');
  link.click();

  /* JSON */
  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
  const jl   = document.createElement('a');
  jl.download = `${name.replace(/\s+/g, '_')}_data.json`;
  jl.href     = URL.createObjectURL(blob);
  setTimeout(() => jl.click(), 350);

  showToast('Exported floor plan & data!', 'success');
}

/* ══════════════════════════════════════════════════════════
   TOOL MANAGEMENT
══════════════════════════════════════════════════════════ */

function setTool(tool) {
  if (!window.fp2d) return;
  fp2d.activeTool = tool;

  document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById(`tool-${tool}`);
  if (btn) btn.classList.add('active');

  const hints = {
    select:  'Click to select · drag to move · handles to resize',
    room:    'Click & drag on canvas to draw a room',
    wall:    'Click & drag to draw a wall segment',
    door:    'Click near a wall edge to place a door',
    window:  'Click near a wall edge to place a window',
    stairs:  'Click to place stairs',
    measure: 'Click two points to measure distance'
  };
  const infoEl = document.getElementById('canvasInfo');
  if (infoEl) infoEl.textContent = hints[tool] || '';
}

function setRoomType(type, evtOrEl) {
  if (!window.fp2d) return;
  fp2d.activeRoomType = type;
  fp2d.activeTool     = 'room';

  document.querySelectorAll('.room-type-btn').forEach(b => b.classList.remove('active'));
  /* Accept either an element reference or use currentTarget from event */
  const el = evtOrEl instanceof Element ? evtOrEl
           : evtOrEl?.currentTarget ?? null;
  if (el) el.classList.add('active');

  setTool('room');
  const config = fp2d.getRoomConfig?.(type);
  if (config) showToast(`Room type: ${config.label}`, 'info', 1500);
}

/* ══════════════════════════════════════════════════════════
   FLOOR MANAGEMENT
══════════════════════════════════════════════════════════ */

function updateFloorSelector(floors) {
  const select = document.getElementById('currentFloor');
  if (!select) return;

  const list = floors || currentProject?.floors || [{ id: 0, name: 'Ground Floor' }];
  select.innerHTML = list.map((f, i) =>
    `<option value="${i}" ${i === currentFloorIndex ? 'selected' : ''}>${f.name || `Floor ${i + 1}`}</option>`
  ).join('');

  const sfEl = document.getElementById('statFloors');
  if (sfEl) sfEl.textContent = list.length;
}

function switchFloor(index) {
  if (!currentProject?.floors || !window.fp2d) return;

  /* Persist current floor */
  const data = fp2d.getData();
  if (currentProject.floors[currentFloorIndex]) {
    currentProject.floors[currentFloorIndex].rooms  = data.rooms;
    currentProject.floors[currentFloorIndex].stairs = data.stairs || [];
  }

  currentFloorIndex = parseInt(index, 10);
  const floor = currentProject.floors[currentFloorIndex];
  if (floor) {
    fp2d.loadData({ rooms: floor.rooms || [], stairs: floor.stairs || [] });
    showToast(`Switched to ${floor.name || `Floor ${currentFloorIndex + 1}`}`, 'info', 1500);
  }

  /* Re-sync any active 3D view */
  _syncActive3D();
}

function addFloor() {
  if (!currentProject) {
    currentProject = { floors: [{ id: 0, name: 'Ground Floor', height: 280, rooms: window.fp2d?.getData().rooms || [], stairs: [] }] };
  }

  const idx   = currentProject.floors.length;
  const names = ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'];
  const nf    = { id: idx, name: names[idx] || `Floor ${idx + 1}`, height: 280, rooms: [], stairs: [] };
  currentProject.floors.push(nf);
  updateFloorSelector(currentProject.floors);

  const sel = document.getElementById('currentFloor');
  if (sel) { sel.value = idx; switchFloor(idx); }
  showToast(`Added ${nf.name}`, 'success');
}

function removeFloor() {
  if (!currentProject?.floors || currentProject.floors.length <= 1) {
    showToast('Cannot remove the only floor', 'error');
    return;
  }
  if (!confirm(`Remove "${currentProject.floors[currentFloorIndex].name}"?`)) return;

  currentProject.floors.splice(currentFloorIndex, 1);
  currentFloorIndex = Math.max(0, currentFloorIndex - 1);
  updateFloorSelector(currentProject.floors);

  const floor = currentProject.floors[currentFloorIndex];
  window.fp2d?.loadData({ rooms: floor?.rooms || [], stairs: floor?.stairs || [] });
  showToast('Floor removed', 'success');
  _syncActive3D();
}

/* ══════════════════════════════════════════════════════════
   ZOOM CONTROLS
══════════════════════════════════════════════════════════ */

function zoomIn() {
  if (!window.fp2d) return;
  fp2d.scale = Math.min(5, fp2d.scale * 1.2);
  fp2d.updateZoomLabel?.();
  fp2d.render();
}

function zoomOut() {
  if (!window.fp2d) return;
  fp2d.scale = Math.max(0.15, fp2d.scale / 1.2);
  fp2d.updateZoomLabel?.();
  fp2d.render();
}

function resetZoom() {
  if (!window.fp2d) return;
  fp2d.centerView?.();
  fp2d.render();
}

/* ══════════════════════════════════════════════════════════
   2D VIEW SETTINGS
══════════════════════════════════════════════════════════ */

function toggleGrid(val) {
  if (!window.fp2d) return;
  fp2d.showGrid = val; fp2d.render();
}

function toggleDimensions(val) {
  if (!window.fp2d) return;
  fp2d.showDimensions = val; fp2d.render();
}

function toggleSnap(val) {
  if (window.fp2d) fp2d.snapToGrid = val;
}

/* ══════════════════════════════════════════════════════════
   3D CONTROLS  (operate on whichever instance is active)
══════════════════════════════════════════════════════════ */

function resetCamera() {
  _active3DInstances().forEach(i => i?.resetCamera?.());
}

function toggleWireframe() {
  _active3DInstances().forEach(i => i?.toggleWireframe?.());
}

function toggleShadows() {
  _active3DInstances().forEach(i => i?.toggleShadows?.());
}

function setRenderStyle(val) {
  _active3DInstances().forEach(i => i?.setRenderStyle?.(val));
}

/* ══════════════════════════════════════════════════════════
   UNDO / REDO
══════════════════════════════════════════════════════════ */

function undoAction() {
  window.fp2d?.undo?.();
  showToast('Undone', 'info', 900);
}

function redoAction() {
  window.fp2d?.redo?.();
  showToast('Redone', 'info', 900);
}

/* ══════════════════════════════════════════════════════════
   TEMPLATES
══════════════════════════════════════════════════════════ */

function loadTemplate(name) {
  if (!window.fp2d) return;
  if (fp2d.rooms.length > 0) {
    if (!confirm('This will replace your current floor plan. Continue?')) return;
  }
  fp2d.loadTemplate(name);
  showToast('Template loaded!', 'success');
  _syncActive3D();
}

/* ══════════════════════════════════════════════════════════
   AI CHAT
══════════════════════════════════════════════════════════ */

async function sendChatMessage() {
  const input = document.getElementById('chatInput');
  if (!input) return;
  const message = input.value.trim();
  if (!message) return;

  input.value = '';
  appendChatMessage(message, 'user');

  const data  = window.fp2d?.getData() || { rooms: [] };
  const rooms = data.rooms || [];
  const gs    = window.fp2d?.gridSize    || 20;
  const upm   = window.fp2d?.UNITS_PER_M || 5;
  const sc    = gs * upm;

  const ctx = rooms.length > 0
    ? `Current floor plan has ${rooms.length} rooms: ${rooms.map(r =>
        `${r.label || r.type} (${(r.width / sc).toFixed(1)}m × ${(r.height / sc).toFixed(1)}m)`
      ).join(', ')}.`
    : 'Floor plan is currently empty.';

  const fullMsg = `${message}\n\nContext: ${ctx}`;
  const tid     = appendTypingIndicator();

  try {
    if (typeof AIAPI === 'undefined') throw new Error('AI backend not connected');
    const response = await AIAPI.chat(fullMsg);
    removeTypingIndicator(tid);
    const reply = response?.data?.reply || 'No response. Ensure Ollama is running.';
    appendChatMessage(reply, 'ai');
  } catch (err) {
    removeTypingIndicator(tid);
    appendChatMessage(
      `⚠️ AI service unavailable: ${err.message}.\nEnsure Ollama is running (\`ollama serve\`) and backend is started (\`cd backend-ai && npm start\`).`,
      'ai'
    );
  }
}

function sendSuggestion(text) {
  const input = document.getElementById('chatInput');
  if (input) { input.value = text; sendChatMessage(); }
}

function appendChatMessage(text, role) {
  const container = document.getElementById('chatMessages');
  if (!container) return null;

  const div = document.createElement('div');
  div.className = `chat-message ${role}`;

  const avatar = document.createElement('div');
  avatar.className = 'msg-avatar';
  avatar.innerHTML = role === 'ai' ? '<i class="fas fa-robot"></i>' : '<i class="fas fa-user"></i>';

  const content = document.createElement('div');
  content.className = 'msg-content';
  content.innerHTML = _formatChatText(text);

  div.appendChild(avatar);
  div.appendChild(content);
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
  return div;
}

function appendTypingIndicator() {
  const container = document.getElementById('chatMessages');
  if (!container) return null;
  const id  = 'typing-' + Date.now();
  const div = document.createElement('div');
  div.id    = id;
  div.className = 'chat-message ai';
  div.innerHTML = `
    <div class="msg-avatar"><i class="fas fa-robot"></i></div>
    <div class="msg-content typing">
      <span class="dot"></span><span class="dot"></span><span class="dot"></span>
    </div>`;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
  return id;
}

function removeTypingIndicator(id) {
  if (id) document.getElementById(id)?.remove();
}

function _formatChatText(text) {
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`(.*?)`/g, '<code style="background:#f1f5f9;padding:1px 5px;border-radius:3px;font-size:0.82em">$1</code>')
    .replace(/\n/g, '<br/>');
}

/* ══════════════════════════════════════════════════════════
   KEYBOARD SHORTCUTS
══════════════════════════════════════════════════════════ */

function handleKeyboardShortcuts(e) {
  const tag = document.activeElement?.tagName?.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  if (e.ctrlKey || e.metaKey) {
    switch (e.key) {
      case 's': e.preventDefault(); saveProject();   return;
      case 'z': e.preventDefault(); undoAction();    return;
      case 'y': e.preventDefault(); redoAction();    return;
      case 'e': e.preventDefault(); exportProject(); return;
    }
    return;
  }

  const shortcuts = {
    'v': () => setTool('select'),
    'r': () => setTool('room'),
    'd': () => setTool('door'),
    'n': () => setTool('window'),
    's': () => setTool('stairs'),
    'm': () => setTool('measure'),
    '+': () => zoomIn(),
    '=': () => zoomIn(),
    '-': () => zoomOut(),
    '0': () => resetZoom(),
    'Escape': () => {
      setTool('select');
      if (window.fp2d) { fp2d.selectedItem = null; fp2d.render(); }
    },
    'Delete':    () => window.fp2d?.deleteSelected?.(),
    'Backspace': () => window.fp2d?.deleteSelected?.()
  };

  const action = shortcuts[e.key];
  if (action) { e.preventDefault(); action(); }
}

/* ══════════════════════════════════════════════════════════
   RESIZE
══════════════════════════════════════════════════════════ */

window.addEventListener('resize', () => {
  window.fp2d?.resize?.();
  [window.fp3dExterior, window.fp3dInterior, window.fp3dSplitExt, window.fp3dSplitInt]
    .forEach(inst => { if (inst?.initialized) inst.onResize(); });
});

/* ══════════════════════════════════════════════════════════
   INTERNAL HELPERS
══════════════════════════════════════════════════════════ */

/** Return the FloorPlan3D instances that are currently visible */
function _active3DInstances() {
  switch (currentView) {
    case 'exterior3d': return [window.fp3dExterior];
    case 'interior3d': return [window.fp3dInterior];
    case 'split':      return [window.fp3dSplitExt, window.fp3dSplitInt];
    default:           return [];
  }
}

/** Re-build all active 3D instances from current 2D data */
function _syncActive3D() {
  _active3DInstances().forEach(inst => { if (inst) _buildInstance(inst); });
}

/** Build a 3D instance from current fp2d data */
function _buildInstance(inst) {
  if (!inst || !window.fp2d) return;
  const data        = fp2d.getData();
  const floorHeight = currentProject?.floors?.[currentFloorIndex]?.height || 280;
  inst.build(data.rooms || [], data.stairs || [], floorHeight, currentFloorIndex);
}

/** Total built-up area in m² */
function _calcArea() {
  if (!window.fp2d) return 0;
  const sc = (fp2d.gridSize || 20) * (fp2d.UNITS_PER_M || 5);
  return fp2d.rooms.reduce((acc, r) => acc + (r.width / sc) * (r.height / sc), 0);
}

/* ══════════════════════════════════════════════════════════
   TOAST  (built-in fallback)
══════════════════════════════════════════════════════════ */

if (typeof showToast === 'undefined') {
  window.showToast = function showToast(msg, type = 'info', duration = 3000) {
    document.getElementById('_archToast')?.remove();

    const colours = { success: '#22c55e', error: '#ef4444', warning: '#f59e0b', info: '#3b82f6' };
    const el = document.createElement('div');
    el.id    = '_archToast';

    Object.assign(el.style, {
      position:     'fixed',
      bottom:       '24px',
      left:         '50%',
      transform:    'translateX(-50%)',
      background:   colours[type] || colours.info,
      color:        '#fff',
      padding:      '10px 22px',
      borderRadius: '8px',
      fontFamily:   'Inter, sans-serif',
      fontSize:     '14px',
      fontWeight:   '500',
      boxShadow:    '0 4px 18px rgba(0,0,0,0.3)',
      zIndex:       '99999',
      pointerEvents:'none',
      transition:   'opacity 0.3s'
    });

    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 350); }, duration);
  };
}