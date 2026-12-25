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

namespace mod_vrroom\local\scene;

/**
 * The disc of a room's sky, a sun or a moon that the room's fog leaves out: {yaw, height, size, color, soft}, each optional.
 *
 * yaw is its direction as a start point's is (0 to 180 to the left, 0 to -180 to the right, in degrees), height how many
 * degrees above the horizon its middle stands, size how many degrees wide it is, color a #rrggbb colour and soft how much of
 * it, from the edge inwards, fades (0 to 1). A room's manifest has it as disc; a scene's own, in its environment, goes before
 * that one, and false there leaves the room's out. The browser draws it (vrroomruntime_builtin/skydisc).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class sky_disc {
    /** @var array[] The least and the most of each number. */
    public const LIMITS = ['yaw' => [-180, 180], 'height' => [-10, 90], 'size' => [0.5, 60], 'soft' => [0, 1]];

    /**
     * Whether a value is a disc.
     *
     * @param mixed $disc the value
     * @return bool
     */
    public static function is_valid($disc): bool {
        if (!is_array($disc) || ($disc && array_is_list($disc)) || array_diff_key($disc, self::LIMITS + ['color' => true])) {
            return false;
        }
        foreach (self::LIMITS as $key => [$least, $most]) {
            if (!array_key_exists($key, $disc)) {
                continue;
            }
            $value = $disc[$key];
            if ((!is_int($value) && !is_float($value)) || !is_finite($value) || $value < $least || $value > $most) {
                return false;
            }
        }
        return !array_key_exists('color', $disc)
            || (is_string($disc['color']) && preg_match('/^#[0-9a-f]{6}$/iD', $disc['color']) === 1);
    }

    /**
     * A room's disc for its definition.
     *
     * @param array $raw the room's manifest entry (already checked)
     * @return array|null null: none
     */
    public static function of_room(array $raw): ?array {
        if (!is_array($raw['disc'] ?? null)) {
            return null;
        }
        $disc = $raw['disc'];
        // An empty object would reach the browser as a list.
        $disc += ['yaw' => 0];
        foreach (array_keys(array_intersect_key(self::LIMITS, $disc)) as $key) {
            $disc[$key] = (float)$disc[$key];
        }
        return $disc;
    }
}
