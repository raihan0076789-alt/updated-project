/**
 * layers.js
 * Manages visibility layers for 2D and 3D views
 * Each layer can be toggled independently
 */

'use strict';

const Layers = (() => {

  // ── Layer Definitions ────────────────────────────────────
  const LAYER_DEFS = [
    {
      id: 'grid',
      name: 'Grid',
      color: '#364570',
      defaultOn: true,
      views: ['2d'],
      description: 'Background grid'
    },
    {
      id: 'walls',
      name: 'Walls',
      color: '#4a7fff',
      defaultOn: true,
      views: ['2d', '3d'],
      description: 'Room walls with thickness'
    },
    {
      id: 'doors',
      name: 'Doors',
      color: '#fd9644',
      defaultOn: true,
      views: ['2d', '3d'],
      description: 'Door symbols & swings'
    },
    {
      id: 'windows',
      name: 'Windows',
      color: '#00d68f',
      defaultOn: true,
      views: ['2d', '3d'],
      description: 'Window openings'
    },
    {
      id: 'stairs',
      name: 'Stairs',
      color: '#6c5ce7',
      defaultOn: true,
      views: ['2d', '3d'],
      description: 'Stair geometry'
    },
    {
      id: 'dimensions',
      name: 'Dimensions',
      color: '#4a7fff',
      defaultOn: true,
      views: ['2d'],
      description: 'Dimension lines & measurements'
    },
    {
      id: 'labels',
      name: 'Room Labels',
      color: '#8892aa',
      defaultOn: true,
      views: ['2d', '3d'],
      description: 'Room name and area labels'
    },
    {
      id: 'zones',
      name: 'Zone Colors',
      color: '#e05555',
      defaultOn: true,
      views: ['2d'],
      description: 'Public/private/service zones'
    },
    {
      id: 'furniture',
      name: 'Furniture',
      color: '#6c5ce7',
      defaultOn: false,
      views: ['2d', '3d'],
      description: 'Furniture symbols'
    },
    {
      id: 'roof',
      name: 'Roof',
      color: '#4a5572',
      defaultOn: true,
      views: ['3d'],
      description: 'Roof geometry (exterior)'
    },
    {
      id: 'slab',
      name: 'Floor Slab',
      color: '#8892aa',
      defaultOn: true,
      views: ['3d'],
      description: 'Floor slab material'
    },
    {
      id: 'snap',
      name: 'Snap Points',
      color: '#00d68f',
      defaultOn: false,
      views: ['2d'],
      description: 'Grid snap visualization'
    }
  ];

  // ── State ────────────────────────────────────────────────
  const state = {};
  LAYER_DEFS.forEach(l => { state[l.id] = l.defaultOn; });

  // ── Callbacks ─────────────────────────────────────────────
  const callbacks = [];

  function onChange(fn) {
    callbacks.push(fn);
  }

  function notify(layerId, visible) {
    callbacks.forEach(fn => fn(layerId, visible, state));
  }

  // ── Toggle ────────────────────────────────────────────────
  function setLayer(id, visible) {
    if (state[id] === visible) return;
    state[id] = visible;
    notify(id, visible);

    // Sync checkbox in DOM
    const cb = document.querySelector(`[data-layer-id="${id}"]`);
    if (cb && cb.checked !== visible) cb.checked = visible;
  }

  function getLayer(id) {
    return state[id] !== false; // default true
  }

  function getAllLayers() { return { ...state }; }

  // ── UI Builder ────────────────────────────────────────────
  function buildLayersUI(containerId, currentView = '2d') {
    const container = document.getElementById(containerId);
    if (!container) return;

    const filtered = LAYER_DEFS.filter(l => l.views.includes(currentView));

    container.innerHTML = filtered.map(layer => `
      <label class="layer-item" title="${layer.description}">
        <input type="checkbox" data-layer-id="${layer.id}"
          ${state[layer.id] ? 'checked' : ''}
          onchange="Layers.setLayer('${layer.id}', this.checked)"/>
        <span class="layer-toggle-track"></span>
        <span class="layer-color-dot" style="background:${layer.color}"></span>
        <span class="layer-name">${layer.name}</span>
      </label>
    `).join('');
  }

  // ── Sync toolbar checkboxes with layer state ──────────────
  function syncToolbarToLayers() {
    const mappings = {
      'gridToggle':        'grid',
      'dimToggle':         'dimensions',
      'labelToggle':       'labels',
      'zoneToggle':        'zones',
      'snapToggle':        'snap'
    };

    Object.entries(mappings).forEach(([cbId, layerId]) => {
      const cb = document.getElementById(cbId);
      if (cb) {
        cb.checked = state[layerId];
        cb.addEventListener('change', () => setLayer(layerId, cb.checked));
      }
    });
  }

  // Public API
  return {
    LAYER_DEFS,
    setLayer,
    getLayer,
    getAllLayers,
    onChange,
    buildLayersUI,
    syncToolbarToLayers
  };

})();

window.Layers = Layers;