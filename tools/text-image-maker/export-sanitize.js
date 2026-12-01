/* ============================================================
 * 导出图像轻量后处理模块
 * 目标：在保证田字格线条与文字清晰度、兼顾多次导出速度的前提下，
 *       对导出画布做极轻微的像素扰动并输出干净图片数据
 * ============================================================ */

(function (global) {
    'use strict';

    /**
     * 快速伪随机数生成器（确定性轻量运算，避免 Math.random 频繁调用开销）
     */
    function nextSeed(seed) {
        return (seed * 1664525 + 1013904223) >>> 0;
    }

    /**
     * 对导出 Canvas 做极轻量像素级微扰动（原地修改 ImageData）
     * @param {HTMLCanvasElement} canvas 已绘制完成的导出画布
     * @param {Object} [options] 可选参数
     * @param {number} [options.delta=1] 通道扰动幅度（建议 1，最大不超过 2）
     * @param {number} [options.stride=2] 采样步长（1=全像素，2=隔列轻扰动，速度更快）
     */
    function applyLightPixelJitter(canvas, options = {}) {
        if (!canvas || typeof canvas.getContext !== 'function') return;
        const w = canvas.width;
        const h = canvas.height;
        if (!w || !h) return;

        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        const delta = Math.max(0, Math.min(2, Number(options.delta ?? 1)));
        const stride = Math.max(1, Math.floor(Number(options.stride ?? 2)));
        if (delta === 0) return;

        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;

        // 每次导出使用动态种子，避免多次导出完全一致
        let seed = ((Date.now() ^ (w * 73856093) ^ (h * 19349663)) >>> 0) || 1;

        for (let y = 0; y < h; y++) {
            const rowOffset = y * w * 4;
            for (let x = 0; x < w; x += stride) {
                const idx = rowOffset + x * 4;
                // 跳过完全透明像素
                if (data[idx + 3] === 0) continue;

                seed = nextSeed(seed);
                const rShift = (seed % (delta * 2 + 1)) - delta;

                seed = nextSeed(seed);
                const gShift = (seed % (delta * 2 + 1)) - delta;

                seed = nextSeed(seed);
                const bShift = (seed % (delta * 2 + 1)) - delta;

                const r = data[idx] + rShift;
                const g = data[idx + 1] + gShift;
                const b = data[idx + 2] + bShift;

                data[idx]     = r < 0 ? 0 : (r > 255 ? 255 : r);
                data[idx + 1] = g < 0 ? 0 : (g > 255 ? 255 : g);
                data[idx + 2] = b < 0 ? 0 : (b > 255 ? 255 : b);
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

            canvas.toBlob((blob) => {
                resolve(blob || null);
            }, 'image/png');
        });
    }

    global.ExportSanitize = {
        applyLightPixelJitter,
        exportSanitizedPngBlob
    };
})(window);
