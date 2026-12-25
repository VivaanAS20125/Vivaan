'use strict';
// Images are already compressed, so store their bytes directly in a ZIP32 archive.
async function makeZip(files) {
    const encoder = new TextEncoder();
    const usedNames = new Set();

    function uniqueName(name) {
        let base = name.normalize('NFC').split(/[\\/]/).pop()
            .replace(/[\x00-\x1f\x7f<>:"|?*\u202a-\u202e\u2066-\u2069]/g, '_')
            .replace(/^[.\s]+|[.\s]+$/g, '') || 'image';
        if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(base)) {
            base = '_' + base;
        }
        const extension = base.match(/\.[a-z0-9]{1,12}$/i)?.[0] || '';
        // Leave room for the extension and collision suffix on a 255-byte filesystem.
        const stem = base.slice(0, base.length - extension.length);
        const {read} = encoder.encodeInto(stem, new Uint8Array(224));
        const short = stem.slice(0, read).replace(/[.\s]+$/, '') || 'image';
        let candidate = short + extension;
        let count = 1;
        while (usedNames.has(candidate.toLowerCase())) {
            candidate = short + ' (' + (++count) + ')' + extension;
        }
        usedNames.add(candidate.toLowerCase());
        return encoder.encode(candidate);
    }

    const table = new Uint32Array(256);
    for (let i = 0; i < table.length; i++) {
        let crc = i;
        for (let bit = 0; bit < 8; bit++) {
            crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
        }
        table[i] = crc;
    }

    async function checksum(blob) {
        let crc = 0xffffffff;
        const chunk = 1024 * 1024;
        for (let start = 0; start < blob.size; start += chunk) {
            const bytes = new Uint8Array(await blob.slice(start, start + chunk).arrayBuffer());
            for (let i = 0; i < bytes.length; i++) {
                crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 255];
            }
        }
        return crc ^ 0xffffffff;
    }

    const now = new Date();
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const entries = [], directory = [];
    let offset = 0;
    let directorySize = 0;
    for (const {name, blob} of files) {
        const filename = uniqueName(name);
        const header = new DataView(new ArrayBuffer(30));
        header.setUint32(0, 0x04034b50, true);
        header.setUint16(4, 20, true);
        header.setUint16(6, 0x0800, true); // UTF-8 filenames
        header.setUint16(10, time, true);
        header.setUint16(12, date, true);
        header.setUint32(14, await checksum(blob), true);
        header.setUint32(18, blob.size, true);
        header.setUint32(22, blob.size, true);
        header.setUint16(26, filename.length, true);
        entries.push(header, filename, blob);

        const record = new DataView(new ArrayBuffer(46));
        record.setUint32(0, 0x02014b50, true);
        record.setUint16(4, 20, true);
        // Both headers share the fields from version needed through extra length.
        new Uint8Array(record.buffer, 6).set(new Uint8Array(header.buffer, 4));
        record.setUint32(42, offset, true);
        directory.push(record, filename);
        offset += header.byteLength + filename.length + blob.size;
        directorySize += record.byteLength + filename.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...entries, ...directory, end], {type:'application/zip'});
}
