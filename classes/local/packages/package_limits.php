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
 * What a room package is checked against: no limit on what the maker puts in it, however large, only the zip-bomb
 * guard, plus the sizes that load well on a phone or headset, which the reader reports as advice (warnings) and never
 * refuses.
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
        // A room's sound, in bytes: about five minutes at 128 kbit/s, all of it fetched before it is heard.
        'sound' => 5242880,
    ];

    /**
     * @var int The most a package's description may hold, in bytes: package.json or one language's texts, and all of it
     * together as it is stored. The largest of our own rooms has 43 KB. Models, pictures and sounds do not count.
     */
    public const DESCRIPTION = 524288;

    /**
     * @var int The most a description stored before there was a limit may hold and still be read, in bytes: version 0.2.8
     * kept the names of all parts of the models with it.
     */
    public const STORED = 2097152;

    /** @var int The most lists and objects in a stored description over DESCRIPTION: names are few lists, however many. */
    public const STORED_LISTS = 20000;

    /** @var int The most the stored description of a story (a whole activity, site library only) may hold, in bytes. */
    public const STORY = 16777216;

    /** @var int What stays free on the disk when a package is unpacked, in bytes (10 MB). */
    public const KEEP_FREE = 10485760;

    /** @var int|null The free space a test sets (phpunit_set_free_space()). */
    private static ?int $freespace = null;

    /**
     * Whether files of so many bytes fit into a directory, with KEEP_FREE to spare. Not a limit on content: only what the
     * site's disk can hold.
     *
     * @param int $bytes The size of the files.
     * @param string $dir The directory.
     * @return bool True also when the free space cannot be told.
     */
    public static function fits(int $bytes, string $dir): bool {
        // Some hosts switch the function off (MDL-43039).
        $free = self::$freespace ?? (function_exists('disk_free_space') ? @disk_free_space($dir) : false);
        return $free === false || $bytes + self::KEEP_FREE <= $free;
    }

    /**
     * PHPUnit only: the free space fits() counts with.
     *
     * @param int|null $bytes The space, or null for the disk's own.
     */
    public static function phpunit_set_free_space(?int $bytes): void {
        if (!defined('PHPUNIT_TEST') || !PHPUNIT_TEST) {
            throw new \coding_exception('package_limits::phpunit_set_free_space() is for PHPUnit only.');
        }
        self::$freespace = $bytes;
    }

    /**
     * Whether a zip's entries overlap: the packed sizes of its entries add up to more than the file itself. Honest
     * entries each have their own bytes, so they never do; a central directory that points many names at one packed
     * entry does, and then every name unpacks the same bytes again (a zip bomb that the ratio of each entry misses).
     * A safety check, not a limit on content.
     *
     * @param \ZipArchive $archive The open zip.
     * @param int $size The zip file's size in bytes.
     * @return bool
     */
    public static function overlapping(\ZipArchive $archive, int $size): bool {
        $packed = 0;
        for ($i = 0; $i < $archive->numFiles; $i++) {
            $stat = $archive->statIndex($i, \ZipArchive::FL_UNCHANGED);
            $packed += is_array($stat) ? max(0, (int)($stat['comp_size'] ?? 0)) : 0;
            if ($packed > $size) {
                return true;
            }
        }
        return false;
    }
}
