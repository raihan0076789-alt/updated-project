/**
 * floorplan2d.js — Industry-grade 2D floor plan renderer
 * Features:
 *  - Proper wall thickness (115mm)
 *  - Dimension lines with real measurements
 *  - Door swing arcs
 *  - Window symbols (4-line casement)
 *  - Stair tread/riser geometry
 *  - Zone coloring (public/private/service/circulation)
 *  - Layer toggles
 *  - Material hatch patterns
 *  - Scale bar + compass
 *  - Smooth pan/zoom
 */

'use strict';

class FloorPlan2D {

  // ── Constructor ────────────────────────────────────────────
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d', { alpha: false });

    // ── View state ──
    this.scale     = 1.0;   // canvas px per world unit
    this.panX      = 0;
    this.panY      = 0;
    this.gridSize  = 20;    // px per unit at scale=1
    this.UNITS_PER_M = 5;   // 5 units = 1 meter (so 1 unit = 20cm)

    // ── Data ──
    this.rooms     = [];
    this.stairs    = [];
    this.project   = null;

    // ── Interaction ──
    this.activeTool      = 'select';
    this.activeRoomType  = 'bedroom';
    this.selectedRoom    = null;
    this.hoveredRoom     = null;
    this.isDragging      = false;
    this.isPanning       = false;
    this.isResizing      = false;
    this.resizeHandle    = null;
    this.drawingRect     = null;
    this.measurePoints   = [];
    this.dragStart       = null;
    this.originalRoom    = null;
    this.panStart        = null;

    // ── Settings ──
    this.snapToGrid  = true;
    this.wallThickPx = this.gridSize * this.UNITS_PER_M * 0.115; // 115mm

    // ── Layers (mirror Layers module) ──
    this.layerState = { ...Layers.getAllLayers() };
    Layers.onChange((id, vis) => {
      this.layerState[id] = vis;
      this.render();
    });

    // ── History ──
    this.history      = [];
    this.historyIndex = -1;

    // ── RAF ──
    this._rafId = null;
    this._dirty = true;

