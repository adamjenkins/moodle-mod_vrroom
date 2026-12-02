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

namespace mod_vrroom\local\packages;

/**
 * The limits a room package is checked against (DESIGN-exhibit-framework-BUILD section 2.6), in one place so the
 * maker's checker (slice 8) can share the numbers.
 *
 * An admin may lower the package size (setting mod_vrroom/packagemaxsize, MB), never raise anything above HARD.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class package_limits {
    /** @var array The limits: name => value, with the reason each has. */
    public const HARD = [
        // A phone on school Wi-Fi should load a room in seconds; the built-in rooms are 2-11 MB.
        'zip' => 52428800,
        // The total unpacked size, and the most any entry may be compressed (zip bombs).
        'total' => 262144000,
        'ratio' => 100,
        'entries' => 300,
        // One model, a room's room.glb included (environment_registry::MAX_MODEL_BYTES is this): a ceiling for large
        // rooms and outdoor worlds, not a recommendation; a room for phones on school Wi-Fi should stay far smaller.
        'glb' => 31457280,
        // One picture; also a room's environment map or ambient sound (environment_registry::MAX_EXTRA_BYTES).
        'image' => 10485760,
        // A walk or creature floor (environment_registry::MAX_WALK_BYTES): about 32 bytes a triangle, so some 260,000
        // triangles, enough for a 100 m maze on several levels.
        'walk' => 8388608,
        'text' => 262144,
        // What a stand-alone headset draws at frame rate with the avatars on top.
        'triangles' => 1500000,
        'drawcalls' => 600,
        'nodes' => 5000,
        // 4096 px works on every WebGL2 device; decoded textures are what runs out on phones and headsets.
        'texture' => 4096,
        'texturebytes' => 268435456,
    ];

    /**
     * One limit, with the admin's lower package size applied.
     *
     * @param string $name A key of HARD.
     * @return int
     */
    public static function get(string $name): int {
        $value = self::HARD[$name];
        if ($name === 'zip') {
            $mb = (int)get_config('mod_vrroom', 'packagemaxsize');
            if ($mb > 0) {
                $value = min($value, $mb * 1048576);
            }
        }
        return $value;
    }
}
