/**
 * Apple Pencil 專屬防誤觸手寫畫布引擎（AC-01 & AC-03）
 * - touch-action: none + passive: false touchstart/touchmove/touchend 阻絕手掌滑動與 iPadOS Scribble
 * - 嚴格過濾 pointerType === 'pen'（可透過 setPenOnly(false) 切換至相容測試模式）
 * - 使用正規化座標 [0..1] 儲存筆跡，支援 HiDPI 重繪、復原、清除、序列化與著墨覆蓋率分析
 */
import { computeStrokeMetrics, isCanvasValid } from './stroke-validator.js';

const TEMPLATE_GRID_SIZE = 64;
const TEMPLATE_TOLERANCE_RADIUS = 5;

function dilateBinaryMask(mask, size, radius) {
  const out = new Uint8Array(size * size);
  const r2 = radius * radius;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!mask[y * size + x]) continue;
      const yMin = Math.max(0, y - radius);
      const yMax = Math.min(size - 1, y + radius);
      const xMin = Math.max(0, x - radius);
      const xMax = Math.min(size - 1, x + radius);
      for (let ny = yMin; ny <= yMax; ny += 1) {
        const dy = ny - y;
        for (let nx = xMin; nx <= xMax; nx += 1) {
          const dx = nx - x;
          if (dx * dx + dy * dy <= r2) {
            out[ny * size + nx] = 1;
          }
        }
      }
    }
  }
  return out;
}

