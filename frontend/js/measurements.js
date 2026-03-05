/**
 * measurements.js
 * Architectural measurement system: 1 unit = 1 meter
 * Handles dimension lines, area labels, scale bar
 */

'use strict';

const Measurements = (() => {

  // ── Constants ────────────────────────────────────────────
  const WALL_THICKNESS_M = 0.115; // Standard interior wall: 115mm

  // ── Dimension Line Renderer ──────────────────────────────
  /**
   * Draw a professional dimension line on canvas context
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x1 @param {number} y1 Start point (canvas px)
   * @param {number} x2 @param {number} y2 End point (canvas px)
   * @param {string} label Text to show
   * @param {object} opts
   */
  function drawDimensionLine(ctx, x1, y1, x2, y2, label, opts = {}) {
    const {
      offset   = 18,
      color    = 'rgba(74,127,255,0.85)',
      fontSize = 9,
      tickLen  = 5,
      dashed   = false,
      side     = 'auto' // 'above','below','left','right','auto'
    } = opts;

    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;

    const nx = -dy / len; // normal
    const ny =  dx / len;

    // Offset direction
    const ox = nx * offset;
    const oy = ny * offset;

    const lx1 = x1 + ox, ly1 = y1 + oy;
    const lx2 = x2 + ox, ly2 = y2 + oy;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle   = color;
    ctx.lineWidth   = 0.8;

    if (dashed) ctx.setLineDash([3, 3]);

    // Extension lines
    ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(lx1 + nx * 2, ly1 + ny * 2);
    ctx.moveTo(x2, y2); ctx.lineTo(lx2 + nx * 2, ly2 + ny * 2);
    ctx.stroke();

    ctx.setLineDash([]);

    // Dimension line
    ctx.beginPath();
    ctx.moveTo(lx1, ly1);
    ctx.lineTo(lx2, ly2);
    ctx.stroke();

    // Arrow ticks (slash style)
    const angle = Math.atan2(dy, dx);
    [[lx1, ly1], [lx2, ly2]].forEach(([px, py], i) => {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      const dir = i === 0 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(dir * tickLen, -tickLen * 0.5);
      ctx.lineTo(-dir * tickLen, tickLen * 0.5);
      ctx.stroke();
      ctx.restore();
    });

    // Label
    const midX = (lx1 + lx2) / 2;
    const midY = (ly1 + ly2) / 2;
    ctx.font = `600 ${fontSize}px 'JetBrains Mono', monospace`;
    const textW = ctx.measureText(label).width + 6;
    const textH = fontSize + 4;

    // Background pill
    ctx.fillStyle = 'rgba(10,12,20,0.8)';
    ctx.beginPath();
    ctx.roundRect(midX - textW / 2, midY - textH / 2, textW, textH, 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, midX, midY);

    ctx.restore();
  }

  /**
   * Draw dimension lines around a room rectangle
   */
  function drawRoomDimensions(ctx, rx, ry, rw, rh, wM, hM, isSelected, scale) {
    const label = (v) => v >= 1 ? `${v.toFixed(1)}m` : `${(v * 100).toFixed(0)}cm`;
    const wLabel = label(wM);
    const hLabel = label(hM);

    const offsetBase = isSelected ? 22 : 14;
    const offset = Math.max(offsetBase, Math.min(35, rh * 0.15));

    // Width dimension (top)
    drawDimensionLine(
      ctx,
      rx, ry, rx + rw, ry,
      wLabel,
      { offset: -offset, color: isSelected ? 'rgba(74,127,255,1)' : 'rgba(74,127,255,0.55)' }
    );

    // Height dimension (right)
    drawDimensionLine(
      ctx,
      rx + rw, ry, rx + rw, ry + rh,
      hLabel,
      { offset: offset, color: isSelected ? 'rgba(74,127,255,1)' : 'rgba(74,127,255,0.55)' }
    );
  }

  /**
   * Draw area label inside room
   */
  function drawAreaLabel(ctx, rx, ry, rw, rh, areaM2, roomName, config) {
    if (rw < 30 || rh < 24) return;

    const cx = rx + rw / 2;
    const cy = ry + rh / 2;

    ctx.save();
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';

    // Room name
    if (rw > 50 && rh > 40) {
      const nameFontSize = Math.max(7, Math.min(11, rw * 0.06));
      ctx.font = `600 ${nameFontSize}px 'Inter', sans-serif`;
      ctx.fillStyle = config.textColor || 'rgba(232,234,240,0.9)';
      ctx.fillText(
        roomName.length > 14 ? roomName.substring(0, 13) + '…' : roomName,
        cx,
        cy - (rh > 50 ? 8 : 0)
      );
    }

    // Area value
    if (rh > 40) {
      const areaFontSize = Math.max(6, Math.min(9, rw * 0.045));
      ctx.font = `500 ${areaFontSize}px 'JetBrains Mono', monospace`;
      ctx.fillStyle = config.areaColor || 'rgba(138,146,170,0.85)';
      const areaLabel = areaM2 >= 100 ? `${areaM2.toFixed(0)} m²` : `${areaM2.toFixed(1)} m²`;
      ctx.fillText(areaLabel, cx, cy + (rh > 50 ? 8 : 0));
    }

    ctx.restore();
  }

  /**
   * Draw compass rose
   */
  function drawCompass(ctx, x, y, radius) {
    ctx.save();

    // Background circle
    ctx.beginPath();
    ctx.arc(x, y, radius + 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(17,21,32,0.8)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,42,66,0.9)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Cardinal directions
    const cardinals = [
      { label: 'N', angle: -Math.PI / 2, color: '#ff5555' },
      { label: 'S', angle:  Math.PI / 2, color: 'rgba(74,127,255,0.7)' },
      { label: 'E', angle: 0,            color: 'rgba(74,127,255,0.5)' },
      { label: 'W', angle: Math.PI,      color: 'rgba(74,127,255,0.5)' },
    ];

    cardinals.forEach(({ label, angle, color }) => {
      const px = x + Math.cos(angle) * (radius - 2);
      const py = y + Math.sin(angle) * (radius - 2);
      ctx.font = label === 'N' ? 'bold 8px Inter' : '7px Inter';
      ctx.fillStyle = color;
      ctx.textAlign    = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px, py);
    });

    // Center dot
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(74,127,255,0.8)';
    ctx.fill();

    ctx.restore();
  }

  /**
   * Draw scale bar
   */
  function drawScaleBar(ctx, x, y, pixelsPerMeter, maxLengthPx = 120) {
    // Find a nice round number of meters to display
    const niceMeters = [0.5, 1, 2, 5, 10, 20, 50];
    let chosenM = 1;
    for (const m of niceMeters) {
      if (m * pixelsPerMeter <= maxLengthPx) chosenM = m;
      else break;
    }

    const barW = chosenM * pixelsPerMeter;
    const barH = 5;

    ctx.save();

    // Background
    ctx.fillStyle = 'rgba(17,21,32,0.7)';
    ctx.beginPath();
    ctx.roundRect(x - 8, y - 10, barW + 16, 28, 4);
    ctx.fill();

    // Scale bar (alternating black/white segments)
    const segs = chosenM <= 1 ? 2 : 4;
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#4a7fff' : 'rgba(74,127,255,0.3)';
      ctx.fillRect(x + i * (barW / segs), y, barW / segs, barH);
    }

    // Border
    ctx.strokeStyle = 'rgba(74,127,255,0.6)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(x, y, barW, barH);

    // Tick marks
    ctx.strokeStyle = 'rgba(74,127,255,0.8)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= segs; i++) {
      const tx = x + i * (barW / segs);
      ctx.beginPath();
      ctx.moveTo(tx, y - 2);
      ctx.lineTo(tx, y + barH + 2);
      ctx.stroke();
    }

    // Labels
    ctx.font = '7px JetBrains Mono, monospace';
    ctx.fillStyle = 'rgba(138,146,170,0.9)';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('0', x, y + barH + 4);
    ctx.fillText(chosenM >= 1 ? `${chosenM}m` : `${chosenM * 100}cm`, x + barW, y + barH + 4);

    ctx.restore();

    return barW;
  }

  /**
   * Format meters to a display string
   */
  function formatM(meters) {
    if (meters >= 1)  return `${meters.toFixed(2)}m`;
    return `${(meters * 100).toFixed(0)}cm`;
  }

  /**
   * Calculate area from room dimensions (canvas units → m²)
   */
  function calcAreaM2(widthPx, heightPx, gridSize, unitsPerMeter) {
    const wM = widthPx  / (gridSize * unitsPerMeter);
    const hM = heightPx / (gridSize * unitsPerMeter);
    return wM * hM;
  }

  // Public API
  return {
    WALL_THICKNESS_M,
    drawDimensionLine,
    drawRoomDimensions,
    drawAreaLabel,
    drawCompass,
    drawScaleBar,
    formatM,
    calcAreaM2
  };

})();

window.Measurements = Measurements;