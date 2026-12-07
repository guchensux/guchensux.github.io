/* ============================================================
 * 导出图像轻量后处理模块（生产稳健·精简版）
 * 对导出画布做极轻微像素扰动后输出 PNG Blob。
 * 默认走独立离屏画布（不污染原画布、支持连续/并发导出）；
 * 无 DOM 环境降级为原地扰动；delta:0 时直接导出原画布。
 * author：DeepSeek、Gemini
 * ============================================================ */

(function (global) {
    'use strict';

    const LE = (() => {
        const b = new ArrayBuffer(4);
        new Uint32Array(b)[0] = 0x01020304;
        return new Uint8Array(b)[0] === 0x04;
    })();

    let seq = 0;

    function nextSeed(s) { return (Math.imul(s, 1664525) + 1013904223) >>> 0; }

    function toDelta(v) {
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0) return 0;
        return Math.min(2, Math.round(n));
    }

    function toStride(v) {
        const n = Number(v);
        return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 2;
    }

    function makeScratch(w, h) {
        if (typeof document === 'undefined' || !document.createElement) return null;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        let ctx;
        try { ctx = c.getContext('2d'); } catch (_) { return null; }
        return ctx && ctx.drawImage && ctx.getImageData && ctx.putImageData
            ? { c, ctx } : null;
    }

    // 私有核心：把 src 绘制到 dst（若 dst !== src），在 dst 上做扰动。
    // dstCtx 由调用方保证有效（makeScratch 或 canvas.getContext 校验过）。
    function jitter(src, dst, ctx, delta, stride) {
        const w = src.width | 0, h = src.height | 0;
        if (dst !== src) ctx.drawImage(src, 0, 0);

        const img = ctx.getImageData(0, 0, w, h);
        const data = img.data;
        const u32 = new Uint32Array(data.buffer, data.byteOffset, data.byteLength >> 2);
        const span = delta * 2 + 1;
        const alphaMask = LE ? 0xff000000 : 0x000000ff;

        seq = (seq + 1) >>> 0;
        let us = 0;
        try {
            if (typeof performance !== 'undefined' && performance.now) {
                us = (performance.now() * 1000) | 0;
            }
        } catch (_) {}
        let seed = ((Date.now() >>> 0) ^ (us >>> 0) ^ seq
            ^ Math.imul(w, 73856093) ^ Math.imul(h, 19349663)) >>> 0 || 1;

        const rowBytes = w * 4, step = stride * 4;
        for (let y = 0; y < h; y++) {
            const rowByte = y * rowBytes;
            const rowWord = y * w;
            const rowEnd  = rowByte + rowBytes;
            for (let i = rowByte; i < rowEnd; i += step) {
                if ((u32[rowWord + ((i - rowByte) >> 2)] & alphaMask) === 0) continue;
                seed = nextSeed(seed);
                const r = data[i]     + (seed & 0xff) % span - delta;
                const g = data[i + 1] + ((seed >>> 8)  & 0xff) % span - delta;
                const b = data[i + 2] + ((seed >>> 16) & 0xff) % span - delta;
                data[i]     = r < 0 ? 0 : r > 255 ? 255 : r;
                data[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
                data[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
            }
        }
        ctx.putImageData(img, 0, 0);
    }

    function applyLightPixelJitter(canvas, options) {
        if (!canvas || typeof canvas.getContext !== 'function') return;
        const w = canvas.width | 0, h = canvas.height | 0;
        if (w <= 0 || h <= 0) return;
        const opts = options || {};
        const delta = toDelta(opts.delta === undefined ? 1 : opts.delta);
        if (delta === 0) return;
        const stride = toStride(opts.stride === undefined ? 2 : opts.stride);
        const ctx = canvas.getContext('2d');
        if (!ctx || !ctx.getImageData || !ctx.putImageData) return;
        jitter(canvas, canvas, ctx, delta, stride);
    }

    function exportSanitizedPngBlob(canvas, options) {
        return new Promise((resolve) => {
            if (!canvas || typeof canvas.toBlob !== 'function') return resolve(null);
            const w = canvas.width | 0, h = canvas.height | 0;
            if (w <= 0 || h <= 0) return resolve(null);

            const opts = options || {};
            const delta = toDelta(opts.delta === undefined ? 1 : opts.delta);

            let out = canvas;
            if (delta > 0) {
                try {
                    const s = makeScratch(w, h);
                    if (s) {
                        jitter(canvas, s.c, s.ctx, delta,
                               toStride(opts.stride === undefined ? 2 : opts.stride));
                        out = s.c;
                    } else {
                        // 无 DOM 或 scratch 不可用 → 降级为原地扰动
                        applyLightPixelJitter(canvas, opts);
                    }
                } catch (err) {
                    console.warn('导出轻量后处理跳过（已降级为直接导出）:', err);
                    out = canvas;
                }
            }

            try {
                out.toBlob((b) => resolve(b || null), 'image/png');
            } catch (err) {
                console.warn('导出 PNG Blob 失败:', err);
                resolve(null);
            }
        });
    }

    global.ExportSanitize = { applyLightPixelJitter, exportSanitizedPngBlob };
})(typeof window !== 'undefined' ? window : globalThis);
