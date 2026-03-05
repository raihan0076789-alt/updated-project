/**
 * statistics.js
 * Calculates and displays layout statistics:
 * - Built-up area, usable area, efficiency ratio
 * - Zone breakdown
 * - Room counts
 */

'use strict';

const Statistics = (() => {

  // Zone classification
  const ZONE_MAP = {
    livingRoom:  'public',
    dining:      'public',
    hallway:     'circulation',
    stairs:      'circulation',
    landing:     'circulation',
    bedroom:     'private',
    office:      'private',
    bathroom:    'service',
    kitchen:     'service',
    laundry:     'service',
    garage:      'service',
    storage:     'service',
  };

  function getZone(roomType) {
    return ZONE_MAP[roomType] || 'public';
  }

  /**
   * Calculate statistics from project data
   * @param {object} project
   * @param {number} gridSize  pixels per unit
   * @param {number} scale     units per meter
   */
  function calculate(project, gridSize, scale) {
    const floors = project?.floors || [];
    const allRooms = floors.flatMap(f => f.rooms || []);
    const unitsPerM = gridSize * scale; // px per meter

    // --- Per-room area ---
    const rooms = allRooms.map(r => {
      const wM = r.width  / unitsPerM;
      const hM = r.height / unitsPerM;
      return {
        ...r,
        wM, hM,
        areaM2: wM * hM,
        zone:   getZone(r.type)
      };
    });

    // --- Floor coverage ---
    const builtUpTotal = floors.reduce((acc, f) => {
      const meta = f.rooms || [];
      if (!meta.length) return acc;
      const minX = Math.min(...meta.map(r => r.x));
      const minY = Math.min(...meta.map(r => r.y));
      const maxX = Math.max(...meta.map(r => r.x + r.width));
      const maxY = Math.max(...meta.map(r => r.y + r.height));
      const fW = (maxX - minX) / unitsPerM;
      const fH = (maxY - minY) / unitsPerM;
      return acc + fW * fH;
    }, 0);

    const usableArea = rooms.reduce((s, r) => s + r.areaM2, 0);
    const efficiency = builtUpTotal > 0
      ? ((usableArea / builtUpTotal) * 100).toFixed(1)
      : 0;

    // --- Zone breakdown ---
    const zones = { public: 0, private: 0, service: 0, circulation: 0 };
    rooms.forEach(r => { zones[r.zone] = (zones[r.zone] || 0) + r.areaM2; });

    const totalZoneArea = Object.values(zones).reduce((s, v) => s + v, 0);
    const zonePct = {};
    Object.entries(zones).forEach(([k, v]) => {
      zonePct[k] = totalZoneArea > 0 ? ((v / totalZoneArea) * 100).toFixed(0) : 0;
    });

    // --- Counts ---
    const doors   = allRooms.reduce((s, r) => s + (r.doors?.length   || 0), 0);
    const windows = allRooms.reduce((s, r) => s + (r.windows?.length || 0), 0);

    return {
      builtUpArea:    builtUpTotal.toFixed(1),
      usableArea:     usableArea.toFixed(1),
      efficiency:     efficiency,
      roomCount:      rooms.length,
      floorCount:     floors.length,
      doors,
      windows,
      zones,
      zonePct,
      rooms
    };
  }

  /**
   * Update DOM with calculated stats
   */
  function update(project, gridSize = 20, scale = 1) {
    const s = calculate(project, gridSize, scale);

    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    set('statBuiltUp',    s.builtUpArea + ' m²');
    set('statUsable',     s.usableArea  + ' m²');
    set('statEfficiency', s.efficiency  + '%');
    set('statRooms',      s.roomCount);
    set('statFloors',     s.floorCount);
    set('statDoors',      s.doors);
    set('statWindows',    s.windows);

    // Zone bars
    const zones = ['public', 'private', 'service'];
    zones.forEach(z => {
      const fill = document.getElementById(`zb${z.charAt(0).toUpperCase() + z.slice(1)}`);
      const val  = document.getElementById(`zb${z.charAt(0).toUpperCase() + z.slice(1)}Val`);
      if (fill) fill.style.width = s.zonePct[z] + '%';
      if (val)  val.textContent  = s.zonePct[z] + '%';
    });

    // Floor info in left sidebar
    const currentFloor = project?.floors?.[window.currentFloorIndex || 0];
    if (currentFloor) {
      const floorRooms = currentFloor.rooms || [];
      const floorArea  = floorRooms.reduce((acc, r) => {
        const wM = r.width  / (gridSize * scale);
        const hM = r.height / (gridSize * scale);
        return acc + wM * hM;
      }, 0);
      set('floorRoomCount', `${floorRooms.length} room${floorRooms.length !== 1 ? 's' : ''}`);
      set('floorArea',      `${floorArea.toFixed(1)} m²`);
    }

    return s;
  }

  return {
    ZONE_MAP,
    getZone,
    calculate,
    update
  };

})();

window.Statistics = Statistics;