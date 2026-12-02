/* ============================================================
 * 导出图像轻量后处理模块
 * 目标：在保证清晰度、兼顾多次导出速度的前提下，
 *       对导出画布做极轻微的像素扰动并输出干净图片数据
 * ============================================================ */

(function (global) {
    'use strict';

    let exportSeq = 0;

    function nextSeed(seed) {
        return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    }

    function clampByte(value) {
        return value < 0 ? 0 : (value > 255 ? 255 : value);
    }

    /**
     * 对导出 Canvas 做极轻量像素级微扰动（默认原地修改 ImageData）
     * @param {HTMLCanvasElement|OffscreenCanvas} canvas
     * @param {Object} [options]
     * @param {number} [options.delta=1] 通道扰动幅度（建议 1，最大不超过 2）
     * @param {number} [options.stride=2] 采样步长（1=全像素，2=隔列轻扰动）
     */
    function applyLightPixelJitter(canvas, options = {}) {
        if (!canvas || typeof canvas.getContext !== 'function') return;
        const w = canvas.width | 0;
        const h = canvas.height | 0;
        if (w <= 0 || h <= 0) return;

        const delta = Math.max(0, Math.min(2, Number(options.delta ?? 1)));
        if (delta === 0) return;

        const stride = Math.max(1, Math.floor(Number(options.stride ?? 2)));
        const ctx = canvas.getContext('2d');
        if (!ctx || typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') {
            return;
        }

        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;
        const buf32 = new Uint32Array(data.buffer, data.byteOffset, data.byteLength >> 2);
        const span = delta * 2 + 1;

        exportSeq = (exportSeq + 1) >>> 0;
        const subMs = Math.floor(performance.now() * 1000) >>> 0;
        let seed = (
            (Date.now() >>> 0) ^
            subMs ^
            exportSeq ^
            Math.imul(w, 73856093) ^
            Math.imul(h, 19349663)
        ) >>> 0;
        if (seed === 0) seed = 1;

        for (let y = 0; y < h; y++) {
            const rowOffset = y * w * 4;
            for (let x = 0; x < w; x += stride) {
                const idx = rowOffset + x * 4;
                if ((buf32[idx >> 2] & 0xff000000) === 0) continue;

                seed = nextSeed(seed);
                const rShift = (seed % span) - delta;

                seed = nextSeed(seed);
                const gShift = (seed % span) - delta;

                seed = nextSeed(seed);
                const bShift = (seed % span) - delta;

                data[idx]     = clampByte(data[idx] + rShift);
                data[idx + 1] = clampByte(data[idx + 1] + gShift);
                data[idx + 2] = clampByte(data[idx + 2] + bShift);
            }
        }

        ctx.putImageData(imageData, 0, 0);
    }

    /**
     * 统一导出入口：先做轻量后处理，再生成 PNG Blob
     * @param {HTMLCanvasElement} canvas
     * @param {Object} [options]
     * @returns {Promise<Blob|null>}
     */
    function exportSanitizedPngBlob(canvas, options = {}) {
        return new Promise((resolve) => {
            if (!canvas || typeof canvas.toBlob !== 'function') {
                resolve(null);
                return;
            }

            try {
                applyLightPixelJitter(canvas, options);
            } catch (err) {
                console.warn('导出轻量后处理跳过（已降级为直接导出）:', err);
            }

            try {
                canvas.toBlob((blob) => {
                    resolve(blob || null);
                }, 'image/png');
            } catch (err) {
                console.warn('导出 PNG Blob 失败:', err);
                resolve(null);
            }
        });
    }

    global.ExportSanitize = {
        applyLightPixelJitter,
        exportSanitizedPngBlob
    };
})(typeof window !== 'undefined' ? window : globalThis);
