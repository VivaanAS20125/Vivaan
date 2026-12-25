'use strict';
const byId = id => document.getElementById(id);
const picker = byId('input');
const compare = byId('compare');
const closeIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const maxItems = 30;
const items = [];
let outputType = 'image/jpeg';
let settings;
let timer;
let currentJob;
let packaging;
let originalUrl;
let previewed;

function formatSize(size) {
    if (size < 1000) return size + ' B';
    const unit = size >= 1000000 ? 1000000 : 1000;
    const digits = size >= unit * 100 ? 1 : 2;
    return Number((size / unit).toFixed(digits)) + (unit === 1000 ? ' KB' : ' MB');
}

function dimensions(width, height) {
    return width + ' × ' + height;
}

function outputName(item) {
    const stem = item.file.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\u202a-\u202e\u2066-\u2069]/g, '_');
    const extension = item.result.blob.type === 'image/jpeg' ? '.jpg' : '.webp';
    return (stem || 'image') + '-fit' + extension;
}

function download(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

function saveItem(item) {
    if (item.result) download(item.result.blob, outputName(item));
}

function readyItems() {
    return items.filter(item => item.result);
}

function refresh() {
    const number = items.length;
    byId('drop').hidden = number !== 0;
    byId('batch').hidden = !number;
    byId('heading').textContent = number === 1 ? '1 image' : number + ' images';
    byId('add').disabled = number >= maxItems;
    const ready = readyItems();
    const errors = items.filter(item => item.error).length;
    const pending = number - ready.length - errors;
    const multiple = ready.length > 1;
    const action = byId('download');
    action.disabled = !settings || !ready.length || !!pending || !!packaging;
    let text = outputType === 'image/jpeg' ? 'Download JPG' : 'Download WebP';
    if (multiple) text = 'Download ZIP (' + ready.length + ')';
    if (packaging) text = 'Preparing ZIP…';
    byId('downloadText').textContent = text;
    let message = ready.length + ' of ' + number + ' ready';
    if (!settings) {
        message = 'Check output settings';
    } else if (errors) {
        message += ' · ' + errors + ' failed';
    } else if (!pending && number) {
        const before = ready.reduce((sum, item) => sum + item.file.size, 0);
        const after = ready.reduce((sum, item) => sum + item.result.blob.size, 0);
        const reduction = Math.floor(100 * (1 - after / before));
        if (reduction > 0) message += ' · ' + reduction + '% smaller';
    }
    byId('status').textContent = message;
    byId('hintText').textContent = number
        ? 'Click an image thumbnail to compare the original with the result.'
        : 'You can also paste an image from your clipboard.';
    for (const item of items) {
        item.node.querySelector('.get').hidden = !item.result || number === 1;
    }
}

function showResult(item) {
    const {node, file, result} = item;
    const status = node.querySelector('.file-detail');
    const details = node.querySelector('.measures');
    status.classList.toggle('error', !!item.error);
    const thumbnail = node.querySelector('.box');
    thumbnail.disabled = !result;
    if (!result) {
        status.textContent = item.error || (!settings ? 'Waiting for settings' :
            currentJob?.item === item && !currentJob.controller.signal.aborted ? 'Processing…' : 'Queued');
        details.textContent = formatSize(file.size);
        return;
    }
    const {width, height, blob, unchanged} = result;
    const output = document.createElement('strong');
    output.textContent = formatSize(blob.size);
    output.title = blob.size.toLocaleString() + ' bytes';
    status.replaceChildren(formatSize(file.size) + ' → ', output);
    const type = blob.type === 'image/jpeg' ? 'JPG' : 'WebP';
    details.textContent = type + ' · ' + dimensions(width, height) + (unchanged ? ' · Already fits' : '');
    const image = new Image();
    image.alt = '';
    image.src = item.url;
    thumbnail.replaceChildren(image);
}

function closePreview() {
    if (compare.open) compare.close();
    byId('original').removeAttribute('src');
    byId('result').removeAttribute('src');
    if (originalUrl) URL.revokeObjectURL(originalUrl);
    originalUrl = null;
    previewed = null;
}

function preview(item) {
    if (!item.result) return;
    const {file, result} = item;
    previewed = item;
    originalUrl = URL.createObjectURL(file);
    byId('original').src = originalUrl;
    byId('result').src = item.url;
    byId('compareTitle').textContent = file.name;
    byId('before').textContent = dimensions(result.originalWidth, result.originalHeight) + ' · ' + formatSize(file.size);
    byId('formatName').textContent = result.blob.type === 'image/jpeg' ? 'JPG' : 'WebP';
    byId('after').textContent = dimensions(result.width, result.height) + ' · ' + formatSize(result.blob.size);
    const range = byId('view').querySelector('input');
    range.value = 50;
    range.oninput = () => byId('view').style.setProperty('--cut', range.value + '%');
    range.oninput();
    compare.showModal();
}

function release(item) {
    if (currentJob?.item === item) currentJob.controller.abort();
    if (previewed === item) closePreview();
    if (item.url) URL.revokeObjectURL(item.url);
    item.node.querySelector('.box img')?.remove();
    item.result = item.url = item.error = null;
}

// One decoder at a time keeps large phone photos from competing for memory.
// Abort superseded jobs before their result can become downloadable.
async function processQueue() {
    if (!settings || timer || currentJob) return;
    const item = items.find(entry => !entry.result && !entry.error);
    if (!item) return;
    const controller = new AbortController();
    currentJob = {item, controller};
    showResult(item);
    const {signal} = controller;
    try {
        const result = await fitImage(item.file, {...settings, signal});
        if (signal.aborted) return;
        item.url = URL.createObjectURL(result.blob);
        item.result = result;
    } catch (error) {
        if (!signal.aborted) item.error = error.message || 'Could not process this file.';
    } finally {
        currentJob = null;
        if (!signal.aborted) showResult(item);
        refresh();
        processQueue();
    }
}

function readSettings() {
    const multiplier = byId('units').value === 'MB' ? 1000000 : 1000;
    const maxBytes = Math.floor(byId('limit').valueAsNumber * multiplier);
    const custom = byId('edge').value === 'custom';
    const maxEdge = custom ? byId('pixels').valueAsNumber : Number(byId('edge').value);
    byId('pixels').hidden = !custom;
    const badLimit = !Number.isSafeInteger(maxBytes) || maxBytes < 5000 || maxBytes > 25000000;
    const badEdge = custom && (!Number.isInteger(maxEdge) || maxEdge < 16 || maxEdge > 8192);
    byId('limit').setAttribute('aria-invalid', badLimit);
    byId('pixels').setAttribute('aria-invalid', badEdge);
    byId('problem').textContent = badLimit ? 'Enter a limit between 5 KB and 25 MB.' :
        badEdge ? 'Enter a whole number from 16 to 8,192 pixels.' : '';
    for (const button of byId('presets').children) {
        button.setAttribute('aria-pressed', Number(button.dataset.kb) * 1000 === maxBytes);
    }
    for (const button of byId('formats').children) {
        button.setAttribute('aria-pressed', button.dataset.type === outputType);
    }
    byId('matte').textContent = outputType === 'image/jpeg' ?
        'Transparent areas turn white in JPG.' : 'WebP preserves transparent areas.';
    return badLimit || badEdge ? null : {maxBytes, maxEdge, type:outputType};
}

function configure() {
    const next = readSettings();
    if (settings && next && settings.maxBytes === next.maxBytes &&
        settings.maxEdge === next.maxEdge && settings.type === next.type) return;
    settings = next;
    clearTimeout(timer);
    packaging = null;
    for (const item of items) {
        release(item);
        showResult(item);
    }
    refresh();
    timer = setTimeout(() => {
        timer = null;
        processQueue();
    }, 280);
}

function removeItem(item) {
    packaging = null;
    release(item);
    items.splice(items.indexOf(item), 1);
    item.node.remove();
    byId('notice').textContent = '';
    refresh();
}

function addFiles(files) {
    if (!files.length) return;
    packaging = null;
    const room = maxItems - items.length;
    byId('notice').textContent = files.length > room ?
        'A batch holds 30 images. ' + (files.length - room) + ' skipped. Remove some files to add more.' : '';
    for (const file of Array.from(files).slice(0, room)) {
        const node = byId('entry').content.firstElementChild.cloneNode(true);
        const item = {file, node};
        node.querySelector('.filename').textContent = file.name;
        node.querySelector('.filename').title = file.name;
        const thumbnail = node.querySelector('.box');
        thumbnail.title = 'Compare ' + file.name;
        thumbnail.setAttribute('aria-label', thumbnail.title);
        thumbnail.onclick = () => preview(item);
        const get = node.querySelector('.get');
        get.title = 'Download ' + file.name;
        get.setAttribute('aria-label', get.title);
        get.onclick = () => saveItem(item);
        const remove = node.querySelector('.remove');
        remove.title = 'Remove ' + file.name;
        remove.setAttribute('aria-label', remove.title);
        remove.innerHTML = closeIcon;
        remove.onclick = () => removeItem(item);
        items.push(item);
        byId('files').append(node);
        showResult(item);
    }
    refresh();
    processQueue();
}

byId('download').onclick = async () => {
    const ready = readyItems();
    if (ready.length === 1) return saveItem(ready[0]);
    if (!ready.length || packaging) return;
    const request = {};
    packaging = request;
    refresh();
    try {
        const zip = await makeZip(ready.map(item => ({name:outputName(item), blob:item.result.blob})));
        if (packaging === request) download(zip, 'fitdrop-images.zip');
    } catch {
        if (packaging === request) byId('notice').textContent = 'ZIP failed. Use the download buttons on individual files.';
    } finally {
        if (packaging === request) packaging = null;
        refresh();
    }
};

byId('clear').onclick = () => {
    packaging = null;
    items.forEach(release);
    items.length = 0;
    byId('files').replaceChildren();
    byId('notice').textContent = '';
    refresh();
};
byId('saveOne').onclick = () => { if (previewed) saveItem(previewed); };
byId('help').onclick = () => byId('guide').showModal();
for (const button of document.querySelectorAll('.close')) {
    button.innerHTML = closeIcon;
    button.onclick = () => button.closest('dialog').close();
}
compare.onclose = closePreview;

for (const id of ['limit','pixels','edge','units']) byId(id).oninput = configure;
for (const button of byId('presets').children) {
    button.onclick = () => {
        const kb = Number(button.dataset.kb);
        byId('limit').value = kb >= 1000 ? kb / 1000 : kb;
        byId('units').value = kb >= 1000 ? 'MB' : 'KB';
        configure();
    };
}
for (const button of byId('formats').children) {
    button.onclick = () => {
        outputType = button.dataset.type;
        configure();
    };
}

byId('add').onclick = () => picker.click();
byId('drop').onclick = event => {
    if (!event.target.closest('#sample')) picker.click();
};
picker.onchange = () => {
    addFiles(picker.files);
    picker.value = '';
};
document.addEventListener('paste', event => {
    if (!event.clipboardData?.files.length || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    addFiles(event.clipboardData.files);
});

const overlay = byId('overlay');
window.addEventListener('dragover', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    if (!document.querySelector('dialog[open]')) overlay.hidden = false;
});
window.addEventListener('dragleave', event => {
    if (!event.relatedTarget) overlay.hidden = true;
});
window.addEventListener('drop', event => {
    event.preventDefault();
    overlay.hidden = true;
    if (!document.querySelector('dialog[open]')) addFiles(event.dataTransfer.files);
});
window.addEventListener('blur', () => { overlay.hidden = true; });

// Store one compact sample and recreate a full PNG locally for the demo.
const samplePhoto = byId('alps');
for (const image of document.querySelectorAll('.photo-art img:not(#alps)')) image.src = samplePhoto.src;
byId('sample').onclick = async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
        await samplePhoto.decode();
        const canvas = document.createElement('canvas');
        canvas.width = samplePhoto.naturalWidth;
        canvas.height = samplePhoto.naturalHeight;
        canvas.getContext('2d').drawImage(samplePhoto, 0, 0);
        const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!png) throw new Error('PNG unavailable');
        addFiles([new File([png], 'Alpine ride.png', {type:'image/png'})]);
    } catch {
        byId('notice').textContent = 'Sample unavailable. Choose a photo from your device.';
    } finally {
        button.disabled = false;
    }
};
settings = readSettings();
refresh();
