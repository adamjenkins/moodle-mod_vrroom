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
 * A room's meters shown (room mechanics, step 3): a bar for each meter the graph shows (shown: bar, or number for a
 * bar with its value), read by a screen reader only when a threshold is passed, never every tick (WCAG 2.2.1 and
 * 4.1.3); the same lines on the wrist in a headset; and the scale and light of an object that follow a meter (the
 * fire's size and glow). Text is set with textContent only.
 *
 * @module     vrroomruntime_builtin/meterview
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Cells in a wrist bar. */
const CELLS = 10;

/** @var {number} Below this share of its range a bar shows as low, when the meter has no threshold on the way down. */
const LOW = 0.25;

/** @var {number} Smallest size a meter gives an object: never 0, which three.js cannot invert. */
const MIN_SCALE = 0.001;

/** @var {number} A meter's light at full: its intensity (candela) and reach (m). */
const LIGHT_INTENSITY = 25;
const LIGHT_DISTANCE = 8;

/**
 * A meter's value as a share of its range, 0..1.
 *
 * @param {Object} meter {min, max, value}
 * @returns {number}
 */
export const fraction = (meter) => {
    const span = Number(meter.max) - Number(meter.min);
    if (!(span > 0)) {
        return 0;
    }
    return Math.max(0, Math.min(1, (Number(meter.value) - Number(meter.min)) / span));
};

/**
 * Whether a meter shows as low: at or below its highest threshold on the way down (above its minimum: "the fire is
 * low"), or below a quarter of its range when it has none.
 *
 * @param {Object} meter {min, max, value, thresholds}
 * @returns {boolean}
 */
export const isLow = (meter) => {
    const downs = meter.thresholds.filter((t) => !t.up && t.at > meter.min).map((t) => t.at);
    return downs.length ? meter.value <= Math.max(...downs) : fraction(meter) < LOW;
};

/**
 * The thresholds passed (in their own direction) between two readings of the meters.
 *
 * @param {Map} before meter id => value at the last reading
 * @param {Object[]} meters the meters now (session getMeters())
 * @returns {Object[]} [{meter, threshold}]
 */
export const crossed = (before, meters) => {
    const passed = [];
    meters.forEach((meter) => {
        if (!before.has(meter.id)) {
            return;
        }
        const old = before.get(meter.id);
        meter.thresholds.forEach((threshold) => {
            const hit = threshold.up ? old < threshold.at && meter.value >= threshold.at
                : old > threshold.at && meter.value <= threshold.at;
            if (hit) {
                passed.push({meter, threshold});
            }
        });
    });
    return passed;
};

/**
 * A meter as one line of text for the wrist: its name, a bar of cells, and its value when it shows one.
 *
 * @param {Object} meter {name, shown, value, min, max}
 * @returns {string}
 */
export const meterLine = (meter) => {
    const full = Math.round(fraction(meter) * CELLS);
    const bar = '▮'.repeat(full) + '▯'.repeat(CELLS - full);
    return `${meter.name} ${bar}` + (meter.shown === 'number' ? ` ${Math.round(meter.value)}` : '');
};

/**
 * The meters a page shows (shown is not none).
 *
 * @param {Object[]} meters session getMeters()
 * @returns {Object[]}
 */
export const shownMeters = (meters) => meters.filter((m) => m.shown !== 'none');

/**
 * The bars in the room's corner, and a polite live region for the thresholds.
 *
 * @param {HTMLElement|null} container Where the bars go (the HUD pills).
 * @param {Function} said fn(meter, threshold) → Promise<string>, what a screen reader hears at a threshold.
 * @returns {Object} {update(meters), destroy()}
 */
export const createMeterHud = (container, said) => {
    const doc = container ? container.ownerDocument : null;
    const live = doc ? doc.createElement('span') : null;
    if (live) {
        live.className = 'visually-hidden';
        live.setAttribute('aria-live', 'polite');
        live.dataset.region = 'vrroom-meter-live';
        container.append(live);
    }
    const bars = new Map();
    const last = new Map();

    const barOf = (meter) => {
        if (bars.has(meter.id)) {
            return bars.get(meter.id);
        }
        const pill = doc.createElement('span');
        pill.className = 'vrroom-meter vrroom-glass';
        pill.dataset.meter = meter.id;
        const name = doc.createElement('span');
        name.className = 'vrroom-meter-name';
        name.setAttribute('aria-hidden', 'true');
        name.textContent = meter.name;
        const track = doc.createElement('span');
        track.className = 'vrroom-meter-track';
        track.setAttribute('role', 'meter');
        track.setAttribute('aria-label', meter.name);
        track.setAttribute('aria-valuemin', String(meter.min));
        track.setAttribute('aria-valuemax', String(meter.max));
        const fill = doc.createElement('span');
        fill.className = 'vrroom-meter-fill';
        track.append(fill);
        const value = doc.createElement('span');
        value.className = 'vrroom-meter-value';
        value.setAttribute('aria-hidden', 'true');
        value.hidden = meter.shown !== 'number';
        pill.append(name, track, value);
        container.insertBefore(pill, live);
        const bar = {pill, track, fill, value};
        bars.set(meter.id, bar);
        return bar;
    };

    return {
        /**
         * Show the meters now, and say each threshold passed since the last reading.
         *
         * @param {Object[]} meters session getMeters()
         */
        update(meters) {
            if (!container) {
                return;
            }
            const shown = shownMeters(meters);
            shown.forEach((meter) => {
                const bar = barOf(meter);
                const share = fraction(meter);
                const rounded = Math.round(meter.value);
                bar.fill.style.width = `${(share * 100).toFixed(1)}%`;
                bar.pill.classList.toggle('vrroom-meter-low', isLow(meter));
                bar.track.setAttribute('aria-valuenow', String(rounded));
                bar.track.setAttribute('aria-valuetext', `${rounded} / ${meter.max}`);
                bar.value.textContent = String(rounded);
            });
            crossed(last, shown).forEach(({meter, threshold}) => {
                Promise.resolve(said(meter, threshold)).then((text) => {
                    if (live && text) {
                        live.textContent = text;
                    }
                    return undefined;
                }).catch(() => undefined);
            });
            last.clear();
            shown.forEach((meter) => last.set(meter.id, meter.value));
        },

        /** Take the bars away. */
        destroy() {
            bars.forEach((bar) => bar.pill.remove());
            bars.clear();
            if (live) {
                live.remove();
            }
        },
    };
};

/**
 * Size an object by a factor of its own size, its base staying where it stands.
 *
 * @param {Object} THREE three.js.
 * @param {Object} object The object.
 * @param {number} factor Times its own size.
 */
const sizeFromBase = (THREE, object, factor) => {
    const data = object.userData;
    if (!data.vrroomBaseScale) {
        data.vrroomBaseScale = object.scale.clone();
        data.vrroomBaseY = object.position ? object.position.y : 0;
        // How far below its origin its base is, in its parent's units (the bounding box, once, at its own size).
        data.vrroomBaseDrop = 0;
        if (THREE.Box3 && object.position) {
            const box = new THREE.Box3().setFromObject(object);
            if (Number.isFinite(box.min.y)) {
                const origin = object.parent ? object.parent.localToWorld(object.position.clone()) : object.position;
                data.vrroomBaseDrop = Math.max(0, origin.y - box.min.y);
            }
        }
    }
    object.scale.copy(data.vrroomBaseScale).multiplyScalar(factor);
    if (object.position) {
        object.position.y = data.vrroomBaseY - data.vrroomBaseDrop * (1 - factor);
    }
};

/**
 * Objects whose size and light follow a meter (or a fixed size), from the room's scale and light effects. A sized
 * object keeps its base where it stands (a fire burns down into its pit, it does not shrink into the air).
 *
 * @param {Object} THREE three.js.
 * @returns {Object} {apply(effect), frame(meters, objectOf), dispose()}
 */
export const createMeterLooks = (THREE) => {
    // Object id => {scale: {meter, value}|null, light: {meter, color, lamp}|null}.
    const looks = new Map();
    const lookOf = (id) => {
        if (!looks.has(id)) {
            looks.set(id, {scale: null, light: null});
        }
        return looks.get(id);
    };

    return {
        /**
         * Take a scale or light effect: from now on the object follows it.
         *
         * @param {Object} effect {do: scale|light, target, meter, value, color}
         */
        apply(effect) {
            if (!effect.target) {
                return;
            }
            const look = lookOf(effect.target);
            if (effect.do === 'scale') {
                look.scale = {meter: effect.meter || '', value: effect.value === null ? null : Number(effect.value)};
            } else if (effect.do === 'light') {
                if (look.light && look.light.lamp) {
                    look.light.lamp.removeFromParent();
                }
                look.light = {meter: effect.meter || '', color: effect.color || '#ffa040', lamp: null};
            }
        },

        /**
         * Size and light each object as its meter stands now.
         *
         * @param {Object[]} meters session getMeters()
         * @param {Function} objectOf fn(id) → the object's Object3D, or null
         */
        frame(meters, objectOf) {
            const byid = new Map(meters.map((m) => [m.id, m]));
            looks.forEach((look, id) => {
                const object = objectOf(id);
                if (!object) {
                    return;
                }
                if (look.scale) {
                    const meter = look.scale.meter ? byid.get(look.scale.meter) : null;
                    let factor = look.scale.value === null ? 1 : look.scale.value;
                    if (meter) {
                        factor = Math.max(MIN_SCALE, fraction(meter));
                    }
                    sizeFromBase(THREE, object, factor);
                }
                if (look.light) {
                    if (!look.light.lamp || look.light.lamp.parent !== object) {
                        if (look.light.lamp) {
                            look.light.lamp.removeFromParent();
                        }
                        look.light.lamp = new THREE.PointLight(new THREE.Color(look.light.color), 0, LIGHT_DISTANCE, 2);
                        look.light.lamp.name = 'vrroom-meter-light';
                        object.add(look.light.lamp);
                    }
                    const meter = byid.get(look.light.meter);
                    look.light.lamp.intensity = meter ? LIGHT_INTENSITY * fraction(meter) : 0;
                }
            });
        },

        /** Take the lights away and forget the looks. */
        dispose() {
            looks.forEach((look) => {
                if (look.light && look.light.lamp) {
                    look.light.lamp.removeFromParent();
                }
            });
            looks.clear();
        },
    };
};
