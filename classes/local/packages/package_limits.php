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
 * What a room package is checked against: no limit on what the maker puts in it (owner, 2026-12-02: "if I want to build
 * a 300 megabyte file, why the hell would you stop me"), only the zip-bomb guard, plus the sizes that load well on a
 * phone or headset, which the reader reports as advice (warnings) and never refuses.
 *
 * How large an upload may be is Moodle's own setting (Site administration > Security > Site security settings >
 * Maximum uploaded file size, and the course's), within PHP's upload_max_filesize and post_max_size.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class package_limits {
    /** @var int The most any entry may be compressed: more is how zip bombs are made, and real content never needs it. */
    public const RATIO = 100;

    /** @var array Advice, never a refusal: past these a model may load slowly or not at all on a phone or headset. */
    public const ADVICE = [
        'triangles' => 1500000,
        'drawcalls' => 600,
        'nodes' => 5000,
        // 4096 px works on every WebGL2 device; past it some devices show the picture scaled down or not at all.
        'texture' => 4096,
        'texturebytes' => 268435456,
    ];
}
