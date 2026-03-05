/**
 * floorplan3d.js — Complete 3D Floor Plan Renderer
 * Supports: exterior view, interior view, split view
 * Each instance targets a specific container + mode.
 */

'use strict';

class FloorPlan3D {

  constructor(containerId, mode = 'exterior') {
    this.containerId = containerId;
    this.mode        = mode; // 'exterior' | 'interior'
    this.container   = null;

    this.scene    = null;
    this.camera   = null;
    this.renderer = null;
    this._animId  = null;
    this._ro      = null;

    this.initialized = false;
    this.objects     = []; // all disposable scene objects

    // Orbit camera state
    this._sph    = { theta: 0.65, phi: 0.72, radius: 900 };
    this._target = new THREE.Vector3(0, 0, 0);
    this._drag   = { active: false, right: false, px: 0, py: 0 };

    // Walk-mode state (interior)
    this._walk = {
      active: false, yaw: 0, pitch: 0,
      pos: new THREE.Vector3(0, 165, 0),
      keys: {}, drag: false, px: 0, py: 0, speed: 180
    };

    // Toggles
    this.wireframe      = false;
    this.shadowsEnabled = true;
    this.renderStyle    = 'realistic';

    // Data
    this._rooms   = [];
    this._stairs  = [];
    this._fh      = 280; // floor height px
    this._fi      = 0;   // floor index
    this._gs      = 20;  // gridSize
    this._upm     = 5;   // units per metre
  }

  /* ═══════════════════════════════════════════
     UNIT HELPERS
  ═══════════════════════════════════════════ */
  get _scale() { return this._gs * this._upm; }
  _px2u(px)    { return px; }          // keep canvas px as Three units (1:1)

  /* ═══════════════════════════════════════════
     INIT
  ═══════════════════════════════════════════ */
  init() {
    if (!window.THREE) { console.error('[FloorPlan3D] THREE not loaded'); return; }
    if (this.initialized) return;

    this.container = document.getElementById(this.containerId);
    if (!this.container) {
      console.error('[FloorPlan3D] container not found:', this.containerId);
      return;
    }

    const W = this.container.clientWidth  || 800;
    const H = this.container.clientHeight || 600;

    /* Scene */
    this.scene = new THREE.Scene();
    this._applyBackground();

    /* Camera */
    this.camera = new THREE.PerspectiveCamera(45, W / H, 1, 10000);

    /* Renderer */
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(W, H);
    this.renderer.shadowMap.enabled = this.shadowsEnabled;
    this.renderer.shadowMap.type    = THREE.PCFSoftShadowMap;
    this.renderer.outputEncoding    = THREE.sRGBEncoding;
    this.renderer.toneMapping       = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.container.appendChild(this.renderer.domElement);

    this._setupLights();
    this._buildStaticScene();
    this._setupControls();
    this._updateCameraOrbit();

    /* Resize observer */
    this._ro = new ResizeObserver(() => this.onResize());
    this._ro.observe(this.container);

    this.initialized = true;
    this._animate();

    /* Hide any loading overlay */
    setTimeout(() => {
      const ov = this.container.querySelector('.three-loading, .loading-overlay');
      if (ov) ov.style.display = 'none';
      // Also try by id convention
      const byId = document.getElementById(this.containerId.replace('Container', 'Loading'));
      if (byId) byId.style.display = 'none';
    }, 300);
  }

  _applyBackground() {
    const dark = document.documentElement.getAttribute('data-theme') !== 'light';
    if (this.mode === 'exterior') {
      const c = dark ? 0x0d1525 : 0xbfd4ee;
      this.scene.background = new THREE.Color(c);
      this.scene.fog = new THREE.FogExp2(c, 0.00035);
    } else {
      this.scene.background = new THREE.Color(0x0a0e18);
      this.scene.fog = new THREE.Fog(0x0a0e18, 400, 1800);
    }
  }

  _setupLights() {
    const isInt = this.mode === 'interior';

    const amb = new THREE.AmbientLight(0xfff0dd, isInt ? 0.4 : 0.65);
    this.scene.add(amb);

    const hemi = new THREE.HemisphereLight(0xddeeff, 0x3d2510, isInt ? 0.15 : 0.4);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff8e7, isInt ? 0.25 : 1.3);
    sun.position.set(600, 900, 400);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near   = 1;
    sun.shadow.camera.far    = 4000;
    sun.shadow.camera.left   = -1200;
    sun.shadow.camera.right  =  1200;
    sun.shadow.camera.top    =  1200;
    sun.shadow.camera.bottom = -1200;
    sun.shadow.bias = -0.001;
    this.scene.add(sun);
    this._sun = sun;