    this._init();
  }

  // ── Pixel-per-meter ────────────────────────────────────────
  get ppm() { return this.gridSize * this.UNITS_PER_M * this.scale; }

  // ── World ↔ Canvas ─────────────────────────────────────────
  w2c(x, y) {
    return {
      x: x * this.scale + this.panX,
      y: y * this.scale + this.panY
    };
  }

  c2w(x, y) {
    return {
      x: (x - this.panX) / this.scale,
      y: (y - this.panY) / this.scale
    };
  }

  snap(v) {
    if (!this.snapToGrid) return v;
    const s = this.gridSize;
    return Math.round(v / s) * s;
  }

  pixToM(px) {
    return px / (this.gridSize * this.UNITS_PER_M);
  }

  mToPix(m) {
    return m * this.gridSize * this.UNITS_PER_M;
  }

  // ── Init ──────────────────────────────────────────────────
  _init() {
    this._resize();
    this._setupEvents();
    this._startRenderLoop();
    this.saveHistory();
  }

  _resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = window.devicePixelRatio || 1;
    const W   = parent.clientWidth;
    const H   = parent.clientHeight;
    this.canvas.width  = W * dpr;
    this.canvas.height = H * dpr;
    this.canvas.style.width  = W + 'px';
    this.canvas.style.height = H + 'px';
    this.ctx.scale(dpr, dpr);
    this.W = W;
    this.H = H;
    this._dirty = true;
  }

  _startRenderLoop() {
    const loop = () => {
      if (this._dirty) {
        this.render();
        this._dirty = false;
      }
      this._rafId = requestAnimationFrame(loop);
    };
    loop();
  }

  requestRender() { this._dirty = true; }

  // ── Events ───────────────────────────────────────────────
  _setupEvents() {
    const c = this.canvas;

    c.addEventListener('mousedown',   this._onMouseDown.bind(this));
    c.addEventListener('mousemove',   this._onMouseMove.bind(this));
    c.addEventListener('mouseup',     this._onMouseUp.bind(this));
    c.addEventListener('mouseleave',  this._onMouseLeave.bind(this));
    c.addEventListener('wheel',       this._onWheel.bind(this), { passive: false });
    c.addEventListener('contextmenu', this._onContextMenu.bind(this));
    c.addEventListener('dblclick',    this._onDblClick.bind(this));

    window.addEventListener('resize', this._resize.bind(this));
    window.addEventListener('keydown', this._onKeyDown.bind(this));
  }

  _getPos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  _onMouseDown(e) {
    e.preventDefault();
    const pos = this._getPos(e);
    const world = this.c2w(pos.x, pos.y);

    // Middle button or Alt+drag → pan
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      this.isPanning = true;
      this.panStart  = { x: e.clientX - this.panX, y: e.clientY - this.panY };
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    if (e.button !== 0) return;

    switch (this.activeTool) {
      case 'select':   this._selectMouseDown(pos, world); break;
      case 'room':     this._roomMouseDown(world); break;
      case 'door':     this._placeDoor(world); break;
      case 'window':   this._placeWindow(world); break;
      case 'stairs':   this._placeStairs(world); break;
      case 'measure':  this._measureMouseDown(world); break;
    }
  }

  _onMouseMove(e) {
    const pos   = this._getPos(e);
    const world = this.c2w(pos.x, pos.y);

    // Update coord display
    const coordEl = document.getElementById('coordDisplay');
    if (coordEl) {
      const wm = this.pixToM(world.x).toFixed(2);
      const hm = this.pixToM(world.y).toFixed(2);
      coordEl.textContent = `${wm}m, ${hm}m`;
    }

    if (this.isPanning) {
      this.panX = e.clientX - this.panStart.x;
      this.panY = e.clientY - this.panStart.y;
      this.requestRender();
      return;
    }

    if (this.isResizing && this.selectedRoom) {
      this._doResize(world);
      return;
    }

    if (this.isDragging && this.selectedRoom) {
      this._doDrag(world);
      return;
    }

    if (this.activeTool === 'room' && this.drawingRect) {
      const snapped = { x: this.snap(world.x), y: this.snap(world.y) };
      this.drawingRect = {
        x: Math.min(this.drawingRect._startX, snapped.x),
        y: Math.min(this.drawingRect._startY, snapped.y),
        w: Math.abs(snapped.x - this.drawingRect._startX),
        h: Math.abs(snapped.y - this.drawingRect._startY),
        _startX: this.drawingRect._startX,
        _startY: this.drawingRect._startY
      };
      this.requestRender();
      return;
    }

    // Hover
    this.hoveredRoom = this._getRoomAt(world);
    this._updateCursor(pos, world);
    this.requestRender();
  }

  _onMouseUp(e) {
    if (this.isPanning) {
      this.isPanning = false;
      this._updateCursor({ x: 0, y: 0 }, { x: 0, y: 0 });
    }

    if (this.isResizing) {
      this.isResizing  = false;
      this.resizeHandle = null;
      this.saveHistory();
      Statistics.update(this.project, this.gridSize, this.UNITS_PER_M);
    }

    if (this.isDragging) {
      this.isDragging = false;
      this.saveHistory();
      Statistics.update(this.project, this.gridSize, this.UNITS_PER_M);
    }

    if (this.activeTool === 'room' && this.drawingRect) {
      const { x, y, w, h } = this.drawingRect;
      if (w > this.gridSize * 2 && h > this.gridSize * 2) {
        this._addRoom(x, y, w, h);
      }
      this.drawingRect = null;
      this.requestRender();
    }
  }

  _onMouseLeave() {
    this.isPanning  = false;
    this.isDragging = false;
    this.hoveredRoom = null;
    this.requestRender();
  }

  _onWheel(e) {
    e.preventDefault();
    const pos = this._getPos(e);
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const newScale = Math.max(0.15, Math.min(8, this.scale * factor));

    this.panX = pos.x - (pos.x - this.panX) * (newScale / this.scale);
    this.panY = pos.y - (pos.y - this.panY) * (newScale / this.scale);
    this.scale = newScale;

    this._updateZoomDisplay();
    this.requestRender();
  }

  _onContextMenu(e) {
    e.preventDefault();
    const pos   = this._getPos(e);
    const world = this.c2w(pos.x, pos.y);
    const room  = this._getRoomAt(world);

    if (room) {
      this.selectedRoom = room;
      this._showContextMenu(e.clientX, e.clientY, room);
    }
  }

  _onDblClick(e) {
    const pos   = this._getPos(e);
    const world = this.c2w(pos.x, pos.y);
    const room  = this._getRoomAt(world);

    if (room) {
      const name = prompt('Room name:', room.label || this._roomConfig(room.type).label);
      if (name !== null && name.trim()) {
        room.label = name.trim();
        this.requestRender();
        this.saveHistory();
      }
    }
  }

  _onKeyDown(e) {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const keys = {
      'v': () => setActiveTool('select'),
      'V': () => setActiveTool('select'),
      'r': () => setActiveTool('room'),
      'R': () => setActiveTool('room'),
      'd': () => setActiveTool('door'),
      'D': () => setActiveTool('door'),
      'n': () => setActiveTool('window'),
      'N': () => setActiveTool('window'),
      's': () => setActiveTool('stairs'),
      'S': () => setActiveTool('stairs'),
      'm': () => setActiveTool('measure'),
      'M': () => setActiveTool('measure'),
      'Delete':    () => this._deleteSelected(),
      'Backspace': () => this._deleteSelected(),
      'Escape':    () => {
        this.selectedRoom = null;
        this.drawingRect  = null;
        this.measurePoints = [];
        setActiveTool('select');
        this.requestRender();
      }
    };

    if (e.ctrlKey && e.key === 's') { e.preventDefault(); saveProject(); return; }
    if (e.ctrlKey && e.key === 'z') { e.preventDefault(); this.undo(); return; }
    if (e.ctrlKey && e.key === 'y') { e.preventDefault(); this.redo(); return; }

    const fn = keys[e.key];
    if (fn) { e.preventDefault(); fn(); }
  }

  // ── Room Config ──────────────────────────────────────────
  _roomConfig(type) {
    const Z = Statistics.getZone(type);

    const configs = {
      livingRoom:  { label: 'Living Room',  icon: '🛋', zone: 'public',      wallColor: '#2563eb', fillAlpha: 0.18, defaultW: 400, defaultH: 320 },
      bedroom:     { label: 'Bedroom',       icon: '🛏', zone: 'private',     wallColor: '#6d28d9', fillAlpha: 0.15, defaultW: 280, defaultH: 240 },
      kitchen:     { label: 'Kitchen',       icon: '🍳', zone: 'service',     wallColor: '#b45309', fillAlpha: 0.18, defaultW: 240, defaultH: 200 },
      bathroom:    { label: 'Bathroom',      icon: '🚿', zone: 'service',     wallColor: '#0e7490', fillAlpha: 0.18, defaultW: 160, defaultH: 160 },
      dining:      { label: 'Dining Room',   icon: '🪑', zone: 'public',      wallColor: '#b91c1c', fillAlpha: 0.15, defaultW: 280, defaultH: 240 },
      office:      { label: 'Office',        icon: '💼', zone: 'private',     wallColor: '#0369a1', fillAlpha: 0.15, defaultW: 240, defaultH: 200 },
      garage:      { label: 'Garage',        icon: '🚗', zone: 'service',     wallColor: '#374151', fillAlpha: 0.12, defaultW: 400, defaultH: 440 },
      hallway:     { label: 'Hallway',       icon: '🚶', zone: 'circulation', wallColor: '#6c5ce7', fillAlpha: 0.12, defaultW: 120, defaultH: 320 },
      laundry:     { label: 'Laundry',       icon: '🧺', zone: 'service',     wallColor: '#4338ca', fillAlpha: 0.15, defaultW: 160, defaultH: 160 },
      stairs:      { label: 'Stairs',        icon: '🪜', zone: 'circulation', wallColor: '#475569', fillAlpha: 0.12, defaultW: 160, defaultH: 240 },
    };

    return configs[type] || {
      label: type || 'Room',
      icon: '▭',
      zone: Z || 'public',
      wallColor: '#374151',
      fillAlpha: 0.15,
      defaultW: 240,
      defaultH: 200
    };
  }

  // Zone → CSS fill color
  _zoneColor(zone) {
    const map = {
      public:      'rgba(74,127,255,',
      private:     'rgba(0,214,143,',
      service:     'rgba(253,150,68,',
      circulation: 'rgba(108,92,231,'
    };
    return map[zone] || 'rgba(136,146,170,';
  }

  // ── Select Tool ──────────────────────────────────────────
  _selectMouseDown(pos, world) {
    const handle = this._getResizeHandle(world);

    if (handle && this.selectedRoom) {
      this.isResizing   = true;
      this.resizeHandle = handle;
      this.dragStart    = world;
      this.originalRoom = { ...this.selectedRoom };
      return;
    }

    const room = this._getRoomAt(world);
    if (room) {
      if (this.selectedRoom !== room) {
        this.selectedRoom = room;
        this._updatePropertiesPanel(room);
        this.requestRender();
      }
      this.isDragging   = true;
      this.dragStart    = world;
      this.originalRoom = { ...room };
      this.saveHistory();
    } else {
      this.selectedRoom = null;
      this._clearPropertiesPanel();
      this.requestRender();
    }
  }

  _doDrag(world) {
    if (!this.selectedRoom || !this.dragStart || !this.originalRoom) return;

    const dx = this.snap(world.x - this.dragStart.x);
    const dy = this.snap(world.y - this.dragStart.y);

    this.selectedRoom.x = this.originalRoom.x + dx;
    this.selectedRoom.y = this.originalRoom.y + dy;

    this.requestRender();
    Statistics.update(this.project, this.gridSize, this.UNITS_PER_M);
  }

  _doResize(world) {
    if (!this.selectedRoom || !this.originalRoom || !this.resizeHandle) return;

    const dx = world.x - this.dragStart.x;
    const dy = world.y - this.dragStart.y;
    const MIN = this.gridSize * 3;
    const o   = this.originalRoom;
    let { x, y, width: w, height: h } = o;

    const handle = this.resizeHandle;
    if (handle.includes('e')) w = Math.max(MIN, this.snap(o.width  + dx));
    if (handle.includes('s')) h = Math.max(MIN, this.snap(o.height + dy));
    if (handle.includes('w')) {
      const nw = Math.max(MIN, this.snap(o.width - dx));
      x = o.x + o.width - nw; w = nw;
    }
    if (handle.includes('n')) {
      const nh = Math.max(MIN, this.snap(o.height - dy));
      y = o.y + o.height - nh; h = nh;
    }

    Object.assign(this.selectedRoom, { x, y, width: w, height: h });
    this._updatePropertiesPanel(this.selectedRoom);
    this.requestRender();
  }

  // ── Room Tool ─────────────────────────────────────────────
  _roomMouseDown(world) {
    const sx = this.snap(world.x);
    const sy = this.snap(world.y);
    this.drawingRect = { x: sx, y: sy, w: 0, h: 0, _startX: sx, _startY: sy };
  }

  _addRoom(x, y, w, h) {
    const cfg = this._roomConfig(this.activeRoomType);
    const room = {
      id:      Date.now().toString(),
      type:    this.activeRoomType,
      label:   cfg.label,
      x, y,
      width:   w,
      height:  h,
      doors:   [],
      windows: [],
      floorIndex: window.currentFloorIndex || 0
    };
    this.rooms.push(room);

    // Also add to project data
    const floor = this.project?.floors?.[window.currentFloorIndex || 0];
    if (floor) floor.rooms.push(room);

    this.selectedRoom = room;
    this._updatePropertiesPanel(room);
    this.saveHistory();
    Statistics.update(this.project, this.gridSize, this.UNITS_PER_M);
    this.requestRender();
    return room;
  }

  // ── Door Tool ────────────────────────────────────────────
  _placeDoor(world) {
    const hit = this._findNearestWall(world, this.mToPix(0.4) / this.scale);
    if (!hit) {
      showStudioToast('Click near a room wall to place a door', 'info');
      return;
    }

    const door = {
      id:   Date.now().toString(),
      wall: hit.wall,
      t:    Math.max(0.05, Math.min(0.95, hit.t)),
      widthM: 0.9,
      swing: 90
    };

    hit.room.doors = hit.room.doors || [];
    hit.room.doors.push(door);
    this.saveHistory();
    Statistics.update(this.project, this.gridSize, this.UNITS_PER_M);
    this.requestRender();
    showStudioToast('Door placed — drag to reposition', 'success');
  }

  // ── Window Tool ───────────────────────────────────────────
  _placeWindow(world) {
    const hit = this._findNearestWall(world, this.mToPix(0.4) / this.scale);
    if (!hit) {
      showStudioToast('Click near a room wall to place a window', 'info');
      return;
    }

    const win = {
      id:     Date.now().toString(),
      wall:   hit.wall,
      t:      Math.max(0.05, Math.min(0.95, hit.t)),
      widthM: 1.2,
      sillM:  0.9
    };

    hit.room.windows = hit.room.windows || [];
    hit.room.windows.push(win);
    this.saveHistory();
    Statistics.update(this.project, this.gridSize, this.UNITS_PER_M);
    this.requestRender();
    showStudioToast('Window placed', 'success');
  }

  // ── Stairs Tool ───────────────────────────────────────────
  _placeStairs(world) {
    const stair = {
      id:     Date.now().toString(),
      x:      this.snap(world.x - this.mToPix(0.9)),
      y:      this.snap(world.y - this.mToPix(1.5)),
      widthM: 1.0,
      runM:   3.0,
      steps:  16,
      direction: 'up'
    };
    this.stairs.push(stair);
    this.saveHistory();
    this.requestRender();
  }

  // ── Measure Tool ──────────────────────────────────────────
  _measureMouseDown(world) {
    this.measurePoints.push({ ...world });
    if (this.measurePoints.length === 2) {
      const [p1, p2] = this.measurePoints;
      const distPx = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const distM  = this.pixToM(distPx).toFixed(2);
      showStudioToast(`Measured distance: ${distM}m`, 'info', 4000);
      this.measurePoints = [];
    }
    this.requestRender();
  }

  // ── Nearest Wall ──────────────────────────────────────────
  _findNearestWall(world, thresholdWorld) {
    let nearest = null;
    let minDist = thresholdWorld;

    for (const room of this.rooms) {
      const { x, y, width: w, height: h } = room;
      const walls = [
        { wall: 'top',    p1: { x, y }, p2: { x: x+w, y } },
        { wall: 'bottom', p1: { x, y: y+h }, p2: { x: x+w, y: y+h } },
        { wall: 'left',   p1: { x, y }, p2: { x, y: y+h } },
        { wall: 'right',  p1: { x: x+w, y }, p2: { x: x+w, y: y+h } }
      ];

      for (const { wall, p1, p2 } of walls) {
        const dx = p2.x - p1.x, dy = p2.y - p1.y;
        const len2 = dx*dx + dy*dy;
        const t    = Math.max(0.05, Math.min(0.95,
          ((world.x - p1.x) * dx + (world.y - p1.y) * dy) / len2
        ));
        const cx = p1.x + t * dx, cy = p1.y + t * dy;
        const dist = Math.hypot(world.x - cx, world.y - cy);

        if (dist < minDist) {
          minDist = dist;
          nearest = { room, wall, t };
        }
      }
    }

    return nearest;
  }

  // ── Hit Testing ───────────────────────────────────────────
  _getRoomAt(world) {
    for (let i = this.rooms.length - 1; i >= 0; i--) {
      const r = this.rooms[i];
      if (world.x >= r.x && world.x <= r.x + r.width &&
          world.y >= r.y && world.y <= r.y + r.height) {
        return r;
      }
    }
    return null;
  }

  _getResizeHandle(world) {
    if (!this.selectedRoom) return null;
    const { x, y, width: w, height: h } = this.selectedRoom;
    const hs = 7 / this.scale;

    const handles = {
      nw: [x, y],       n: [x+w/2, y],       ne: [x+w, y],
      w:  [x, y+h/2],                          e:  [x+w, y+h/2],
      sw: [x, y+h],     s: [x+w/2, y+h],      se: [x+w, y+h]
    };

    for (const [name, [hx, hy]] of Object.entries(handles)) {
      if (Math.abs(world.x - hx) < hs && Math.abs(world.y - hy) < hs) return name;
    }
    return null;
  }

  // ── Cursor ────────────────────────────────────────────────
  _updateCursor(pos, world) {
    const cursors = {
      nw: 'nw-resize', n: 'n-resize', ne: 'ne-resize',
      w:  'w-resize',                  e:  'e-resize',
      sw: 'sw-resize', s: 's-resize', se: 'se-resize'
    };

    if (this.isPanning) {
      this.canvas.style.cursor = 'grabbing';
    } else if (this.activeTool === 'select') {
      const handle = this._getResizeHandle(world);
      if (handle) {
        this.canvas.style.cursor = cursors[handle];
      } else if (this.hoveredRoom) {
        this.canvas.style.cursor = 'grab';
      } else {
        this.canvas.style.cursor = 'default';
      }
    } else if (this.activeTool === 'room') {
      this.canvas.style.cursor = 'crosshair';
    } else if (this.activeTool === 'door' || this.activeTool === 'window') {
      this.canvas.style.cursor = 'cell';
    } else {
      this.canvas.style.cursor = 'default';
    }
  }

  // ── Zoom Helpers ──────────────────────────────────────────
  _updateZoomDisplay() {
    const el = document.getElementById('zoomDisplay');
    if (el) el.textContent = Math.round(this.scale * 100) + '%';
  }

  zoomIn()  { this._zoomAt(this.W/2, this.H/2, 1.2);  }
  zoomOut() { this._zoomAt(this.W/2, this.H/2, 0.85); }

  _zoomAt(cx, cy, factor) {
    const ns = Math.max(0.15, Math.min(8, this.scale * factor));
    this.panX = cx - (cx - this.panX) * (ns / this.scale);
    this.panY = cy - (cy - this.panY) * (ns / this.scale);
    this.scale = ns;
    this._updateZoomDisplay();
    this.requestRender();
  }

  fitToView() {
    if (!this.rooms.length) {
      this.scale = 1; this.panX = this.W/2; this.panY = this.H/2;
      this._updateZoomDisplay(); this.requestRender(); return;
    }

    const pad  = 60;
    const minX = Math.min(...this.rooms.map(r => r.x));
    const minY = Math.min(...this.rooms.map(r => r.y));
    const maxX = Math.max(...this.rooms.map(r => r.x + r.width));
    const maxY = Math.max(...this.rooms.map(r => r.y + r.height));

    const tw = maxX - minX, th = maxY - minY;
    if (tw < 1 || th < 1) return;

    this.scale = Math.min(
      (this.W - pad * 2) / tw,
      (this.H - pad * 2) / th,
      4
    );
    this.panX = (this.W - tw * this.scale) / 2 - minX * this.scale;
    this.panY = (this.H - th * this.scale) / 2 - minY * this.scale;

    this._updateZoomDisplay();
    this.requestRender();
  }

  // ═══════════════════════════════════════════════════════
  // ──  MAIN RENDER ──────────────────────────────────────
  // ═══════════════════════════════════════════════════════

  render() {
    const ctx  = this.ctx;
    const W    = this.W;
    const H    = this.H;
    const isDark = document.documentElement.getAttribute('data-theme') !== 'light';

    ctx.clearRect(0, 0, W, H);

    // Background
    ctx.fillStyle = isDark ? '#0b0d14' : '#f0f2f7';
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(this.panX, this.panY);
    ctx.scale(this.scale, this.scale);

    // ── Layers ──
    if (this.layerState.grid)      this._drawGrid(isDark);
    if (this.layerState.snap)      this._drawSnapPoints();

    // Draw rooms in order
    for (const room of this.rooms) {
      this._drawRoom(room, isDark);
    }

    // Draw stairs
    if (this.layerState.stairs) {
      for (const stair of this.stairs) this._drawStairs(stair, isDark);
    }

    // Drawing preview
    if (this.drawingRect) this._drawPreviewRoom();

    // Selected room handles
    if (this.selectedRoom) this._drawResizeHandles(this.selectedRoom);

    // Measure preview
    if (this.activeTool === 'measure' && this.measurePoints.length === 1) {
      this._drawMeasureLine();
    }

    ctx.restore();

    // Fixed overlays (not transformed)
    this._drawScaleBarAndCompass(isDark);
  }

  // ─── Grid ─────────────────────────────────────────────────
  _drawGrid(isDark) {
    const ctx = this.ctx;
    const G   = this.gridSize;
    const W   = this.W / this.scale;
    const H   = this.H / this.scale;
    const ox  = -this.panX / this.scale;
    const oy  = -this.panY / this.scale;

    const startX = Math.floor(ox / G) * G;
    const startY = Math.floor(oy / G) * G;

    // Minor grid
    ctx.strokeStyle = isDark ? 'rgba(30,42,66,0.7)' : 'rgba(180,190,210,0.5)';
    ctx.lineWidth = 0.5 / this.scale;
    ctx.beginPath();
    for (let x = startX; x < ox + W + G; x += G) {
      ctx.moveTo(x, oy - G); ctx.lineTo(x, oy + H + G);
    }
    for (let y = startY; y < oy + H + G; y += G) {
      ctx.moveTo(ox - G, y); ctx.lineTo(ox + W + G, y);
    }
    ctx.stroke();

    // Major grid (every 5 units = 1 meter)
    const MG = G * this.UNITS_PER_M;
    const smX = Math.floor(ox / MG) * MG;
    const smY = Math.floor(oy / MG) * MG;

    ctx.strokeStyle = isDark ? 'rgba(42,53,84,0.9)' : 'rgba(160,172,200,0.7)';
    ctx.lineWidth = 1 / this.scale;
    ctx.beginPath();
    for (let x = smX; x < ox + W + MG; x += MG) {
      ctx.moveTo(x, oy - MG); ctx.lineTo(x, oy + H + MG);
    }
    for (let y = smY; y < oy + H + MG; y += MG) {
      ctx.moveTo(ox - MG, y); ctx.lineTo(ox + W + MG, y);
    }
    ctx.stroke();

    // Axis lines
    ctx.strokeStyle = 'rgba(74,127,255,0.18)';
    ctx.lineWidth = 1 / this.scale;
    ctx.setLineDash([4 / this.scale, 4 / this.scale]);
    ctx.beginPath();
    ctx.moveTo(0, oy - MG); ctx.lineTo(0, oy + H + MG);
    ctx.moveTo(ox - MG, 0); ctx.lineTo(ox + W + MG, 0);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // ─── Snap Points ──────────────────────────────────────────
  _drawSnapPoints() {
    if (this.scale < 0.8) return;
    const ctx = this.ctx;
    const G   = this.gridSize;
    const W   = this.W / this.scale;
    const H   = this.H / this.scale;
    const ox  = -this.panX / this.scale;
    const oy  = -this.panY / this.scale;

    ctx.fillStyle = 'rgba(0,214,143,0.2)';
    const step = G;
    for (let x = Math.floor(ox/step)*step; x < ox+W+step; x += step) {
      for (let y = Math.floor(oy/step)*step; y < oy+H+step; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.2 / this.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // ─── Room Renderer ────────────────────────────────────────
  _drawRoom(room, isDark) {
    const ctx = this.ctx;
    const { x, y, width: w, height: h } = room;
    const cfg  = this._roomConfig(room.type);
    const isSel  = room === this.selectedRoom;
    const isHov  = room === this.hoveredRoom && !isSel;
    const WT     = this.wallThickPx; // wall thickness in px (world units)

    // ── 1) Wall fill (hatched) ──
    const wallColor = Materials.getWall().color2d;
    ctx.fillStyle = wallColor;

    // Full room rect = walls
    ctx.fillRect(x, y, w, WT);             // top
    ctx.fillRect(x, y + h - WT, w, WT);   // bottom
    ctx.fillRect(x, y, WT, h);            // left
    ctx.fillRect(x + w - WT, y, WT, h);  // right

    // Hatch on walls
    if (this.layerState.walls) {
      Materials.applyWallHatch(ctx, x, y, w, WT);
      Materials.applyWallHatch(ctx, x, y + h - WT, w, WT);
      Materials.applyWallHatch(ctx, x, y, WT, h);
      Materials.applyWallHatch(ctx, x + w - WT, y, WT, h);
    }

    // ── 2) Floor zone fill ──
    const inX = x + WT, inY = y + WT;
    const inW = w - WT * 2, inH = h - WT * 2;

    if (this.layerState.zones) {
      const zoneAlpha = isSel ? 0.25 : isHov ? 0.22 : cfg.fillAlpha;
      ctx.fillStyle = this._zoneColor(cfg.zone) + zoneAlpha + ')';
    } else {
      ctx.fillStyle = isDark ? 'rgba(24,30,46,0.8)' : 'rgba(240,242,247,0.8)';
    }
    ctx.fillRect(inX, inY, inW, inH);

    // ── 3) Selection highlight ──
    if (isSel) {
      ctx.strokeStyle = '#4a7fff';
      ctx.lineWidth   = 2 / this.scale;
      ctx.strokeRect(x - 2 / this.scale, y - 2 / this.scale,
        w + 4 / this.scale, h + 4 / this.scale);
    } else if (isHov) {
      ctx.strokeStyle = 'rgba(74,127,255,0.4)';
      ctx.lineWidth   = 1.5 / this.scale;
      ctx.strokeRect(x, y, w, h);
    }

    // ── 4) Doors ──
    if (this.layerState.doors) {
      (room.doors || []).forEach(door => this._drawDoor(ctx, room, door));
    }

    // ── 5) Windows ──
    if (this.layerState.windows) {
      (room.windows || []).forEach(win => this._drawWindow(ctx, room, win));
    }

    // ── 6) Labels ──
    if (this.layerState.labels && inW > 30 && inH > 24) {
      this._drawRoomLabel(ctx, room, inX, inY, inW, inH, cfg, isDark);
    }

    // ── 7) Dimensions ──
    if (this.layerState.dimensions && (isSel || (this.scale > 0.5))) {
      const wM = this.pixToM(w).toFixed(2);
      const hM = this.pixToM(h).toFixed(2);
      Measurements.drawRoomDimensions(
        ctx, x, y, w, h,
        parseFloat(wM), parseFloat(hM),
        isSel, this.scale
      );
    }
  }

  // ─── Door Drawing ─────────────────────────────────────────
  _drawDoor(ctx, room, door) {
    const { x, y, width: rw, height: rh } = room;
    const WT   = this.wallThickPx;
    const dw   = this.mToPix(door.widthM || 0.9);
    const swing = (door.swing || 90) * Math.PI / 180;
    const t    = door.t ?? 0.5;

    let ox, oy, angle;
    switch (door.wall) {
      case 'top':    ox = x + t * rw; oy = y + WT/2;   angle = 0;          break;
      case 'bottom': ox = x + t * rw; oy = y + rh - WT/2; angle = Math.PI; break;
      case 'left':   ox = x + WT/2;   oy = y + t * rh;  angle = -Math.PI/2; break;
      case 'right':  ox = x + rw - WT/2; oy = y + t * rh; angle = Math.PI/2; break;
      default: return;
    }

    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(angle);

    // Clear door opening in wall
    ctx.clearRect(-dw/2, -WT/2 - 1, dw, WT + 2);
    ctx.fillStyle = room === this.selectedRoom
      ? 'rgba(24,30,46,0.9)'
      : 'rgba(11,13,20,0.85)';
    ctx.fillRect(-dw/2, -WT/2 - 1, dw, WT + 2);

    // Door leaf
    ctx.strokeStyle = '#fd9644';
    ctx.lineWidth   = 1.8 / this.scale;
    ctx.beginPath();
    ctx.moveTo(-dw/2, 0);
    ctx.lineTo(-dw/2 + dw * Math.cos(swing), dw * Math.sin(swing));
    ctx.stroke();

    // Swing arc
    ctx.strokeStyle = 'rgba(253,150,68,0.4)';
    ctx.lineWidth   = 1 / this.scale;
    ctx.setLineDash([3 / this.scale, 3 / this.scale]);
    ctx.beginPath();
    ctx.arc(-dw/2, 0, dw, 0, swing);
    ctx.stroke();
    ctx.setLineDash([]);

    // Hinge dot
    ctx.fillStyle = '#fd9644';
    ctx.beginPath();
    ctx.arc(-dw/2, 0, 2.5 / this.scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // ─── Window Drawing ───────────────────────────────────────
  _drawWindow(ctx, room, win) {
    const { x, y, width: rw, height: rh } = room;
    const WT = this.wallThickPx;
    const ww = this.mToPix(win.widthM || 1.2);
    const t  = win.t ?? 0.5;

    let wx, wy, isH;
    switch (win.wall) {
      case 'top':    wx = x + t * rw - ww/2; wy = y;           isH = true;  break;
      case 'bottom': wx = x + t * rw - ww/2; wy = y + rh - WT; isH = true;  break;
      case 'left':   wx = x;                  wy = y + t * rh - ww/2; isH = false; break;
      case 'right':  wx = x + rw - WT;        wy = y + t * rh - ww/2; isH = false; break;
      default: return;
    }

    // Clear window opening
    if (isH) ctx.clearRect(wx, wy, ww, WT);
    else      ctx.clearRect(wx, wy, WT, ww);

    // Glass fill
    ctx.fillStyle = 'rgba(0,214,143,0.15)';
    if (isH) ctx.fillRect(wx, wy, ww, WT);
    else      ctx.fillRect(wx, wy, WT, ww);

    // 4-line casement window symbol
    ctx.strokeStyle = '#00d68f';
    ctx.lineWidth   = 1.5 / this.scale;

    if (isH) {
      // Two outer lines + two inner casement lines
      ctx.beginPath();
      ctx.moveTo(wx, wy + WT * 0.15);  ctx.lineTo(wx + ww, wy + WT * 0.15);
      ctx.moveTo(wx, wy + WT * 0.85);  ctx.lineTo(wx + ww, wy + WT * 0.85);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,214,143,0.5)';
      ctx.beginPath();
      ctx.moveTo(wx, wy + WT * 0.42);  ctx.lineTo(wx + ww, wy + WT * 0.42);
      ctx.moveTo(wx, wy + WT * 0.58);  ctx.lineTo(wx + ww, wy + WT * 0.58);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(wx + WT * 0.15, wy);  ctx.lineTo(wx + WT * 0.15, wy + ww);
      ctx.moveTo(wx + WT * 0.85, wy);  ctx.lineTo(wx + WT * 0.85, wy + ww);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,214,143,0.5)';
      ctx.beginPath();
      ctx.moveTo(wx + WT * 0.42, wy);  ctx.lineTo(wx + WT * 0.42, wy + ww);
      ctx.moveTo(wx + WT * 0.58, wy);  ctx.lineTo(wx + WT * 0.58, wy + ww);
      ctx.stroke();
    }

    // End caps
    ctx.strokeStyle = '#00d68f';
    ctx.lineWidth = 2 / this.scale;
    if (isH) {
      ctx.beginPath();
      ctx.moveTo(wx, wy);        ctx.lineTo(wx, wy + WT);
      ctx.moveTo(wx + ww, wy);  ctx.lineTo(wx + ww, wy + WT);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(wx, wy);        ctx.lineTo(wx + WT, wy);
      ctx.moveTo(wx, wy + ww);  ctx.lineTo(wx + WT, wy + ww);
      ctx.stroke();
    }
  }

  // ─── Stair Drawing ────────────────────────────────────────
  _drawStairs(stair, isDark) {
    const ctx = this.ctx;
    const wPx = this.mToPix(stair.widthM || 1.0);
    const rPx = this.mToPix(stair.runM   || 3.0);
    const { x, y, steps = 14 } = stair;

    const stepDepthPx = rPx / steps;

    ctx.save();
    ctx.strokeStyle = isDark ? 'rgba(108,92,231,0.8)' : '#6c5ce7';
    ctx.fillStyle   = isDark ? 'rgba(108,92,231,0.08)' : 'rgba(108,92,231,0.06)';
    ctx.lineWidth   = 1 / this.scale;

    // Background
    ctx.fillRect(x, y, wPx, rPx);
    ctx.strokeRect(x, y, wPx, rPx);

    // Treads
    for (let i = 1; i < steps; i++) {
      const ty = y + i * stepDepthPx;
      ctx.beginPath();
      ctx.moveTo(x, ty);
      ctx.lineTo(x + wPx, ty);
      ctx.stroke();
    }

    // Direction arrow
    ctx.strokeStyle = isDark ? 'rgba(108,92,231,0.9)' : '#6c5ce7';
    ctx.lineWidth = 2 / this.scale;
    const mx = x + wPx / 2;
    ctx.beginPath();
    ctx.moveTo(mx, y + rPx - 10 / this.scale);
    ctx.lineTo(mx, y + 10 / this.scale);
    ctx.stroke();
    // Arrowhead
    const aw = 6 / this.scale;
    ctx.beginPath();
    ctx.moveTo(mx - aw, y + 20 / this.scale);
    ctx.lineTo(mx, y + 8 / this.scale);
    ctx.lineTo(mx + aw, y + 20 / this.scale);
    ctx.stroke();

    // "UP" label
    ctx.font = `600 ${Math.max(8, 10 / this.scale)}px JetBrains Mono, monospace`;
    ctx.fillStyle = isDark ? 'rgba(108,92,231,0.9)' : '#6c5ce7';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('UP', mx, y + rPx / 2);

    ctx.restore();
  }

  // ─── Room Label ───────────────────────────────────────────
  _drawRoomLabel(ctx, room, inX, inY, inW, inH, cfg, isDark) {
    const cx = inX + inW / 2;
    const cy = inY + inH / 2;
    const areaM2 = (this.pixToM(room.width) * this.pixToM(room.height)).toFixed(1);

    ctx.save();
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';

    // Room type icon
    if (inH > 50 && this.scale > 0.4) {
      ctx.font = `${Math.min(18, inH * 0.15)}px serif`;
      ctx.fillText(cfg.icon, cx, cy - (inH > 70 ? 14 : 0));
    }

    // Room name
    const nameFontSize = Math.max(7, Math.min(11, inW * 0.07));
    ctx.font      = `600 ${nameFontSize}px 'Inter', sans-serif`;
    ctx.fillStyle = isDark ? 'rgba(232,234,240,0.92)' : 'rgba(26,30,46,0.92)';
    const label   = room.label || cfg.label;
    ctx.fillText(
      label.length > 16 ? label.substring(0, 15) + '…' : label,
      cx,
      cy + (inH > 70 ? 4 : 0)
    );

    // Area
    if (inH > 55 && this.scale > 0.35) {
      const areaFontSize = Math.max(6, Math.min(9, inW * 0.045));
      ctx.font      = `500 ${areaFontSize}px 'JetBrains Mono', monospace`;
      ctx.fillStyle = isDark ? 'rgba(108,92,231,0.85)' : 'rgba(74,85,162,0.85)';
      ctx.fillText(`${areaM2} m²`, cx, cy + (inH > 70 ? 16 : 10));
    }

    ctx.restore();
  }

  // ─── Preview Room ─────────────────────────────────────────
  _drawPreviewRoom() {
    const ctx = this.ctx;
    const { x, y, w, h } = this.drawingRect;
    if (w < 1 || h < 1) return;

    const cfg = this._roomConfig(this.activeRoomType);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle   = this._zoneColor(cfg.zone) + '0.2)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#4a7fff';
    ctx.lineWidth   = 2 / this.scale;
    ctx.setLineDash([4 / this.scale, 4 / this.scale]);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Preview dimensions
    const wM = this.pixToM(w).toFixed(1);
    const hM = this.pixToM(h).toFixed(1);
    ctx.fillStyle    = '#4a7fff';
    ctx.font         = `700 ${10 / this.scale}px JetBrains Mono, monospace`;
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    if (w > 40 && h > 30) ctx.fillText(`${wM}m × ${hM}m`, x + w/2, y + h/2);
    ctx.restore();
  }

  // ─── Resize Handles ───────────────────────────────────────
  _drawResizeHandles(room) {
    const ctx = this.ctx;
    const { x, y, width: w, height: h } = room;
    const hs = 5 / this.scale;

    const points = [
      [x, y],       [x+w/2, y],   [x+w, y],
      [x, y+h/2],                  [x+w, y+h/2],
      [x, y+h],     [x+w/2, y+h], [x+w, y+h]
    ];

    ctx.fillStyle   = '#4a7fff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth   = 1.2 / this.scale;

    points.forEach(([hx, hy]) => {
      ctx.beginPath();
      ctx.rect(hx - hs, hy - hs, hs * 2, hs * 2);
      ctx.fill();
      ctx.stroke();
    });
  }

  // ─── Measure Line ────────────────────────────────────────
  _drawMeasureLine() {
    // Drawn in world space (inside the transform)
    const ctx = this.ctx;
    const p   = this.measurePoints[0];
    // We'd need mouse position here — draw placeholder
    ctx.fillStyle = 'rgba(74,127,255,0.7)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4 / this.scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // ─── Scale Bar + Compass (fixed position) ─────────────────
  _drawScaleBarAndCompass(isDark) {
    const ctx = this.ctx;
    const W   = this.W;
    const H   = this.H;

    // Scale bar
    Measurements.drawScaleBar(ctx, W - 200, H - 30, this.ppm);

    // Compass
    Measurements.drawCompass(ctx, 36, H - 60, 20);
  }

  // ═══════════════════════════════════════════════════════
  //  LAYER CONTROL
  // ═══════════════════════════════════════════════════════
  setLayer(id, visible) {
    this.layerState[id] = visible;
    this.requestRender();
  }

  // ═══════════════════════════════════════════════════════
  //  DATA I/O
  // ═══════════════════════════════════════════════════════
  loadData(data, project) {
    this.rooms   = data.rooms  || [];
    this.stairs  = data.stairs || [];
    this.project = project;
    this.selectedRoom = null;
    this.saveHistory();
    this.fitToView();
    Statistics.update(project, this.gridSize, this.UNITS_PER_M);
  }

  getData() {
    return { rooms: this.rooms, stairs: this.stairs };
  }

  // ═══════════════════════════════════════════════════════
  //  HISTORY
  // ═══════════════════════════════════════════════════════
  saveHistory() {
    const state = JSON.stringify({ rooms: this.rooms, stairs: this.stairs });
    this.history = this.history.slice(0, this.historyIndex + 1);
    this.history.push(state);
    if (this.history.length > 60) this.history.shift();
    this.historyIndex = this.history.length - 1;
  }

  undo() {
    if (this.historyIndex <= 0) return;
    this.historyIndex--;
    const s = JSON.parse(this.history[this.historyIndex]);
    this.rooms   = s.rooms   || [];
    this.stairs  = s.stairs  || [];
    this.selectedRoom = null;
    this._clearPropertiesPanel();
    Statistics.update(this.project, this.gridSize, this.UNITS_PER_M);
    this.requestRender();
  }

  redo() {
    if (this.historyIndex >= this.history.length - 1) return;
    this.historyIndex++;
    const s = JSON.parse(this.history[this.historyIndex]);
    this.rooms   = s.rooms   || [];
    this.stairs  = s.stairs  || [];
    this.selectedRoom = null;
    Statistics.update(this.project, this.gridSize, this.UNITS_PER_M);
    this.requestRender();
  }

  // ���══════════════════════════════════════════════════════
  //  PROPERTIES PANEL
  // ═══════════════════════════════════════════════════════
  _updatePropertiesPanel(room) {
    const panel = document.getElementById('propertiesPanel');
    if (!panel) return;

    const wM = this.pixToM(room.width).toFixed(2);
    const hM = this.pixToM(room.height).toFixed(2);
    const aM = (parseFloat(wM) * parseFloat(hM)).toFixed(2);

    const typeOptions = [
      'livingRoom','bedroom','kitchen','bathroom','dining',
      'office','garage','hallway','laundry','stairs'
    ].map(t => {
      const cfg = this._roomConfig(t);
      return `<option value="${t}" ${room.type === t ? 'selected' : ''}>${cfg.label}</option>`;
    }).join('');

    panel.innerHTML = `
      <div class="prop-field">
        <label>Room Name</label>
        <input type="text" value="${room.label || ''}"
          oninput="fp2d.selectedRoom.label=this.value;fp2d.requestRender()"/>
      </div>
      <div class="prop-field">
        <label>Type</label>
        <select onchange="fp2d.changeRoomType(this.value)">${typeOptions}</select>
      </div>
      <div class="prop-grid-2">
        <div class="prop-field">
          <label>Width (m)</label>
          <input type="number" step="0.1" min="0.5" value="${wM}"
            oninput="fp2d.setRoomDim('width',parseFloat(this.value))"/>
        </div>
        <div class="prop-field">
          <label>Depth (m)</label>
          <input type="number" step="0.1" min="0.5" value="${hM}"
            oninput="fp2d.setRoomDim('height',parseFloat(this.value))"/>
        </div>
      </div>
      <div class="prop-field">
        <label>Area: <strong style="color:var(--accent)">${aM} m²</strong></label>
      </div>
      <div class="prop-grid-2">
        <div class="prop-field">
          <label>X (m)</label>
          <input type="number" step="0.1" value="${this.pixToM(room.x).toFixed(2)}"
            oninput="fp2d.selectedRoom.x=fp2d.mToPix(parseFloat(this.value));fp2d.requestRender()"/>
        </div>
        <div class="prop-field">
          <label>Y (m)</label>
          <input type="number" step="0.1" value="${this.pixToM(room.y).toFixed(2)}"
            oninput="fp2d.selectedRoom.y=fp2d.mToPix(parseFloat(this.value));fp2d.requestRender()"/>
        </div>
      </div>
      <div class="prop-btn-row">
        <button class="prop-btn" onclick="fp2d.addDoorToSelected()">
          <i class="fas fa-door-open"></i> Door
        </button>
        <button class="prop-btn" onclick="fp2d.addWindowToSelected()">
          <i class="fas fa-border-none"></i> Window
        </button>
        <button class="prop-btn danger" onclick="fp2d._deleteSelected()">
          <i class="fas fa-trash"></i>
        </button>
      </div>
      <div style="font-size:0.68rem;color:var(--text-3);margin-top:0.4rem;">
        Doors: ${(room.doors||[]).length} &nbsp;|&nbsp; Windows: ${(room.windows||[]).length}
      </div>
    `;
  }

  _clearPropertiesPanel() {
    const panel = document.getElementById('propertiesPanel');
    if (panel) panel.innerHTML = `
      <div class="empty-panel-msg">
        <i class="fas fa-mouse-pointer"></i>
        <span>Select a room to edit</span>
      </div>`;
  }

  setRoomDim(prop, val) {
    if (!this.selectedRoom || isNaN(val) || val < 0.5) return;
    this.selectedRoom[prop] = this.mToPix(val);
    this.saveHistory();
    Statistics.update(this.project, this.gridSize, this.UNITS_PER_M);
    this.requestRender();
  }

  changeRoomType(type) {
    if (!this.selectedRoom) return;
    this.selectedRoom.type = type;
    this.selectedRoom.label = this._roomConfig(type).label;
    this._updatePropertiesPanel(this.selectedRoom);
    this.saveHistory();
    this.requestRender();
  }

  addDoorToSelected() {
    if (!this.selectedRoom) return;
    const door = { id: Date.now().toString(), wall: 'bottom', t: 0.5, widthM: 0.9, swing: 90 };
    this.selectedRoom.doors = this.selectedRoom.doors || [];
    this.selectedRoom.doors.push(door);
    this._updatePropertiesPanel(this.selectedRoom);
    this.saveHistory();
    this.requestRender();
  }

  addWindowToSelected() {
    if (!this.selectedRoom) return;
    const win = { id: Date.now().toString(), wall: 'top', t: 0.5, widthM: 1.2, sillM: 0.9 };
    this.selectedRoom.windows = this.selectedRoom.windows || [];
    this.selectedRoom.windows.push(win);
    this._updatePropertiesPanel(this.selectedRoom);
    this.saveHistory();
    this.requestRender();
  }

  _deleteSelected() {
    if (!this.selectedRoom) return;
    this.rooms = this.rooms.filter(r => r !== this.selectedRoom);
    const floor = this.project?.floors?.[window.currentFloorIndex || 0];
    if (floor) floor.rooms = floor.rooms.filter(r => r !== this.selectedRoom);
    this.selectedRoom = null;
    this._clearPropertiesPanel();
    this.saveHistory();
    Statistics.update(this.project, this.gridSize, this.UNITS_PER_M);
    this.requestRender();
  }

  // ── Context Menu ─────────────────────────────────────────
  _showContextMenu(screenX, screenY, room) {
    const menu = document.getElementById('contextMenu');
    if (!menu) return;
    menu.classList.remove('hidden');
    menu.style.left = screenX + 'px';
    menu.style.top  = screenY + 'px';
    menu._targetRoom = room;

    // Auto-close
    const close = (e) => {
      if (!menu.contains(e.target)) {
        menu.classList.add('hidden');
        document.removeEventListener('click', close);
      }
    };
    setTimeout(() => document.addEventListener('click', close), 0);
  }

  // ── Template Loader ───────────────────────────────────────
  loadTemplate(name) {
    this.rooms  = [];
    this.stairs = [];
    this.selectedRoom = null;

    const G = this.gridSize;
    const M = G * this.UNITS_PER_M; // 1 meter in px

    const templates = {
      studio: [
        { type:'livingRoom', label:'Living/Bed', w:8,  h:6 },
        { type:'kitchen',    label:'Kitchen',    w:4,  h:3, ox:8 },
        { type:'bathroom',   label:'Bathroom',   w:3,  h:3, ox:8, oy:3 }
      ],
      twobed: [
        { type:'livingRoom', label:'Living Room',  w:6, h:5 },
        { type:'kitchen',    label:'Kitchen',      w:4, h:5,  ox:6 },
        { type:'bedroom',    label:'Bedroom 1',    w:5, h:4,  oy:5 },
        { type:'bedroom',    label:'Bedroom 2',    w:5, h:4,  ox:5, oy:5 },
        { type:'bathroom',   label:'Bathroom',     w:3, h:3,  oy:9 },
        { type:'hallway',    label:'Hallway',      w:3, h:2,  ox:3, oy:9 }
      ],
      threebed: [
        { type:'livingRoom', label:'Living Room',  w:7, h:5 },
        { type:'dining',     label:'Dining',       w:4, h:3,  ox:7 },
        { type:'kitchen',    label:'Kitchen',      w:4, h:3,  ox:7, oy:3 },
        { type:'bedroom',    label:'Master',       w:5, h:4,  oy:5 },
        { type:'bathroom',   label:'En Suite',     w:3, h:3,  ox:5, oy:5 },
        { type:'bedroom',    label:'Bedroom 2',    w:4, h:4,  oy:9 },
        { type:'bedroom',    label:'Bedroom 3',    w:4, h:4,  ox:4, oy:9 },
        { type:'bathroom',   label:'Bathroom',     w:3, h:3,  ox:8, oy:9 },
        { type:'hallway',    label:'Hallway',      w:3, h:2,  oy:13 }
      ],
      bungalow: [
        { type:'livingRoom', label:'Living Room',  w:8, h:6 },
        { type:'kitchen',    label:'Kitchen',      w:5, h:4,  ox:8 },
        { type:'dining',     label:'Dining',       w:5, h:4,  ox:8, oy:4 },
        { type:'bedroom',    label:'Master Suite', w:6, h:5,  oy:6 },
        { type:'bedroom',    label:'Bedroom 2',    w:5, h:4,  oy:11 },
        { type:'bathroom',   label:'Bathroom',     w:4, h:4,  ox:6, oy:6 },
        { type:'bathroom',   label:'En Suite',     w:3, h:3,  ox:6, oy:10 },
        { type:'garage',     label:'Garage',       w:6, h:6,  ox:10 }
      ],
      villa: [
        { type:'livingRoom', label:'Grand Living',  w:10, h:7 },
        { type:'dining',     label:'Dining Room',   w:6,  h:4,  ox:10 },
        { type:'kitchen',    label:'Kitchen',       w:6,  h:4,  ox:10, oy:4 },
        { type:'bedroom',    label:'Master Suite',  w:6,  h:5,  oy:7 },
        { type:'bedroom',    label:'Bedroom 2',     w:5,  h:5,  ox:6,  oy:7 },
        { type:'bedroom',    label:'Bedroom 3',     w:5,  h:5,  ox:11, oy:7 },
        { type:'bedroom',    label:'Bedroom 4',     w:4,  h:4,  oy:12 },
        { type:'bathroom',   label:'Master Bath',   w:4,  h:4,  ox:6,  oy:12 },
        { type:'bathroom',   label:'Family Bath',   w:4,  h:4,  ox:10, oy:12 },
        { type:'office',     label:'Study',         w:4,  h:4,  ox:14, oy:7 },
        { type:'garage',     label:'Garage',        w:7,  h:6,  oy:16 },
        { type:'hallway',    label:'Entrance Hall', w:4,  h:3,  ox:4,  oy:16 }
      ]
    };

    const tmpl = templates[name];
    if (!tmpl) return;

    const BASE_X = M;
    const BASE_Y = M;

    tmpl.forEach(def => {
      const room = {
        id:      Date.now().toString() + Math.random(),
        type:    def.type,
        label:   def.label,
        x:       BASE_X + (def.ox || 0) * M,
        y:       BASE_Y + (def.oy || 0) * M,
        width:   def.w * M,
        height:  def.h * M,
        doors:   [],
        windows: [],
        floorIndex: 0
      };
      this.rooms.push(room);
    });

    this.fitToView();
    this.saveHistory();
    Statistics.update(this.project, this.gridSize, this.UNITS_PER_M);
    this.requestRender();
  }

  // ── Export PNG ────────────────────────────────────────────
  exportPNG() {
    const dpr = window.devicePixelRatio || 1;
    return this.canvas.toDataURL('image/png');
  }

  // ── Export SVG ────────────────────────────────────────────
  exportSVG() {
    const lines = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.W} ${this.H}">`
    ];

    this.rooms.forEach(room => {
      const { x, y, width: w, height: h } = room;
      const cx = x * this.scale + this.panX;
      const cy = y * this.scale + this.panY;
      const cw = w * this.scale;
      const ch = h * this.scale;
      const cfg = this._roomConfig(room.type);

      lines.push(`<rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" fill="${cfg.wallColor}33" stroke="${cfg.wallColor}" stroke-width="2"/>`);

      const wM = this.pixToM(w).toFixed(1);
      const hM = this.pixToM(h).toFixed(1);
      lines.push(`<text x="${cx+cw/2}" y="${cy+ch/2}" text-anchor="middle" font-family="Inter" font-size="11" fill="#e8eaf0">${room.label||cfg.label}</text>`);
      lines.push(`<text x="${cx+cw/2}" y="${cy+ch/2+14}" text-anchor="middle" font-family="monospace" font-size="9" fill="#8892aa">${wM}×${hM}m</text>`);
    });

    lines.push('</svg>');
    return lines.join('\n');
  }

}

window.FloorPlan2D = FloorPlan2D;