export class HandwritingCanvas {
  /**
   * @param {HTMLCanvasElement} canvasEl
   * @param {{
   *   kind?: 'char'|'zhuyin',
   *   penOnly?: boolean,
   *   readOnly?: boolean,
   *   strokeColor?: string,
   *   lineWidth?: number,
   *   onChange?: (instance: HandwritingCanvas) => void
   * }} options
   */
  constructor(canvasEl, options = {}) {
    if (!canvasEl) {
      throw new Error('HandwritingCanvas requires a canvas element');
    }

    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d', { willReadFrequently: true });
    this.kind = options.kind === 'zhuyin' ? 'zhuyin' : 'char';
    this.penOnly = options.penOnly !== undefined ? Boolean(options.penOnly) : true;
    this.readOnly = Boolean(options.readOnly);
    this.strokeColor = options.strokeColor || '#1E293B';
    this.lineWidth = options.lineWidth || (this.kind === 'zhuyin' ? 3.5 : 4.5);
    this.onChange = typeof options.onChange === 'function' ? options.onChange : null;

    this.strokes = [];
    this._currentStroke = null;
    this._activePointerId = null;
    this.cssWidth = 0;
    this.cssHeight = 0;
    this.dpr = 1;
    this._template = null;

    this._handleTouch = this._handleTouch.bind(this);
    this._handlePointerDown = this._handlePointerDown.bind(this);
    this._handlePointerMove = this._handlePointerMove.bind(this);
    this._handlePointerUp = this._handlePointerUp.bind(this);
    this._handleContextMenu = (e) => e.preventDefault();

    this._bindEvents();
    this.resize();

    if (typeof ResizeObserver === 'function') {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.canvas);
    }
  }

  _bindEvents() {
    const optsPassiveFalse = { passive: false };
    this.canvas.addEventListener('touchstart', this._handleTouch, optsPassiveFalse);
    this.canvas.addEventListener('touchmove', this._handleTouch, optsPassiveFalse);
    this.canvas.addEventListener('touchend', this._handleTouch, optsPassiveFalse);
    this.canvas.addEventListener('touchcancel', this._handleTouch, optsPassiveFalse);

    this.canvas.addEventListener('pointerdown', this._handlePointerDown, optsPassiveFalse);
    this.canvas.addEventListener('pointermove', this._handlePointerMove, optsPassiveFalse);
    this.canvas.addEventListener('pointerup', this._handlePointerUp);
    this.canvas.addEventListener('pointercancel', this._handlePointerUp);
    this.canvas.addEventListener('lostpointercapture', this._handlePointerUp);
    this.canvas.addEventListener('contextmenu', this._handleContextMenu);
  }

  _handleTouch(event) {
    // 阻絕單/多指捲動、縮放、長按選單與 iPadOS Scribble 手勢攔截
    event.preventDefault();
  }

  _isAllowedPointer(event) {
    if (this.readOnly) return false;
    if (this.penOnly) {
      return event.pointerType === 'pen';
    }
    return event.pointerType === 'pen' || event.pointerType === 'mouse' || event.pointerType === 'touch';
  }

  _toNormalizedPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width || this.cssWidth || 1);
    const h = Math.max(1, rect.height || this.cssHeight || 1);
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / w));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / h));
    const pressure = typeof event.pressure === 'number' && event.pressure > 0 ? event.pressure : 0.5;
    return { x, y, p: pressure };
  }

  _handlePointerDown(event) {
    event.preventDefault();
    if (!this._isAllowedPointer(event)) return;
    if (this._activePointerId !== null) return;

    this.resize();
    this._activePointerId = event.pointerId;
    if (typeof this.canvas.setPointerCapture === 'function') {
      try {
        this.canvas.setPointerCapture(event.pointerId);
      } catch {
        // 模擬合成事件無有效 pointerId 時忽略
      }
    }

    const pt = this._toNormalizedPoint(event);
    this._currentStroke = [pt];
    this.strokes.push(this._currentStroke);
    this._drawDot(pt);
  }

  _handlePointerMove(event) {
    if (event.pointerId !== this._activePointerId || !this._currentStroke) return;
    event.preventDefault();

    const samples =
      typeof event.getCoalescedEvents === 'function'
        ? event.getCoalescedEvents()
        : [event];
    const eventsToProcess = samples && samples.length > 0 ? samples : [event];

    for (const sample of eventsToProcess) {
      const pt = this._toNormalizedPoint(sample);
      const prev = this._currentStroke[this._currentStroke.length - 1];
      this._currentStroke.push(pt);
      this._drawSegment(prev, pt);
    }
  }

  _handlePointerUp(event) {
    if (event.pointerId !== this._activePointerId) return;
    if (typeof this.canvas.releasePointerCapture === 'function') {
      try {
        if (this.canvas.hasPointerCapture?.(event.pointerId)) {
          this.canvas.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore
      }
    }
    this._activePointerId = null;
    this._currentStroke = null;
    this.onChange?.(this);
  }

  _getWidthForPressure(pressure = 0.5) {
    const factor = 0.8 + Math.max(0, Math.min(1, pressure)) * 0.5;
    return this.lineWidth * factor;
  }

  _drawDot(pt) {
    if (!this.ctx || !this.cssWidth || !this.cssHeight) return;
    const x = pt.x * this.cssWidth;
    const y = pt.y * this.cssHeight;
    const radius = this._getWidthForPressure(pt.p) / 2;

    this.ctx.save();
    this.ctx.fillStyle = this.strokeColor;
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.restore();
  }

  _drawSegment(p0, p1) {
    if (!this.ctx || !this.cssWidth || !this.cssHeight) return;
    const x0 = p0.x * this.cssWidth;
    const y0 = p0.y * this.cssHeight;
    const x1 = p1.x * this.cssWidth;
    const y1 = p1.y * this.cssHeight;

    this.ctx.save();
    this.ctx.strokeStyle = this.strokeColor;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.ctx.lineWidth = this._getWidthForPressure((p0.p + p1.p) / 2);
    this.ctx.beginPath();
    this.ctx.moveTo(x0, y0);
    this.ctx.lineTo(x1, y1);
    this.ctx.stroke();
    this.ctx.restore();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.round(rect.width || this.canvas.clientWidth || 0);
    const height = Math.round(rect.height || this.canvas.clientHeight || 0);
    if (width <= 0 || height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);

    if (
      this.cssWidth === width &&
      this.cssHeight === height &&
      this.canvas.width === targetW &&
      this.canvas.height === targetH
    ) {
      return;
    }

    this.cssWidth = width;
    this.cssHeight = height;
    this.dpr = dpr;
    this.canvas.width = targetW;
    this.canvas.height = targetH;
    this.redraw();
  }

  redraw() {
    if (!this.ctx) return;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.clearRect(0, 0, this.cssWidth, this.cssHeight);

    for (const stroke of this.strokes) {
      if (!stroke || stroke.length === 0) continue;
      if (stroke.length === 1) {
        this._drawDot(stroke[0]);
        continue;
      }
      this._drawDot(stroke[0]);
      for (let i = 1; i < stroke.length; i += 1) {
        this._drawSegment(stroke[i - 1], stroke[i]);
      }
    }
  }

  setPenOnly(penOnly) {
    this.penOnly = Boolean(penOnly);
  }

  setReadOnly(readOnly) {
    this.readOnly = Boolean(readOnly);
  }

  clear() {
    this.strokes = [];
    this._currentStroke = null;
    this._activePointerId = null;
    this.redraw();
    this.onChange?.(this);
  }

  undo() {
    if (this.strokes.length === 0) return;
    this.strokes.pop();
    this.redraw();
    this.onChange?.(this);
  }

  exportStrokes() {
    return this.strokes.map((stroke) => stroke.map((pt) => ({ x: pt.x, y: pt.y, p: pt.p })));
  }

  importStrokes(strokes) {
    if (!Array.isArray(strokes)) {
      this.strokes = [];
    } else {
      this.strokes = strokes.map((stroke) =>
        Array.isArray(stroke)
          ? stroke.map((pt) => ({
              x: Number(pt?.x) || 0,
              y: Number(pt?.y) || 0,
              p: Number(pt?.p) || 0.5
            }))
          : []
      );
    }
    this.resize();
    this.redraw();
  }

  getInkCoverage() {
    if (!this.ctx || this.canvas.width === 0 || this.canvas.height === 0) {
      return 0;
    }
    try {
      const { data, width, height } = this.ctx.getImageData(
        0,
        0,
        this.canvas.width,
        this.canvas.height
      );
      let sampled = 0;
      let inked = 0;
      const stride = 2;
      for (let y = 0; y < height; y += stride) {
        for (let x = 0; x < width; x += stride) {
          sampled += 1;
          const alpha = data[(y * width + x) * 4 + 3];
          if (alpha > 24) inked += 1;
        }
      }
      return sampled > 0 ? inked / sampled : 0;
    } catch {
      return null;
    }
  }

  setGuideTemplate({ char, fontFamily } = {}) {
    if (!char || typeof document === 'undefined') {
      this._template = null;
      return;
    }

    const size = TEMPLATE_GRID_SIZE;
    const offscreen = document.createElement('canvas');
    offscreen.width = size;
    offscreen.height = size;
    const octx = offscreen.getContext('2d', { willReadFrequently: true });
    if (!octx) {
      this._template = null;
      return;
    }

    const resolvedFont =
      fontFamily ||
      getComputedStyle(document.documentElement).getPropertyValue('--font-kai').trim() ||
      '"BiauKai", "DFKai-SB", "Kaiti TC", "STKaiti", serif';

    octx.clearRect(0, 0, size, size);
    octx.fillStyle = '#000000';
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    octx.font = `${Math.round(size * 0.81)}px ${resolvedFont}`;
    octx.fillText(char, size / 2, size / 2 + 1);

    const { data } = octx.getImageData(0, 0, size, size);
    const mask = new Uint8Array(size * size);
    let templateCount = 0;
    for (let i = 0; i < size * size; i += 1) {
      if (data[i * 4 + 3] > 32) {
        mask[i] = 1;
        templateCount += 1;
      }
    }

    if (templateCount === 0) {
      this._template = null;
      return;
    }

    this._template = {
      size,
      mask,
      dilatedMask: dilateBinaryMask(mask, size, TEMPLATE_TOLERANCE_RADIUS),
      count: templateCount,
      userCanvas: document.createElement('canvas')
    };
    this._template.userCanvas.width = size;
    this._template.userCanvas.height = size;
  }

  computeTemplateMatch() {
    if (!this._template || this.strokes.length === 0) {
      return null;
    }
    const { size, mask, dilatedMask, count, userCanvas } = this._template;
    const uctx = userCanvas.getContext('2d', { willReadFrequently: true });
    if (!uctx) return null;

    uctx.clearRect(0, 0, size, size);
    uctx.strokeStyle = '#000000';
    uctx.fillStyle = '#000000';
    uctx.lineCap = 'round';
    uctx.lineJoin = 'round';
    uctx.lineWidth = 3.0;

    for (const stroke of this.strokes) {
      if (!Array.isArray(stroke) || stroke.length === 0) continue;
      if (stroke.length === 1) {
        uctx.beginPath();
        uctx.arc(stroke[0].x * size, stroke[0].y * size, 1.5, 0, Math.PI * 2);
        uctx.fill();
        continue;
      }
      uctx.beginPath();
      uctx.moveTo(stroke[0].x * size, stroke[0].y * size);
      for (let i = 1; i < stroke.length; i += 1) {
        uctx.lineTo(stroke[i].x * size, stroke[i].y * size);
      }
      uctx.stroke();
    }

    const { data } = uctx.getImageData(0, 0, size, size);
    const userMask = new Uint8Array(size * size);
    let userCount = 0;
    for (let i = 0; i < size * size; i += 1) {
      if (data[i * 4 + 3] > 32) {
        userMask[i] = 1;
        userCount += 1;
      }
    }

    if (userCount === 0) {
      return { recall: 0, precision: 0 };
    }

    const dilatedUser = dilateBinaryMask(userMask, size, TEMPLATE_TOLERANCE_RADIUS);

    let recalled = 0;
    let inTemplate = 0;
    for (let i = 0; i < size * size; i += 1) {
      if (mask[i] && dilatedUser[i]) recalled += 1;
      if (userMask[i] && dilatedMask[i]) inTemplate += 1;
    }

    return {
      recall: recalled / count,
      precision: inTemplate / userCount
    };
  }

  getMetrics() {
    const w = this.cssWidth || this.canvas.clientWidth || 100;
    const h = this.cssHeight || this.canvas.clientHeight || 100;
    return computeStrokeMetrics(
      this.strokes,
      w,
      h,
      this.getInkCoverage(),
      this.computeTemplateMatch()
    );
  }

  isValid() {
    return isCanvasValid(this.getMetrics(), this.kind);
  }

  destroy() {
    this._resizeObserver?.disconnect();
    this.canvas.removeEventListener('touchstart', this._handleTouch);
    this.canvas.removeEventListener('touchmove', this._handleTouch);
    this.canvas.removeEventListener('touchend', this._handleTouch);
    this.canvas.removeEventListener('touchcancel', this._handleTouch);
    this.canvas.removeEventListener('pointerdown', this._handlePointerDown);
    this.canvas.removeEventListener('pointermove', this._handlePointerMove);
    this.canvas.removeEventListener('pointerup', this._handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this._handlePointerUp);
    this.canvas.removeEventListener('lostpointercapture', this._handlePointerUp);
    this.canvas.removeEventListener('contextmenu', this._handleContextMenu);
  }
}
