<?php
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

namespace mod_vrroom\local;

use mod_vrroom\local\scene\room_looks;

/**
 * An activity's time of day in rooms that have times of day (room_looks moods): when it starts and whether days cycle.
 *
 * - Start (startmood): '' the room's own first mood (as the room is drawn without moods), or day, dusk or night. A room
 *   without that mood starts at its first.
 * - Day cycle (daycycle, minutes): 0 off (the light stays at the start), or the minutes of a whole day; the room goes
 *   day → dusk → night → day through the moods it has, blending smoothly. Everyone in the activity at the same moment
 *   sees the same time: the cycle is counted on the server's clock from when the activity's settings were saved.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class daylight {
    /** @var int[] The day lengths a teacher may choose, in minutes (0: no cycle). */
    public const CYCLES = [0, 2, 5, 10, 20, 30, 60, 120];

    /**
     * A start mood as stored: '' or one of room_looks::MOODS.
     *
     * @param mixed $value
     * @return string
     */
    public static function clean_startmood($value): string {
        return in_array($value, room_looks::MOODS, true) ? $value : '';
    }

    /**
     * A day length as stored: one of CYCLES, else 0 (off).
     *
     * @param mixed $value
     * @return int
     */
    public static function clean_daycycle($value): int {
        $minutes = is_numeric($value) ? (int)$value : 0;
        return in_array($minutes, self::CYCLES, true) ? $minutes : 0;
    }

    /**
     * The start moods for the settings form.
     *
     * @return array value => label
     */
    public static function startmood_options(): array {
        $options = ['' => get_string('startmood_room', 'vrroom')];
        foreach (room_looks::MOODS as $mood) {
            $options[$mood] = get_string('mood_' . $mood, 'vrroom');
        }
        return $options;
    }

    /**
     * The day lengths for the settings form.
     *
     * @return array minutes => label
     */
    public static function daycycle_options(): array {
        $options = [];
        foreach (self::CYCLES as $minutes) {
            $options[$minutes] = $minutes === 0 ? get_string('daycycle_off', 'vrroom')
                : get_string('daycycle_minutes', 'vrroom', $minutes);
        }
        return $options;
    }
}
