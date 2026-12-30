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

/** @var {number} Below this share of its range a bar shows as low, when the meter has no threshold on the way down. */
const LOW = 0.25;

/** @var {number} Smallest size a meter gives an object: never 0, which three.js cannot invert. */
const MIN_SCALE = 0.001;

/** @var {number} A meter's light at full: its intensity (candela) and reach (m). */
const LIGHT_INTENSITY = 25;
const LIGHT_DISTANCE = 8;

/** @var {number} A room part's glow at full: its opacity, drawn additively (white at its centre, black at its rim). */
const GLOW_OPACITY = 0.55;

/** @var {number} three.js's AdditiveBlending. */
const ADDITIVE = 2;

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
 * A meter for the board on a headset's wrist (xr.js createWristPanel()), by the rules of the bars on the screen.
 *
 * @param {Object} meter {name, shown, value, min, max, waiting}
 * @returns {Object} {name, share (0..1), value (what it shows as a number, or ''), low, waiting}
 */
export const meterBar = (meter) => {
    const waiting = !!meter.waiting;
    const value = waiting ? '…' : String(Math.round(meter.value));
    return {name: meter.name, share: waiting ? 0 : fraction(meter), value: meter.shown === 'number' ? value : '',
        low: !waiting && isLow(meter), waiting: waiting};
};

/**
 * The meters a page shows now (shown is not none, and no rule hides it).
 *
 * @param {Object[]} meters session getMeters()
 * @returns {Object[]}
 */
export const shownMeters = (meters) => meters.filter((m) => m.shown !== 'none' && !m.hidden);

/**
 * The bars in the room's corner, and a polite live region for the thresholds.
 *
 * @param {HTMLElement|null} container Where the bars go (the HUD pills).
 * @param {Function} said fn(meter, threshold) → Promise<string>, what a screen reader hears at a threshold.
 * @param {Object} labels {waiting: what a meter waiting for the room's values says} (the caller may fill it in later).
 * @returns {Object} {update(meters), destroy()}
 */
