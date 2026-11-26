// This file is part of Moodle - http://moodle.org/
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
 * The loading bar over the 3D stage while a room downloads.
 *
 * The bar adds up the bytes of every model being fetched (the progress events of GLTFLoader) and
 * shows the share loaded; while the size of a download is not known yet it shows a striped bar
 * that moves (still under prefers-reduced-motion, where Bootstrap stops the stripes). The room's
 * preview picture, when the environment has one, is shown blurred behind it. Without the shell's
 * loading region (an older template) the text "Loading the room…" goes to the message region instead.
 *
 * @module     vrroomruntime_builtin/loading
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {getString} from 'core/str';
import {region, showMessage, clearMessage} from 'vrroomruntime_builtin/util';

/**
 * The preview picture URL of a scene's environment, or null.
 *
 * @param {Object|null} scene Scene document of the launch config.
 * @returns {string|null}
 */
export const previewUrlOf = (scene) => {
    const env = scene && scene.environment;
    const url = env && typeof env.previewurl === 'string' ? env.previewurl : '';
    return /^(https?:)?\/\//i.test(url) || url.startsWith('/') ? url : null;
};

/**
 * Show the loading bar over the stage.
 *
 * @param {HTMLElement} root The viewer root (holding the shell).
 * @param {string} text "Loading the room…".
 * @param {string|null} previewurl The room's preview picture, or null.
 * @returns {Object} {track(url, event), wrap(loader), done()}
 */
export const showLoading = (root, text, previewurl) => {
    const box = region(root, 'vrroom-loading');
    if (!box) {
        showMessage(root, text, 'info');
        return {track: () => null, wrap: (loader) => loader, done: () => clearMessage(root, text)};
    }
    const bar = region(root, 'vrroom-loading-bar');
    const fill = region(root, 'vrroom-loading-fill');
    const label = region(root, 'vrroom-loading-text');
    const preview = region(root, 'vrroom-loading-preview');
    if (label) {
        label.textContent = text;
    }
    if (preview) {
        preview.style.backgroundImage = previewurl ? `url(${JSON.stringify(previewurl)})` : '';
        preview.classList.toggle('d-none', !previewurl);
    }
    // Bytes per download: {loaded, total}; total is 0 while not known.
    const downloads = new Map();
    let finished = false;
    let lastpercent = -1;

    /**
     * Show the share loaded, or the moving bar while a size is not known.
     */
    const show = () => {
        if (finished || !bar || !fill) {
            return;
        }
        let loaded = 0;
        let total = 0;
        let unknown = downloads.size === 0;
        downloads.forEach((d) => {
            loaded += d.loaded;
            total += d.total;
            unknown = unknown || d.total <= 0;
        });
        if (unknown || total <= 0) {
            fill.classList.add('progress-bar-striped', 'progress-bar-animated', 'w-100');
            fill.style.width = '';
            bar.removeAttribute('aria-valuenow');
            bar.removeAttribute('aria-valuetext');
            return;
        }
        const percent = Math.max(0, Math.min(100, Math.round((loaded / total) * 100)));
        fill.classList.remove('progress-bar-striped', 'progress-bar-animated', 'w-100');
        fill.style.width = `${percent}%`;
        bar.setAttribute('aria-valuenow', String(percent));
        if (percent !== lastpercent) {
            lastpercent = percent;
            getString('loadingprogress', 'vrroomruntime_builtin', percent).then((valuetext) => {
                if (!finished) {
                    bar.setAttribute('aria-valuetext', valuetext);
                }
                return undefined;
            }).catch(() => null);
        }
    };

    /**
     * Record a progress event of one download.
     *
     * @param {string} url The URL being fetched.
     * @param {ProgressEvent} event Its progress event.
     */
    const track = (url, event) => {
        if (finished || !event) {
            return;
        }
        const known = event.lengthComputable && event.total > 0;
        downloads.set(url, {loaded: Number(event.loaded) || 0, total: known ? Number(event.total) : 0});
        show();
    };

    box.classList.remove('d-none');
    show();

    return {
        track: track,

        /**
         * Make a GLTFLoader report its progress here: loadAsync(url, onProgress) passes every progress
         * event to the bar as well as to the caller's own callback.
         *
         * @param {Object} loader The GLTFLoader.
         * @returns {Object} The same loader.
         */
        wrap(loader) {
            if (!loader || typeof loader.loadAsync !== 'function' || loader.vrroomLoadingWrapped) {
                return loader;
            }
            const original = loader.loadAsync.bind(loader);
            loader.vrroomLoadingWrapped = true;
            loader.loadAsync = (url, onProgress) => original(url, (event) => {
                track(url, event);
                if (typeof onProgress === 'function') {
                    onProgress(event);
                }
            });
            return loader;
        },

        /** Hide the bar: the room is shown (or failed). */
        done() {
            if (finished) {
                return;
            }
            finished = true;
            box.classList.add('d-none');
            if (preview) {
                preview.style.backgroundImage = '';
            }
            clearMessage(root, text);
        },
    };
};
