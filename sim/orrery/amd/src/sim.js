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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * The Sun, the Earth and the Moon (simulation module, PLAN-airport-guards-and-orrery section 2).
 *
 * Everything is a formula of the date, so every browser draws the same sky from the exhibit's shared record:
 * - The record carries two accumulators: days gone by since the date parameter was set, and turns of the Earth.
 *   In the year view the date runs (a year in YEAR_SECONDS of the exhibit's clock) and the Earth is shown as it is at
 *   12:00 UTC on each date (its daily spin is left out: 365 turns a minute would only flicker); in the day view the
 *   Earth turns once on its axis (a sidereal day) in DAY_SECONDS and the time of day runs with it.
 * - The Earth turns by Greenwich sidereal time (GMST), so its map (NASA Blue Marble) faces the Sun as it really does at
 *   that date and time: Japan is in daylight at 03:00 UTC. The Moon (NASA's LRO map) turns once per orbit, the same
 *   face always towards the Earth (tidally locked).
 * - Light: both bodies are lit from the Sun's position, with a sharp line between day and night (the terminator) and a
 *   true night side, so the Moon's phases come from the light itself.
 * - The orbit is the real slight oval (eccentricity ECCENTRICITY, closest on about 3 January), solved with Kepler's
 *   equation; the Earth's axis keeps its tilt (OBLIQUITY) towards Polaris; the Moon goes round on an orbit tilted
 *   MOON_TILT to the Earth's, its nodes turning backwards once in 18.6 years.
 * - Not to scale: the Sun is 2 m across, the Earth 1 m at 14 m from it, the Moon 0.27 of the Earth at 2.5 m.
 *
 * The frame (contract C2 in the build sheet): the exhibit's origin is the Sun's centre, the Earth's orbit lies in the
 * x-z plane, +y is the ecliptic's north, +x the direction of the March equinox and -z that of the June solstice
 * (seen from the Earth), so the Earth is on the +z side of the Sun in June and its axis leans to -z.
 *
 * Readouts ("kind": "ideal", formulas of the date and the pin's latitude, the same in every browser): the Sun's
 * declination δ = asin(sin ε sin λ); the hours of daylight from cos h₀ = −tan φ tan δ; the daily average energy on
 * level ground Q = (S₀/π)(a/r)²(h₀ sin φ sin δ + cos φ cos δ sin h₀); the Sun's height at noon 90° − |φ − δ|. The
 * formulas take the Sun as a point and ignore the air's bending of light, so the days they give are a few minutes
 * shorter than published sunrise-to-sunset times.
 *
 * The heat map (each student's own choice, never sent): off, "now" (how directly the rays hit each point at this
 * moment) or "day average" (each latitude's Q for the day).
 *
 * @module     vrroomsim_orrery/sim
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {string[]} The parameters, in the record's order (classes/sim.php params()). */
export const PARAMS = ['day', 'view', 'moon', 'latitude', 'heat', 'longitude', 'follow', 'yearspin', 'pinlock',
    'shadows', 'diagram', 'seasons', 'axis'];

/** @var {Object} The axis lengths by name (each person's own): a short stub through the Earth, or out to the sky's poles. */
export const AXIS_LENGTH = {'short': 0, 'poles': 1};

/** @var {number} How far the short axis reaches from the Earth's centre, in its radii (1.5 diameters end to end). */
export const AXIS_STUB = 1.5;

/**
 * @var {number[]} The follow views (each person's own): free flight, ride with the Earth, ride with the Moon, from
 * the Sun, from the pin, from the Earth watching the Moon.
 */
export const FOLLOWS = [0, 1, 2, 3, 4, 5];

/** @var {Object} The follow views by name. */
export const FOLLOW = {free: 0, rideEarth: 1, rideMoon: 2, sun: 3, pin: 4, watchMoon: 5};

/** @var {Object} What the view from the pin is held to while played (each person's own): the sky, or the Earth. */
export const PINLOCK = {sky: 0, earth: 1};

/** @var {Object} The views by name: a year a minute, a day in DAY_SECONDS, a month a minute. */
export const VIEW = {year: 0, day: 1, month: 2};

/** @var {number} How many accumulators the record carries (days since the date was set, turns of the Earth). */
export const ACCUMULATORS = 2;

/** @var {number} Seconds of the exhibit's clock for a year in the year view (at speed 1). */
export const YEAR_SECONDS = 60;

/** @var {number} Seconds of the exhibit's clock for one turn of the Earth in the day view. */
export const DAY_SECONDS = 20;

/** @var {number} Days in a synodic month (new Moon to new Moon). */
export const SYNODIC_MONTH = 29.530589;

/** @var {number} Days in a sidereal month (once round against the stars). */
export const SIDEREAL_MONTH = 27.321662;

/**
 * @var {number} Seconds of the exhibit's clock for a synodic month in the month view (the Earth turns at its true
 * rate: about half a turn a second).
 */
export const MONTH_SECONDS = 60;

/** @var {number} A sidereal day (one turn of the Earth) in days. */
export const SIDEREAL_DAY = 0.99726958;

/** @var {number} Days in a tropical year. */
export const YEAR_DAYS = 365.2422;

/** @var {number} The Earth's axial tilt (degrees). */
export const OBLIQUITY = 23.44;

/** @var {number} The orbit's eccentricity. */
export const ECCENTRICITY = 0.0167;

/**
 * @var {number} When the Earth's mean anomaly is 0 (its orbit's closest point, unperturbed): days after 1 January 2026
 * 00:00. Meeus's mean anomaly 357.52911 + 35999.05029 T is 357.282 degrees at the year's start (T = 0.26), so 0 comes
 * 2.76 days later (the Earth's actual closest pass, 3 January 17:15, is moved by the Moon).
 */
export const PERIHELION_DAY = 2.76;

/**
 * @var {number} The Sun's longitude seen from the Earth at the closest point (degrees), for 2026 (Meeus: 282.937 at J2000
 * plus 1.719 a century). With it the 2026 equinoxes and solstices fall within minutes of their real times (the test).
 */
export const PERIHELION_LONGITUDE = 283.38;

/** @var {number} The solar constant (W/m²) at the mean distance. */
export const SOLAR_CONSTANT = 1361;

/** @var {number} The mean Earth-Sun distance (million km). */
export const AU_MKM = 149.598;

/** @var {number} The Moon's orbit's tilt to the Earth's (degrees). */
export const MOON_TILT = 5.14;

/** @var {number} Days from J2000.0 (2000-01-01 12:00 TT) to 2026-01-01 00:00. */
export const EPOCH_DAYS = 9496.5;

/** @var {Object} Sizes (m) in the room: not to scale (the activity's description says so). */
export const SIZES = {sun: 1.0, earth: 0.5, orbit: 14, moon: 0.135, moonOrbit: 2.5};

/** @var {number} Seconds the shadow lines take to fade in as an eclipse begins, and out as it ends. */
export const SHADOW_FADE = 1;

/**
 * @var {number} How much the Sun's and the Moon's discs are magnified in the view from the pin during a solar eclipse
 * (both alike, and their distance apart): at their true half a degree they would be a few pixels across.
 */
export const ECLIPSE_ZOOM = 16;

/** @var {number} How far the Sun's glow and corona reach (Sun radii): past the Moon's disc as the walking eye sees it. */
export const CORONA = 3;

/** @var {number[]} The Earth's axis in the room (towards Polaris): (0, cos ε, −sin ε). */
const RAD = Math.PI / 180;
export const AXIS = [0, Math.cos(OBLIQUITY * RAD), -Math.sin(OBLIQUITY * RAD)];

/** @var {number} How far the sky's labels are from the eye (m): on the room's sky, which is centred on the eye. */
export const SKY_DISTANCE = 19;

/**
 * @var {Object} The sky's labels' directions in the room (from the eye; the Space room's sky, agreed with its builders
 * 2026-12-13): beside the south celestial pole, the Southern Cross and the Pointers, each clear of their stars.
 */
export const SKY_LABELS = {scp: [0.0367, -0.8964, 0.4418], crux: [-0.5355, -0.7865, 0.3078],
    pointers: [-0.4418, -0.6461, 0.6224]};

/**
 * A direction on the sky moved down the sky (towards the room's horizon below it) by an angle.
 *
 * @param {number[]} raw A direction.
 * @param {number} degrees How far.
 * @returns {number[]} A unit direction.
 */
export const skyDirection = (raw, degrees) => {
    const dir = raw.map((c) => c / Math.hypot(...raw));
    const along = -dir[1];
    let down = [-dir[0] * along, -1 - dir[1] * along, -dir[2] * along];
    const k = Math.hypot(...down);
    if (k < 1e-9 || !degrees) {
        return dir.slice();
    }
    down = down.map((c) => c / k);
    const a = degrees * RAD;
    return dir.map((c, i) => c * Math.cos(a) + down[i] * Math.sin(a));
};

/** @var {number[]} The south celestial pole: the Earth's axis the other way. */
export const SCP = [0, -0.9175, 0.3978];

/** @var {number[]} Polaris's direction in the room: the axis plus the star's 0.74° from the pole (the Space room's sky). */
export const POLARIS = [0.0101, 0.9143, -0.4050];

/** @var {number} A day's average energy that is coloured hottest in the heat map (W/m²). */
export const HEAT_TOP = 550;

/**
 * A number kept within a range.
 *
 * @param {number} v The number.
 * @param {number} lo Least.
 * @param {number} hi Greatest.
 * @returns {number}
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * @var {number} How far from the pin's stick (m along the ground) the pin's view stands: behind it and PIN_ASIDE to one
 * side of the line from what is faced, so the stick's shadow falls across the view.
 */
const PIN_BACK = 0.09;

/** @var {number} How high the eyes are over the ground in the pin's view (m; a little above the stick's tip). */
const PIN_EYES = 0.05;

/** @var {number} The most the pin's view turns from the stick (radians): the stick stays in the picture. */
const PIN_SPAN = 30 * Math.PI / 180;

/** @var {number} The highest Sun the pin's view looks up to (radians); above it the view keeps to the ground. */
const PIN_SKY = 45 * Math.PI / 180;

/** @var {number} How far round from straight behind the stick the pin's view stands (radians). */
const PIN_ASIDE = 40 * Math.PI / 180;

/** @var {number[]} The pin's place unless the teacher sets another: Tokyo (35.7° N, 139.7° E). */
export const PIN = [35.7, 139.7];

/**
 * The values clamped to their ranges and choices.
 *
 * @param {number[]} values [day, view, moon, latitude, heat, longitude, follow, yearspin, pinlock] (the last four added
 *     in 2026-12: an older record without them gets Tokyo's longitude, riding with the Earth, the true spin and the
 *     view from the pin locked to the sky)
 * @returns {number[]}
 */
export const clampValues = (values) => {
    const v = (i, d) => (Number.isFinite(Number(values[i])) ? Number(values[i]) : d);
    return [clamp(Math.round(v(0, 1)), 1, 365), clamp(Math.round(v(1, 0)), 0, 2), v(2, 1) >= 0.5 ? 1 : 0,
        clamp(v(3, PIN[0]), -90, 90), clamp(Math.round(v(4, 2)), 0, 2), clamp(v(5, PIN[1]), -180, 180),
        clamp(Math.round(v(6, FOLLOW.rideEarth)), 0, 5),
        clamp(Math.round(v(7, 0)), 0, 2), clamp(Math.round(v(8, PINLOCK.sky)), 0, 1), v(9, 1) >= 0.5 ? 1 : 0,
        v(10, 0) >= 0.5 ? 1 : 0, v(11, 0) >= 0.5 ? 1 : 0, v(12, AXIS_LENGTH.short) >= 0.5 ? 1 : 0];
};

/**
 * The projection the screen's camera shows the room in (exhibit.js applies it; a headset keeps its own): without
 * perspective in the diagram view, so parallel lines (the Earth's axis through the year) stay parallel from anywhere.
 *
 * @param {number[]} values The values.
 * @returns {string} orthographic or perspective
 */
export const projection = (values) => (clampValues(values)[10] === 1 ? 'orthographic' : 'perspective');

/**
 * The moments of a year's March equinox, June solstice, September equinox and December solstice: when the Sun's
 * longitude (orbitAt()) is 0°, 90°, 180° and 270°, to about a second.
 *
 * @param {number} year The calendar year (1800 to 2200).
 * @returns {number[]} Days after 1 January 2026 00:00 UTC.
 */
export const seasonMoments = (year) => {
    const start = (Date.UTC(year, 0, 1) - Date.UTC(2026, 0, 1)) / 86400000;
    // Each about where the mean Sun puts it, then found by halving a day either side.
    return [79, 171, 265, 354].map((guess, k) => {
        const off = (d) => ((((orbitAt(d).longitude - k * 90) % 360) + 540) % 360) - 180;
        let lo = start + guess - 3;
        let hi = start + guess + 3;
        for (let i = 0; i < 40; i++) {
            const mid = (lo + hi) / 2;
            if (off(mid) < 0) {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        return (lo + hi) / 2;
    });
};

/**
 * The season markers of a year (shown with the parameter seasons): where the Earth is at each equinox and solstice,
 * and its axis there, a stub AXIS_STUB radii each way from its centre (in the exhibit's frame: the Sun at the origin).
 *
 * @param {number} year The calendar year.
 * @returns {Object[]} [{event (0 to 3: seasonEvent()), moment, centre, stub: [north end, south end]}]
 */
export const seasonMarkers = (year) => seasonMoments(year).map((moment, event) => {
    const centre = earthAt(orbitAt(moment));
    const reach = SIZES.earth * AXIS_STUB;
    return {event: event, moment: moment, centre: centre,
        stub: [1, -1].map((sign) => centre.map((c, i) => c + sign * reach * AXIS[i]))};
});

/**
 * Carry the accumulators on by dt seconds of the exhibit's clock: in the year view the date runs a year a minute, in
 * the month view a synodic month a minute, in the day view the Earth turns once in DAY_SECONDS.
 *
 * @param {number[]} acc [days, turns]
 * @param {number[]} values The values.
 * @param {number} dt Seconds.
 * @returns {number[]}
 */
export const accumulate = (acc, values, dt) => {
    const v = clampValues(values);
    const days = Number(acc[0]) || 0;
    const turns = Number(acc[1]) || 0;
    if (v[1] === VIEW.day) {
        return [days, turns + dt / DAY_SECONDS];
    }
    if (v[1] === VIEW.month) {
        return [days + SYNODIC_MONTH * dt / MONTH_SECONDS, turns];
    }
    return [days + YEAR_DAYS * dt / YEAR_SECONDS, turns];
};

/**
 * The accumulators after a change of values: a new date starts the days again from it (the date shown is the one
 * set); anything else carries them on.
 *
 * @param {number[]} acc The accumulators carried to the moment of the change.
 * @param {number[]} before The values before.
 * @param {number[]} after The values after.
 * @returns {number[]}
 */
export const rebase = (acc, before, after) => {
    const b = clampValues(before);
    const a = clampValues(after);
    // A new date is a day of the year shown now, in the user's time zone: it starts at that day's local midnight
    // (2025, 2027, ... once played on). In UTC: 1 January's start of that year, as the date control's day counts on.
    if (b[0] === a[0]) {
        return acc.slice();
    }
    const year = calendarYear(localDay(dayOf(acc, before)));
    const midnight = fromLocalDay(year.start + a[0] - 1);
    return [Math.round((midnight - (a[0] - 1)) * 1e9) / 1e9, 0];
};

/**
 * The date and time: days after 1 January 2026 00:00 UTC, running on past the year's end into the next year and
 * back past its start into the last, within DATE_RANGE (the date parameter is the day of the year it starts from; the
 * days run in the year and month views; in the day view each turn of the Earth is a sidereal day of time). The Moon,
 * the eclipses and the spin are worked from it, so they run on unbroken across 1 January.
 *
 * @param {number[]} acc The accumulators.
 * @param {number[]} values The values.
 * @returns {number}
 */
export const dayOf = (acc, values) => Math.min(DATE_RANGE[1], Math.max(DATE_RANGE[0], clampValues(values)[0] - 1
    + (Number(acc[0]) || 0) + (Number(acc[1]) || 0) * SIDEREAL_DAY));

/**
 * @var {number[]} The moments the date may reach (days after 1 January 2026): 1 January 1800 to the end of 2200, the
 * years over which every lunar and solar eclipse in NASA's catalogue falls within about a minute of NASA's time
 * (tests/js/simorrery.test.mjs); played past an end, it stays there.
 */
export const DATE_RANGE = [(Date.UTC(1800, 0, 1) - Date.UTC(2026, 0, 1)) / 86400000,
    (Date.UTC(2201, 0, 1) - Date.UTC(2026, 0, 1)) / 86400000 - 1 / 86400];

/**
 * The calendar year a day falls in (UTC), and the day its 1 January starts.
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {Object} {year, start (days after 1 January 2026, at its 1 January 00:00), day (1 to 366)}
 */
export const calendarYear = (d) => {
    const base = Date.UTC(2026, 0, 1);
    const year = new Date(base + Math.floor(d) * 86400000).getUTCFullYear();
    const start = Math.round((Date.UTC(year, 0, 1) - base) / 86400000);
    return {year: year, start: start, day: Math.floor(d) - start + 1};
};

/**
 * @var {Object} The time zone the dates and times are shown in (setZone(): the user's Moodle time zone), and its
 *     offset reader. The moment itself, the live record and opens_with stay in UTC.
 */
const zone = {name: 'UTC', parts: null};

/**
 * Show the dates and times in a time zone (exhibit.js: the user's Moodle time zone, core_date::get_user_timezone()).
 *
 * @param {string} name An IANA time zone (Asia/Tokyo); one this browser does not know leaves UTC.
 * @returns {string} The zone now used.
 */
export const setZone = (name) => {
    try {
        zone.parts = new Intl.DateTimeFormat('en-US', {timeZone: String(name), hourCycle: 'h23', year: 'numeric',
            month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric'});
        zone.name = String(name);
    } catch (e) {
        zone.parts = null;
        zone.name = 'UTC';
    }
    return zone.name;
};

/**
 * How far the zone's clocks are ahead of UTC at a moment (days; DST included).
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {number}
 */
export const zoneOffset = (d) => {
    if (!zone.parts) {
        return 0;
    }
    const ms = Date.UTC(2026, 0, 1) + d * 86400000;
    const at = Math.floor(ms / 1000) * 1000;
    const p = Object.fromEntries(zone.parts.formatToParts(new Date(at)).map((x) => [x.type, Number(x.value)]));
    return (Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - at) / 86400000;
};

/**
 * The moment as the zone's clocks read it (days after their 1 January 2026 00:00): calendarYear() of it is the date
 * there.
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {number}
 */
export const localDay = (d) => d + zoneOffset(d);

/**
 * The moment the zone's clocks read a local time (localDay() undone, across a change of offset).
 *
 * @param {number} local Days after the zone's 1 January 2026 00:00.
 * @returns {number} Days after 1 January 2026 00:00 UTC.
 */
export const fromLocalDay = (local) => {
    const first = local - zoneOffset(local);
    return local - zoneOffset(first);
};

/**
 * The Sun's right ascension seen from the Earth on day d (degrees, 0 to 360).
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {number}
 */
export const sunRightAscension = (d) => {
    const e = earthAt(orbitAt(d));
    const r = Math.hypot(...e);
    const sun = e.map((c) => -c / r);
    const eps = OBLIQUITY * RAD;
    // The equator's axes in the room: to the March equinox (x) and 90° east of it.
    const a = sun[0];
    const b = -Math.sin(eps) * sun[1] - Math.cos(eps) * sun[2];
    return ((Math.atan2(b, a) / RAD) % 360 + 360) % 360;
};

/**
 * How far the Earth is turned (its sidereal angle: from the March equinox to the Greenwich meridian, eastwards): the
 * true one for the moment (gmst()), in the year view too (yearspin 0: 366.26 turns a year); or in the year view chosen
 * so the pin is at noon (yearspin 1, the pin's place facing the Sun all year) or at midnight (yearspin 2) on every date.
 *
 * @param {number[]} acc The accumulators.
 * @param {number[]} values The values.
 * @returns {number} Degrees.
 */
export const spinOf = (acc, values) => {
    const v = clampValues(values);
    const d = dayOf(acc, values);
    if (v[1] !== VIEW.year || v[7] === 0) {
        return gmst(d);
    }
    return ((sunRightAscension(d) - v[5] + (v[7] === 2 ? 180 : 0)) % 360 + 360) % 360;
};

/**
 * The Earth's turn as drawn, from every follow view alike (no view changes the moment or the turn shown): its true turn,
 * or, while the year view plays with the pin held at noon or midnight (yearspin 1, 2), spinOf()'s held one. hold is how
 * far it is held: 1 playing, 0 paused (the true turn and time), between them for half a second as it eases from one to
 * the other (HOLD_EASE).
 *
 * @param {number[]} acc The accumulators.
 * @param {number[]} values The values.
 * @param {number} [hold] 0 to 1 (default 0: the true turn).
 * @returns {number} Degrees.
 */
export const shownSpin = (acc, values, hold = 0) => {
    const truth = gmst(dayOf(acc, values));
    const k = Math.min(1, Math.max(0, Number(hold) || 0));
    if (k === 0) {
        return truth;
    }
    const held = spinOf(acc, values);
    const towards = ((held - truth) % 360 + 540) % 360 - 180;
    return ((truth + k * towards) % 360 + 360) % 360;
};

/** @var {number} Seconds the held spin takes to ease to the true one on a pause, and back on play. */
export const HOLD_EASE = 0.5;

/**
 * The next hold (shownSpin()): towards 1 while the year view plays with the pin held at noon or midnight, else
 * towards 0, by dt / HOLD_EASE.
 *
 * @param {number} hold The hold now.
 * @param {number[]} values The values.
 * @param {boolean} playing Whether the date moved in the last frames.
 * @param {number} dt Seconds since the last frame.
 * @returns {number}
 */
export const nextHold = (hold, values, playing, dt) => {
    const v = clampValues(values);
    const target = playing && v[1] === VIEW.year && v[7] > 0 ? 1 : 0;
    const step = Math.max(0, dt) / HOLD_EASE;
    return target > hold ? Math.min(target, hold + step) : Math.max(target, hold - step);
};

/** @var {number} The Earth's turns in a solar day (sidereal turns: 366.2564 a year of 365.2564 days). */
export const TURNS_PER_DAY = 360.98564736629 / 360;

/** @var {number} The room's floor grid is whole within this distance across the floor from the viewer (m). */
export const GRID_NEAR = 4;

/**
 * @var {number[]} The floor grid is gone where it is seen at less than the first slope (the sine of the angle between the
 * sight line and the floor) and whole above the second: an eye in or near the floor's plane (a rider beside the Earth)
 * would see its lines edge on, as wide bands across the view. A walker (1.6 m up) sees it whole out to GRID_FAR.
 */
export const GRID_GRAZE = [0.03, 0.09];

/** @var {number} The room's floor grid is gone beyond this distance across the floor from the viewer (m). */
export const GRID_FAR = 11;

/**
 * Whether a place beside a label is blocked (labelSide()'s blocked): where its rectangle on the screen would cover a
 * sky name or what it must avoid (the Moon), or run off the screen (or is not wholly in front of the eye).
 *
 * @param {number[]|null} box The place's rectangle on the screen [left, bottom, right, top] (normalised device
 *     coordinates), null when it is not wholly in front of the eye.
 * @param {Array} others The sky names' rectangles (null for one not yet drawn).
 * @param {number[]|null} avoid What it must not cover.
 * @returns {boolean}
 */
export const sideBlocked = (box, others, avoid) => {
    const overlaps = (a, b) => !!a && !!b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const off = !box || box[0] < -1 || box[2] > 1 || box[1] < -1 || box[3] > 1;
    return off || others.some((other) => overlaps(box, other)) || overlaps(box, avoid);
};

/**
 * Which side of what it names a label sits on, as this viewer sees it: the side away from what it must not cover (the
 * Sun), so it covers neither; above it when the eye is near the line to what it must not cover (from the Sun, where
 * neither side is better). Never flickers (WCAG 2.3.1): a new side is taken only when it has been clearly better
 * (SIDE_MARGIN) for SIDE_HOLD seconds, and the label slides there in SIDE_SLIDE seconds.
 *
 * @param {Object} state The last frame's {target, shown, held} ({} at first).
 * @param {number[]} toEye From the label's place to the eye.
 * @param {number[]} toAway From the label's place to what it must not cover.
 * @param {number[]} up The view's up.
 * @param {number} dt Seconds since the last frame.
 * @param {Object} blocked The places where it would cover another label on the screen: {'-1': true, '0': …, '1': …,
 *     '2': …}. A blocked place is passed over for the next free one (the other side, above, below).
 * @returns {Object} {target: -1 (left), 1 (right), 0 (above) or 2 (below), shown and shownY: where it is now (-1 to 1
 *     across, -1 to 1 up)}
 */
export const labelSide = (state, toEye, toAway, up, dt, blocked = {}) => {
    const unit = (v) => {
        const k = Math.hypot(v[0], v[1], v[2]) || 1;
        return v.map((c) => c / k);
    };
    const eye = unit(toEye);
    const away = unit(toAway);
    const right = unit([up[1] * eye[2] - up[2] * eye[1], up[2] * eye[0] - up[0] * eye[2], up[0] * eye[1] - up[1] * eye[0]]);
    const score = right[0] * away[0] + right[1] * away[1] + right[2] * away[2];
    // How far the eye is from the line through the label to what it must not cover (either way along it), degrees.
    const off = Math.acos(Math.min(1, Math.abs(eye[0] * away[0] + eye[1] * away[1] + eye[2] * away[2]))) / RAD;
    let want;
    if (off < SIDE_ALIGNED || (state.target === 0 && off < SIDE_ALIGNED + 5)) {
        want = 0;
    } else if (Math.abs(score) < SIDE_MARGIN && state.target !== undefined && state.target !== 0) {
        want = state.target;
    } else {
        want = score > 0 ? -1 : 1;
    }
    const order = want === 0 ? [0, 2, score > 0 ? -1 : 1, score > 0 ? 1 : -1] : [want, -want, 0, 2];
    want = order.find((place) => !blocked[place]) ?? want;
    const [wantX, wantY] = SIDE_PLACES[want];
    if (state.target === undefined) {
        return {target: want, shown: wantX, shownY: wantY, held: 0};
    }
    let target = state.target;
    let held = 0;
    if (want !== target) {
        held = (state.held || 0) + dt;
        if (held >= SIDE_HOLD) {
            target = want;
            held = 0;
        }
    }
    const step = 2 / SIDE_SLIDE * dt;
    const [toX, toY] = SIDE_PLACES[target];
    const shown = state.shown + Math.max(-step, Math.min(step, toX - state.shown));
    const shownY = (state.shownY ?? toY) + Math.max(-step, Math.min(step, toY - (state.shownY ?? toY)));
    return {target, shown, shownY, held};
};

/** @var {Object} A label's places round what it names: [across, up] for left, above, right and below. */
const SIDE_PLACES = {'-1': [-1, 0], '0': [0, 1], '1': [1, 0], '2': [0, -1]};

/** @var {number} A label changes side only when the other is better by this much (the sine of the angle). */
const SIDE_MARGIN = 0.15;

/** @var {number} ... for this long (s). */
const SIDE_HOLD = 1;

/** @var {number} ... and slides from one side to the other in this time (s). */
const SIDE_SLIDE = 0.5;

/** @var {number} Within this angle of the line to what it must not cover (degrees), a label goes above instead. */
const SIDE_ALIGNED = 20;

/** @var {number} The pin's stick (a sundial's gnomon), m. */
export const PIN_STICK = 0.018;

/** @var {number} The pieces of the pin's shadow along the curved ground. */
const SHADOW_STEPS = 16;

/**
 * The pin's shadow's length along the ground (m): the stick's height (PIN_STICK) over the tangent of the Sun's height, at
 * most half the globe's radius, so a low Sun casts a long shadow that stays on the globe's near side.
 *
 * @param {number} up The sine of the Sun's height.
 * @returns {number}
 */
export const shadowLength = (up) => (up > 0 ? Math.min(SIZES.earth * 0.5,
    PIN_STICK * Math.sqrt(Math.max(0, 1 - up * up)) / up) : 0);

/** @var {number} A spin of more than this in a frame (radians, 20°) hides the pin's stick, which would only flicker. */
export const FAST = 20 * RAD;

/** @var {number} A change of more days than this in one frame is a jump, not time running (4x a year a minute at 20 Hz). */
export const JUMP_DAYS = 1.5;

/**
 * How far the Earth's map is smeared along its longitudes in one frame (radians): the angle it turned since the last
 * frame, so a fast spin reads as motion (continents and clouds drawn out into bands) and never as a strobe; none for a
 * jump of the date (more than JUMP_DAYS in one frame: a slider moved, not time running), a whole turn at most.
 *
 * @param {number} days The days from the last frame's moment to this one's.
 * @returns {number}
 */
export const blurAngle = (days) => {
    const step = Math.abs(Number(days) || 0);
    if (step > JUMP_DAYS) {
        return 0;
    }
    return Math.min(2 * Math.PI, step * TURNS_PER_DAY * 2 * Math.PI);
};

/**
 * Greenwich mean sidereal time: the angle from the March equinox to the Greenwich meridian, eastwards.
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {number} Degrees, 0 to 360.
 */
export const gmst = (d) => (((280.46061837 + 360.98564736629 * (EPOCH_DAYS + d)) % 360) + 360) % 360;

/**
 * The Earth's frame in the room at a moment: where its map's axes point. The map's x is longitude 0 on the equator,
 * its y the North Pole (AXIS) and its z longitude 90° W, as three.js lays a sphere's texture.
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @param {number} [turn] The sidereal angle (degrees); the true one for d when not given.
 * @returns {number[][]} [x, y, z] unit vectors in the room.
 */
export const earthBasis = (d, turn) => {
    const e = OBLIQUITY * RAD;
    // The equator's own axes in the room: towards the March equinox, 90° east of it, and the pole.
    const e1 = [1, 0, 0];
    const e2 = [0, -Math.sin(e), -Math.cos(e)];
    const g = (turn === undefined ? gmst(d) : turn) * RAD;
    const c = Math.cos(g);
    const s = Math.sin(g);
    const x = [c * e1[0] + s * e2[0], c * e1[1] + s * e2[1], c * e1[2] + s * e2[2]];
    const z = [s * e1[0] - c * e2[0], s * e1[1] - c * e2[1], s * e1[2] - c * e2[2]];
    return [x, AXIS.slice(), z];
};

/**
 * The turn that takes the room's axes to a basis (x, y, z: unit, at right angles, right-handed) as a quaternion.
 *
 * @param {number[][]} basis [x, y, z], each [x, y, z].
 * @returns {number[]} [x, y, z, w]
 */
export const basisQuaternion = ([x, y, z]) => {
    // The rotation matrix's columns are the basis; its quaternion as three.js reads one (Quaternion.setFromRotationMatrix).
    const [m11, m12, m13] = [x[0], y[0], z[0]];
    const [m21, m22, m23] = [x[1], y[1], z[1]];
    const [m31, m32, m33] = [x[2], y[2], z[2]];
    const trace = m11 + m22 + m33;
    if (trace > 0) {
        const s = 0.5 / Math.sqrt(trace + 1);
        return [(m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s];
    }
    if (m11 > m22 && m11 > m33) {
        const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
        return [0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s];
    }
    if (m22 > m33) {
        const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
        return [(m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s];
    }
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    return [(m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s];
};

/**
 * A place on the Earth as a direction from its centre, in the room.
 *
 * @param {number} latitude Degrees, north positive.
 * @param {number} longitude Degrees, east positive.
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @param {number} [turn] The sidereal angle (degrees); the true one for d when not given.
 * @returns {number[]} A unit vector.
 */
export const surfacePoint = (latitude, longitude, d, turn) => {
    const [x, y, z] = earthBasis(d, turn);
    const phi = latitude * RAD;
    const lam = longitude * RAD;
    const a = Math.cos(phi) * Math.cos(lam);
    const b = Math.sin(phi);
    const c = -Math.cos(phi) * Math.sin(lam);
    return [0, 1, 2].map((i) => a * x[i] + b * y[i] + c * z[i]);
};

/**
 * The Sun's height above the horizon at a place and moment (the Sun as a point, no bending by the air).
 *
 * @param {number} latitude Degrees.
 * @param {number} longitude Degrees east.
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @param {number} [turn] The sidereal angle (degrees); the true one for d when not given.
 * @returns {number} Degrees (negative: below the horizon).
 */
export const sunHeight = (latitude, longitude, d, turn) => {
    const e = earthAt(orbitAt(d));
    const r = Math.hypot(...e);
    const n = surfacePoint(latitude, longitude, d, turn);
    const k = -(n[0] * e[0] + n[1] * e[1] + n[2] * e[2]) / r;
    return Math.asin(clamp(k, -1, 1)) / RAD;
};

/**
 * Where the Sun is overhead at a moment.
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @param {number} [turn] The sidereal angle (degrees); the true one for d when not given.
 * @returns {number[]} [latitude, longitude] in degrees (longitude −180 to 180, east positive).
 */
export const subsolar = (d, turn) => {
    const e = earthAt(orbitAt(d));
    const r = Math.hypot(...e);
    const sun = e.map((c) => -c / r);
    const [x, y, z] = earthBasis(d, turn);
    const dot = (u, w) => u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
    const a = dot(sun, x);
    const b = dot(sun, y);
    const c = dot(sun, z);
    return [Math.asin(clamp(b, -1, 1)) / RAD, Math.atan2(-c, a) / RAD];
};

/**
 * The values as the panel shows them: the date slider follows the running clock (the day of the year now), so it
 * reads the date shown; dragging it sets the date (rebase() then starts the days again from it).
 *
 * @param {number[]} acc The accumulators.
 * @param {number[]} values The values.
 * @returns {number[]}
 */
export const shown = (acc, values) => {
    // As many as the record carries (an older record has no longitude or follow choice).
    const list = clampValues(values).slice(0, values.length);
    // The day of the year it is in where the user is (the date control is a day of the shown year; its last day of a
    // leap year shows 365).
    list[0] = Math.min(365, calendarYear(localDay(dayOf(acc, values))).day);
    return list;
};

/**
 * Where the Earth is on its orbit on day d: the Sun's place seen from it by Meeus's solar theory (Astronomical
 * Algorithms, 2nd ed., chapter 25: the mean longitude and anomaly with their secular terms, the equation of the centre,
 * the eccentricity shrinking; on TT, deltaT(); aberration taken off), good to about 0.01° from 1950 to 2100, so the
 * eclipses keep their times across the range the date can reach.
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {Object} {longitude: the Sun's seen from the Earth (degrees, 0 at the March equinox), distance: in mean
 *     distances (au), declination (degrees)}
 */
export const orbitAt = (d) => {
    const t = (EPOCH_DAYS + d + deltaT(d) / 86400) / 36525;
    const l0 = 280.46646 + 36000.76983 * t + 0.0003032 * t * t;
    const m = (357.52911 + 35999.05029 * t - 0.0001537 * t * t) * RAD;
    const e = 0.016708634 - 0.000042037 * t - 0.0000001267 * t * t;
    const c = (1.914602 - 0.004817 * t - 0.000014 * t * t) * Math.sin(m) + (0.019993 - 0.000101 * t) * Math.sin(2 * m)
        + 0.000289 * Math.sin(3 * m);
    const nu = m + c * RAD;
    const longitude = (((l0 + c - 0.00569) % 360) + 360) % 360;
    const distance = 1.000001018 * (1 - e * e) / (1 + e * Math.cos(nu));
    const declination = Math.asin(Math.sin(OBLIQUITY * RAD) * Math.sin(longitude * RAD)) / RAD;
    return {longitude, distance, declination};
};

/**
 * The day at a latitude: daylight hours, the daily average energy on level ground and the Sun's height at noon.
 *
 * @param {number} latitude φ (degrees, north positive).
 * @param {number} declination δ (degrees).
 * @param {number} distance The Earth-Sun distance (au).
 * @returns {Object} {daylight (h), insolation (W/m²), noon (degrees above the horizon; negative: it does not rise)}
 */
export const dayAt = (latitude, declination, distance) => {
    const phi = latitude * RAD;
    const delta = declination * RAD;
    const c = clamp(-Math.tan(phi) * Math.tan(delta), -1, 1);
    const h0 = Math.acos(c);
    const q = SOLAR_CONSTANT / Math.PI / (distance * distance)
        * (h0 * Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.sin(h0));
    return {daylight: 24 * h0 / Math.PI, insolation: Math.max(0, q), noon: 90 - Math.abs(latitude - declination)};
};

/**
 * The season in each hemisphere (astronomical: from the equinoxes and solstices).
 *
 * @param {number} longitude The Sun's longitude (degrees).
 * @returns {string[]} [north, south], each spring, summer, autumn or winter
 */
/**
 * The equinox or solstice on a calendar day, if one falls on it (the shown time's day, so the label names it all day).
 *
 * @param {number} d Days after 1 January 2026 00:00.
 * @returns {number|null} 0 the March equinox, 1 the June solstice, 2 the September equinox, 3 the December solstice
 */
export const seasonEvent = (d) => {
    const day = Math.floor(d);
    const a = orbitAt(day).longitude;
    const span = (((orbitAt(day + 1).longitude - a) % 360) + 360) % 360;
    for (let k = 0; k < 4; k++) {
        if ((((k * 90 - a) % 360) + 360) % 360 < span) {
            return k;
        }
    }
    return null;
};

export const seasonsAt = (longitude) => {
    const names = ['spring', 'summer', 'autumn', 'winter'];
    const k = Math.floor((((longitude % 360) + 360) % 360) / 90);
    return [names[k], names[(k + 2) % 4]];
};

/**
 * TT − UT on day d (seconds), the polynomials NASA's eclipse catalogues use (Espenak and Meeus, Five Millennium Canon,
 * eclipse.gsfc.nasa.gov/SEcat5/deltatpoly.html): the Moon's theory runs on TT, the orrery's days on UTC. About 13 s in
 * 1800, 29 s in 1950, 75 s in 2026, 203 s in 2100, 442 s in 2200.
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {number} Seconds.
 */
export const deltaT = (d) => {
    const y = 2026 + (d + 0.5) / 365.2425;
    if (y < 1860) {
        const t = y - 1800;
        return 13.72 - 0.332447 * t + 0.0068612 * t ** 2 + 0.0041116 * t ** 3 - 0.00037436 * t ** 4
            + 0.0000121272 * t ** 5 - 0.0000001699 * t ** 6 + 0.000000000875 * t ** 7;
    }
    if (y < 1900) {
        const t = y - 1860;
        return 7.62 + 0.5737 * t - 0.251754 * t ** 2 + 0.01680668 * t ** 3 - 0.0004473624 * t ** 4 + t ** 5 / 233174;
    }
    if (y < 1920) {
        const t = y - 1900;
        return -2.79 + 1.494119 * t - 0.0598939 * t ** 2 + 0.0061966 * t ** 3 - 0.000197 * t ** 4;
    }
    if (y < 1941) {
        const t = y - 1920;
        return 21.20 + 0.84493 * t - 0.076100 * t * t + 0.0020936 * t * t * t;
    }
    if (y < 1961) {
        const t = y - 1950;
        return 29.07 + 0.407 * t - t * t / 233 + t * t * t / 2547;
    }
    if (y < 1986) {
        const t = y - 1975;
        return 45.45 + 1.067 * t - t * t / 260 - t * t * t / 718;
    }
    if (y < 2005) {
        const t = y - 2000;
        return 63.86 + 0.3345 * t - 0.060374 * t ** 2 + 0.0017275 * t ** 3 + 0.000651814 * t ** 4 + 0.00002373599 * t ** 5;
    }
    if (y < 2050) {
        const t = y - 2000;
        return 62.92 + 0.32217 * t + 0.005589 * t * t;
    }
    if (y < 2150) {
        return -20 + 32 * ((y - 1820) / 100) ** 2 - 0.5628 * (2150 - y);
    }
    return -20 + 32 * ((y - 1820) / 100) ** 2;
};

/**
 * @var {number[][]} The Moon's longitude (sine) and distance (cosine) terms, Meeus, Astronomical Algorithms (2nd ed.)
 * table 47.A, from Chapront's ELP-2000/82: [D, M, M', F, longitude (1e-6 degrees), distance (m)]; the largest 46.
 */
const MOON_LR = [
    [0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968],
    [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149],
    [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733],
    [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743],
    [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0],
    [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210],
    [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208], [2, 1, 0, 0, -6766, 30824],
    [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831],
    [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403],
    [0, 1, -2, 0, -2689, -7003], [2, 0, -1, 2, -2602, 0], [2, -1, -2, 0, 2390, 10056],
    [1, 0, 1, 0, -2348, 6322], [2, -2, 0, 0, 2236, -9884], [0, 1, 2, 0, -2120, 5751],
    [0, 2, 0, 0, -2069, 0], [2, -2, -1, 0, 2048, -4950], [2, 0, 1, -2, -1773, 4130],
    [2, 0, 0, 2, -1595, 0], [4, -1, -1, 0, 1215, -3958], [0, 0, 2, 2, -1110, 0],
    [3, 0, -1, 0, -892, 3258], [2, 1, 1, 0, -810, 2616], [4, -1, -2, 0, 759, -1897],
    [0, 2, -1, 0, -713, -2117], [2, 2, -1, 0, -700, 2354], [2, 1, -2, 0, 691, 0],
    [2, -1, 0, -2, 596, 0], [4, 0, 1, 0, 549, -1423], [0, 0, 4, 0, 537, -1117],
    [4, -1, 0, 0, 520, -1571], [1, 0, -2, 0, -487, -1739], [0, 0, 2, -2, -381, -4421],
    [0, 2, 1, 0, -323, 1165], [2, 0, -1, -2, 0, 8752],
];

/** @var {number[][]} The Moon's latitude terms, Meeus table 47.B: [D, M, M', F, latitude (1e-6 degrees)]; the largest 30. */
const MOON_B = [
    [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237],
    [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198],
    [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324],
    [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463], [2, -1, 0, 1, 2211],
    [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794],
    [0, 0, 0, 3, -1749], [0, 1, -1, 1, -1565], [1, 0, 0, 1, -1491], [0, 1, 1, 1, -1475],
    [0, 1, 1, -1, -1410], [0, 1, 0, -1, -1344], [1, 0, 0, -1, -1335], [0, 0, 3, 1, 1107],
    [4, 0, 0, -1, 1021], [4, 0, -1, 1, 833],
];

/**
 * The Moon's place on day d: its ecliptic longitude and latitude (of date) and its distance from the Earth's centre,
 * from the main terms of ELP-2000/82 as Meeus gives them (chapter 47): good to about 10″ and a few tens of km, so the
 * eclipses' contacts fall within a minute or two of NASA's.
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {Object} {longitude, latitude (radians), distance (km)}
 */
export const moonPlace = (d) => {
    const t = (EPOCH_DAYS + d + deltaT(d) / 86400) / 36525;
    const deg = (a) => (a % 360) * RAD;
    const lm = 218.3164477 + 481267.88123421 * t - 0.0015786 * t * t;
    const el = deg(297.8501921 + 445267.1114034 * t - 0.0018819 * t * t);
    const ms = deg(357.5291092 + 35999.0502909 * t - 0.0001536 * t * t);
    const ma = deg(134.9633964 + 477198.8675055 * t + 0.0087414 * t * t);
    const f = deg(93.2720950 + 483202.0175233 * t - 0.0036539 * t * t);
    const ecc = 1 - 0.002516 * t - 0.0000074 * t * t;
    let sl = 0;
    let sr = 0;
    const eccPower = (b) => [1, ecc, ecc * ecc][Math.abs(b)];
    MOON_LR.forEach(([a, b, c, e, l, r]) => {
        const arg = a * el + b * ms + c * ma + e * f;
        const k = eccPower(b);
        sl += l * k * Math.sin(arg);
        sr += r * k * Math.cos(arg);
    });
    let sb = 0;
    MOON_B.forEach(([a, b, c, e, l]) => {
        const k = eccPower(b);
        sb += l * k * Math.sin(a * el + b * ms + c * ma + e * f);
    });
    // The additive terms (Venus, Jupiter, the Earth's flattening).
    const a1 = deg(119.75 + 131.849 * t);
    const a2 = deg(53.09 + 479264.290 * t);
    const a3 = deg(313.45 + 481266.484 * t);
    const lp = deg(lm);
    sl += 3958 * Math.sin(a1) + 1962 * Math.sin(lp - f) + 318 * Math.sin(a2);
    sb += -2235 * Math.sin(lp) + 382 * Math.sin(a3) + 175 * Math.sin(a1 - f) + 175 * Math.sin(a1 + f)
        + 127 * Math.sin(lp - ma) - 115 * Math.sin(lp + ma);
    return {longitude: (lm + sl / 1e6) * RAD, latitude: sb / 1e6 * RAD, distance: 385000.56 + sr / 1000};
};

/**
 * The Moon's direction from the Earth on day d, in the room's frame (moonPlace()).
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {number[]} A unit vector [x, y, z].
 */
export const moonAt = (d) => {
    const {longitude: lon, latitude: lat} = moonPlace(d);
    // Ecliptic coordinates (X to the equinox, Y to longitude 90°, Z north), then the room's (x = X, y = Z, z = −Y).
    return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)];
};

/**
 * @var {Object} Eclipse angles (radians, true sizes): the Earth's radius seen from the Moon (the Moon's parallax),
 * the Sun's and the Moon's radii together, the Earth's umbra and penumbra at the Moon's distance, the Moon's radius.
 */
export const ECLIPSE = {parallax: 0.016592, discs: 0.0094, umbra: 0.0129, penumbra: 0.0222, moon: 0.0045};

/**
 * How far the Moon is from the Sun seen from the Earth's centre (radians): a solar eclipse somewhere on the Earth when
 * below ECLIPSE.discs + ECLIPSE.parallax.
 *
 * @param {number} d Days after 1 January 2026 00:00.
 * @returns {number}
 */
export const solarGap = (d) => {
    const m = moonAt(d);
    const e = earthAt(orbitAt(d));
    const r = Math.hypot(...e);
    return Math.acos(clamp(-(m[0] * e[0] + m[1] * e[1] + m[2] * e[2]) / r, -1, 1));
};

/**
 * How far the Moon's centre is from the centre of the Earth's shadow (radians): a total lunar eclipse when below
 * ECLIPSE.umbra − ECLIPSE.moon, a partial one below ECLIPSE.umbra + ECLIPSE.moon.
 *
 * @param {number} d Days after 1 January 2026 00:00.
 * @returns {number}
 */
export const lunarGap = (d) => {
    const m = moonAt(d);
    const e = earthAt(orbitAt(d));
    const r = Math.hypot(...e);
    return Math.acos(clamp((m[0] * e[0] + m[1] * e[1] + m[2] * e[2]) / r, -1, 1));
};

/** @var {number} One second of arc in radians. */
const ARCSEC = Math.PI / 180 / 3600;

/**
 * The Earth's shadow at the Moon's distance and the Moon's size, by the Danjon rule NASA's eclipse tables use (the
 * Earth's radius 0.99834 of its equator's, the shadow enlarged by 1/85 for the air): umbra = (1 + 1/85)(0.99834 π☾ +
 * π☉) − s☉, penumbra the same + s☉; the Moon's radius 0.272481 π☾.
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {Object} {umbra, penumbra, moon, parallax (the Moon's horizontal parallax), sun (the Sun's radius)}, radians
 */
export const shadowSizes = (d) => {
    const parallax = Math.asin(6378.14 / moonPlace(d).distance);
    const r = orbitAt(d).distance;
    const sun = 959.63 * ARCSEC / r;
    const base = (1 + 1 / 85) * (0.998340 * parallax + 8.794 * ARCSEC / r);
    return {umbra: base - sun, penumbra: base + sun, moon: 0.272481 * parallax, parallax: parallax, sun: sun};
};

/** @var {Object} The kinds of lunar eclipse. */
export const LUNAR = {none: 0, penumbral: 1, partial: 2, total: 3};

/**
 * A lunar eclipse at a moment: how deep the Moon is in the Earth's shadow.
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {Object} {kind (LUNAR), umbral and penumbral magnitudes (the share of the Moon's diameter inside the
 *     umbra or penumbra; below 0 when outside), gap (lunarGap()), sizes (shadowSizes())}
 */
export const lunarEclipseAt = (d) => {
    const sizes = shadowSizes(d);
    const gap = lunarGap(d);
    const umbral = (sizes.umbra + sizes.moon - gap) / (2 * sizes.moon);
    const penumbral = (sizes.penumbra + sizes.moon - gap) / (2 * sizes.moon);
    let kind = penumbral > 0 ? LUNAR.penumbral : LUNAR.none;
    if (umbral > 0) {
        kind = umbral >= 1 ? LUNAR.total : LUNAR.partial;
    }
    return {kind: kind, umbral: umbral, penumbral: penumbral, gap: gap, sizes: sizes};
};

/**
 * The lunar eclipse at the full Moon nearest a day (within 0.6 days of it), if there is one: its greatest moment and
 * its contacts (P1 the penumbra first touched, U1 the umbra, U2 totality begins, U3 ends, U4 the umbra left, P4 the
 * penumbra; those it does not reach are null).
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC, near a full Moon.
 * @returns {Object|null} {greatest, kind, umbral, penumbral, contacts: {P1, U1, U2, U3, U4, P4}}
 */
export const lunarEclipseNear = (d) => {
    let lo = d - 0.6;
    let hi = d + 0.6;
    for (let i = 0; i < 60; i++) {
        const a = lo + (hi - lo) / 3;
        const b = hi - (hi - lo) / 3;
        if (lunarGap(a) < lunarGap(b)) {
            hi = b;
        } else {
            lo = a;
        }
    }
    const greatest = (lo + hi) / 2;
    const at = lunarEclipseAt(greatest);
    if (at.kind === LUNAR.none) {
        return null;
    }
    const s = at.sizes;
    // Where the gap crosses a radius, before or after the greatest moment (about 4 hours either side at most).
    const cross = (radius, after) => {
        if (at.gap >= radius) {
            return null;
        }
        let near = greatest;
        let far = greatest + (after ? 0.3 : -0.3);
        for (let i = 0; i < 50; i++) {
            const mid = (near + far) / 2;
            if (lunarGap(mid) < radius) {
                near = mid;
            } else {
                far = mid;
            }
        }
        return (near + far) / 2;
    };
    return {greatest: greatest, kind: at.kind, umbral: at.umbral, penumbral: at.penumbral, contacts: {
        P1: cross(s.penumbra + s.moon, false), U1: cross(s.umbra + s.moon, false), U2: cross(s.umbra - s.moon, false),
        U3: cross(s.umbra - s.moon, true), U4: cross(s.umbra + s.moon, true), P4: cross(s.penumbra + s.moon, true)}};
};

/**
 * The next lunar eclipse whose penumbra is first touched after a day (or, way −1, the last before it).
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @param {number} [way] 1 forwards (default), −1 backwards.
 * @returns {Object|null} lunarEclipseNear()'s, or null within three years
 */
export const nextLunarEclipse = (d, way = 1) => {
    // Step half a day at a time to each full Moon (where the gap from the shadow's centre is least), and look there.
    const step = 0.5 * (way < 0 ? -1 : 1);
    let before = lunarGap(d);
    let here = lunarGap(d + step);
    for (let t = d + step; Math.abs(t - d) < 1100; t += step) {
        const after = lunarGap(t + step);
        if (here <= before && here <= after && here < 0.12) {
            const e = lunarEclipseNear(t);
            if (e && (way < 0 ? e.contacts.P1 < d : e.contacts.P1 > d)) {
                return e;
            }
        }
        before = here;
        here = after;
    }
    return null;
};

/**
 * The Earth's shadow across the Moon's way, looking out from the Earth's centre along it (north the ecliptic's, x to
 * the west as the sky is seen from the Earth): the Moon's offset from the shadow's centre and the true sizes, radians.
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {Object} {moon: [x, y], beyond (the Moon on the far side of the Earth from the Sun), radius (the Moon's),
 *     umbra, penumbra, kind (LUNAR)}
 */
export const earthShadowAt = (d) => {
    const e = earthAt(orbitAt(d));
    const r = Math.hypot(...e);
    const a = e.map((c) => c / r);
    const el = Math.hypot(a[0], a[2]);
    const east = [a[2] / el, 0, -a[0] / el];
    const m = moonAt(d);
    const sizes = shadowSizes(d);
    return {moon: [-(m[0] * east[0] + m[2] * east[2]), m[1]], beyond: m[0] * a[0] + m[1] * a[1] + m[2] * a[2] > 0,
        radius: sizes.moon, umbra: sizes.umbra, penumbra: sizes.penumbra, kind: lunarEclipseAt(d).kind};
};

/** @var {Object} True sizes (km): the Earth's equatorial radius, the Sun's and the Moon's radii, the astronomical unit. */
export const KM = {earth: 6378.14, sun: 696000, moon: 1737.4, au: 149597870.7};

/** @var {Object} The kinds of solar eclipse: at a place (none, partial, annular, total) and over the Earth (hybrid too). */
export const SOLAR = {none: 0, partial: 1, annular: 2, total: 3, hybrid: 4};

/**
 * The Sun and the Moon from the Earth's centre on day d (km, in the room's frame).
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {Object} {sun: [x, y, z], moon: [x, y, z]}
 */
export const bodiesAt = (d) => {
    const orbit = orbitAt(d);
    const e = earthAt(orbit);
    const r = Math.hypot(...e);
    const m = moonAt(d);
    const dm = moonPlace(d).distance;
    return {sun: e.map((c) => -c / r * orbit.distance * KM.au), moon: m.map((c) => c * dm)};
};

const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const minus = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const unitOf = (p) => {
    const k = Math.hypot(...p);
    return p.map((c) => c / k);
};

/**
 * The Moon's shadow at the Earth (the Besselian elements' geometry): its axis (from the Sun through the Moon), where the
 * axis passes the Earth's centre (gamma, in Earth radii; the offset), the penumbra's and the umbra's radii in the plane
 * across the axis through the Earth's centre (l1, and l2: below 0 where the umbra still reaches there), the Moon's height
 * above that plane and the umbra's length from the Moon (km).
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {Object} {axis, offset: [x, y, z] (km), gamma, l1, l2, tan1 and tan2 (how fast the penumbra and the umbra
 *     narrow towards the Moon, per km of height above the plane), height, umbraLength, touches (the penumbra reaches the
 *     Earth)}
 */
export const moonShadowAt = (d) => {
    const {sun, moon} = bodiesAt(d);
    const axis = unitOf(minus(moon, sun));
    const along = dot(moon, axis);
    const offset = moon.map((c, i) => c - along * axis[i]);
    const apart = Math.hypot(...minus(moon, sun));
    const f1 = Math.asin((KM.sun + KM.moon) / apart);
    const f2 = Math.asin((KM.sun - KM.moon) / apart);
    const height = -along;
    const l1 = height * Math.tan(f1) + KM.moon / Math.cos(f1);
    const l2 = height * Math.tan(f2) - KM.moon / Math.cos(f2);
    const gamma = Math.hypot(...offset) / KM.earth;
    return {axis: axis, offset: offset, gamma: gamma, l1: l1, l2: l2, tan1: Math.tan(f1), tan2: Math.tan(f2), height: height,
        umbraLength: KM.moon / Math.sin(f2), touches: height > 0 && gamma * KM.earth < KM.earth + l1};
};

/**
 * The Moon's shadow on the ground at a place, as the Earth's shader draws it (FRAGMENT, uShadowAxis, uShadowCentre,
 * uShadowL): how far the place is from the shadow's axis and the penumbra's and the umbra's radii at its height, all in
 * Earth radii; the umbra's below 0 where it is total.
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @param {number} latitude Degrees.
 * @param {number} longitude Degrees east.
 * @returns {Object} {r, penumbra, umbra}
 */
export const groundShadowAt = (d, latitude, longitude) => {
    const s = moonShadowAt(d);
    const n = surfacePoint(latitude, longitude, d);
    const z = -dot(n, s.axis);
    const r = Math.hypot(...n.map((c, i) => c + z * s.axis[i] - s.offset[i] / KM.earth));
    return {r: r, penumbra: s.l1 / KM.earth - z * s.tan1, umbra: s.l2 / KM.earth - z * s.tan2};
};

/**
 * A place's latitude and longitude from its direction from the Earth's centre in the room (the Earth a sphere).
 *
 * @param {number[]} p The direction (any length).
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {number[]} [latitude, longitude], degrees (east positive)
 */
export const placeOf = (p, d) => {
    const [x, y, z] = earthBasis(d);
    const u = unitOf(p);
    return [Math.asin(clamp(dot(u, y), -1, 1)) / RAD, Math.atan2(-dot(u, z), dot(u, x)) / RAD];
};

/**
 * A solar eclipse as seen from a place: the Sun's and the Moon's discs from there (topocentric), how far apart, and
 * what kind of eclipse that is while the Sun is up. The magnitude is the share of the Sun's diameter covered, or, while
 * total or annular, the Moon's diameter over the Sun's (NASA's definitions).
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @param {number} latitude Degrees.
 * @param {number} longitude Degrees east.
 * @returns {Object} {kind (SOLAR, never hybrid), magnitude, up (the Sun above the horizon), sunRadius, moonRadius,
 *     apart (radians), sun and moon (unit directions from the place, in the room)}
 */
export const solarAt = (d, latitude, longitude) => {
    const {sun, moon} = bodiesAt(d);
    const n = surfacePoint(latitude, longitude, d);
    const place = n.map((c) => c * KM.earth);
    const toSun = minus(sun, place);
    const toMoon = minus(moon, place);
    const sunRadius = Math.asin(KM.sun / Math.hypot(...toSun));
    const moonRadius = Math.asin(KM.moon / Math.hypot(...toMoon));
    const s = unitOf(toSun);
    const m = unitOf(toMoon);
    const apart = Math.acos(clamp(dot(s, m), -1, 1));
    const up = dot(s, n) > 0;
    const magnitude = (sunRadius + moonRadius - apart) / (2 * sunRadius);
    let kind = SOLAR.none;
    if (up && magnitude > 0) {
        kind = SOLAR.partial;
        if (apart < Math.abs(moonRadius - sunRadius)) {
            kind = moonRadius > sunRadius ? SOLAR.total : SOLAR.annular;
        }
    }
    return {kind: kind, magnitude: kind >= SOLAR.annular ? moonRadius / sunRadius : magnitude, up: up,
        sunRadius: sunRadius, moonRadius: moonRadius, apart: apart, sun: s, moon: m};
};

/**
 * Whether the view from the pin shows a solar eclipse: the Sun up there and the Moon within three times their radii
 * together of it (the view then faces the Sun and draws their true discs).
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @param {number} latitude Degrees.
 * @param {number} longitude Degrees east.
 * @returns {Object|null} solarAt()'s, or null
 */
export const eclipseInView = (d, latitude, longitude) => {
    const at = solarAt(d, latitude, longitude);
    return at.up && at.apart < (at.sunRadius + at.moonRadius) * 3 ? at : null;
};

/**
 * Where the shadow's axis meets the Earth (the side facing the Sun), or, when it misses, the place nearest it, and
 * whether the umbra reaches the ground there (total) or not (annular).
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {Object} {point (a unit direction from the Earth's centre), central (the axis meets the Earth), total}
 */
export const shadowPoint = (d) => {
    const s = moonShadowAt(d);
    const off = s.offset.map((c) => c / KM.earth);
    const g = Math.min(s.gamma, 1);
    const point = s.gamma < 1 ? off.map((c, i) => c - Math.sqrt(1 - g * g) * s.axis[i]) : unitOf(off);
    // From the Moon along the axis to the ground there (km).
    const reach = s.height + dot(point, s.axis) * KM.earth;
    return {point: point, central: s.gamma < 1, total: s.umbraLength > reach};
};

/**
 * The solar eclipse at the new Moon nearest a day (within 1.5 days), if any: its greatest moment (the shadow's axis
 * nearest the Earth's centre), its kind over the Earth and the place of greatest eclipse (NASA's definitions).
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC, near a new Moon.
 * @returns {Object|null} {greatest, kind (SOLAR), gamma, latitude, longitude, at (solarAt() there)}
 */
export const solarEclipseNear = (d) => {
    let lo = d - 1.5;
    let hi = d + 1.5;
    const gammaAt = (t) => {
        const s = moonShadowAt(t);
        return s.height > 0 ? s.gamma : 99;
    };
    for (let i = 0; i < 70; i++) {
        const a = lo + (hi - lo) / 3;
        const b = hi - (hi - lo) / 3;
        if (gammaAt(a) < gammaAt(b)) {
            hi = b;
        } else {
            lo = a;
        }
    }
    const greatest = (lo + hi) / 2;
    const s = moonShadowAt(greatest);
    if (!s.touches) {
        return null;
    }
    const here = shadowPoint(greatest);
    const [latitude, longitude] = placeOf(here.point, greatest);
    let kind = SOLAR.partial;
    if (here.central || s.gamma * KM.earth < KM.earth + Math.abs(s.l2)) {
        kind = here.total ? SOLAR.total : SOLAR.annular;
        // Hybrid: total somewhere along the central track and annular somewhere else (each minute it crosses the Earth).
        let total = false;
        let annular = false;
        for (let t = greatest - 0.15; t <= greatest + 0.15; t += 1 / 1440) {
            const p = shadowPoint(t);
            if (p.central) {
                total = total || p.total;
                annular = annular || !p.total;
            }
        }
        if (total && annular) {
            kind = SOLAR.hybrid;
        }
    }
    return {greatest: greatest, kind: kind, gamma: s.gamma, latitude: latitude, longitude: longitude,
        at: solarAt(greatest, latitude, longitude)};
};

/**
 * The next solar eclipse after a day (its greatest moment after it).
 *
 * @param {number} d Days after 1 January 2026 00:00 UTC.
 * @returns {Object|null} solarEclipseNear()'s, or null within three years
 */
export const nextSolarEclipse = (d) => {
    let before = solarGap(d);
    let here = solarGap(d + 0.5);
    for (let t = d + 0.5; t - d < 1100; t += 0.5) {
        const after = solarGap(t + 0.5);
        if (here <= before && here <= after && here < 0.12) {
            const e = solarEclipseNear(t);
            if (e && e.greatest > d) {
                return e;
            }
        }
        before = here;
        here = after;
    }
    return null;
};

/**
 * The values and accumulators that show a moment: the date control at its day of the year (at most 365), the rest of
 * the moment in the first accumulator; everything else as it was.
 *
 * @param {number} t The moment: days after 1 January 2026 00:00 UTC.
 * @param {number[]} values The values now.
 * @returns {Object} {acc, values}
 */
export const goTo = (t, values) => {
    const v = clampValues(values);
    // The date control at the day where the user is (shown()), so setting it again to that day changes nothing.
    const day = Math.min(365, calendarYear(localDay(t)).day);
    v[0] = day;
    return {acc: [t - (day - 1), 0], values: v};
};

/**
 * The moment of a clock reading: days after 1 January 2026 00:00 UTC.
 *
 * @param {number} ms Milliseconds since 1970 (Date.now()).
 * @returns {number}
 */
export const dayOfClock = (ms) => (ms - Date.UTC(2026, 0, 1)) / 86400000;

/** @var {number} How long before a lunar eclipse's first contact (P1) "Next lunar eclipse" goes to (days: an hour). */
export const ECLIPSE_LEAD = 1 / 24;

/**
 * The panel's actions (sim.php actions()): "now" goes to this moment (the device's clock, UTC), all else as it
 * was; "nexteclipse" goes to an hour before the next lunar eclipse begins, in the day view (its six hours then pass in
 * half a minute at 1×), with the Moon and the shadow lines shown; "nextsolar" goes to the next solar eclipse's greatest
 * moment with the pin at the place of greatest eclipse, in the view from the pin (the day view, the Moon shown).
 *
 * @param {string} id The action.
 * @param {number[]} acc The accumulators now.
 * @param {number[]} values The values now.
 * @param {number} [now] The clock (ms since 1970; default Date.now()).
 * @returns {Object|null} {acc, values} to go to, or null (no such action, or no eclipse within three years)
 */
export const act = (id, acc, values, now = Date.now()) => {
    if (id === 'now') {
        return goTo(dayOfClock(now), values);
    }
    if (id === 'nextsolar') {
        const e = nextSolarEclipse(dayOf(acc, values) + 0.01);
        if (!e) {
            return null;
        }
        const to = goTo(e.greatest, values);
        to.values[1] = VIEW.day;
        to.values[2] = 1;
        to.values[3] = Math.round(e.latitude * 10) / 10;
        to.values[5] = Math.round(e.longitude * 10) / 10;
        to.values[6] = FOLLOW.pin;
        to.values[9] = 1;
        return to;
    }
    if (id !== 'nexteclipse') {
        return null;
    }
    const d = dayOf(acc, values);
    const e = nextLunarEclipse(d + ECLIPSE_LEAD + 0.01);
    if (!e) {
        return null;
    }
    const to = goTo(e.contacts.P1 - ECLIPSE_LEAD, values);
    to.values[1] = VIEW.day;
    to.values[2] = 1;
    to.values[9] = 1;
    return to;
};

/**
 * The opening moment a teacher chose (exhibit.js openingSim()): opens_with.sim's year (1800 to 2200) and hour (UTC, 0
 * to 24, decimals for minutes) with its day (the date parameter: the day of that year), so a room can open on 12
 * August 2026 at 17:45 UTC, or on 22 July 2028 in Sydney with the latitude, longitude and follow values beside them.
 *
 * @param {Object} start opens_with.sim
 * @param {number[]} values The opening values (the teacher's parameters already in them).
 * @returns {Object|null} {acc, values}, or null when neither year nor hour is given
 */
export const opening = (start, values) => {
    const year = Number(start.year);
    const hour = Number(start.hour);
    if (!Number.isFinite(year) && !Number.isFinite(hour)) {
        return null;
    }
    const y = Number.isFinite(year) ? clamp(Math.round(year), 1800, 2200) : 2026;
    const v = clampValues(values);
    const t = (Date.UTC(y, 0, 1) - Date.UTC(2026, 0, 1)) / 86400000 + v[0] - 1
        + (Number.isFinite(hour) ? clamp(hour, 0, 24) : 0) / 24;
    return goTo(Math.min(DATE_RANGE[1], Math.max(DATE_RANGE[0], t)), v);
};

/**
 * The Moon's age: days since the last new Moon, from how far it has gone round from the Sun's direction (seen from the
 * Earth, along the ecliptic).
 *
 * @param {number} d Days after 1 January 2026 00:00.
 * @returns {number} 0 to SYNODIC_MONTH
 */
export const moonAge = (d) => {
    const m = moonAt(d);
    const e = earthAt(orbitAt(d));
    // Ecliptic longitudes (room x, −z): the Moon's and the Sun's (the Sun seen from the Earth is −e).
    const lm = Math.atan2(-m[2], m[0]);
    const ls = Math.atan2(e[2], -e[0]);
    const elongation = (((lm - ls) / RAD) % 360 + 360) % 360;
    return elongation / 360 * SYNODIC_MONTH;
};

/**
 * The Moon's frame in the room on day d, tidally locked: its map's x (longitude 0, the middle of the near side) points
 * at the Earth all the time, its y along its orbit's north, so it turns once per orbit and its far side is never seen
 * from the Earth.
 *
 * @param {number} d Days after 1 January 2026 00:00.
 * @returns {number[][]} [x, y, z] unit vectors in the room.
 */
export const moonBasis = (d) => {
    const m = moonAt(d);
    const ahead = moonAt(d + 0.05);
    const x = m.map((c) => -c);
    // The orbit's north: m × ahead (the Moon goes round anticlockwise seen from the north), made square to x.
    let y = [m[1] * ahead[2] - m[2] * ahead[1], m[2] * ahead[0] - m[0] * ahead[2], m[0] * ahead[1] - m[1] * ahead[0]];
    const k = y[0] * x[0] + y[1] * x[1] + y[2] * x[2];
    y = y.map((c, i) => c - k * x[i]);
    const ny = Math.hypot(...y);
    y = y.map((c) => c / ny);
    const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    return [x, y, z];
};

/**
 * The Moon's longitude that faces the Earth on day d (0: the middle of the near side).
 *
 * @param {number} d Days after 1 January 2026 00:00.
 * @returns {number} Degrees, −180 to 180.
 */
export const moonFacing = (d) => {
    const [x, , z] = moonBasis(d);
    const toEarth = moonAt(d).map((c) => -c);
    const a = toEarth[0] * x[0] + toEarth[1] * x[1] + toEarth[2] * x[2];
    const c = toEarth[0] * z[0] + toEarth[1] * z[1] + toEarth[2] * z[2];
    return Math.atan2(-c, a) / RAD;
};

/**
 * The Earth's place in the room on day d.
 *
 * @param {Object} orbit orbitAt()
 * @returns {number[]} [x, y, z] (m)
 */
export const earthAt = (orbit) => {
    // The Earth's own longitude is the Sun's plus 180°; ecliptic (cos, sin) → room (x, −z).
    const l = (orbit.longitude + 180) * RAD;
    const r = SIZES.orbit * orbit.distance;
    return [r * Math.cos(l), 0, -r * Math.sin(l)];
};

/**
 * The readouts for these accumulators and values: the same in every browser.
 *
 * @param {number[]} acc The accumulators.
 * @param {number[]} values The values.
 * @param {number} [hold] How far the spin is held (shownSpin(); default 0: the true turn).
 * @returns {Object} {day, declination, distance (million km), noonheight, daylight, insolation, seasons: [n, s],
 *     minutes (minutes after 00:00 UTC; the day and month views), sunnow (the Sun's height at the pin as drawn, degrees),
 *     moonage (days since the last new Moon)}
 */
export const readings = (acc, values, hold = 0) => {
    const v = clampValues(values);
    const d = dayOf(acc, values);
    const orbit = orbitAt(d);
    const day = dayAt(v[3], orbit.declination, orbit.distance);
    const round = (x, k) => Math.round(x * k) / k;
    const turn = shownSpin(acc, values, hold);
    return {day: d, declination: round(orbit.declination, 10), distance: round(orbit.distance * AU_MKM, 10),
        noonheight: round(Math.max(day.noon, 0), 10), daylight: round(day.daylight, 10),
        insolation: Math.round(day.insolation), seasons: seasonsAt(orbit.longitude),
        minutes: Math.floor((((d % 1) + 1) % 1) * 1440), sunnow: round(sunHeight(v[3], v[5], d, turn), 10),
        moonage: round(moonAge(d), 10)};
};

/**
 * @var {number} How far over the ground the eyes are in a headset in the views from it (m): a head moves, and nearer it would be
 *     inside the Earth, where nothing of it is seen but its axis.
 */
export const HEADROOM = 0.45;

/**
 * The values with nobody carried: free flight (the hand's board in a headset, "Let go").
 *
 * @param {number[]} values The values.
 * @returns {number[]}
 */
export const letGo = (values) => {
    const next = clampValues(values);
    next[6] = FOLLOW.free;
    return next;
};

/**
 * Where a follow view puts the visitor's eyes, in the exhibit's frame (origin the Sun's centre), and what they look
 * at; null for free flight.
 * - ride with the Earth / the Moon: carried along with it, starting on its sunny side and a little above, looking at
 *   it; orbit: true (on a screen the visitor turns the view round it and zooms; in a headset only the place is
 *   carried and the head turns freely).
 * - from the Sun: on the line from the Sun, 4 m short of the Earth with the Sun behind, looking at its lit face
 *   (near enough to see the map, the tilt and the day's edge; from the Sun itself the Earth would be a dot).
 * - from the pin during a solar eclipse there (eclipseInView()): at the pin, facing the Sun however high it is.
 * - from the pin: eyes 5 cm over the ground 9 cm from the pin's stick, behind it and 40° to one side, facing the
 *   Sun while it is up (else the Moon), looking across the stick and its shadow to the Sun while it is below 45° (and
 *   the Moon when it is up near it), with the ground's own vertical as up so the horizon is level; when neither is
 *   up, straight up at the sky. That is where the view starts: body (the Earth's centre and turn, and the visitor's
 *   pinlock) then holds the eyes on the ground there while it plays, the view held to the sky or to the Earth and
 *   turned by the drag (on a screen; a headset carries the eyes only).
 * - from the Earth, watching the Moon: just off the Earth on the Moon's side, the gaze following the Moon round its
 *   orbit (its phases, a new Moon between the Earth and the Sun); marker: true (a headset shows a ring round the Moon
 *   instead of turning the head).
 *
 * @param {number[]} acc The accumulators.
 * @param {number[]} values The values.
 * @param {number} [hold] How far the spin is held (shownSpin(); default 0: the true turn).
 * @returns {Object|null} {kind (the follow choice), position: [x, y, z], look: [x, y, z], anchor (what is ridden, the
 *     centre an orbiting view turns round), orbit, up: [x, y, z] (the pin's view only: the ground's vertical), body:
 *     {centre, turn: [x, y, z, w], lock} (the pin's view only: the Earth to hold the eyes on), marker, headset: [x, y, z]
 *     (the views from the ground: where the eyes are in a headset, HEADROOM over it)}
 */
export const viewpointAt = (acc, values, hold = 0) => {
    const v = clampValues(values);
    if (v[6] === FOLLOW.free) {
        return null;
    }
    const d = dayOf(acc, values);
    const e = earthAt(orbitAt(d));
    const r = Math.hypot(...e);
    const out = e.map((c) => c / r);
    const add = (p, q, k) => p.map((c, i) => c + q[i] * k);
    const side = [-out[2], 0, out[0]];
    const moonCentre = add(e, moonAt(d), SIZES.moonOrbit);
    if (v[6] === FOLLOW.rideEarth) {
        // Towards the Sun and to one side (the Earth's direction of travel), a little above: the day side, lit.
        const position = add(add(add(e, out, -2.4), side, 2.2), [0, 1, 0], 0.9);
        return {kind: FOLLOW.rideEarth, position: position, look: e.slice(), anchor: e.slice(), orbit: true};
    }
    if (v[6] === FOLLOW.rideMoon) {
        const position = add(add(add(moonCentre, out, -0.7), side, 0.6), [0, 1, 0], 0.25);
        return {kind: FOLLOW.rideMoon, position: position, look: moonCentre.slice(), anchor: moonCentre.slice(), orbit: true};
    }
    if (v[6] === FOLLOW.sun) {
        return {kind: FOLLOW.sun, position: add(add(e, out, -4), [0, 1, 0], 0.3), look: e.slice()};
    }
    if (v[6] === FOLLOW.watchMoon) {
        const m = moonAt(d);
        return {kind: FOLLOW.watchMoon, position: add(e, m, SIZES.earth + 0.12), look: moonCentre.slice(), marker: true,
            headset: add(e, m, SIZES.earth + HEADROOM)};
    }
    const spin = shownSpin(acc, values, hold);
    const n = surfacePoint(v[3], v[5], d, spin);
    // Held on the Earth once there (contract C3, opts.body): the eyes stay where they stand on the ground; the view
    // stays held to the sky or turns with the Earth, as the visitor chose, and the drag turns it.
    const body = {centre: e.slice(), turn: basisQuaternion(earthBasis(d, spin)), lock: v[8]};
    const moon = add(e, moonAt(d), SIZES.moonOrbit);
    const pin = add(e, n, SIZES.earth);
    const above = add(pin, n, HEADROOM);
    const unit = (w) => {
        const k = Math.hypot(...w);
        return w.map((c) => c / k);
    };
    const toward = (from, target) => unit(target.map((c, i) => c - from[i]));
    const height = (w) => w[0] * n[0] + w[1] * n[1] + w[2] * n[2];
    const sun = toward(pin, [0, 0, 0]);
    const lunar = toward(pin, moon);
    const sunUp = height(sun) > 0;
    const moonUp = height(lunar) > 0;
    // What to face across the ground: the Sun while it is up, else the Moon while it is up; at night with neither,
    // the sky straight up.
    let faced = moonUp ? lunar : null;
    if (sunUp) {
        faced = sun;
    }
    if (!faced) {
        const position = add(pin, n, 0.08);
        const side = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        const skyUp = unit(side.map((c, i) => c - height(side) * n[i]));
        return {kind: FOLLOW.pin, position: position, look: add(position, n, 1), up: skyUp, body: body, headset: above};
    }
    // A solar eclipse there: face the Sun, however high it is (its true disc and the Moon's are drawn there).
    if (sunUp && eclipseInView(d, v[3], v[5])) {
        const eyes = add(pin, n, PIN_EYES);
        return {kind: FOLLOW.pin, position: eyes, look: add(eyes, toward(eyes, [0, 0, 0]), 1), up: n.slice(), body: body,
            headset: above};
    }
    let level = faced.map((c, i) => c - height(faced) * n[i]);
    level = Math.hypot(...level) > 1e-9 ? unit(level) : unit([-n[1], n[0], 0]);
    // Stand 20 cm from the stick, behind it and 40° to one side of the line from what is faced, with the eyes 12 cm
    // over the ground: the stick below eye height in front (on a 1 m globe the ground falls away fast), its shadow
    // running across the ground, the horizon level (up: the ground's own vertical there).
    const across = unit([n[1] * level[2] - n[2] * level[1], n[2] * level[0] - n[0] * level[2],
        n[0] * level[1] - n[1] * level[0]]);
    const away = level.map((c, i) => -c * Math.cos(PIN_ASIDE) + across[i] * Math.sin(PIN_ASIDE));
    const foot = unit(n.map((c, i) => c * SIZES.earth + away[i] * PIN_BACK));
    const position = add(e, foot, SIZES.earth + PIN_EYES);
    const up = foot;
    // Look across the stick (its middle) and the Sun, and the Moon when it is up near enough to share the view.
    const stick = toward(position, add(pin, n, PIN_STICK / 2));
    // The stick counts double: the ground, the stick and its shadow fill the lower part, the low Sun the upper.
    let gaze = stick.map((c) => c * 2);
    // A Sun low enough to share the picture with the ground pulls the view up to it; a high one (above PIN_SKY)
    // cannot, so the view stays on the stick and its short shadow.
    if (sunUp && height(sun) < Math.sin(PIN_SKY)) {
        gaze = gaze.map((c, i) => c + toward(position, [0, 0, 0])[i]);
    }
    const toMoon = toward(position, moon);
    if (moonUp && (!sunUp || Math.acos(Math.min(1, toMoon[0] * sun[0] + toMoon[1] * sun[1] + toMoon[2] * sun[2])) < 1.6)) {
        gaze = gaze.map((c, i) => c + toMoon[i]);
    }
    gaze = unit(gaze);
    // The stick stays in view: no more than PIN_SPAN from the gaze.
    const off = Math.acos(Math.min(1, gaze[0] * stick[0] + gaze[1] * stick[1] + gaze[2] * stick[2]));
    if (off > PIN_SPAN) {
        const k = Math.sin(off - PIN_SPAN) / Math.sin(off);
        const m = Math.sin(PIN_SPAN) / Math.sin(off);
        gaze = unit(stick.map((c, i) => c * k + gaze[i] * m));
    }
    return {kind: FOLLOW.pin, position: position, look: add(position, gaze, 1), up: up, body: body, headset: above};
};

/**
 * A seed from a text (a polynomial hash below 2^32, in plain arithmetic): not used by the orrery (nothing in it is
 * chance), kept for the module interface.
 *
 * @param {string} text The text.
 * @returns {number}
 */
export const hashSeed = (text) => {
    let h = 7;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
        h = (h * 31 + s.charCodeAt(i)) % 4294967296;
    }
    return h;
};

/**
 * @var {string} The bodies' shader: the map lit by the Sun (a sharp terminator, a true night side), the special
 * latitudes, the heat map over the map.
 */
const VERTEX = `
varying vec3 vNormalW;
varying vec2 vUv;
void main() {
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `
uniform sampler2D uMap;
uniform float uHasMap;
uniform vec3 uSun;
uniform vec3 uAxis;
uniform vec3 uBase;
uniform float uMode;
uniform float uGrid;
uniform float uDecl;
uniform float uDist;
uniform float uPin;
uniform float uTop;
uniform float uEclipse;
uniform vec3 uMoonDir;
uniform vec3 uSunDir;
uniform vec3 uShadow;
uniform vec3 uShadowAxis;
uniform vec3 uShadowCentre;
uniform vec4 uShadowL;
uniform float uBlur;
varying vec3 vNormalW;
varying vec2 vUv;
vec3 ramp(float k) {
    k = clamp(k, 0.0, 1.0);
    vec3 c0 = vec3(0.05, 0.10, 0.45);
    vec3 c1 = vec3(0.10, 0.55, 0.95);
    vec3 c2 = vec3(1.00, 0.85, 0.15);
    vec3 c3 = vec3(0.90, 0.12, 0.05);
    if (k < 0.33) { return mix(c0, c1, k / 0.33); }
    if (k < 0.66) { return mix(c1, c2, (k - 0.33) / 0.33); }
    return mix(c2, c3, (k - 0.66) / 0.34);
}
void main() {
    vec3 n = normalize(vNormalW);
    float lit = dot(n, normalize(uSun));
    float lat = asin(clamp(dot(n, normalize(uAxis)), -1.0, 1.0));
    vec3 surface = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb : uBase;
    // A fast spin: the map averaged over the angle turned this frame (uBlur, a fraction of a turn), along the
    // longitudes only, so the day and night, the latitudes and the axis stay sharp. Each sample is read from a coarser
    // level of the map as the samples spread (no steps between them). The map's seas are sea blue already
    // (textures/README.md), so the average keeps them blue.
    if (uHasMap > 0.5 && uBlur > 0.002) {
        vec3 sum = vec3(0.0);
        float bias = clamp(log2(uBlur * 4096.0 / 48.0), 0.0, 6.0);
        for (int i = 0; i < 48; i++) {
            sum += texture2D(uMap, vec2(vUv.x + ((float(i) + 0.5) / 48.0 - 0.5) * uBlur, vUv.y), bias).rgb;
        }
        surface = sum / 48.0;
    }
    // Day: bright everywhere the Sun is up, brightest where it is overhead, so a whole sunlit face reads as day; a
    // short twilight band (a few degrees); night: the map faint under a blue-black tint, darker than any lit part.
    float day = smoothstep(-0.03, 0.03, lit);
    float light = 0.62 + 0.5 * max(lit, 0.0);
    vec3 night = surface * 0.07 + vec3(0.006, 0.012, 0.035);
    vec3 colour = surface;
    if (uMode > 0.5 && uMode < 1.5) {
        // Now: how directly the rays hit each point at this moment (none at night), over the map.
        colour = mix(surface, ramp(max(lit, 0.0) / (uDist * uDist)), 0.55 * day);
    } else if (uMode > 1.5) {
        float c = clamp(-tan(lat) * tan(uDecl), -1.0, 1.0);
        float h0 = acos(c);
        float q = 1361.0 / 3.14159265 / (uDist * uDist) * (h0 * sin(lat) * sin(uDecl) + cos(lat) * cos(uDecl) * sin(h0));
        colour = mix(surface, ramp(max(q, 0.0) / uTop), 0.55);
    }
    colour = mix(night, colour * light, day);
    // Eclipses. On the Earth (1), the Moon's shadow where it truly falls (sim.js moonShadowAt(), in Earth radii: the
    // axis, where it crosses the plane through the Earth's centre, the penumbra's and the umbra's radii there and how
    // they change with the height above it): the penumbra a soft darkening towards its middle, the umbra a black spot
    // (the antumbra of an annular eclipse a dim gold one) inside a thin ring that shows where it is from afar. On the
    // Moon (2), the Earth's umbra, red, and penumbra, from the true angles: uMoonDir and uSunDir are the Moon's and the
    // Sun's directions from the Earth's centre.
    vec3 sd = normalize(uSunDir);
    vec3 md = normalize(uMoonDir);
    if (uEclipse > 0.5 && uEclipse < 1.5 && uShadowL.x > 0.0 && lit > -0.02) {
        vec3 a = normalize(uShadowAxis);
        float z = -dot(n, a);
        float r = length(n + z * a - uShadowCentre);
        float pen = uShadowL.x - z * uShadowL.z;
        float umb = uShadowL.y - z * uShadowL.w;
        float inPen = clamp(1.0 - r / pen, 0.0, 1.0);
        colour *= 1.0 - 0.72 * pow(inPen, 0.7);
        float core = abs(umb);
        float spot = 1.0 - smoothstep(core * 0.85, core * 1.15 + 0.002, r);
        vec3 dark = umb < 0.0 ? vec3(0.01, 0.01, 0.02) : vec3(0.42, 0.30, 0.10);
        colour = mix(colour, dark, spot);
        float mark = max(core + 0.012, 0.06);
        float ring = 1.0 - smoothstep(0.004, 0.011, abs(r - mark));
        colour = mix(colour, umb < 0.0 ? vec3(1.0, 0.36, 0.16) : vec3(1.0, 0.82, 0.32), ring * 0.9);
    } else if (uEclipse > 1.5 && dot(md, sd) < 0.0) {
        // g: how far this point of the Moon is from the shadow's axis, seen from the Earth's centre (uShadow: the
        // umbra's and the penumbra's radii and the Moon's, true angles of the moment, sim.js shadowSizes()). The
        // penumbra dims the Moon more and more towards the umbra; the umbra's edge is a sharp curve across it (part of
        // a circle three times the Moon's size); inside, the Moon is copper-red, darkest towards the shadow's centre.
        vec3 anti = -sd;
        vec3 p = n - dot(n, md) * md;
        float g = length((md - dot(md, anti) * anti) + uShadow.z * (p - dot(p, anti) * anti));
        float umbra = 1.0 - smoothstep(uShadow.x - 0.00022, uShadow.x + 0.00022, g);
        float depth = clamp((uShadow.y - g) / (uShadow.y - uShadow.x), 0.0, 1.0);
        vec3 copper = vec3(0.55, 0.19, 0.08) * (0.45 + 0.55 * clamp(g / uShadow.x, 0.0, 1.0));
        colour = mix(colour * (1.0 - 0.8 * depth * depth), colour * copper, umbra);
    }
    if (uGrid > 0.5) {
        float deg = lat * 57.2957795;
        float w = fwidth(deg) * 1.2;
        float line = 0.0;
        line = max(line, 1.0 - smoothstep(0.0, w, abs(deg)));
        line = max(line, 1.0 - smoothstep(0.0, w, abs(abs(deg) - 23.44)));
        line = max(line, 1.0 - smoothstep(0.0, w, abs(abs(deg) - 66.56)));
        colour = mix(colour, vec3(0.95, 0.95, 0.95) * max(day, 0.25), line * 0.45);
        float pin = 1.0 - smoothstep(0.0, w * 1.5, abs(deg - uPin));
        colour = mix(colour, vec3(1.0, 0.2, 0.6) * max(day, 0.35), pin * 0.6);
    }
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

/** @var {string} Where the maps are, under the site's address (sim/orrery/textures, see its README). */
const TEXTURES = '/mod/vrroom/sim/orrery/textures/';

/** @var {string} Changed with the maps, so browsers fetch the new ones at once. */
const MAPS_REVISION = '2026121302';

/**
 * The words for a moment in the zone shown (setZone()), in a language: the date (March 3, with its year outside 2026),
 * the time (20:34 JST: the zone's short name, else its offset from UTC), the same in UTC (11:34 UTC) and all of it
 * (March 3, 2026, 20:34 JST).
 *
 * @param {string} lang The user's language (Moodle's: en, ja, pt_br).
 * @returns {Object} {date(d), time(d), utc(d), full(d)}
 */
export const clockTexts = (lang) => {
    const tag = String(lang || 'en').replace('_', '-');
    const make = (language, opts) => {
        try {
            return new Intl.DateTimeFormat(language, opts);
        } catch (e) {
            return new Intl.DateTimeFormat('en', opts);
        }
    };
    const where = zone.name;
    const day = make(tag, {month: 'long', day: 'numeric', timeZone: where});
    const year = make(tag, {year: 'numeric', month: 'long', day: 'numeric', timeZone: where});
    const clock = make(tag, {hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: where});
    const utc = make(tag, {hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC'});
    // The zone's short name: the language's, else English's (EST, AEDT), else a few common ones Intl gives only as
    // offsets (JST), else the offset itself (UTC+9).
    const known = {'Asia/Tokyo': 'JST', 'Asia/Seoul': 'KST', 'Asia/Kolkata': 'IST', 'Asia/Hong_Kong': 'HKT'};
    const names = [tag, 'en-US', 'en-AU', 'en-GB'].map((language) => make(language, {timeZoneName: 'short', timeZone: where}));
    const offsetName = (d) => {
        const minutes = Math.round(zoneOffset(d) * 1440);
        const h = Math.floor(Math.abs(minutes) / 60);
        const m = Math.abs(minutes) % 60;
        return minutes === 0 ? 'UTC' : `UTC${minutes < 0 ? '−' : '+'}${h}${m ? `:${String(m).padStart(2, '0')}` : ''}`;
    };
    const short = (d) => {
        const at = new Date(Date.UTC(2026, 0, 1) + d * 86400000);
        for (const format of names) {
            const name = (format.formatToParts(at).find((p) => p.type === 'timeZoneName') || {}).value || '';
            if (name && !/^(GMT|UTC)[+−-]/.test(name)) {
                return name;
            }
        }
        return known[where] || offsetName(d);
    };
    const at = (d) => new Date(Date.UTC(2026, 0, 1) + d * 86400000);
    const time = (d) => `${clock.format(at(d))} ${short(d)}`;
    const date = (d) => (calendarYear(localDay(d)).year === 2026 ? day : year).format(at(d));
    return {date: date, time: time, utc: (d) => `${utc.format(at(d))} UTC`,
        full: (d) => `${year.format(at(d))}, ${time(d)}`};
};

/** @var {Object} The words of the readouts and the label until the language strings are here (label_<key>). */
export const WORDS = Object.freeze({spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter', north: 'North',
    south: 'South', yearnoon: 'Pin at noon',
    yearmidnight: 'Pin at midnight', polaris: 'Polaris',
    polarisnote: 'The North Star: the Earth\'s axis points here', scp: 'South Celestial Pole',
    scpnote: 'The Earth\'s axis points here', crux: 'Southern Cross', pointers: 'The Pointers',
    event0: 'March equinox', event1: 'June solstice', event2: 'September equinox', event3: 'December solstice',
    begins: '{$a} begins', eclipse0: 'None', eclipse1: 'Penumbral', eclipse2: 'Partial', eclipse3: 'Total',
    solar0: 'None', solar1: 'Partial', solar2: 'Annular', solar3: 'Total'});

/** @var {string[]} The words' keys (the strings label_<key> of vrroomsim_orrery). */
export const WORD_KEYS = Object.keys(WORDS);

/**
 * The solar eclipse at the pin in words: its kind and, while there is one, the share of the Sun's diameter covered.
 *
 * @param {Object} at solarAt()'s {kind, magnitude}.
 * @param {Object} words WORDS, or the user's language's.
 * @param {string} lang The user's language.
 * @returns {string}
 */
export const solarText = (at, words, lang) => (at.kind === SOLAR.none ? words.solar0
    : `${words[`solar${at.kind}`]} (${new Intl.NumberFormat(String(lang || 'en').replace('_', '-'),
        {maximumFractionDigits: 3}).format(at.magnitude)})`);

/**
 * The readouts at these accumulators and values, as the panel shows them (the date and the seasons as text in the
 * user's language): the 3D room's outputs() and the list view's reader() alike.
 *
 * @param {number[]} acc The accumulators.
 * @param {number[]} values The values.
 * @param {Object} how {words, texts (clockTexts()), lang, hold (shownSpin(); 0: the true turn)}
 * @returns {Object} {date, time, seasonnorth, seasonsouth, distance, noonheight, daylight, insolation, sunnow,
 *     moonage, eclipse, solar, tips: {time, date}}
 */
export const outputsOf = (acc, values, how) => {
    const words = how.words;
    const texts = how.texts;
    const hold = how.hold || 0;
    const r = readings(acc, values, hold);
    const v = clampValues(values);
    // The time where the user is (20:34 JST), with UTC as its tooltip (exhibit.js: an output's tip).
    const moment = dayOf(acc, values);
    let time = texts.time(moment);
    const tips = {time: texts.utc(moment), date: `${texts.full(moment)} (${texts.utc(moment)})`};
    if (v[1] === VIEW.year && v[7] > 0 && hold >= 0.5) {
        time = v[7] === 2 ? words.yearmidnight : words.yearnoon;
        delete tips.time;
    }
    return {date: texts.date(moment), time: time, seasonnorth: words[r.seasons[0]], seasonsouth: words[r.seasons[1]],
        distance: r.distance, noonheight: r.noonheight, daylight: r.daylight, insolation: r.insolation,
        sunnow: r.sunnow, moonage: r.moonage, eclipse: words[`eclipse${lunarEclipseAt(r.day).kind}`],
        solar: solarText(solarAt(r.day, v[3], v[5]), words, how.lang), tips: tips};
};

/**
 * The readouts without the 3D room (the simulation contract's optional reader(): the list view shows a simulation's
 * readouts with it, at the values the student sets there): {outputs(acc, values), ready (a Promise: the words in the
 * user's language are loaded, or could not be)}.
 *
 * @param {Object} [options] {strings (words to use), lang, timezone (IANA)}
 * @returns {Object}
 */
export const reader = (options = {}) => {
    const words = Object.assign({}, WORDS, options.strings || {});
    const lang = options.lang || (typeof document !== 'undefined' && document.documentElement
        && document.documentElement.lang) || 'en';
    if (options.timezone) {
        setZone(options.timezone);
    }
    const texts = clockTexts(lang);
    let ready = Promise.resolve();
    if (!options.strings && typeof window !== 'undefined' && typeof window.require === 'function') {
        ready = new Promise((resolve) => {
            window.require(['core/str'], (str) => {
                str.getStrings(WORD_KEYS.map((key) => ({key: `label_${key}`, component: 'vrroomsim_orrery'})))
                    .then((list) => {
                        WORD_KEYS.forEach((key, i) => {
                            words[key] = list[i];
                        });
                        resolve();
                        return null;
                    }).catch(() => resolve());
            }, () => resolve());
        });
    }
    return {outputs: (acc, values) => outputsOf(acc, values, {words: words, texts: texts, lang: lang}), ready: ready};
};

/**
 * Where the eye is that a picture is being drawn for. Read off the camera, never asked for (getWorldPosition()): a headset's
 * eyes have their place in the room from three.js for this picture only, and asked for it they forget where the visitor
 * stands: all that is drawn after that is seen from the middle of the room.
 *
 * @param {Object} camera The camera an onBeforeRender() was given, or the headset's.
 * @param {Object} to THREE.Vector3, set to it.
 * @returns {Object} to
 */
const placeOfEye = (camera, to) => to.setFromMatrixPosition(camera.matrixWorld);

/**
 * Draw the Sun, the Earth and the Moon in an exhibit.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options {parent (the exhibit's frame, origin the Sun's centre), strings (optional words for the
 *     label: {spring, summer, autumn, winter, north, south}), lang (for the date), timezone (the user's, IANA:
 *     the dates and times are shown in it, setZone()), wwwroot (the site's address, for
 *     the maps; else the page's)}
 * @returns {Object} {draw(acc, values), outputs(acc, values), viewpoint(acc, values), dispose()}
 */
export const create = (THREE, options) => {
    const holder = new THREE.Group();
    holder.name = 'vrroomsim-orrery';
    options.parent.add(holder);
    const disposables = [];
    const keep = (thing) => {
        disposables.push(thing);
        return thing;
    };
    // The Sun: bright, unlit, with its glow and corona: a pearly light fading out to three times its radius, always facing
    // the viewer. Drawn behind anything nearer (the Moon at an eclipse hides the Sun's face and the corona shows round it).
    const sun = new THREE.Mesh(keep(new THREE.SphereGeometry(SIZES.sun, 48, 24)),
        keep(new THREE.MeshBasicMaterial({color: 0xffd36b})));
    sun.name = 'vrroomsim-orrery-sun';
    holder.add(sun);
    if (typeof document !== 'undefined') {
        const glow = document.createElement('canvas');
        glow.width = 256;
        glow.height = 256;
        const g = glow.getContext('2d');
        // Radii as fractions of the sprite's half width, which is CORONA Sun radii.
        const ring = g.createRadialGradient(128, 128, 0, 128, 128, 128);
        const at = (k) => k / CORONA;
        // Clear over the Sun's own disc (the sphere shows there, a clean disc), then an even glow falling off from its
        // edge: no bright ring, which would show as a crescent wherever the sphere's outline and the glow differ.
        ring.addColorStop(0, 'rgba(255, 246, 225, 0)');
        ring.addColorStop(at(0.9), 'rgba(255, 246, 225, 0)');
        ring.addColorStop(at(1.0), 'rgba(255, 240, 210, 0.55)');
        ring.addColorStop(at(1.5), 'rgba(255, 226, 180, 0.34)');
        ring.addColorStop(at(2.1), 'rgba(255, 210, 160, 0.14)');
        ring.addColorStop(1, 'rgba(255, 200, 150, 0)');
        g.fillStyle = ring;
        g.fillRect(0, 0, 256, 256);
        const map = keep(new THREE.CanvasTexture(glow));
        map.colorSpace = THREE.SRGBColorSpace;
        // A disc turned to face the eye (not the screen, as a sprite is): its circle and the sphere's outline are then the
        // same cone of sight lines round the eye-Sun line, so they match anywhere in the view (a screen-facing glow is off
        // the sphere's outline near the view's edges, a crescent on one side).
        const corona = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.MeshBasicMaterial({map: map,
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending})));
        corona.name = 'vrroomsim-orrery-corona';
        corona.scale.setScalar(2 * CORONA * SIZES.sun);
        corona.raycast = () => null;
        corona.frustumCulled = false;
        // A sphere seen from near looks larger than its radius (its outline is where the sight lines touch it): the glow
        // grows to match, so it starts at the disc's edge from any distance.
        const sunAt = new THREE.Vector3();
        const eyeAt = new THREE.Vector3();
        corona.onBeforeRender = (renderer, scene, camera) => {
            placeOfEye(camera, eyeAt);
            sun.getWorldPosition(sunAt);
            const scale = new THREE.Vector3();
            sun.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
            const r = SIZES.sun * scale.x;
            const d = Math.max(eyeAt.distanceTo(sunAt), r * 1.05);
            const grow = d / Math.sqrt(d * d - r * r);
            corona.scale.setScalar(2 * CORONA * SIZES.sun * grow);
            corona.lookAt(eyeAt);
            corona.updateMatrixWorld();
            corona.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, corona.matrixWorld);
        };
        holder.add(corona);
    }
    // The Earth's orbit: the real oval, faint.
    const points = [];
    for (let i = 0; i <= 256; i++) {
        points.push(new THREE.Vector3(...earthAt(orbitAt(YEAR_DAYS * i / 256))));
    }
    const orbit = new THREE.Line(keep(new THREE.BufferGeometry().setFromPoints(points)),
        keep(new THREE.LineBasicMaterial({color: 0x8aa4c8, transparent: true, opacity: 0.45})));
    orbit.name = 'vrroomsim-orrery-orbit';
    orbit.raycast = () => null;
    holder.add(orbit);
    // The maps (NASA, see textures/README.md): until they load, plain colours.
    const page = typeof window !== 'undefined' && window.M && window.M.cfg ? window.M.cfg.wwwroot : '';
    const root = options.wwwroot !== undefined ? options.wwwroot : page;
    const uniforms = (base, grid) => ({uMap: {value: null}, uHasMap: {value: 0}, uSun: {value: new THREE.Vector3(1, 0, 0)},
        uAxis: {value: new THREE.Vector3(...AXIS)}, uBase: {value: new THREE.Color(base)}, uMode: {value: 0},
        uGrid: {value: grid}, uDecl: {value: 0}, uDist: {value: 1}, uPin: {value: PIN[0]}, uTop: {value: HEAT_TOP},
        uEclipse: {value: grid ? 1 : 2}, uBlur: {value: 0}, uMoonDir: {value: new THREE.Vector3(1, 0, 0)},
        uSunDir: {value: new THREE.Vector3(-1, 0, 0)}, uShadow: {value: new THREE.Vector3(0.0125, 0.0222, 0.0045)},
        uShadowAxis: {value: new THREE.Vector3(1, 0, 0)}, uShadowCentre: {value: new THREE.Vector3()},
        uShadowL: {value: new THREE.Vector4(0, 0, 0, 0)}});
    const mapOnto = (material, file) => {
        if (typeof document === 'undefined') {
            return;
        }
        new THREE.TextureLoader().load(root + TEXTURES + file + '?v=' + MAPS_REVISION, (map) => {
            map.colorSpace = THREE.SRGBColorSpace;
            // Sharp close up (from the pin): the sharpest filtering the device has (three.js clamps it).
            map.anisotropy = 16;
            // Round the longitudes (a smeared spin reads across the map's seam).
            map.wrapS = THREE.RepeatWrapping;
            keep(map);
            material.uniforms.uMap.value = map;
            material.uniforms.uHasMap.value = 1;
            // The shader reads the map in sRGB as stored; three.js decodes it for the lighting.
            material.needsUpdate = true;
        });
    };
    const basis = (target, axes) => {
        const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...axes[0]), new THREE.Vector3(...axes[1]),
            new THREE.Vector3(...axes[2]));
        target.quaternion.setFromRotationMatrix(m);
    };
    // The Earth: its map turned by the date and time (earthBasis()), so its axis keeps leaning towards Polaris.
    const earthMaterial = keep(new THREE.ShaderMaterial({uniforms: uniforms(0x2f6fb5, 1), vertexShader: VERTEX,
        fragmentShader: FRAGMENT}));
    mapOnto(earthMaterial, 'earth.jpg');
    const earth = new THREE.Mesh(keep(new THREE.SphereGeometry(SIZES.earth, 96, 48)), earthMaterial);
    // The day of the last frame drawn (null before the first): the spin since then is smeared (blurAngle()).
    let lastDay = null;
    // The held spin's ease (shownSpin(), nextHold()): how far held, the day last drawn, when it last moved, the clock then.
    let hold = 0;
    let holdDay = null;
    let movedAt = 0;
    let holdAt = null;
    earth.name = 'vrroomsim-orrery-earth';
    holder.add(earth);
    // The axis through the poles, longer at the north end (it does not turn with the spin).
    const tilt = new THREE.Group();
    tilt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...AXIS));
    // From each pole out to infinity: its far ends are points at infinity (w = 0), drawn at the far end of the depth range,
    // so from anywhere the line runs on to its vanishing point, which is the pole's place on the sky (Polaris's ring,
    // the south pole's ring), as the sky is at infinity too.
    const axisGeometry = keep(new THREE.BufferGeometry());
    axisGeometry.setAttribute('position', new THREE.Float32BufferAttribute([0, SIZES.earth, 0, 0, 1, 0,
        0, -SIZES.earth, 0, 0, -1, 0], 3));
    axisGeometry.setAttribute('far', new THREE.Float32BufferAttribute([0, 1, 0, 1], 1));
    // Its reach (uReach, in the frame's units): 0 to infinity; else its far ends that far out (the short stub; the line to
    // the poles in the diagram view, whose projection has no vanishing point).
    const axisLine = new THREE.LineSegments(axisGeometry, keep(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: {uReach: {value: 0}},
        vertexShader: 'attribute float far;\nuniform float uReach;\nvoid main() {\n'
            + '    vec4 p = far > 0.5 && uReach > 0.0 ? vec4(position * uReach, 1.0) : vec4(position, 1.0 - far);\n'
            + '    gl_Position = projectionMatrix * modelViewMatrix * p;\n'
            + '    if (far > 0.5 && uReach <= 0.0) { gl_Position.z = gl_Position.w * 0.99999; }\n}',
        fragmentShader: 'void main() { gl_FragColor = vec4(1.0, 1.0, 1.0, 0.7); }',
    })));
    axisLine.frustumCulled = false;
    axisLine.name = 'vrroomsim-orrery-axis';
    axisLine.raycast = () => null;
    tilt.add(axisLine);
    holder.add(tilt);
    // The pin: a small upright stick (a gnomon) at the pin's place, turning with the Earth; its shadow is drawn on the
    // ground beside it, turning and shortening through the day.
    const STICK = PIN_STICK;
    const pin = new THREE.Group();
    pin.name = 'vrroomsim-orrery-pin';
    // A sundial's gnomon: short and thin (2 mm across), magenta with a dark tip.
    const stick = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.001, 0.001, STICK, 8)),
        keep(new THREE.MeshBasicMaterial({color: 0xff3399})));
    stick.position.y = STICK / 2;
    const knob = new THREE.Mesh(keep(new THREE.SphereGeometry(0.0025, 10, 6)),
        keep(new THREE.MeshBasicMaterial({color: 0x1a1a1a})));
    knob.position.y = STICK;
    pin.add(stick, knob);
    earth.add(pin);
    // The shadow: a dark strip lying on the curved ground (SHADOW_STEPS pieces along it, 8 mm wide), from the stick's
    // foot away from the Sun.
    const shadowPoints = new Float32Array((SHADOW_STEPS + 1) * 2 * 3);
    const shadowGeometry = keep(new THREE.BufferGeometry());
    shadowGeometry.setAttribute('position', new THREE.BufferAttribute(shadowPoints, 3));
    const strip = [];
    for (let i = 0; i < SHADOW_STEPS; i++) {
        strip.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    }
    shadowGeometry.setIndex(strip);
    const shadow = new THREE.Mesh(shadowGeometry, keep(new THREE.MeshBasicMaterial({color: 0x000000, transparent: true,
        opacity: 0.95, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2})));
    shadow.frustumCulled = false;
    shadow.name = 'vrroomsim-orrery-shadow';
    shadow.raycast = () => null;
    holder.add(shadow);
    // The Moon, lit by the Sun in the same shader, its map turned so the near side faces the Earth (moonBasis()).
    const moonMaterial = keep(new THREE.ShaderMaterial({uniforms: uniforms(0xbdbdbd, 0), vertexShader: VERTEX,
        fragmentShader: FRAGMENT}));
    mapOnto(moonMaterial, 'moon.jpg');
    const moon = new THREE.Mesh(keep(new THREE.SphereGeometry(SIZES.moon, 48, 24)), moonMaterial);
    moon.name = 'vrroomsim-orrery-moon';
    holder.add(moon);
    // A ring round the Moon in the view watching it from the Earth: where to look (a headset does not turn the head).
    const ring = new THREE.Mesh(keep(new THREE.RingGeometry(SIZES.moon * 1.45, SIZES.moon * 1.6, 48)),
        keep(new THREE.MeshBasicMaterial({color: 0xffd54a, transparent: true, opacity: 0.85, depthWrite: false})));
    ring.name = 'vrroomsim-orrery-moonring';
    ring.raycast = () => null;
    ring.visible = false;
    const ringEyes = new THREE.Vector3();
    ring.onBeforeRender = (renderer, scene, camera) => {
        const xr = renderer.xr && renderer.xr.isPresenting ? renderer.xr.getCamera() : null;
        placeOfEye(xr || camera, ringEyes);
        ring.lookAt(ringEyes);
        ring.updateMatrixWorld(true);
    };
    holder.add(ring);
    // Shadow lines ("Shadow lines" shown), only while an eclipse is happening, fading in and out over SHADOW_FADE
    // seconds: the Earth's umbra and penumbra from the Earth through the Moon (a lunar eclipse), the Moon's onto the Earth
    // (a solar one). The drawn Moon is about twelve times too big for its distance, so the lines are drawn true to the
    // drawn bodies' sizes, not to the drawn distances: the umbra and penumbra at the Moon are NASA's sizes against the
    // drawn Moon, the Moon's offset from the shadow's centre is its true one at that scale, and the Moon's umbra ends
    // above the ground (annular) or below it (total) where it truly does. Each is a light translucent cone with two faint
    // lines along its outline as the viewer sees it.
    const shadowGroup = new THREE.Group();
    shadowGroup.name = 'vrroomsim-orrery-shadowlines';
    shadowGroup.visible = false;
    holder.add(shadowGroup);
    const SEGMENTS = 48;
    const shades = {};
    const shade = (name, colour, fill, line) => {
        const geometry = keep(new THREE.BufferGeometry());
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEGMENTS + 1) * 2 * 3), 3));
        const index = [];
        for (let i = 0; i < SEGMENTS; i++) {
            const a = i * 2;
            index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        geometry.setIndex(index);
        const fillMaterial = keep(new THREE.MeshBasicMaterial({color: colour, transparent: true, opacity: fill,
            depthWrite: false, side: THREE.DoubleSide}));
        const mesh = new THREE.Mesh(geometry, fillMaterial);
        mesh.name = `vrroomsim-orrery-${name}`;
        mesh.raycast = () => null;
        mesh.frustumCulled = false;
        const edgeGeometry = keep(new THREE.BufferGeometry());
        edgeGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * 3), 3));
        const lineMaterial = keep(new THREE.LineBasicMaterial({color: colour, transparent: true, opacity: line,
            depthWrite: false}));
        const edges = new THREE.LineSegments(edgeGeometry, lineMaterial);
        edges.name = `vrroomsim-orrery-${name}-lines`;
        edges.raycast = () => null;
        edges.frustumCulled = false;
        const part = {mesh, edges, fillMaterial, lineMaterial, fill, line, a: new THREE.Vector3(), b: new THREE.Vector3(),
            ra: 0, rb: 0, on: false};
        // The outline as this viewer sees it: the two lines along the cone in the plane across the view.
        const eye = new THREE.Vector3();
        const inverse = new THREE.Matrix4();
        edges.onBeforeRender = (renderer, scene, camera) => {
            const xr = renderer.xr && renderer.xr.isPresenting ? renderer.xr.getCamera() : null;
            placeOfEye(xr || camera, eye);
            eye.applyMatrix4(inverse.copy(holder.matrixWorld).invert());
            const along = part.b.clone().sub(part.a);
            const mid = part.a.clone().add(part.b).multiplyScalar(0.5);
            const across = new THREE.Vector3().crossVectors(along, eye.sub(mid));
            if (across.lengthSq() < 1e-12) {
                return;
            }
            across.normalize();
            const p = edgeGeometry.attributes.position;
            p.setXYZ(0, part.a.x + across.x * part.ra, part.a.y + across.y * part.ra, part.a.z + across.z * part.ra);
            p.setXYZ(1, part.b.x + across.x * part.rb, part.b.y + across.y * part.rb, part.b.z + across.z * part.rb);
            p.setXYZ(2, part.a.x - across.x * part.ra, part.a.y - across.y * part.ra, part.a.z - across.z * part.ra);
            p.setXYZ(3, part.b.x - across.x * part.rb, part.b.y - across.y * part.rb, part.b.z - across.z * part.rb);
            p.needsUpdate = true;
        };
        shadowGroup.add(mesh, edges);
        shades[name] = part;
        return part;
    };
    shade('earthpenumbra', 0x9fb0d6, 0.07, 0.45);
    shade('earthumbra', 0x4a5fd8, 0.3, 0.9);
    shade('moonpenumbra', 0xb4c2e2, 0.035, 0.35);
    shade('moonumbra', 0x4a5fd8, 0.2, 0.95);
    shade('moonantumbra', 0xd9a845, 0.3, 0.9);
    // The umbra's (or antumbra's) track over the Earth for the eclipse under way, on the ground (the Earth's own frame,
    // so it turns with the map): where the shadow's axis meets the Earth, every two minutes.
    const trackGeometry = keep(new THREE.BufferGeometry());
    trackGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(240 * 3), 3));
    const trackMaterial = keep(new THREE.LineBasicMaterial({color: 0xff6a3d, transparent: true, opacity: 0.8,
        depthWrite: false}));
    const track = new THREE.Line(trackGeometry, trackMaterial);
    track.name = 'vrroomsim-orrery-umbratrack';
    track.raycast = () => null;
    track.frustumCulled = false;
    track.visible = false;
    earth.add(track);
    let trackFor = null;
    /**
     * Lay the track of the solar eclipse nearest d (once per eclipse).
     *
     * @param {number} d Days after 1 January 2026 00:00 UTC.
     */
    const layTrack = (d) => {
        if (trackFor !== null && Math.abs(trackFor.greatest - d) < 0.3) {
            return;
        }
        const e = solarEclipseNear(d);
        trackFor = {greatest: e ? e.greatest : d, count: 0};
        if (!e) {
            return;
        }
        const p = trackGeometry.attributes.position;
        let count = 0;
        for (let t = e.greatest - 0.16; t <= e.greatest + 0.16 && count < 240; t += 1 / 720) {
            const here = shadowPoint(t);
            if (here.central) {
                const [lat, lon] = placeOf(here.point, t).map((a) => a * RAD);
                const r = SIZES.earth * 1.003;
                p.setXYZ(count, r * Math.cos(lat) * Math.cos(lon), r * Math.sin(lat), -r * Math.cos(lat) * Math.sin(lon));
                count++;
            }
        }
        p.needsUpdate = true;
        trackGeometry.setDrawRange(0, count);
        trackFor.count = count;
        trackMaterial.color.set(e.kind === SOLAR.annular ? 0xffd25a : 0xff6a3d);
    };
    /**
     * Shape a shadow cone from a (radius ra) to b (radius rb), in the exhibit's frame.
     *
     * @param {Object} part shade()'s
     * @param {THREE.Vector3} a One end.
     * @param {number} ra Its radius.
     * @param {THREE.Vector3} b The other end.
     * @param {number} rb Its radius.
     */
    const shapeShade = (part, a, ra, b, rb) => {
        part.a.copy(a);
        part.b.copy(b);
        part.ra = Math.max(0, ra);
        part.rb = Math.max(0, rb);
        part.on = true;
        const along = b.clone().sub(a).normalize();
        const u = new THREE.Vector3(along.y, -along.x, 0);
        if (u.lengthSq() < 1e-6) {
            u.set(0, along.z, -along.y);
        }
        u.normalize();
        const w = new THREE.Vector3().crossVectors(along, u);
        const p = part.mesh.geometry.attributes.position;
        for (let i = 0; i <= SEGMENTS; i++) {
            const t = i / SEGMENTS * 2 * Math.PI;
            const c = Math.cos(t);
            const s = Math.sin(t);
            p.setXYZ(i * 2, a.x + (u.x * c + w.x * s) * part.ra, a.y + (u.y * c + w.y * s) * part.ra,
                a.z + (u.z * c + w.z * s) * part.ra);
            p.setXYZ(i * 2 + 1, b.x + (u.x * c + w.x * s) * part.rb, b.y + (u.y * c + w.y * s) * part.rb,
                b.z + (u.z * c + w.z * s) * part.rb);
        }
        p.needsUpdate = true;
    };
    let shadowFade = {lunar: 0, solar: 0};
    let shadowAt = null;
    // The solar eclipse seen from the pin (its view, the Sun up and the Moon near it): the Sun's and the Moon's discs at
    // their true sizes and places from there, magnified ECLIPSE_ZOOM times alike, the drawn Sun and Moon (far too big,
    // and seen from the wrong places for this) and the overlays hidden; the corona while it is total.
    const eclipseSky = new THREE.Group();
    eclipseSky.name = 'vrroomsim-orrery-eclipsesky';
    eclipseSky.visible = false;
    holder.add(eclipseSky);
    const disc = (name, colour, order) => {
        const mesh = new THREE.Mesh(keep(new THREE.CircleGeometry(1, 96)), keep(new THREE.MeshBasicMaterial({color: colour,
            depthWrite: true})));
        mesh.name = `vrroomsim-orrery-${name}`;
        mesh.raycast = () => null;
        mesh.frustumCulled = false;
        mesh.renderOrder = order;
        eclipseSky.add(mesh);
        return mesh;
    };
    const skySun = disc('eclipsesun', 0xfff1c4, 5);
    const skyMoon = disc('eclipsemoon', 0x16181d, 6);
    let skyCorona = null;
    if (typeof document !== 'undefined') {
        const glow = document.createElement('canvas');
        glow.width = 256;
        glow.height = 256;
        const g = glow.getContext('2d');
        const halo = g.createRadialGradient(128, 128, 0, 128, 128, 128);
        halo.addColorStop(0, 'rgba(235, 240, 255, 0)');
        halo.addColorStop(0.3, 'rgba(235, 240, 255, 0.85)');
        halo.addColorStop(0.45, 'rgba(220, 230, 255, 0.35)');
        halo.addColorStop(1, 'rgba(200, 215, 255, 0)');
        g.fillStyle = halo;
        g.fillRect(0, 0, 256, 256);
        const map = keep(new THREE.CanvasTexture(glow));
        map.colorSpace = THREE.SRGBColorSpace;
        skyCorona = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.MeshBasicMaterial({map: map,
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending})));
        skyCorona.name = 'vrroomsim-orrery-eclipsecorona';
        skyCorona.raycast = () => null;
        skyCorona.frustumCulled = false;
        skyCorona.renderOrder = 7;
        eclipseSky.add(skyCorona);
    }
    // Set by draw(): the Moon's offset from the Sun in the world (radians each way) and the true radii.
    const skyState = {offset: new THREE.Vector3(), sun: 0, moon: 0, total: false};
    const discEye = new THREE.Vector3();
    const discSunAt = new THREE.Vector3();
    skySun.onBeforeRender = (renderer, scene, camera) => {
        const xr = renderer.xr && renderer.xr.isPresenting ? renderer.xr.getCamera() : null;
        placeOfEye(xr || camera, discEye);
        sun.getWorldPosition(discSunAt);
        const toSun = discSunAt.clone().sub(discEye).normalize();
        const far = SKY_DISTANCE * 0.9;
        const toMoon = toSun.clone().addScaledVector(skyState.offset, ECLIPSE_ZOOM).normalize();
        const place = (mesh, dir, distance, radius) => {
            mesh.position.copy(discEye).addScaledVector(dir, distance);
            mesh.parent.worldToLocal(mesh.position);
            mesh.scale.setScalar(distance * Math.tan(radius * ECLIPSE_ZOOM));
            mesh.lookAt(discEye);
            mesh.updateMatrixWorld(true);
        };
        place(skySun, toSun, far, skyState.sun);
        place(skyMoon, toMoon, far * 0.98, skyState.moon);
        if (skyCorona) {
            skyCorona.visible = skyState.total;
            place(skyCorona, toSun, far * 1.01, skyState.sun * 4);
            skyCorona.scale.multiplyScalar(2);
        }
        skySun.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, skySun.matrixWorld);
    };
    // Labels: each viewer's own copy faces their own eyes straight on and upright (no roll, even with a tilted head),
    // and grows with distance so it stays readable from across the room; nothing about it is sent.
    const eyes = new THREE.Vector3();
    const here = new THREE.Vector3();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const viewUp = new THREE.Vector3(0, 1, 0);
    const viewTurn = new THREE.Quaternion();
    const facing = new THREE.Matrix4();
    const parentTurn = new THREE.Quaternion();
    /**
     * A label drawn on a canvas, facing each viewer (a billboard).
     *
     * @param {string} name The mesh's name.
     * @param {number} width Metres at scale 1 (its height follows the canvas's shape).
     * @param {number[]} pixels The canvas's [width, height].
     * @param {THREE.Vector3} anchor Where it hangs, in the exhibit's frame.
     * @param {Object} place {lift: how far above the anchor its centre sits, in label heights (negative: below);
     *     clear: a radius (m) round the anchor to keep clear, putting the label beside it on the side away from away;
     *     away: a point in the exhibit's frame (the Sun) the label keeps to the other side of; avoid, avoidRadius: a mesh
     *     (the Moon) and its radius the label must not cover on the screen}
     * @returns {Object|null} {mesh, canvas, texture}, null without a page.
     */
    // The sky's labels, and a rectangle's place on the screen (null when any corner is behind the eye).
    const skyLabels = [];
    const labelSun = new THREE.Vector3();
    // What is drawn at infinity (the room's sky, the names on it) keeps the perspective in the diagram view
    // (exhibitlens.js: camera.userData.perspective while the lens is on), so the sky stays the sky, not a disc.
    const skyPerspective = {value: new THREE.Matrix4()};
    const skyLens = (shader, far) => {
        shader.uniforms.uSkyPerspective = skyPerspective;
        shader.vertexShader = 'uniform mat4 uSkyPerspective;\n' + shader.vertexShader.replace('#include <project_vertex>',
            '#include <project_vertex>\ngl_Position = uSkyPerspective * mvPosition;'
            + (far ? '\ngl_Position.z = gl_Position.w * 0.99999;' : ''));
    };
    const skyCamera = (camera) => skyPerspective.value.copy((camera.userData && camera.userData.perspective)
        || camera.projectionMatrix);
    const screenBox = (view, corners) => {
        const box = [Infinity, Infinity, -Infinity, -Infinity];
        for (const corner of corners) {
            const p = corner.clone().project(view);
            if (p.z > 1 || p.z < -1) {
                return null;
            }
            box[0] = Math.min(box[0], p.x);
            box[1] = Math.min(box[1], p.y);
            box[2] = Math.max(box[2], p.x);
            box[3] = Math.max(box[3], p.y);
        }
        return box;
    };
    const makeLabel = (name, width, pixels, anchor, place) => {
        if (typeof document === 'undefined') {
            return null;
        }
        const canvas = document.createElement('canvas');
        canvas.width = pixels[0];
        canvas.height = pixels[1];
        const texture = keep(new THREE.CanvasTexture(canvas));
        texture.colorSpace = THREE.SRGBColorSpace;
        const height = width * pixels[1] / pixels[0];
        const mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(width, height)),
            keep(new THREE.MeshBasicMaterial({map: texture, transparent: true, depthWrite: false})));
        mesh.name = name;
        mesh.raycast = () => null;
        // After the lines (the Earth's axis), so its backing covers them.
        mesh.renderOrder = 2;
        // The side it sits on (labelSide()), carried from frame to frame.
        let side = {};
        if (place.sky) {
            mesh.material.onBeforeCompile = (shader) => skyLens(shader, false);
        }
        // eslint-disable-next-line complexity
        mesh.onBeforeRender = (renderer, scene, camera) => {
            const xr = renderer.xr && renderer.xr.isPresenting ? renderer.xr.getCamera() : null;
            skyCamera(camera);
            placeOfEye(xr || camera, eyes);
            // Upright as the viewer sees it: the screen's up (a ride or the pin turns the view's up away from the
            // room's); in a headset the room's up.
            if (xr) {
                viewUp.copy(worldUp);
            } else {
                camera.getWorldQuaternion(viewTurn);
                viewUp.set(0, 1, 0).applyQuaternion(viewTurn);
            }
            mesh.parent.updateWorldMatrix(true, false);
            here.copy(anchor).applyMatrix4(mesh.parent.matrixWorld);
            // In the diagram view (no perspective: exhibitlens.js) every label faces along the view and is sized for the
            // distance to the Sun, as nothing there grows or shrinks with distance.
            const ortho = !xr && !!camera.isOrthographicCamera;
            const sized = ortho ? eyes.distanceTo(holder.getWorldPosition(labelSun)) : eyes.distanceTo(here);
            const scale = place.sky ? place.scale : clamp(Math.max(0.01, sized) / 5, 0.45, 4);
            if (place.sky) {
                // On the sky, which is centred on the eye: the same direction from anywhere, SKY_DISTANCE out, off its
                // direction by its own height (lift) so it covers no star.
                mesh.parent.getWorldQuaternion(parentTurn);
                here.set(...skyDirection(place.sky, place.drop || 0)).applyQuaternion(parentTurn)
                    .multiplyScalar(SKY_DISTANCE).add(eyes);
                here.y += (place.lift || 0) * height * scale;
                here.applyMatrix4(new THREE.Matrix4().copy(mesh.parent.matrixWorld).invert());
            } else {
                // Off the anchor by its own height, so a big label does not cover what it names.
                here.copy(anchor).setY(anchor.y + (place.lift || 0) * height * scale);
            }
            if (place.clear && !place.sky) {
                // Beside what it names, on the side away from the Sun as this viewer sees it (up-left or up-right), so it
                // covers neither.
                const world = here.clone().applyMatrix4(mesh.parent.matrixWorld);
                const right = new THREE.Vector3().crossVectors(viewUp, eyes.clone().sub(world)).normalize();
                const awayAt = place.away.clone().applyMatrix4(mesh.parent.matrixWorld).sub(world);
                const now = performance.now() / 1000;
                const aside = place.clear + width * scale / 2 + 0.05;
                const over = place.clear + height * scale / 2;
                // Each place's rectangle on the screen, against the sky's labels' (the date must not cover their names).
                const view = xr || camera;
                const blocked = {};
                // What it must not cover on the screen besides the sky's labels (the Moon, from the date label).
                let avoidBox = null;
                if (place.avoid && place.avoid.visible) {
                    const centre = place.avoid.getWorldPosition(new THREE.Vector3());
                    const r = (place.avoidRadius || 0) * 1.2 * place.avoid.getWorldScale(new THREE.Vector3()).x;
                    avoidBox = screenBox(view, [-1, 1].flatMap((i) => [-1, 1].map((j) => centre.clone()
                        .addScaledVector(right, i * r).addScaledVector(viewUp, j * r))));
                }
                Object.keys(SIDE_PLACES).forEach((key) => {
                    const [ax, ay] = SIDE_PLACES[key];
                    const centre = world.clone().addScaledVector(right, ax * aside).addScaledVector(viewUp, ay * over);
                    const box = screenBox(view, [-1, 1].flatMap((i) => [-1, 1].map((j) => centre.clone()
                        .addScaledVector(right, i * width * scale / 2).addScaledVector(viewUp, j * height * scale / 2))));
                    blocked[key] = sideBlocked(box, skyLabels.filter((other) => other.visible).map((other) => other.userData.box),
                        avoidBox);
                });
                side = labelSide(side, eyes.clone().sub(world).toArray(), awayAt.toArray(), viewUp.toArray(),
                    side.at === undefined ? 0 : now - side.at, blocked);
                side.at = now;
                const parentInverse = new THREE.Matrix4().copy(mesh.parent.matrixWorld).invert();
                // Beside, above or below, sliding between.
                here.add(right.clone().multiplyScalar(side.shown * aside).addScaledVector(viewUp, side.shownY * over)
                    .applyMatrix3(new THREE.Matrix3().setFromMatrix4(parentInverse)));
            }
            mesh.position.copy(here);
            here.applyMatrix4(mesh.parent.matrixWorld);
            const faceFrom = ortho ? here.clone().sub(camera.getWorldDirection(new THREE.Vector3())) : eyes;
            const toEyes = faceFrom.clone().sub(here).normalize();
            // Straight above or below: keep the last upright turn rather than spin about the view.
            if (Math.abs(toEyes.dot(viewUp)) < 0.995) {
                facing.lookAt(faceFrom, here, viewUp);
                mesh.quaternion.setFromRotationMatrix(facing);
                mesh.parent.getWorldQuaternion(parentTurn);
                mesh.quaternion.premultiply(parentTurn.invert());
            }
            mesh.scale.setScalar(scale);
            mesh.updateMatrixWorld(true);
            if (place.sky) {
                // Where it is on the screen, for the date label to keep clear of (this frame's, or the last).
                mesh.userData.box = screenBox(xr || camera, [-1, 1].flatMap((i) => [-1, 1].map((j) =>
                    new THREE.Vector3(i * width / 2, j * height / 2, 0).applyMatrix4(mesh.matrixWorld))));
            }
        };
        if (place.sky) {
            skyLabels.push(mesh);
        }
        holder.add(mesh);
        return {mesh, canvas, texture};
    };
    const panel = (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(18, 22, 28, 0.94)';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#f4f6f8';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
    };
    // The label over the Earth: the date and each hemisphere's season.
    const labelAt = new THREE.Vector3();
    const earthLabel = makeLabel('vrroomsim-orrery-label', 2, [640, 160], labelAt,
        {lift: 0.5, clear: SIZES.earth, away: new THREE.Vector3(0, 0, 0), avoid: moon, avoidRadius: SIZES.moon});
    const label = earthLabel ? earthLabel.mesh : null;
    const canvas = earthLabel ? earthLabel.canvas : null;
    const texture = earthLabel ? earthLabel.texture : null;
    // Polaris's name, under the star on the room's sky (along its direction from the eye: the axis plus its 0.74°).
    // Below its ring along the sky (an angle, not the room's down: the star is nearly overhead, where the room's down is
    // along the sight line), so the axis is seen to end on the ring.
    const polaris = makeLabel('vrroomsim-orrery-polaris', 2.6, [512, 240], new THREE.Vector3(),
        {sky: POLARIS, scale: 1.6, drop: 5.5});
    // The southern sky's names, beside what they name (SKY_LABELS), smaller: the stars there are close together.
    const southern = {
        scp: makeLabel('vrroomsim-orrery-scp', 2.6, [512, 240], new THREE.Vector3(), {sky: SKY_LABELS.scp, scale: 1.6, lift: -0.6}),
        crux: makeLabel('vrroomsim-orrery-crux', 2.2, [512, 110], new THREE.Vector3(), {sky: SKY_LABELS.crux, scale: 1.4}),
        pointers: makeLabel('vrroomsim-orrery-pointers', 2.2, [512, 110], new THREE.Vector3(),
            {sky: SKY_LABELS.pointers, scale: 1.4}),
    };
    const drawSouthern = () => {
        Object.keys(southern).forEach((key) => {
            const label = southern[key];
            if (!label) {
                return;
            }
            const ctx = label.canvas.getContext('2d');
            panel(ctx, 512, label.canvas.height);
            ctx.font = 'bold 56px sans-serif';
            ctx.fillText(words[key], 256, 14, 492);
            if (key === 'scp') {
                const note = String(words.scpnote);
                const cut = note.indexOf(': ');
                const lines = cut > 0 ? [note.slice(0, cut + 1), note.slice(cut + 2)] : [note];
                ctx.font = '40px sans-serif';
                lines.forEach((line, i) => ctx.fillText(line, 256, 98 + i * 66, 492));
            }
            label.texture.needsUpdate = true;
        });
    };
    const drawPolaris = () => {
        if (!polaris) {
            return;
        }
        const ctx = polaris.canvas.getContext('2d');
        panel(ctx, 512, 240);
        ctx.font = 'bold 64px sans-serif';
        ctx.fillText(words.polaris, 256, 12, 492);
        // The note on two lines, large enough to read from the room's start.
        const note = String(words.polarisnote);
        const cut = note.indexOf(': ');
        const lines = cut > 0 ? [note.slice(0, cut + 1), note.slice(cut + 2)] : [note];
        ctx.font = '40px sans-serif';
        lines.forEach((line, i) => ctx.fillText(line, 256, 98 + i * 66, 492));
        polaris.texture.needsUpdate = true;
    };
    const words = Object.assign({}, WORDS, options.strings || {});
    drawPolaris();
    drawSouthern();
    const lang = options.lang || (typeof document !== 'undefined' && document.documentElement.lang) || 'en';
    if (options.timezone) {
        setZone(options.timezone);
    }
    const texts = clockTexts(lang);
    // The date where the user is; with its year once played on into another year than 2026.
    const dateText = (d) => texts.date(d);
    let drawnLabel = '';
    // The season markers (seasonMarkers(), each person's own): a faint Earth at each equinox and solstice of the year
    // shown, its axis as a short stub, and a small label with the event and its date (as the Earth's label: upright,
    // facing the viewer, beside what it names, away from the Sun). Laid again when the year or the words change.
    const markers = new THREE.Group();
    markers.name = 'vrroomsim-orrery-seasonmarkers';
    markers.visible = false;
    holder.add(markers);
    const ghostGeometry = keep(new THREE.SphereGeometry(SIZES.earth, 32, 16));
    const ghostMaterial = keep(new THREE.MeshBasicMaterial({color: 0x9fc0ea, transparent: true, opacity: 0.22,
        depthWrite: false}));
    const ghosts = [0, 1, 2, 3].map(() => {
        const ghost = new THREE.Mesh(ghostGeometry, ghostMaterial);
        ghost.name = 'vrroomsim-orrery-seasonghost';
        ghost.raycast = () => null;
        markers.add(ghost);
        return ghost;
    });
    const stubGeometry = keep(new THREE.BufferGeometry());
    stubGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Array(24).fill(0), 3));
    const stubs = new THREE.LineSegments(stubGeometry, keep(new THREE.LineBasicMaterial({color: 0xffffff,
        transparent: true, opacity: 0.6, depthWrite: false})));
    stubs.name = 'vrroomsim-orrery-seasonstubs';
    stubs.frustumCulled = false;
    stubs.raycast = () => null;
    markers.add(stubs);
    const markerAt = [0, 1, 2, 3].map(() => new THREE.Vector3());
    const markerLabels = markerAt.map((anchor) => makeLabel('vrroomsim-orrery-seasonlabel', 1.1, [384, 104], anchor,
        {lift: 0.5, clear: SIZES.earth, away: new THREE.Vector3(0, 0, 0)}));
    let markersLaid = '';
    const layMarkers = (year) => {
        const key = `${year}|${words.event0}|${words.event1}`;
        if (key === markersLaid) {
            return;
        }
        markersLaid = key;
        const ends = [];
        seasonMarkers(year).forEach((m, k) => {
            ghosts[k].position.set(...m.centre);
            ends.push(...m.stub[0], ...m.stub[1]);
            markerAt[k].set(m.centre[0], m.centre[1] + SIZES.earth * 0.6, m.centre[2]);
            const made = markerLabels[k];
            if (made) {
                const ctx = made.canvas.getContext('2d');
                panel(ctx, made.canvas.width, made.canvas.height);
                ctx.font = 'bold 36px sans-serif';
                ctx.fillText(words[`event${m.event}`], made.canvas.width / 2, 10, made.canvas.width - 16);
                ctx.font = '32px sans-serif';
                ctx.fillText(texts.date(m.moment), made.canvas.width / 2, 56, made.canvas.width - 16);
                made.texture.needsUpdate = true;
            }
        });
        stubGeometry.attributes.position.array.set(ends);
        stubGeometry.attributes.position.needsUpdate = true;
    };
    // The words in the user's language, when the page has Moodle's string loader (not in the node tests).
    if (!options.strings && typeof window !== 'undefined' && typeof window.require === 'function') {
        const keys = WORD_KEYS;
        window.require(['core/str'], (str) => {
            str.getStrings(keys.map((key) => ({key: `label_${key}`, component: 'vrroomsim_orrery'}))).then((list) => {
                const more = {};
                keys.forEach((key, i) => {
                    more[key] = list[i];
                });
                Object.assign(words, more);
                drawnLabel = '';
                markersLaid = '';
                drawPolaris();
                return null;
            }).catch(() => null);
        });
    }
    const sunDir = new THREE.Vector3();
    const toWorld = new THREE.Vector3();

    // The Space room's own floor grid and stars (contract C1, agreed with the room's builders 2026-12-13): the grid fades
    // with the distance across the floor from the viewer (whole within GRID_NEAR, gone by GRID_FAR), so it never cuts
    // across the sky round the poles, seen edge on (GRID_GRAZE) or from beneath; it is off in the views that travel
    // with the Earth or the Moon. The stars are drawn round, not square. Looked for until the room has loaded;
    // put back on dispose.
    const room = {grid: null, sky: null, points: [], looked: 0, saved: []};
    // The sky at infinity (Stellarium's way): every piece of the room's sky ('space-sky') is drawn centred on the eye
    // that sees it, turned with the room, and at the far end of the depth range, so it is behind everything and any
    // direction in it (Polaris, the south pole) is the same from anywhere in the room.
    const skyEye = new THREE.Vector3();
    const toFar = (material) => {
        const before = material.onBeforeCompile;
        room.saved.push({material, onBeforeCompile: before});
        material.onBeforeCompile = (shader, renderer) => {
            if (before) {
                before.call(material, shader, renderer);
            }
            skyLens(shader, true);
        };
        material.needsUpdate = true;
    };
    const centreSky = (sky) => {
        const done = new Set();
        sky.traverse((node) => {
            if (!node.material) {
                return;
            }
            node.frustumCulled = false;
            materialsOf(node).forEach((material) => {
                if (!done.has(material)) {
                    done.add(material);
                    toFar(material);
                }
            });
            const before = node.onBeforeRender;
            room.saved.push({node, onBeforeRender: before});
            node.onBeforeRender = (renderer, scene, camera, ...rest) => {
                skyCamera(camera);
                placeOfEye(camera, skyEye);
                node.parent.updateWorldMatrix(true, false);
                node.matrixWorld.multiplyMatrices(node.parent.matrixWorld, node.matrix);
                // The sky's centre (the room's origin) moved to the eye.
                const e = node.matrixWorld.elements;
                const centre = new THREE.Vector3(0, 0, 0).applyMatrix4(sky.matrixWorld);
                e[12] += skyEye.x - centre.x;
                e[13] += skyEye.y - centre.y;
                e[14] += skyEye.z - centre.z;
                if (before) {
                    before.call(node, renderer, scene, camera, ...rest);
                }
            };
        });
    };
    const fadeGrid = (material) => {
        room.saved.push({material, onBeforeCompile: material.onBeforeCompile, transparent: material.transparent,
            depthWrite: material.depthWrite});
        material.transparent = true;
        material.depthWrite = false;
        material.onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 vGridAt;\nvoid main() {')
                .replace('#include <project_vertex>',
                    '#include <project_vertex>\nvGridAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
            shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 vGridAt;\nvoid main() {')
                .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= 1.0 - smoothstep('
                    + `${GRID_NEAR.toFixed(1)}, ${GRID_FAR.toFixed(1)}, distance(vGridAt.xz, cameraPosition.xz));\n`
                    + `gl_FragColor.a *= smoothstep(${GRID_GRAZE[0].toFixed(3)}, ${GRID_GRAZE[1].toFixed(3)}, `
                    + 'abs(vGridAt.y - cameraPosition.y) / max(distance(vGridAt, cameraPosition), 0.001));\n'
                    // From beneath (a rider by the Earth is below the floor), none: it would lie over the Earth.
                    + 'gl_FragColor.a *= smoothstep(0.0, 0.3, cameraPosition.y - vGridAt.y);');
        };
        material.needsUpdate = true;
    };
    const roundStars = (material) => {
        room.saved.push({material, onBeforeCompile: material.onBeforeCompile});
        material.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>',
                '#include <clipping_planes_fragment>\nif (dot(gl_PointCoord - 0.5, gl_PointCoord - 0.5) > 0.25) { discard; }');
        };
        material.needsUpdate = true;
    };
    const materialsOf = (node) => (Array.isArray(node.material) ? node.material : [node.material]);
    const touchRoom = (v) => {
        if ((!room.grid || !room.sky) && room.looked-- <= 0) {
            room.looked = 60;
            let top = holder;
            while (top.parent) {
                top = top.parent;
            }
            top.traverse((node) => {
                if (node.name === 'space-sky' && !room.sky) {
                    room.sky = node;
                    centreSky(node);
                } else if (node.name === 'floor-grid' && node.material && !room.grid) {
                    room.grid = node;
                    materialsOf(node).forEach(fadeGrid);
                } else if (node.isPoints && node.material && !room.points.includes(node)) {
                    room.points.push(node);
                    materialsOf(node).forEach(roundStars);
                }
            });
        }
        if (room.grid) {
            // Off wherever the eye travels with the Earth or the Moon: their views' up is not the room's (the pin,
            // watching the Moon), or the floor lies over the southern sky round the Earth (the rides).
            room.grid.visible = ![FOLLOW.pin, FOLLOW.watchMoon, FOLLOW.rideEarth, FOLLOW.rideMoon].includes(v[6]);
        }
    };

    return {
        /**
         * Place the bodies for these accumulators and values.
         *
         * @param {number[]} acc The accumulators now.
         * @param {number[]} values The values.
         */
        // eslint-disable-next-line complexity
        draw(acc, values) {
            const v = clampValues(values);
            touchRoom(v);
            const d = dayOf(acc, values);
            // Playing while the date moved within the last fifth of a second; the held spin eases in and out.
            const clock = typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000;
            if (holdDay === null || Math.abs(d - holdDay) > 1e-9) {
                movedAt = clock;
            }
            holdDay = d;
            hold = nextHold(hold, values, clock - movedAt < 0.2, holdAt === null ? 0 : Math.min(0.1, clock - holdAt));
            holdAt = clock;
            const turn = shownSpin(acc, values, hold);
            const at = orbitAt(d);
            const e = earthAt(at);
            earth.position.set(e[0], e[1], e[2]);
            basis(earth, earthBasis(d, turn));
            tilt.position.copy(earth.position);
            // A fast spin smeared over the angle turned since the last frame (blurAngle()).
            const step = lastDay === null ? 0 : d - lastDay;
            lastDay = d;
            // Only the true spin turns with the date; held at noon or midnight, the Earth turns once a year.
            const trueSpin = v[1] !== VIEW.year || v[7] === 0 || hold < 1;
            const blur = trueSpin ? blurAngle(step) : 0;
            earthMaterial.uniforms.uBlur.value = blur / (2 * Math.PI);
            // The pin's stick would only flicker at that speed: it shows while the Earth turns less than FAST a frame.
            // With a margin each way, so a frame rate near the limit cannot make it blink (WCAG 2.3.1).
            pin.visible = blur < (pin.visible ? FAST * 1.2 : FAST * 0.8);
            // The pin in the map's own frame (longitude 0 on x, 90° E on −z), standing up from the ground.
            const phi = v[3] * RAD;
            const lam = v[5] * RAD;
            const local = new THREE.Vector3(Math.cos(phi) * Math.cos(lam), Math.sin(phi), -Math.cos(phi) * Math.sin(lam));
            pin.position.copy(local).multiplyScalar(SIZES.earth);
            pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), local);
            // Its shadow on the ground: away from the Sun, the stick's height over the tangent of the Sun's height.
            const n = new THREE.Vector3(...surfacePoint(v[3], v[5], d, turn));
            const s = new THREE.Vector3(-e[0], -e[1], -e[2]).normalize();
            const up = s.dot(n);
            shadow.visible = up > 0.02 && pin.visible;
            if (shadow.visible) {
                const along = s.clone().addScaledVector(n, -up).multiplyScalar(-1);
                const length = shadowLength(up);
                if (along.lengthSq() < 1e-10) {
                    shadow.visible = false;
                } else {
                    along.normalize();
                    const side = new THREE.Vector3().crossVectors(along, n).normalize();
                    // Along the ground's great circle away from the Sun, 1.5 mm above it, 8 mm wide at the foot.
                    const point = new THREE.Vector3();
                    for (let i = 0; i <= SHADOW_STEPS; i++) {
                        const a = length * i / SHADOW_STEPS / SIZES.earth;
                        point.copy(n).multiplyScalar(Math.cos(a)).addScaledVector(along, Math.sin(a))
                            .multiplyScalar(SIZES.earth + 0.0015);
                        for (let k = 0; k < 2; k++) {
                            const w = (k ? 1 : -1) * 0.004 * (1 - 0.5 * i / SHADOW_STEPS);
                            shadowPoints[(2 * i + k) * 3] = e[0] + point.x + side.x * w;
                            shadowPoints[(2 * i + k) * 3 + 1] = e[1] + point.y + side.y * w;
                            shadowPoints[(2 * i + k) * 3 + 2] = e[2] + point.z + side.z * w;
                        }
                    }
                    shadowGeometry.attributes.position.needsUpdate = true;
                }
            }
            // The direction to the Sun from the Earth, in the world (the exhibit may be turned).
            holder.updateMatrixWorld(true);
            sunDir.set(-e[0], -e[1], -e[2]).normalize().transformDirection(holder.matrixWorld);
            toWorld.set(...AXIS).transformDirection(holder.matrixWorld);
            const u = earthMaterial.uniforms;
            u.uSun.value.copy(sunDir);
            u.uAxis.value.copy(toWorld);
            u.uMode.value = v[4];
            u.uDecl.value = at.declination * RAD;
            u.uDist.value = at.distance;
            u.uPin.value = v[3];
            const m = moonAt(d);
            // The eclipses' directions, from the Earth's centre, in the world.
            const moonDir = new THREE.Vector3(...m).transformDirection(holder.matrixWorld);
            const shadowNow = shadowSizes(d);
            [earthMaterial, moonMaterial].forEach((material) => {
                material.uniforms.uMoonDir.value.copy(moonDir);
                material.uniforms.uSunDir.value.copy(sunDir);
            });
            moonMaterial.uniforms.uShadow.value.set(shadowNow.umbra, shadowNow.penumbra, shadowNow.moon);
            // The Moon's shadow on the Earth while it touches it and the shadow lines are shown (Earth radii, the world).
            const solarShadow = moonShadowAt(d);
            const holderTurn = holder.getWorldQuaternion(new THREE.Quaternion());
            const groundShadow = v[9] === 1 && solarShadow.touches;
            earthMaterial.uniforms.uShadowAxis.value.set(...solarShadow.axis).applyQuaternion(holderTurn);
            earthMaterial.uniforms.uShadowCentre.value.set(...solarShadow.offset.map((c) => c / KM.earth))
                .applyQuaternion(holderTurn);
            earthMaterial.uniforms.uShadowL.value.set(groundShadow ? solarShadow.l1 / KM.earth : 0,
                solarShadow.l2 / KM.earth, solarShadow.tan1, solarShadow.tan2);
            moon.position.set(e[0] + SIZES.moonOrbit * m[0], e[1] + SIZES.moonOrbit * m[1], e[2] + SIZES.moonOrbit * m[2]);
            basis(moon, moonBasis(d));
            moon.visible = v[2] === 1;
            ring.position.copy(moon.position);
            ring.visible = moon.visible && v[6] === FOLLOW.watchMoon;
            // The shadow lines, faded in while an eclipse happens (and the Moon is shown).
            const fadeClock = clock;
            const fadeStep = shadowAt === null ? 1 : Math.min(0.1, Math.max(0, fadeClock - shadowAt)) / SHADOW_FADE;
            shadowAt = fadeClock;
            const lines = v[9] === 1 && moon.visible;
            const want = {lunar: lines && lunarEclipseAt(d).kind > LUNAR.none ? 1 : 0, solar: lines && solarShadow.touches
                ? 1 : 0};
            shadowFade = {lunar: shadowFade.lunar + clamp(want.lunar - shadowFade.lunar, -fadeStep, fadeStep),
                solar: shadowFade.solar + clamp(want.solar - shadowFade.solar, -fadeStep, fadeStep)};
            Object.values(shades).forEach((part) => {
                part.on = false;
            });
            const earthAtV = new THREE.Vector3(e[0], e[1], e[2]);
            const out = earthAtV.clone().normalize();
            if (shadowFade.lunar > 0) {
                const sh = earthShadowAt(d);
                const k = SIZES.moon / sh.radius;
                const west = new THREE.Vector3(-out.z, 0, out.x).normalize();
                const north = new THREE.Vector3(0, 1, 0);
                // The shadow's centre where the Moon passes: the Moon's true offset from it, at the drawn Moon's scale.
                const centre = moon.position.clone().addScaledVector(west, -sh.moon[0] * k)
                    .addScaledVector(north, -sh.moon[1] * k);
                const reach = centre.distanceTo(earthAtV);
                const far = earthAtV.clone().lerp(centre, 1.3);
                const widen = (r) => SIZES.earth + (r * k - SIZES.earth) * 1.3;
                shapeShade(shades.earthumbra, earthAtV, SIZES.earth, far, widen(sh.umbra));
                shapeShade(shades.earthpenumbra, earthAtV, SIZES.earth, far, widen(sh.penumbra));
                shades.earthumbra.reach = reach;
            }
            if (shadowFade.solar > 0) {
                const sh = solarShadow;
                const scale = SIZES.earth / KM.earth;
                // Where the axis crosses the plane through the Earth's centre, then from the drawn Moon to there.
                const cross = earthAtV.clone().add(new THREE.Vector3(...sh.offset).multiplyScalar(scale));
                const from = moon.position.clone();
                const down = cross.clone().sub(from);
                const span = down.length();
                down.normalize();
                const beyond = 0.35;
                // The umbra's tip, true to the Earth's size near it: its height over the plane (km) at the Earth's scale.
                const tip = cross.clone().addScaledVector(down, -(sh.height - sh.umbraLength) * scale);
                shapeShade(shades.moonumbra, from, SIZES.moon, tip, 0);
                if (sh.l2 > 0) {
                    // Annular: past the tip the antumbra widens to the ground.
                    const end = cross.clone().addScaledVector(down, beyond);
                    const grow = sh.l2 * scale / Math.max(1e-6, tip.distanceTo(cross));
                    shapeShade(shades.moonantumbra, tip, 0, end, grow * tip.distanceTo(end));
                }
                const penumbraEnd = cross.clone().addScaledVector(down, beyond);
                const slope = (sh.l1 * scale - SIZES.moon) / span;
                shapeShade(shades.moonpenumbra, from, SIZES.moon, penumbraEnd, SIZES.moon + slope * (span + beyond));
            }
            shadowGroup.visible = shadowFade.lunar > 0 || shadowFade.solar > 0;
            if (shadowFade.solar > 0) {
                layTrack(d);
            }
            track.visible = shadowFade.solar > 0 && trackFor !== null && trackFor.count > 1;
            trackMaterial.opacity = 0.8 * shadowFade.solar;
            Object.keys(shades).forEach((name) => {
                const part = shades[name];
                const k = name.startsWith('earth') ? shadowFade.lunar : shadowFade.solar;
                part.mesh.visible = part.on && k > 0;
                part.edges.visible = part.mesh.visible;
                part.fillMaterial.opacity = part.fill * k;
                part.lineMaterial.opacity = part.line * k;
            });
            // The solar eclipse from the pin: the true discs in place of the drawn Sun and Moon.
            const fromPin = v[6] === FOLLOW.pin ? eclipseInView(d, v[3], v[5]) : null;
            eclipseSky.visible = !!fromPin;
            if (eclipseSky.visible) {
                skyState.offset.set(...fromPin.moon.map((c, i) => c - fromPin.sun[i])).applyQuaternion(holderTurn);
                skyState.sun = fromPin.sunRadius;
                skyState.moon = fromPin.moonRadius;
                skyState.total = fromPin.kind === SOLAR.total;
            }
            [sun, moon, axisLine, orbit, ring, shadowGroup].forEach((thing) => {
                if (eclipseSky.visible) {
                    thing.visible = false;
                }
            });
            if (!eclipseSky.visible) {
                sun.visible = true;
                axisLine.visible = true;
                orbit.visible = true;
            }
            // The season markers and the axis's length (each person's own annotations; the moment is not touched).
            markers.visible = v[11] === 1 && !eclipseSky.visible;
            if (markers.visible) {
                layMarkers(calendarYear(localDay(d)).year);
            }
            markerLabels.forEach((made) => {
                if (made) {
                    made.mesh.visible = markers.visible;
                }
            });
            // Short: a stub through the Earth; to the poles: to infinity, or far out in the diagram view (no vanishing
            // point there).
            const topoles = v[10] === 1 ? SIZES.orbit * 40 : 0;
            axisLine.material.uniforms.uReach.value = v[12] === AXIS_LENGTH.short ? SIZES.earth * AXIS_STUB : topoles;
            holder.children.forEach((child) => {
                if (child.name === 'vrroomsim-orrery-corona' || skyLabels.includes(child) || child === label) {
                    child.visible = !eclipseSky.visible;
                }
            });
            const toSun = new THREE.Vector3(-moon.position.x, -moon.position.y, -moon.position.z).normalize()
                .transformDirection(holder.matrixWorld);
            moonMaterial.uniforms.uSun.value.copy(toSun);
            if (label) {
                labelAt.set(e[0], e[1] + SIZES.earth * 0.6, e[2]);
                label.position.copy(labelAt);
                const seasons = seasonsAt(at.longitude);
                // On an equinox or solstice day: its name, and the seasons beginning (not the one ending, before the moment).
                const event = seasonEvent(d);
                const begin = (season) => String(words.begins).replace('{$a}', words[season]);
                const text = event === null
                    ? [dateText(d), `${words.north}: ${words[seasons[0]]}`, `${words.south}: ${words[seasons[1]]}`]
                    : [`${dateText(d)} · ${words[`event${event}`]}`, `${words.north}: ${begin(['spring', 'summer', 'autumn',
                        'winter'][event])}`, `${words.south}: ${begin(['autumn', 'winter', 'spring', 'summer'][event])}`];
                const key = text.join('|');
                if (key !== drawnLabel) {
                    drawnLabel = key;
                    const ctx = canvas.getContext('2d');
                    panel(ctx, canvas.width, canvas.height);
                    ctx.font = 'bold 44px sans-serif';
                    ctx.fillText(text[0], canvas.width / 2, 10, canvas.width - 20);
                    ctx.font = '34px sans-serif';
                    ctx.fillText(`${text[1]} · ${text[2]}`, canvas.width / 2, 84, canvas.width - 20);
                    texture.needsUpdate = true;
                }
            }
        },

        /**
         * The readouts now (the date and the seasons as text, in this browser's language).
         *
         * @param {number[]} acc The accumulators now.
         * @param {number[]} values The values.
         * @returns {Object} {date, time, seasonnorth, seasonsouth, distance, noonheight, daylight, insolation, sunnow,
         *     moonage, eclipse, solar (the solar eclipse at the pin, with its magnitude)}
         */
        outputs(acc, values) {
            return outputsOf(acc, values, {words: words, texts: texts, lang: lang, hold: hold});
        },

        /**
         * The follow view now, in the exhibit's frame (viewpointAt()).
         *
         * @param {number[]} acc The accumulators now.
         * @param {number[]} values The values.
         * @returns {Object|null} {position, look}
         */
        viewpoint(acc, values) {
            return viewpointAt(acc, values, hold);
        },

        /**
         * Words for the label once the language strings are here.
         *
         * @param {Object} more {spring, summer, autumn, winter, north, south}
         */
        setStrings(more) {
            Object.assign(words, more || {});
            drawnLabel = '';
            markersLaid = '';
            drawPolaris();
        },

        /** Release the meshes, materials and textures. */
        dispose() {
            if (holder.parent) {
                holder.parent.remove(holder);
            }
            room.saved.forEach(({material, node, ...was}) => {
                Object.assign(material || node, was);
                if (material) {
                    material.needsUpdate = true;
                }
            });
            if (room.grid) {
                room.grid.visible = true;
            }
            disposables.forEach((thing) => thing.dispose());
        },
    };
};