export const createMeterHud = (container, said, labels = {waiting: '…'}) => {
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
            bars.forEach((bar, id) => {
                bar.pill.hidden = !shown.some((meter) => meter.id === id);
            });
            shown.forEach((meter) => {
                const bar = barOf(meter);
                bar.pill.classList.toggle('vrroom-meter-waiting', !!meter.waiting);
                if (meter.waiting) {
                    // Not known yet (a live room asking the server): no value is shown, none is said.
                    bar.fill.style.width = '0%';
                    bar.pill.classList.remove('vrroom-meter-low');
                    bar.track.setAttribute('aria-valuenow', String(meter.min));
                    bar.track.setAttribute('aria-valuetext', String(labels.waiting || '…'));
                    bar.value.textContent = '…';
                    return;
                }
                const share = fraction(meter);
                const rounded = Math.round(meter.value);
                bar.fill.style.width = `${(share * 100).toFixed(1)}%`;
                bar.pill.classList.toggle('vrroom-meter-low', isLow(meter));
                bar.track.setAttribute('aria-valuenow', String(rounded));
                bar.track.setAttribute('aria-valuetext', `${rounded} / ${meter.max}`);
                bar.value.textContent = String(rounded);
            });
            crossed(last, shown.filter((meter) => !meter.waiting)).forEach(({meter, threshold}) => {
                Promise.resolve(said(meter, threshold)).then((text) => {
                    if (live && text) {
                        live.textContent = text;
                    }
                    return undefined;
                }).catch(() => undefined);
            });
            last.clear();
            shown.filter((meter) => !meter.waiting).forEach((meter) => last.set(meter.id, meter.value));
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
 * Size each node of a room part by a factor of its own size, on its own pivot (the room's maker put the pivot where
 * the part stands: the flames' base).
 *
 * @param {Object} node The node.
 * @param {number} factor Times its own size.
 */
const sizeOnPivot = (node, factor) => {
    const data = node.userData;
    if (!data.vrroomBaseScale) {
        data.vrroomBaseScale = node.scale.clone();
    }
    node.scale.copy(data.vrroomBaseScale).multiplyScalar(factor);
};

/**
 * A room part's glow (a disc under the fire, drawn additively so its black rim adds nothing): its opacity follows the
 * meter, up to GLOW_OPACITY. Its material is its own.
 *
 * @param {Object} mesh The glow node.
 * @param {number} share 0..1.
 */
const glowTo = (mesh, share) => {
    mesh.traverse((o) => {
        if (!o.material || Array.isArray(o.material)) {
            return;
        }
        if (!o.userData.vrroomOwnGlow) {
            o.material = o.material.clone();
            o.material.transparent = true;
            o.material.blending = ADDITIVE;
            o.material.depthWrite = false;
            o.userData.vrroomOwnGlow = true;
        }
        o.material.opacity = GLOW_OPACITY * share;
        o.visible = share > 0.001;
    });
};

/**
 * Objects whose size and light follow a meter (or a fixed size), from the room's scale and light effects. A sized
 * object keeps its base where it stands (a fire burns down into its pit, it does not shrink into the air).
 *
 * An effect may name a room part instead of an object of the scene (room_looks parts, the campsite's fire): its nodes
 * size on their own pivots up to the part's full size at the meter's top, its glow follows the meter, and its light is
 * a real light only as far as the time of day lets it (partLight).
 *
 * @param {Object} THREE three.js.
 * A size may take some seconds to come (a scale action's over): glide() moves it on, once a frame.
 *
 * @param {Object} [options] {partOf(name) → {nodes, glow, light, full, holder}|null, partLight() → 0..1, reduced() →
 *     whether the visitor wants less motion (a size is there at once), now() → ms}
 * @returns {Object} {apply(effect, glide), frame(meters, objectOf), glide(meters, objectOf), dispose()}
 */
export const createMeterLooks = (THREE, options = {}) => {
    const partOf = typeof options.partOf === 'function' ? options.partOf : () => null;
    const partLight = typeof options.partLight === 'function' ? options.partLight : () => 1;
    const now = typeof options.now === 'function' ? options.now : () => window.performance.now();
    const reduced = typeof options.reduced === 'function' ? options.reduced : () => false;
    /**
     * The size to draw a look at: the one asked for, or on the way to it from the size it had.
     *
     * @param {Object} look The look.
     * @param {number} goal The size asked for.
     * @returns {number}
     */
    const sizeNow = (look, goal) => {
        const way = look.scale.way;
        let factor = goal;
        if (way) {
            const t = Math.min(1, Math.max(0, (now() - way.since) / (way.over * 1000)));
            factor = way.from + (goal - way.from) * t * t * (3 - 2 * t);
            if (t >= 1) {
                look.scale.way = null;
            }
        }
        look.size = factor;
        return factor;
    };
    /**
     * Size and light a room part.
     *
     * @param {Object} look The look.
     * @param {Object} part {nodes, glow, light, full, holder}
     * @param {Map} byid Meters by id.
     */
    const framePart = (look, part, byid) => {
        if (look.scale) {
            const meter = look.scale.meter ? byid.get(look.scale.meter) : null;
            const share = meter ? fraction(meter) : null;
            const rest = look.scale.value === null ? 1 : look.scale.value;
            const factor = sizeNow(look, share === null ? rest : Math.max(MIN_SCALE, share * (part.full || 1)));
            part.nodes.forEach((node) => sizeOnPivot(node, factor));
            if (part.glow) {
                glowTo(part.glow, share === null ? 1 : share);
            }
        }
        if (look.light && part.light && part.holder) {
            if (!look.light.lamp || look.light.lamp.parent !== part.holder) {
                if (look.light.lamp) {
                    look.light.lamp.removeFromParent();
                }
                look.light.lamp = new THREE.PointLight(new THREE.Color(look.light.color), 0, part.light.distance, 2);
                look.light.lamp.name = 'vrroom-meter-light';
                look.light.lamp.position.set(...part.light.position);
                part.holder.add(look.light.lamp);
            }
            const meter = byid.get(look.light.meter);
            const strength = (meter ? fraction(meter) : 0) * partLight();
            look.light.lamp.intensity = LIGHT_INTENSITY * strength;
            look.light.lamp.visible = strength > 0.001;
        }
    };
    // Object id => {scale: {meter, value}|null, light: {meter, color, lamp}|null}.
    const looks = new Map();
    const lookOf = (id) => {
        if (!looks.has(id)) {
            looks.set(id, {scale: null, light: null, size: 1});
        }
        return looks.get(id);
    };

    return {
        /**
         * Take a scale or light effect: from now on the object follows it.
         *
         * @param {Object} effect {do: scale|light, target, meter, value, color, over}
         * @param {boolean} [glide] Whether a size may take its seconds (not when a room is shown as it already stood).
         */
        apply(effect, glide = false) {
            if (!effect.target) {
                return;
            }
            const look = lookOf(effect.target);
            if (effect.do === 'scale') {
                look.scale = {meter: effect.meter || '', value: effect.value === null ? null : Number(effect.value),
                    way: glide && Number(effect.over) > 0 && !reduced()
                        ? {from: look.size, since: now(), over: Number(effect.over)} : null};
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
                // A meter waiting for the room's values leaves its object as it is until they come.
                const held = (part) => !!(part && part.meter && byid.get(part.meter) && byid.get(part.meter).waiting);
                if (held(look.scale) || held(look.light)) {
                    return;
                }
                const object = objectOf(id);
                if (!object) {
                    const part = partOf(id);
                    if (part) {
                        framePart(look, part, byid);
                    }
                    return;
                }
                if (look.scale) {
                    const meter = look.scale.meter ? byid.get(look.scale.meter) : null;
                    let factor = look.scale.value === null ? 1 : look.scale.value;
                    if (meter) {
                        factor = Math.max(MIN_SCALE, fraction(meter));
                    }
                    sizeFromBase(THREE, object, sizeNow(look, factor));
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

        /**
         * Move the sizes that are on their way: called once a frame, cheap while none is.
         *
         * @param {Object[]} meters session getMeters()
         * @param {Function} objectOf fn(id) → the object's Object3D, or null
         */
        glide(meters, objectOf) {
            if (Array.from(looks.values()).some((look) => look.scale && look.scale.way)) {
                this.frame(meters, objectOf);
            }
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
