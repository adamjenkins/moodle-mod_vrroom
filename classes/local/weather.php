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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

namespace mod_vrroom\local;

use mod_vrroom\local\scene\room_looks;

/**
 * An activity's weather (DESIGN-weather-moods.md): rain, snow, autumn or a season (winter, spring, summer) laid over
 * the room's time of day, in rooms that declare it in their manifest (room_looks, `weathers`). '' or null is clear:
 * the room as it always was. A weather the room does not declare is clear too, so the setting never breaks a room
 * that is changed later.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class weather {
    /**
     * A weather as stored: '' (clear) or one of room_looks::WEATHERS.
     *
     * @param mixed $value
     * @return string
     */
    public static function clean_weather($value): string {
        return in_array($value, room_looks::WEATHERS, true) ? $value : '';
    }

    /**
     * The weathers for the settings form.
     *
     * @return array value => label
     */
    public static function options(): array {
        $options = ['' => get_string('weather_clear', 'vrroom')];
        foreach (room_looks::WEATHERS as $name) {
            $options[$name] = get_string('weather_' . $name, 'vrroom');
        }
        return $options;
    }
}
