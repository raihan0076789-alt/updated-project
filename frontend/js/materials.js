/**
 * materials.js
 * Manages material presets for walls and floors.
 * Returns Three.js MeshStandardMaterial configs and CSS colors
 * for 2D rendering.
 */

'use strict';

const Materials = (() => {

  // ── Wall Material Presets ────────────────────────────────
  const WALL_PRESETS = {
    concrete: {
      name: 'Concrete',
      color2d: '#374151',
      hatch: 'diagonal',
      three: { color: 0x4a5568, roughness: 0.9, metalness: 0.0 },
      gradient: ['#2d3748', '#4a5568'],
      thickness: 0.20  // meters
    },
    brick: {
      name: 'Brick',
      color2d: '#92400e',
      hatch: 'horizontal',
      three: { color: 0x7c4a2a, roughness: 0.95, metalness: 0.0 },
      gradient: ['#7c3a2a', '#9b5a3a'],
      thickness: 0.23
    },
    timber: {
      name: 'Timber Frame',
      color2d: '#78350f',
      hatch: 'cross',
      three: { color: 0x6b4226, roughness: 0.85, metalness: 0.0 },
      gradient: ['#5c3418', '#7a4e2a'],
      thickness: 0.175
    },
    steel: {
      name: 'Steel Frame',
      color2d: '#1f2937',
      hatch: 'dots',
      three: { color: 0x374151, roughness: 0.3, metalness: 0.8 },
      gradient: ['#111827', '#374151'],
      thickness: 0.10
    },
    glass: {
      name: 'Glass Curtain',
      color2d: '#0ea5e9',
      hatch: 'none',
      three: { color: 0x7dd3fc, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.4 },
      gradient: ['#0284c7', '#38bdf8'],
      thickness: 0.05
    }
  };

  // ── Floor Material Presets ────────────────────────────────
  const FLOOR_PRESETS = {
    hardwood: {
      name: 'Hardwood',
      color2d: '#d4a877',
      pattern: 'plank',
      three: { color: 0xb8875e, roughness: 0.6, metalness: 0.05 },
      gradient: ['#8b5e3c', '#c49a6c']
    },
    tile: {
      name: 'Ceramic Tile',
      color2d: '#e5e7eb',
      pattern: 'grid',
      three: { color: 0xd1d5db, roughness: 0.4, metalness: 0.05 },
      gradient: ['#9ca3af', '#e5e7eb']
    },
    marble: {
      name: 'Marble',
      color2d: '#f1f5f9',
      pattern: 'marble',
      three: { color: 0xe8ecf0, roughness: 0.2, metalness: 0.15 },
      gradient: ['#cbd5e1', '#f1f5f9']
    },
    concrete: {
      name: 'Polished Concrete',
      color2d: '#6b7280',
      pattern: 'plain',
      three: { color: 0x6b7280, roughness: 0.5, metalness: 0.1 },
      gradient: ['#4b5563', '#9ca3af']
    },
    carpet: {
      name: 'Carpet',
      color2d: '#7c3aed',
      pattern: 'dots',
      three: { color: 0x6d28d9, roughness: 0.98, metalness: 0.0 },
      gradient: ['#5b21b6', '#8b5cf6']
    }
  };

  // ── Active selection ──────────────────────────────────────
  let activeWall  = 'concrete';
  let activeFloor = 'hardwood';

  function setWallMaterial(key) {
    if (!WALL_PRESETS[key]) return;
    activeWall = key;
    updateMaterialPreview();
    dispatchChange();
  }

  function setFloorMaterial(key) {
    if (!FLOOR_PRESETS[key]) return;
    activeFloor = key;
    updateMaterialPreview();
    dispatchChange();
  }

  function getWall()  { return WALL_PRESETS[activeWall]; }
  function getFloor() { return FLOOR_PRESETS[activeFloor]; }
  function getWallKey()  { return activeWall; }
  function getFloorKey() { return activeFloor; }

  // ── Preview bar ───────────────────────────────────────────
  function updateMaterialPreview() {
    const el = document.getElementById('materialPreview');
    if (!el) return;
    const w = WALL_PRESETS[activeWall];
    const f = FLOOR_PRESETS[activeFloor];
    el.innerHTML = `
      <div class="material-preview-fill" style="
        background: linear-gradient(90deg, ${w.gradient[0]} 0%, ${w.gradient[1]} 50%, ${f.gradient[0]} 50%, ${f.gradient[1]} 100%);
        height: 6px; border-radius: 3px;
      "></div>
      <div style="display:flex;justify-content:space-between;font-size:0.62rem;color:var(--text-3);padding:0.2rem 0;">
        <span>${w.name}</span><span>${f.name}</span>
      </div>
    `;
  }

  // ── Change callbacks ──────────────────────────────────────
  const callbacks = [];
  function onChange(fn) { callbacks.push(fn); }
  function dispatchChange() { callbacks.forEach(fn => fn(activeWall, activeFloor)); }

  /**
   * Apply wall material hatch pattern to canvas context
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x @param {number} y @param {number} w @param {number} h
   */
  function applyWallHatch(ctx, x, y, w, h) {
    const preset = getWall();
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth   = 0.8;

    switch (preset.hatch) {
      case 'diagonal':
        for (let i = -h; i < w + h; i += 5) {
          ctx.beginPath();
          ctx.moveTo(x + i, y);
          ctx.lineTo(x + i - h, y + h);
          ctx.stroke();
        }
        break;

      case 'horizontal':
        for (let yi = y; yi < y + h; yi += 4) {
          ctx.beginPath();
          ctx.moveTo(x, yi);
          ctx.lineTo(x + w, yi);
          ctx.stroke();
        }
        break;

      case 'cross':
        for (let xi = x; xi < x + w; xi += 6) {
          ctx.beginPath(); ctx.moveTo(xi, y); ctx.lineTo(xi, y + h); ctx.stroke();
        }
        for (let yi = y; yi < y + h; yi += 6) {
          ctx.beginPath(); ctx.moveTo(x, yi); ctx.lineTo(x + w, yi); ctx.stroke();
        }
        break;

      case 'dots':
        for (let xi = x + 3; xi < x + w; xi += 5) {
          for (let yi = y + 3; yi < y + h; yi += 5) {
            ctx.beginPath();
            ctx.arc(xi, yi, 0.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
    }

    ctx.restore();
  }

  /**
   * Get Three.js material params for wall
   */
  function getWallThreeMaterial() {
    const p = getWall().three;
    return new THREE.MeshStandardMaterial({
      color: p.color,
      roughness: p.roughness,
      metalness: p.metalness,
      ...(p.transparent ? { transparent: true, opacity: p.opacity } : {})
    });
  }

  /**
   * Get Three.js material params for floor
   */
  function getFloorThreeMaterial(roomType) {
    const base = getFloor().three;
    // Room-specific floor color overrides
    const overrides = {
      bathroom: { color: 0xd1d5db },
      kitchen:  { color: 0xe5e7eb },
    };
    const o = overrides[roomType] || {};
    return new THREE.MeshStandardMaterial({ ...base, ...o });
  }

  // Init
  function init() {
    updateMaterialPreview();

    // Sync selects
    const wallSel  = document.getElementById('wallMaterialSelect');
    const floorSel = document.getElementById('floorMaterialSelect');
    if (wallSel)  wallSel.value  = activeWall;
    if (floorSel) floorSel.value = activeFloor;
  }

  return {
    WALL_PRESETS,
    FLOOR_PRESETS,
    setWallMaterial,
    setFloorMaterial,
    getWall,
    getFloor,
    getWallKey,
    getFloorKey,
    applyWallHatch,
    getWallThreeMaterial,
    getFloorThreeMaterial,
    onChange,
    init
  };

})();

window.Materials = Materials;

// Expose to HTML onchange handlers
window.setWallMaterial  = Materials.setWallMaterial.bind(Materials);
window.setFloorMaterial = Materials.setFloorMaterial.bind(Materials);