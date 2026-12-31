// This file is part of Moodle - https://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * A painting as a file: PNG, or a PDF with the picture alone on a page of A4 or A3, drawn afresh from its strokes for paper. The
 * PDF is written here: one page, one picture, and one more for the title and the name, when they are wanted.
 *
 * @module     vrroomruntime_builtin/canvasexport-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createPainting} from 'vrroomruntime_builtin/canvaspaint-lazy';

/** Papers: sides in millimetres, and how fine the picture is drawn (dots to an inch). */
const PAPERS = {a4: [210, 297, 300], a3: [297, 420, 220]};

/** @var {number} White round the picture (mm), and the room for the title and the name under it. */
const MARGIN = 10;
const CAPTION = 12;

/** @var {number} The longest side of a PNG in pixels: A4 at 300 dots to an inch. */
const PNG_SIDE = 3508;

const INCH = 25.4;
const POINT = 72 / INCH;

const blobOf = (canvas, type) => new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No picture could be made'))), type, 0.95);
});

/**
 * The title and the name as a picture, so that any script can be written.
 *
 * @param {string} title
 * @param {string} by
 * @param {number} width mm
 * @returns {HTMLCanvasElement}
 */
const captionOf = (title, by, width) => {
    const canvas = document.createElement('canvas');
    const dots = 300 / INCH;
    canvas.width = Math.round(width * dots);
    canvas.height = Math.round(CAPTION * dots);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#222';
    ctx.textBaseline = 'middle';
    const half = canvas.width / 2 - 10;
    ctx.font = `600 ${Math.round(4.2 * dots)}px system-ui, sans-serif`;
    ctx.fillText(title, 0, canvas.height * 0.6, half);
    ctx.font = `${Math.round(4.2 * dots)}px system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText(by, canvas.width, canvas.height * 0.6, half);
    return canvas;
};

/**
 * A PDF of one page.
 *
 * @param {number[]} page Width and height in millimetres.
 * @param {Object[]} pictures [{bytes (Uint8Array, JPEG), width, height (pixels), at: [x, y, width, height] in mm from the
 *     lower left}]
 * @returns {Blob}
 */
export const pdfOf = (page, pictures) => {
    const parts = [];
    const starts = [];
    let length = 0;
    const text = new TextEncoder();
    const add = (piece) => {
        const bytes = typeof piece === 'string' ? text.encode(piece) : piece;
        parts.push(bytes);
        length += bytes.length;
    };
    const object = (n, head, stream = null) => {
        starts[n] = length;
        add(`${n} 0 obj\n${head}\n`);
        if (stream) {
            add('stream\n');
            add(stream);
            add('\nendstream\n');
        }
        add('endobj\n');
    };
    const pt = (mm) => (mm * POINT).toFixed(3);
    const draws = text.encode(pictures.map(({at}, i) => `q ${pt(at[2])} 0 0 ${pt(at[3])} ${pt(at[0])} ${pt(at[1])} cm /P${i} Do Q`)
        .join('\n'));
    add('%PDF-1.4\n');
    add(new Uint8Array([37, 226, 227, 207, 211, 10]));
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(page[0])} ${pt(page[1])}] /Contents 4 0 R /Resources << `
        + `/XObject << `
        + `${pictures.map((picture, i) => `/P${i} ${5 + i} 0 R`).join(' ')} >> >> >>`);
    object(4, `<< /Length ${draws.length} >>`, draws);
    pictures.forEach(({bytes, width, height}, i) => object(5 + i, `<< /Type /XObject /Subtype /Image /Width ${width} `
        + `/Height ${height}`
        + ` /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>`, bytes));
    const table = length;
    add(`xref\n0 ${starts.length}\n0000000000 65535 f \n`);
    starts.slice(1).forEach((at) => add(`${String(at).padStart(10, '0')} 00000 n \n`));
    add(`trailer\n<< /Size ${starts.length} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
    return new Blob(parts, {type: 'application/pdf'});
};

const jpegOf = (canvas) => blobOf(canvas, 'image/jpeg').then((blob) => blob.arrayBuffer()).then((buffer) => ({
    bytes: new Uint8Array(buffer), width: canvas.width, height: canvas.height}));

/**
 * A painting as a file.
 *
 * @param {Object} size {width, height (tenths of a millimetre), ground, surface}
 * @param {Object[]} strokes
 * @param {string} as png, a4 or a3
 * @param {Object|null} [named] {title, by}: written under it (in a PDF).
 * @returns {Promise} Blob
 */
export const pictureOf = async(size, strokes, as, named = null) => {
    const drawn = async(most) => {
        const painting = createPainting(size, most);
        await painting.drawGently(strokes);
        return painting.canvas;
    };
    if (as === 'png') {
        return blobOf(await drawn(PNG_SIDE), 'image/png');
    }
    const [short, long, dots] = PAPERS[as];
    const page = size.width > size.height ? [long, short] : [short, long];
    const room = [page[0] - 2 * MARGIN, page[1] - 2 * MARGIN - (named ? CAPTION : 0)];
    const share = Math.min(room[0] / size.width, room[1] / size.height);
    const [width, height] = [size.width * share, size.height * share];
    const canvas = await drawn(Math.round(Math.max(width, height) / INCH * dots));
    const left = (page[0] - width) / 2;
    const low = (page[1] - height + (named ? CAPTION : 0)) / 2;
    const pictures = [jpegOf(canvas).then((picture) => ({...picture, at: [left, low, width, height]}))];
    if (named) {
        pictures.push(jpegOf(captionOf(named.title, named.by, width)).then((picture) => ({...picture,
            at: [left, low - CAPTION, width, CAPTION]})));
    }
    return Promise.all(pictures).then((all) => pdfOf(page, all));
};

/**
 * Give somebody a painting as a file.
 *
 * @param {Object} size
 * @param {Object[]} strokes
 * @param {string} as png, a4 or a3
 * @param {string} name What the file is called.
 * @param {Object|null} named As in pictureOf().
 * @returns {Promise}
 */
export const savePicture = (size, strokes, as, name, named = null) => pictureOf(size, strokes, as, named).then((blob) => {
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `${name.replace(/[\\/:*?"<>|\s]+/g, ' ').trim() || 'painting'}.${as === 'png' ? 'png' : 'pdf'}`;
    // (Inside an open dialogue: a link outside it can not be clicked.)
    const place = document.querySelector('dialog[open]') || document.body;
    place.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return blob;
});
