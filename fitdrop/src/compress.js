'use strict';
// Inspect the bytes, since pasted images may have a missing or misleading MIME type.
async function sourceFormat(file) {
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const startsWith = (...values) => values.every((v, i) => bytes[i] === v);
    if (startsWith(255, 216, 255)) return 'image/jpeg';
    if (startsWith(137, 80, 78, 71, 13, 10, 26, 10)) return 'image/png';
    const header = String.fromCharCode(...bytes);
    if (header.startsWith('RIFF') && header.endsWith('WEBP')) return 'image/webp';
    throw new Error('Choose a JPEG, PNG or WebP image.');
}

async function fitImage(file, {maxBytes, maxEdge = 0, type, signal}) {
    function checkAbort() {
        if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    }
    checkAbort();
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 ||
        !Number.isSafeInteger(maxEdge) || maxEdge < 0) {
        throw new Error('Choose a valid size limit.');
    }
    if (type !== 'image/jpeg' && type !== 'image/webp') {
        throw new Error('Choose JPEG or WebP output.');
    }
    const format = await sourceFormat(file);
    checkAbort();
    const input = file.type === format ? file : file.slice(0, file.size, format);
    const url = URL.createObjectURL(input);
    const image = new Image();
    const canvas = document.createElement('canvas');

    async function encode(quality) {
        checkAbort();
        const blob = await new Promise(resolve => canvas.toBlob(resolve, type, quality / 100));
        checkAbort();
        if (!blob || !blob.size) throw new Error('Encoding failed. Try smaller dimensions.');
        // Browsers that cannot encode WebP may silently return a PNG instead.
        if (blob.type !== type) throw new Error('This browser cannot export WebP. Choose JPEG.');
        return blob;
    }

    try {
        // The native image element applies EXIF orientation to both dimensions and drawImage.
        await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = () => reject(new Error('Could not read this image.'));
            image.src = url;
        });
        checkAbort();
        const originalWidth = image.naturalWidth;
        const originalHeight = image.naturalHeight;
        const longest = Math.max(originalWidth, originalHeight);
        const pixels = originalWidth * originalHeight;
        if (!pixels || pixels > 64000000 || longest > 32768) {
            throw new Error('Choose an image up to 64 megapixels and 32,768 pixels per side.');
        }
        try {
            await image.decode();
        } catch {
            throw new Error('Could not decode this image.');
        }
        checkAbort();
        if (format === type && input.size <= maxBytes && (!maxEdge || longest <= maxEdge)) {
            return {blob:input, width:originalWidth, height:originalHeight, originalWidth, originalHeight, unchanged:true};
        }

        // Bound canvas memory on mobile. Always resample from the oriented original.
        const safeScale = Math.min(1, Math.sqrt(16000000 / pixels));
        let edge = Math.min(maxEdge || longest, 8192, Math.floor(longest * safeScale));
        while (edge >= 1) {
            const width = Math.max(1, Math.round(originalWidth * edge / longest));
            const height = Math.max(1, Math.round(originalHeight * edge / longest));
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas unavailable. Try a smaller image.');
            if (type === 'image/jpeg') {
                ctx.fillStyle = '#fff';
                ctx.fillRect(0, 0, width, height);
            }
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(image, 0, 0, width, height);

            // Keep a quality floor. If even that is too large, estimate the next
            // dimensions from the byte ratio, allowing extra room for image detail.
            let best = await encode(60);
            if (best.size > maxBytes) {
                const shrink = Math.min(0.9, Math.sqrt(maxBytes / best.size) * 0.92);
                edge = Math.floor(edge * shrink);
                continue;
            }
            let low = 60, high = 95;
            let quality = high;
            while (high > low && best.size < maxBytes * 0.98) {
                const candidate = await encode(quality);
                if (candidate.size <= maxBytes) {
                    best = candidate;
                    low = quality;
                } else {
                    high = quality - 1;
                }
                quality = Math.ceil((low + high) / 2);
            }
            return {blob:best, width, height, originalWidth, originalHeight, unchanged:false};
        }
        throw new Error('Limit too small for this format. Increase the size limit.');
    } finally {
        canvas.width = canvas.height = 0;
        image.removeAttribute('src');
        URL.revokeObjectURL(url);
    }
}