    const fill = new THREE.DirectionalLight(0xaabfff, isInt ? 0.1 : 0.35);
    fill.position.set(-400, 500, -300);
    this.scene.add(fill);
  }

  _buildStaticScene() {
    if (this.mode === 'exterior') {
      /* Infinite ground */
      const gGeo = new THREE.PlaneGeometry(8000, 8000);
      const gMat = new THREE.MeshLambertMaterial({ color: 0x3a5e30 });
      const gnd  = new THREE.Mesh(gGeo, gMat);
      gnd.rotation.x = -Math.PI / 2;
      gnd.position.y = -2;
      gnd.receiveShadow = true;
      this.scene.add(gnd);

      /* Grid */
      const grid = new THREE.GridHelper(4000, 80, 0x2a4a22, 0x2a4a22);
      grid.position.y = -1;
      grid.material.opacity = 0.4;
      grid.material.transparent = true;
      this.scene.add(grid);
    } else {
      /* Interior: dark floor plane */
      const gGeo = new THREE.PlaneGeometry(4000, 4000);
      const gMat = new THREE.MeshLambertMaterial({ color: 0x111418 });
      const gnd  = new THREE.Mesh(gGeo, gMat);
      gnd.rotation.x = -Math.PI / 2;
      gnd.position.y = -3;
      gnd.receiveShadow = true;
      this.scene.add(gnd);
    }
  }

  /* ═══════════════════════════════════════════
     CONTROLS  (orbit + walk)
  ═══════════════════════════════════════════ */
  _setupControls() {
    const el = this.renderer.domElement;

    /* ── Orbit (exterior, or interior non-walk) ── */
    el.addEventListener('mousedown', e => {
      if (this.mode === 'interior' && this._walk.active) {
        this._walk.drag = true;
        this._walk.px = e.clientX; this._walk.py = e.clientY;
        return;
      }
      this._drag.active = true;
      this._drag.right  = e.button === 2;
      this._drag.px = e.clientX; this._drag.py = e.clientY;
    });

    window.addEventListener('mouseup', () => {
      this._drag.active = false;
      this._walk.drag   = false;
    });

    el.addEventListener('mousemove', e => {
      const dx = e.clientX - (this._drag.active ? this._drag.px : this._walk.px);
      const dy = e.clientY - (this._drag.active ? this._drag.py : this._walk.py);

      if (this.mode === 'interior' && this._walk.active && this._walk.drag) {
        this._walk.yaw   -= dx * 0.003;
        this._walk.pitch  = Math.max(-1.2, Math.min(1.2, this._walk.pitch - dy * 0.003));
        this._walk.px = e.clientX; this._walk.py = e.clientY;
        this._updateCameraWalk();
        return;
      }

      if (!this._drag.active) return;
      this._drag.px = e.clientX; this._drag.py = e.clientY;

      if (!this._drag.right) {
        this._sph.theta -= dx * 0.005;
        this._sph.phi    = Math.max(0.05, Math.min(Math.PI * 0.88, this._sph.phi + dy * 0.005));
      } else {
        const fwd   = new THREE.Vector3(Math.sin(this._sph.theta), 0, Math.cos(this._sph.theta));
        const right = new THREE.Vector3(Math.cos(this._sph.theta), 0, -Math.sin(this._sph.theta));
        this._target.addScaledVector(right,  dx * 0.5);
        this._target.addScaledVector(fwd,   -dy * 0.5);
      }
      this._updateCameraOrbit();
    });

    el.addEventListener('wheel', e => {
      e.preventDefault();
      this._sph.radius = Math.max(60, Math.min(5000, this._sph.radius + e.deltaY * 0.7));
      this._updateCameraOrbit();
    }, { passive: false });

    el.addEventListener('contextmenu', e => e.preventDefault());

    /* ── Walk keys (interior) ── */
    if (this.mode === 'interior') {
      window.addEventListener('keydown', e => { this._walk.keys[e.code] = true; });
      window.addEventListener('keyup',   e => { this._walk.keys[e.code] = false; });
    }
  }

  _updateCameraOrbit() {
    const { theta, phi, radius } = this._sph;
    const t = this._target;
    this.camera.position.set(
      t.x + radius * Math.sin(phi) * Math.sin(theta),
      t.y + radius * Math.cos(phi),
      t.z + radius * Math.sin(phi) * Math.cos(theta)
    );
    this.camera.lookAt(t);
  }

  _updateCameraWalk() {
    const { pos, yaw, pitch } = this._walk;
    this.camera.position.copy(pos);
    const dir = new THREE.Vector3(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch)
    );
    this.camera.lookAt(pos.clone().add(dir));
  }

  _tickWalk(dt) {
    const k = this._walk.keys;
    const sp = this._walk.speed * dt;
    const fwd   = new THREE.Vector3(Math.sin(this._walk.yaw), 0, Math.cos(this._walk.yaw));
    const right = new THREE.Vector3(Math.cos(this._walk.yaw), 0, -Math.sin(this._walk.yaw));

    if (k['KeyW'] || k['ArrowUp'])    this._walk.pos.addScaledVector(fwd,   sp);
    if (k['KeyS'] || k['ArrowDown'])  this._walk.pos.addScaledVector(fwd,  -sp);
    if (k['KeyA'] || k['ArrowLeft'])  this._walk.pos.addScaledVector(right, -sp);
    if (k['KeyD'] || k['ArrowRight']) this._walk.pos.addScaledVector(right,  sp);

    this._updateCameraWalk();
  }

  /* ═══════════════════════════════════════════
     BUILD  (called each time view becomes visible)
  ═══════════════════════════════════════════ */
  build(rooms, stairs = [], floorHeight = 280, floorIndex = 0) {
    if (!this.initialized) this.init();
    if (!this.scene) return;

    this._rooms  = rooms  || [];
    this._stairs = stairs || [];
    this._fh     = floorHeight;
    this._fi     = floorIndex;

    /* Clear old objects */
    this.objects.forEach(o => {
      this.scene.remove(o);
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
    this.objects = [];

    if (!this._rooms.length) return;

    const wh    = Math.min(floorHeight * 0.95, 260); // wall height
    const yBase = floorIndex * floorHeight;

    /* Centre the plan */
    const minX = Math.min(...this._rooms.map(r => r.x));
    const minZ = Math.min(...this._rooms.map(r => r.y));
    const maxX = Math.max(...this._rooms.map(r => r.x + r.width));
    const maxZ = Math.max(...this._rooms.map(r => r.y + r.height));
    const cx   = (minX + maxX) / 2;
    const cz   = (minZ + maxZ) / 2;

    /* Build rooms */
    for (const room of this._rooms) {
      this._buildRoom(room, yBase, cx, cz, wh);
    }

    /* Build stairs */
    for (const stair of this._stairs) {
      this._buildStairs(stair, yBase, cx, cz);
    }

    /* Exterior extras */
    if (this.mode === 'exterior') {
      this._buildRoof(minX - cx, minZ - cz, maxX - cx, maxZ - cz, yBase + wh);
      this._buildExteriorSlab(minX - cx, minZ - cz, maxX - cx, maxZ - cz, yBase);
    }

    /* Frame camera */
    const spanX  = maxX - minX;
    const spanZ  = maxZ - minZ;
    const span   = Math.max(spanX, spanZ);

    if (this.mode === 'exterior') {
      this._sph    = { theta: 0.65, phi: 0.68, radius: span * 1.6 };
      this._target = new THREE.Vector3(0, yBase + wh * 0.4, 0);
      this._updateCameraOrbit();
    } else {
      /* Interior: position camera inside, looking inward */
      this._walk.pos.set(0, yBase + 165, span * 0.35);
      this._walk.yaw = Math.PI;
      this._walk.pitch = -0.05;
      this._walk.active = true;
      this._updateCameraWalk();
    }
  }

  /* ═══════════════════════════════════════════
     ROOM
  ═══════════════════════════════════════════ */
  _buildRoom(room, yBase, cx, cz, wh) {
    const { x, y, width: rw, height: rh } = room;
    const wt  = 13;
    const cfg = this._roomCfg(room.type);
    const isInt = this.mode === 'interior';

    /* Floor */
    const floorMat = new THREE.MeshLambertMaterial({ color: cfg.floor });
    const floorGeo = new THREE.BoxGeometry(rw - wt * 2, 7, rh - wt * 2);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(x + rw / 2 - cx, yBase - 3.5, y + rh / 2 - cz);
    floorMesh.receiveShadow = true;
    this._add(floorMesh);

    /* Ceiling — hidden on top floor in interior mode */
    if (!isInt) {
      const ceilMat  = new THREE.MeshLambertMaterial({ color: 0xf6f6f4 });
      const ceilGeo  = new THREE.BoxGeometry(rw - wt * 2, 5, rh - wt * 2);
      const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
      ceilMesh.position.set(x + rw / 2 - cx, yBase + wh + 2, y + rh / 2 - cz);
      this._add(ceilMesh);
    } else {
      /* Interior ceiling plane */
      const cMat  = new THREE.MeshLambertMaterial({ color: 0xf0eeea, side: THREE.DoubleSide });
      const cMesh = new THREE.Mesh(new THREE.PlaneGeometry(rw - wt * 2, rh - wt * 2), cMat);
      cMesh.rotation.x = Math.PI / 2;
      cMesh.position.set(x + rw / 2 - cx, yBase + wh - 1, y + rh / 2 - cz);
      this._add(cMesh);

      /* Room point light */
      const pl = new THREE.PointLight(0xfff4dc, 0.7, Math.max(rw, rh) * 1.6);
      pl.position.set(x + rw / 2 - cx, yBase + wh * 0.82, y + rh / 2 - cz);
      this._add(pl);
    }

    /* 4 walls */
    const wallMat  = new THREE.MeshLambertMaterial({
      color:       isInt ? cfg.wall : 0xddd8d0,
      side:        THREE.DoubleSide,
      transparent: isInt ? false : false
    });

    const wallDefs = [
      { pos: [x + rw / 2 - cx, yBase + wh / 2, y - cz],          sz: [rw, wh, wt], side: 'top'    },
      { pos: [x + rw / 2 - cx, yBase + wh / 2, y + rh - cz],     sz: [rw, wh, wt], side: 'bottom' },
      { pos: [x - cx,           yBase + wh / 2, y + rh / 2 - cz], sz: [wt, wh, rh], side: 'left'   },
      { pos: [x + rw - cx,      yBase + wh / 2, y + rh / 2 - cz], sz: [wt, wh, rh], side: 'right'  }
    ];

    for (const wd of wallDefs) {
      const wGeo  = new THREE.BoxGeometry(...wd.sz);
      const wMesh = new THREE.Mesh(wGeo, wallMat.clone());
      wMesh.position.set(...wd.pos);
      wMesh.castShadow    = true;
      wMesh.receiveShadow = true;
      this._add(wMesh);
    }

    /* Doors & windows */
    for (const door of room.doors || []) this._buildDoor(door, room, yBase, cx, cz, wh, wt);
    for (const win  of room.windows || []) this._buildWindow(win, room, yBase, cx, cz, wh, wt);

    /* Label sprite */
    this._addLabel(room, yBase, cx, cz, wh);

    /* Decor */
    this._addDecor(room, yBase, cx, cz, wh, wt);
  }

  /* ═══════════════════════════════════════════
     DOOR
  ═══════════════════════════════════════════ */
  _buildDoor(door, room, yBase, cx, cz, wh, wt) {
    const { x, y, width: rw, height: rh } = room;
    const dw = door.width || 80;
    const dh = Math.min(220, wh - 10);
    const t  = door.t ?? 0.5;

    const dMat = new THREE.MeshLambertMaterial({ color: this.mode === 'interior' ? 0x6b4c2a : 0x3d2510 });
    const fMat = new THREE.MeshLambertMaterial({ color: 0x2a1a08 });
    const hMat = new THREE.MeshLambertMaterial({ color: 0xd4af37 });

    let px, pz, ns;
    switch (door.wall) {
      case 'top':    px = x + t * rw - cx; pz = y - cz;       ns = true;  break;
      case 'bottom': px = x + t * rw - cx; pz = y + rh - cz;  ns = true;  break;
      case 'left':   px = x - cx;           pz = y + t * rh - cz; ns = false; break;
      case 'right':  px = x + rw - cx;      pz = y + t * rh - cz; ns = false; break;
      default: return;
    }

    /* Door panel */
    const dGeo = new THREE.BoxGeometry(ns ? dw : wt + 4, dh, ns ? wt + 4 : dw);
    const dMsh = new THREE.Mesh(dGeo, dMat);
    dMsh.position.set(px, yBase + dh / 2, pz);
    dMsh.castShadow = true;
    this._add(dMsh);

    /* Top frame */
    const fGeo = new THREE.BoxGeometry(ns ? dw + 10 : wt + 6, 10, ns ? wt + 6 : dw + 10);
    const fMsh = new THREE.Mesh(fGeo, fMat);
    fMsh.position.set(px, yBase + dh + 5, pz);
    this._add(fMsh);

    /* Handle */
    const hMsh = new THREE.Mesh(new THREE.SphereGeometry(5, 8, 8), hMat);
    hMsh.position.set(px + (ns ? dw * 0.37 : 0), yBase + 105, pz + (ns ? 0 : dw * 0.37));
    this._add(hMsh);
  }

  /* ═══════════════════════════════════════════
     WINDOW
  ═══════════════════════════════════════════ */
  _buildWindow(win, room, yBase, cx, cz, wh, wt) {
    const { x, y, width: rw, height: rh } = room;
    const ww  = win.width || 100;
    const wh2 = 105;
    const sl  = 88;
    const t   = win.t ?? 0.5;

    const gMat = new THREE.MeshLambertMaterial({ color: 0x88ccff, transparent: true, opacity: 0.35 });
    const fMat = new THREE.MeshLambertMaterial({ color: 0xe0e0e0 });

    let px, pz, ns;
    switch (win.wall) {
      case 'top':    px = x + t * rw - cx; pz = y - cz;       ns = true;  break;
      case 'bottom': px = x + t * rw - cx; pz = y + rh - cz;  ns = true;  break;
      case 'left':   px = x - cx;           pz = y + t * rh - cz; ns = false; break;
      case 'right':  px = x + rw - cx;      pz = y + t * rh - cz; ns = false; break;
      default: return;
    }

    /* Glass */
    const gGeo = new THREE.BoxGeometry(ns ? ww : wt + 4, wh2, ns ? wt + 4 : ww);
    const gMsh = new THREE.Mesh(gGeo, gMat);
    gMsh.position.set(px, yBase + sl + wh2 / 2, pz);
    this._add(gMsh);

    /* Horizontal frame bars */
    for (const fy of [yBase + sl, yBase + sl + wh2]) {
      const bGeo = new THREE.BoxGeometry(ns ? ww + 10 : wt + 6, 6, ns ? wt + 6 : ww + 10);
      const bMsh = new THREE.Mesh(bGeo, fMat);
      bMsh.position.set(px, fy, pz);
      this._add(bMsh);
    }

    /* Vertical centre divider */
    const cGeo = new THREE.BoxGeometry(ns ? 5 : wt + 4, wh2, ns ? wt + 4 : 5);
    const cMsh = new THREE.Mesh(cGeo, fMat);
    cMsh.position.set(px, yBase + sl + wh2 / 2, pz);
    this._add(cMsh);
  }

  /* ═══════════════════════════════════════════
     ROOF  (exterior only)
  ═══════════════════════════════════════════ */
  _buildRoof(minX, minZ, maxX, maxZ, baseY) {
    const W  = maxX - minX;
    const D  = maxZ - minZ;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const rh = W * 0.22 + 30;

    const tilesMat = new THREE.MeshLambertMaterial({ color: 0x7a3b10, side: THREE.DoubleSide });
    const gableMat = new THREE.MeshLambertMaterial({ color: 0xc8aa88, side: THREE.DoubleSide });

    /* Two sloped panels */
    const halfW    = W / 2;
    const slopeLen = Math.sqrt(halfW * halfW + rh * rh);
    const angle    = Math.atan2(rh, halfW);

    for (const s of [-1, 1]) {
      const geo = new THREE.BoxGeometry(slopeLen, D, 12);
      const msh = new THREE.Mesh(geo, tilesMat);
      msh.position.set(cx + s * halfW / 2, baseY + rh / 2, cz);
      msh.rotation.z = s * angle;
      msh.castShadow    = true;
      msh.receiveShadow = true;
      this._add(msh);
    }

    /* Gable triangles */
    for (const gz of [minZ, maxZ]) {
      const shape = new THREE.Shape();
      shape.moveTo(minX, 0);
      shape.lineTo(maxX, 0);
      shape.lineTo(cx,   rh);
      shape.closePath();
      const geo = new THREE.ShapeGeometry(shape);
      const msh = new THREE.Mesh(geo, gableMat);
      msh.position.set(0, baseY, gz);
      this._add(msh);
    }

    /* Ridge */
    const rGeo = new THREE.BoxGeometry(10, D, 16);
    const ridge = new THREE.Mesh(rGeo, new THREE.MeshLambertMaterial({ color: 0x5a2808 }));
    ridge.rotation.x = Math.PI / 2;
    ridge.position.set(cx, baseY + rh, cz);
    this._add(ridge);

    /* Fascia boards */
    for (const gz of [minZ - 8, maxZ + 8]) {
      const fGeo = new THREE.BoxGeometry(W + 20, 14, 10);
      const fMsh = new THREE.Mesh(fGeo, new THREE.MeshLambertMaterial({ color: 0x8e6030 }));
      fMsh.position.set(cx, baseY + 6, gz);
      this._add(fMsh);
    }
  }

  /* Exterior foundation slab */
  _buildExteriorSlab(minX, minZ, maxX, maxZ, baseY) {
    const W  = maxX - minX;
    const D  = maxZ - minZ;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;

    const sGeo = new THREE.BoxGeometry(W + 20, 8, D + 20);
    const sMat = new THREE.MeshLambertMaterial({ color: 0xb8b0a8 });
    const sMsh = new THREE.Mesh(sGeo, sMat);
    sMsh.position.set(cx, baseY - 4, cz);
    sMsh.receiveShadow = true;
    this._add(sMsh);
  }

  /* ═══════════════════════════════════════════
     STAIRS
  ═══════════════════════════════════════════ */
  _buildStairs(stair, yBase, cx, cz) {
    const steps = stair.steps || 14;
    const sw    = stair.width  || 100;
    const sd    = (stair.height || 200) / steps;
    const sh    = 260 / steps;
    const mat   = new THREE.MeshLambertMaterial({ color: 0xccc0a0 });
    const sMat  = new THREE.MeshLambertMaterial({ color: 0x8b7250 });

    for (let i = 0; i < steps; i++) {
      const geo = new THREE.BoxGeometry(sw, sh + 1, sd);
      const msh = new THREE.Mesh(geo, mat);
      msh.position.set(stair.x + sw / 2 - cx, yBase + sh / 2 + i * sh, stair.y + sd / 2 + i * sd - cz);
      msh.castShadow = true;
      this._add(msh);
    }

    /* Simple handrail post at every 3rd step */
    for (let i = 0; i < steps; i += 3) {
      const ph = sh * i + 30;
      const pGeo = new THREE.BoxGeometry(6, ph, 6);
      const pMsh = new THREE.Mesh(pGeo, sMat);
      pMsh.position.set(stair.x + 8 - cx, yBase + ph / 2 + i * sh, stair.y + sd * i - cz);
      this._add(pMsh);
    }

    /* Top handrail bar */
    const brGeo = new THREE.BoxGeometry(8, sw, 8);
    const brMsh = new THREE.Mesh(brGeo, sMat);
    brMsh.rotation.z = -Math.atan2(sh, sd);
    brMsh.position.set(stair.x + 8 - cx, yBase + sh * steps * 0.5, stair.y + sd * steps * 0.5 - cz);
    this._add(brMsh);
  }

  /* ═══════════════════════════════════════════
     ROOM LABEL  (canvas sprite)
  ═══════════════════════════════════════════ */
  _addLabel(room, yBase, cx, cz, wh) {
    const cv  = document.createElement('canvas');
    cv.width  = 256; cv.height = 64;
    const ctx = cv.getContext('2d');

    ctx.fillStyle = this.mode === 'interior' ? 'rgba(20,28,50,0.85)' : 'rgba(255,255,255,0.88)';
    ctx.beginPath(); ctx.roundRect(2, 2, 252, 60, 10); ctx.fill();

    ctx.fillStyle = this.mode === 'interior' ? '#c8d8ff' : '#1e293b';
    ctx.font = 'bold 17px Inter, Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(room.label || room.type || 'Room', 128, 32);

    const tex = new THREE.CanvasTexture(cv);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    spr.position.set(room.x + room.width / 2 - cx, yBase + wh * 0.55 + 28, room.y + room.height / 2 - cz);
    spr.scale.set(120, 30, 1);
    this._add(spr);
  }

  /* ═══════════════════════════════════════════
     ROOM CONFIGS
  ═══════════════════════════════════════════ */
  _roomCfg(type) {
    const map = {
      livingRoom:  { wall: 0xf0e8dc, floor: 0xc8a060 },
      bedroom:     { wall: 0xeae4f0, floor: 0x806040 },
      kitchen:     { wall: 0xf0f0e8, floor: 0xc8c8b8 },
      bathroom:    { wall: 0xe0f0f0, floor: 0xb0c8c8 },
      dining:      { wall: 0xf0e8dc, floor: 0xb89060 },
      office:      { wall: 0xe8eaf0, floor: 0x909080 },
      garage:      { wall: 0xe0e0e0, floor: 0xa0a0a0 },
      laundry:     { wall: 0xe8e8f0, floor: 0xb0b0c0 },
      hallway:     { wall: 0xf0f0ec, floor: 0xc0beb4 },
      storage:     { wall: 0xe8e8e8, floor: 0xa8a8a0 },
    };
    return map[type] || { wall: 0xf0ede8, floor: 0xb8b0a0 };
  }

  /* ═══════════════════════════════════════════
     ROOM DECOR
  ═══════════════════════════════════════════ */
  _addDecor(room, yBase, cx, cz, wh, wt) {
    switch (room.type) {
      case 'bedroom':    this._decorBed(room, yBase, cx, cz, wt); break;
      case 'livingRoom': this._decorLiving(room, yBase, cx, cz, wt); break;
      case 'kitchen':    this._decorKitchen(room, yBase, cx, cz, wt); break;
      case 'bathroom':   this._decorBath(room, yBase, cx, cz, wt); break;
      case 'dining':     this._decorDining(room, yBase, cx, cz, wt); break;
      case 'office':     this._decorOffice(room, yBase, cx, cz, wt); break;
    }
  }

  _decorBed(room, yBase, cx, cz, wt) {
    const { x, y, width: rw, height: rh } = room;
    const bw = Math.min(160, rw - wt * 2 - 20);
    const bh = Math.min(210, rh - wt * 2 - 20);
    const bx = x + rw / 2 - cx;
    const bz = y + rh * 0.38 - cz;

    this._box(bw, 24, bh, 0x5d4037, bx, yBase + 12, bz);           // frame
    this._box(bw - 8, 18, bh - 18, 0xf5f5dc, bx, yBase + 30, bz + 5); // mattress
    for (const s of [-1, 1])
      this._box(bw * 0.36, 7, 28, 0xffffff, bx + s * bw * 0.18, yBase + 44, bz - bh / 2 + 22); // pillows
    this._box(bw, 55, 10, 0x4e342e, bx, yBase + 48, y + wt + 5 - cz); // headboard
    for (const s of [-1, 1]) {
      this._box(30, 44, 30, 0x6b4c28, bx + s * (bw / 2 + 18), yBase + 22, bz - bh / 2 + 15); // nightstand
      this._box(10, 5, 10, 0xe8e8e0, bx + s * (bw / 2 + 18), yBase + 46, bz - bh / 2 + 15);   // lamp base
    }
  }

  _decorLiving(room, yBase, cx, cz, wt) {
    const { x, y, width: rw, height: rh } = room;
    const sw = Math.min(210, rw - wt * 2 - 20);
    const sx = x + rw / 2 - cx;
    const sz = y + wt + 38 - cz;

    this._box(sw, 36, 72, 0x4a6db5, sx, yBase + 18, sz);              // sofa base
    this._box(sw, 46, 18, 0x3a5ca3, sx, yBase + 54, sz - 27);         // back
    for (const s of [-1, 1])
      this._box(18, 50, 72, 0x3a5ca3, sx + s * (sw / 2 + 9), yBase + 36, sz); // armrests
    for (let i = 0; i < 3; i++)
      this._box(sw / 3 - 8, 13, 36, 0x6080c8, sx + (i - 1) * (sw / 3), yBase + 48, sz - 10); // cushions

    if (rh > 250) {
      this._box(sw * 0.5, 10, 56, 0x8b6914, sx, yBase + 35, sz + 75); // coffee table
    }

    /* TV */
    const tvZ = y + rh - wt - 16 - cz;
    this._box(sw * 0.65, 42, 32, 0x222222, sx, yBase + 21, tvZ);   // unit
    this._box(sw * 0.55, 68, 6,  0x111111, sx, yBase + 72, tvZ);   // screen
  }

  _decorKitchen(room, yBase, cx, cz, wt) {
    const { x, y, width: rw, height: rh } = room;
    const cw = rw * 0.65;
    const kx = x + cw / 2 - cx;
    const kz = y + wt + 30 - cz;

    this._box(cw, 88, 58, 0xf5e6c8, kx, yBase + 44, kz);    // counter
    this._box(cw + 4, 6, 64, 0x888888, kx, yBase + 90, kz); // countertop
    this._box(cw, 70, 32, 0xeedad0, kx, yBase + 170, kz - 15); // wall cabinets

    /* Sink */
    this._box(55, 5, 46, 0xcccccc, kx + cw * 0.2, yBase + 94, kz);
    const tapG = new THREE.CylinderGeometry(3, 3, 28, 8);
    const tap  = new THREE.Mesh(tapG, new THREE.MeshLambertMaterial({ color: 0xaaaaaa }));
    tap.position.set(kx + cw * 0.2, yBase + 110, kz - 7);
    this._add(tap);

    /* Cooktop */
    this._box(62, 4, 56, 0x1a1a1a, kx - cw * 0.3, yBase + 93, kz);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const bg = new THREE.CylinderGeometry(8, 8, 3, 12);
      const bm = new THREE.Mesh(bg, new THREE.MeshLambertMaterial({ color: 0x2a2a2a }));
      bm.position.set(kx - cw * 0.3 + a * 14, yBase + 96, kz + b * 14);
      this._add(bm);
    }

    /* Fridge */
    if (rw > 200 || rh > 200)
      this._box(65, 185, 62, 0xd0d0d0, x + rw - wt - 32 - cx, yBase + 92, y + rh / 2 - cz);
  }

  _decorBath(room, yBase, cx, cz, wt) {
    const { x, y, width: rw, height: rh } = room;

    /* Toilet */
    this._box(38, 42, 52, 0xf8f8f8, x + rw / 2 - cx, yBase + 21, y + wt + 26 - cz);
    this._box(36, 5, 46,  0xeeeeee, x + rw / 2 - cx, yBase + 44, y + wt + 26 - cz);
    this._box(36, 34, 18, 0xf8f8f8, x + rw / 2 - cx, yBase + 54, y + wt + 8 - cz);

    /* Tub / shower */
    if (rw > 180 || rh > 180) {
      const tx = x + rw - wt - 38 - cx;
      const tz = y + rh / 2 - cz;
      this._box(74, 28, 128, 0xe0f0ff, tx, yBase + 14, tz);
      this._box(82, 6,  136, 0xbbd0e8, tx, yBase + 28, tz);
    }

    /* Vanity + sink + mirror */
    this._box(60, 82, 44, 0xd8cbb0, x + 30 - cx, yBase + 41, y + rh - wt - 22 - cz);
    this._box(52, 14, 38, 0xf8f8f8, x + 26 - cx, yBase + 85, y + rh - wt - 19 - cz);
    this._box(55, 66, 4,  0x99bbdd, x + 27 - cx, yBase + 145, y + rh - wt - 3 - cz);
  }

  _decorDining(room, yBase, cx, cz, wt) {
    const { x, y, width: rw, height: rh } = room;
    const rx = x + rw / 2 - cx;
    const rz = y + rh / 2 - cz;
    const tw = Math.min(130, rw - wt * 2 - 40);
    const td = Math.min(85,  rh - wt * 2 - 40);

    this._box(tw, 10, td, 0x8b6914, rx, yBase + 76, rz); // table top
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const lG = new THREE.CylinderGeometry(5, 5, 76, 8);
      const lM = new THREE.Mesh(lG, new THREE.MeshLambertMaterial({ color: 0x7a5a10 }));
      lM.position.set(rx + a * tw * 0.38, yBase + 38, rz + b * td * 0.34);
      this._add(lM);
    }

    const cMat = new THREE.MeshLambertMaterial({ color: 0x6b4f1a });
    for (const [cx2, cz2] of [[rx, rz - td / 2 - 33], [rx, rz + td / 2 + 33],
                               [rx - tw / 2 - 33, rz], [rx + tw / 2 + 33, rz]]) {
      this._box(34, 6,  34, 0x6b4f1a, cx2, yBase + 46, cz2);
      this._box(34, 40, 6,  0x5a3e15, cx2, yBase + 68, cz2 + (cz2 < rz ? 14 : -14));
    }
  }

  _decorOffice(room, yBase, cx, cz, wt) {
    const { x, y, width: rw, height: rh } = room;
    const dw = Math.min(165, rw - wt * 2 - 10);
    const dx = x + rw / 2 - cx;
    const dz = y + wt + 42 - cz;

    this._box(dw, 8, 70, 0x9e8060, dx, yBase + 78, dz);
    for (const s of [-1, 1])
      this._box(6, 78, 6, 0x7a6040, dx + s * (dw / 2 - 5), yBase + 39, dz);

    this._box(46, 8,  46, 0x2d2d4e, dx, yBase + 55, dz + 62); // chair seat
    this._box(46, 52, 6,  0x252540, dx, yBase + 82, dz + 82); // chair back

    this._box(6, 55, 82, 0x111111, dx, yBase + 115, dz - 12); // monitor
    this._box(5, 4,  66, 0x333333, dx, yBase + 84,  dz + 6);  // keyboard
  }

  /* ═══════════════════════════════════════════
     HELPERS
  ═══════════════════════════════════════════ */
  _box(w, h, d, color, px, py, pz) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat = new THREE.MeshLambertMaterial({ color });
    const msh = new THREE.Mesh(geo, mat);
    msh.position.set(px, py, pz);
    msh.castShadow    = true;
    msh.receiveShadow = true;
    this._add(msh);
    return msh;
  }

  _add(obj) {
    this.scene.add(obj);
    this.objects.push(obj);
  }

  /* ═══════════════════════════════════════════
     ANIMATION LOOP
  ═══════════════════════════════════════════ */
  _animate() {
    this._animId  = requestAnimationFrame(() => this._animate());
    const now     = performance.now();
    const dt      = Math.min((now - (this._lastT || now)) / 1000, 0.05);
    this._lastT   = now;

    if (this.mode === 'interior' && this._walk.active) this._tickWalk(dt);
    if (this.renderer && this.scene && this.camera) this.renderer.render(this.scene, this.camera);
  }

  /* ═══════════════════════════════════════════
     PUBLIC API
  ═══════════════════════════════════════════ */
  onResize() {
    if (!this.container || !this.camera || !this.renderer) return;
    const W = this.container.clientWidth;
    const H = this.container.clientHeight;
    if (!W || !H) return;
    this.camera.aspect = W / H;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(W, H);
  }

  resetCamera() {
    if (this.mode === 'interior') {
      this._walk.pos.set(0, 165, 300);
      this._walk.yaw   = Math.PI;
      this._walk.pitch = 0;
      this._updateCameraWalk();
    } else {
      this._sph    = { theta: 0.65, phi: 0.68, radius: 900 };
      this._target = new THREE.Vector3(0, 0, 0);
      this._updateCameraOrbit();
    }
  }

  toggleWireframe() {
    this.wireframe = !this.wireframe;
    this.scene.traverse(obj => {
      if (obj.isMesh) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => { m.wireframe = this.wireframe; });
        else if (obj.material) obj.material.wireframe = this.wireframe;
      }
    });
  }

  toggleShadows() {
    this.shadowsEnabled = !this.shadowsEnabled;
    this.renderer.shadowMap.enabled = this.shadowsEnabled;
    this.scene.traverse(obj => {
      if (obj.isMesh) { obj.castShadow = this.shadowsEnabled; obj.receiveShadow = this.shadowsEnabled; }
    });
  }

  setRenderStyle(style) {
    this.renderStyle = style;
    const bg = { realistic: (this.mode === 'exterior' ? 0xbfd4ee : 0x0a0e18), blueprint: 0x081428, sketch: 0xf8f8f4, night: 0x050810 };
    const col = new THREE.Color(bg[style] || bg.realistic);
    this.scene.background = col;
    if (this.scene.fog) this.scene.fog.color = col;

    if (style === 'blueprint') {
      this.scene.traverse(obj => {
        if (obj.isMesh) obj.material = new THREE.MeshBasicMaterial({ color: 0x3377ff, wireframe: true });
      });
    }
  }

  dispose() {
    if (this._animId) cancelAnimationFrame(this._animId);
    if (this._ro)    this._ro.disconnect();
    this.objects.forEach(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (Array.isArray(o.material)) o.material.forEach(m => m.dispose()); else o.material.dispose(); }
    });
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
    this.initialized = false;
  }
}

/* Global instances — created by architect.js */
var fp3dExterior, fp3dInterior;