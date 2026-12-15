<?php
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

namespace vrroomsim_orrery;

use mod_vrroom\local\sim\builtin_exhibit;
use mod_vrroom\local\sim\module;

/**
 * The Sun, the Earth and the Moon: the orbit, the tilt, the Moon, the seasons and the heat map. Its readouts are
 * formulas of the date and the pin's latitude (amd/src/sim.js), the same in every browser.
 *
 * @package    vrroomsim_orrery
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class sim implements builtin_exhibit, module {
    /** @var float The Pin's latitude by default: Tokyo (35.7° N). */
    public const DEFAULT_LATITUDE = 35.7;

    /** @var float The Pin's longitude by default: Tokyo (139.7° E). */
    public const DEFAULT_LONGITUDE = 139.7;

    /**
     * The module's major version.
     *
     * @return int
     */
    public function version(): int {
        return 1;
    }

    /**
     * Its parameters, in the live record's order (amd/src/sim.js PARAMS). A parameter with choices is shown as buttons;
     * a local one is each person's own and never sent to others; order is where the panel shows it (the heat map
     * first, then the view and the follow views, the sliders last).
     *
     * @return array
     */
    public function params(): array {
        return [
            ['id' => 'day', 'unit' => '', 'min' => 1, 'max' => 365, 'default' => 1, 'step' => 1, 'order' => 7,
                'section' => 'time', 'icon' => 'calendar'],
            ['id' => 'view', 'unit' => '', 'min' => 0, 'max' => 2, 'default' => 0, 'step' => 1, 'choices' => [0, 2, 1],
                'order' => 1, 'section' => 'time', 'icon' => 'clock', 'icons' => [0 => 'year', 1 => 'day', 2 => 'month']],
            ['id' => 'moon', 'unit' => '', 'min' => 0, 'max' => 1, 'default' => 1, 'step' => 1, 'choices' => [0, 1],
                'order' => 5, 'section' => 'show', 'icon' => 'moon', 'icons' => [0 => 'eyeoff', 1 => 'eye']],
            ['id' => 'latitude', 'unit' => '°', 'min' => -90, 'max' => 90, 'default' => self::DEFAULT_LATITUDE,
                'step' => 0.1, 'order' => 8, 'section' => 'place', 'icon' => 'latitude'],
            ['id' => 'heat', 'unit' => '', 'min' => 0, 'max' => 2, 'default' => 2, 'step' => 1, 'choices' => [0, 1, 2],
                'local' => true, 'order' => 0, 'section' => 'show', 'icon' => 'heat',
                'icons' => [0 => 'off', 1 => 'now', 2 => 'average']],
            ['id' => 'longitude', 'unit' => '°', 'min' => -180, 'max' => 180, 'default' => self::DEFAULT_LONGITUDE,
                'step' => 0.1, 'order' => 9, 'section' => 'place', 'icon' => 'longitude'],
            ['id' => 'follow', 'unit' => '', 'min' => 0, 'max' => 5, 'default' => 1, 'step' => 1,
                'choices' => [0, 1, 2, 3, 4, 5], 'rows' => [[0], [1, 2], [3, 4, 5]], 'local' => true, 'order' => 3,
                'section' => 'view', 'icon' => 'look',
                'icons' => [0 => 'fly', 1 => 'earth', 2 => 'moon', 3 => 'sun', 4 => 'pin', 5 => 'orbit']],
            ['id' => 'yearspin', 'unit' => '', 'min' => 0, 'max' => 2, 'default' => 0, 'step' => 1,
                'choices' => [0, 1, 2], 'order' => 2, 'section' => 'view', 'icon' => 'spin',
                'icons' => [0 => 'spin', 1 => 'sun', 2 => 'midnight']],
            // From the pin, what the view is held to while it is played: the sky (it stands still, the ground turns
            // under it) or the Earth (the view turns with the ground). Each person's own; shown only with the pin.
            ['id' => 'pinlock', 'unit' => '', 'min' => 0, 'max' => 1, 'default' => 0, 'step' => 1, 'choices' => [0, 1],
                'local' => true, 'order' => 4, 'when' => ['follow' => [4]], 'section' => 'view', 'icon' => 'lock',
                'icons' => [0 => 'lock', 1 => 'earth']],
            // Shadow lines: the umbra and penumbra drawn while an eclipse happens (the Moon darkens in the Earth's shadow
            // whether they are drawn or not).
            ['id' => 'shadows', 'unit' => '', 'min' => 0, 'max' => 1, 'default' => 1, 'step' => 1, 'choices' => [0, 1],
                'order' => 6, 'section' => 'show', 'icon' => 'shadow', 'icons' => [0 => 'eyeoff', 1 => 'eye']],
            // Diagram view: the screen's camera without perspective (sim.js projection()), so parallel axes stay
            // parallel from anywhere; not in a headset. Season markers: ghost Earths at the year's solstices and
            // equinoxes. Axis length: a short stub through the Earth, or the line out to the sky's poles. Each person's
            // own; a teacher may set where they start (opens_with.sim).
            ['id' => 'diagram', 'unit' => '', 'min' => 0, 'max' => 1, 'default' => 0, 'step' => 1, 'choices' => [0, 1],
                'local' => true, 'screenonly' => true, 'order' => 10, 'section' => 'view', 'icon' => 'diagram',
                'icons' => [0 => 'perspective', 1 => 'diagram']],
            ['id' => 'seasons', 'unit' => '', 'min' => 0, 'max' => 1, 'default' => 0, 'step' => 1, 'choices' => [0, 1],
                'local' => true, 'order' => 11, 'section' => 'show', 'icon' => 'markers', 'icons' => [0 => 'eyeoff', 1 => 'eye']],
            ['id' => 'axis', 'unit' => '', 'min' => 0, 'max' => 1, 'default' => 0, 'step' => 1, 'choices' => [0, 1],
                'local' => true, 'order' => 12, 'section' => 'show', 'icon' => 'axis', 'icons' => [0 => 'short', 1 => 'long']],
        ];
    }

    /**
     * The panel's actions (sim.js act()): go to now, in the play row; jump to the next lunar or solar eclipse.
     *
     * @return array
     */
    public function actions(): array {
        return [['id' => 'now', 'place' => 'time', 'icon' => 'now'], ['id' => 'nexteclipse', 'section' => 'time',
            'icon' => 'eclipse'], ['id' => 'nextsolar', 'section' => 'time', 'icon' => 'solar']];
    }

    /**
     * Its outputs: the date and seasons as text, the rest as numbers.
     *
     * @return array
     */
    public function outputs(): array {
        return [
            ['id' => 'date', 'unit' => ''],
            ['id' => 'time', 'unit' => ''],
            ['id' => 'seasonnorth', 'unit' => ''],
            ['id' => 'seasonsouth', 'unit' => ''],
            ['id' => 'distance', 'unit' => get_string('unit_distance', 'vrroomsim_orrery')],
            ['id' => 'noonheight', 'unit' => '°'],
            ['id' => 'daylight', 'unit' => 'h'],
            ['id' => 'insolation', 'unit' => 'W/m²'],
            ['id' => 'sunnow', 'unit' => '°'],
            ['id' => 'moonage', 'unit' => get_string('unit_moonage', 'vrroomsim_orrery')],
            ['id' => 'eclipse', 'unit' => ''],
            ['id' => 'solar', 'unit' => ''],
        ];
    }

    /**
     * Nothing beyond the shared limits.
     *
     * @param array $sim The package's sim block.
     * @return string[]
     */
    public function validate(array $sim): array {
        return [];
    }

    /**
     * The most it draws: Sun, halo, orbit, Earth, axis, the pin's stick and knob, its shadow, Moon, the ring round it,
     * and two labels.
     *
     * @return array
     */
    public function budget(): array {
        return ['objects' => 12, 'drawcalls' => 12];
    }

    /**
     * Its readouts are formulas.
     *
     * @return string
     */
    public function kind(): string {
        return 'ideal';
    }

    /**
     * The exhibit the Space room carries: the Sun at its origin, the Earth's orbit 14 m round it (contract C2).
     *
     * @return array
     */
    public function exhibit(): array {
        $readouts = [];
        foreach ($this->outputs() as $o) {
            $range = [
                'distance' => [146, 153], 'noonheight' => [0, 90], 'daylight' => [0, 24], 'insolation' => [0, 550],
                'sunnow' => [-90, 90], 'moonage' => [0, 30],
            ][$o['id']] ?? null;
            $readouts[] = ['id' => $o['id'], 'unit' => $o['unit'], 'output' => $o['id'], 'range' => $range,
                'show' => ['card']];
        }
        return [
            'size' => [34.0, 3.0, 34.0],
            'box' => ['centre' => [0.0, 0.0, 0.0], 'size' => [34.0, 3.0, 34.0]],
            'readouts' => $readouts,
            // Time runs backwards as well (its accumulators take a negative step), and the clock's seconds are not shown:
            // the date is.
            'reverse' => true,
            'clock' => false,
        ];
    }
}
