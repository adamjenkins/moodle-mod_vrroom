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
 * Zips written byte by byte, for the zip checks that ZipArchive will not let a test build: several central directory
 * names pointing at one local entry (a zip bomb by overlap), two entries of the same name, an entry whose declared
 * size is not its real one. Every entry is stored (not compressed).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class raw_zip {
    /**
     * Write a zip.
     *
     * @param string $out The file to write.
     * @param array $locals The local entries: [[name, bytes], ...], written in this order.
     * @param array|null $central The central directory: [[name, index of the local entry, declared size or null], ...];
     *     null lists each local entry once, as it is.
     */
    public static function write(string $out, array $locals, ?array $central = null): void {
        $body = '';
        $offsets = [];
        foreach ($locals as $i => [$name, $bytes]) {
            $offsets[$i] = strlen($body);
            $body .= pack(
                'VvvvvvVVVvv',
                0x04034b50,
                20,
                0,
                0,
                0,
                0x21,
                crc32($bytes),
                strlen($bytes),
                strlen($bytes),
                strlen($name),
                0
            ) . $name . $bytes;
        }
        $central = $central ?? array_map(fn($i) => [$locals[$i][0], $i, null], array_keys($locals));
        $directory = '';
        foreach ($central as [$name, $index, $declared]) {
            $bytes = $locals[$index][1];
            $directory .= pack(
                'VvvvvvvVVVvvvvvVV',
                0x02014b50,
                20 | (3 << 8),
                20,
                0,
                0,
                0,
                0x21,
                crc32($bytes),
                strlen($bytes),
                $declared ?? strlen($bytes),
                strlen($name),
                0,
                0,
                0,
                0,
                0100644 << 16,
                $offsets[$index]
            )
                . $name;
        }
        $end = pack('VvvvvVVv', 0x06054b50, 0, 0, count($central), count($central), strlen($directory), strlen($body), 0);
        file_put_contents($out, $body . $directory . $end);
    }

    /**
     * A zip bomb by overlap: one stored entry of $size bytes, listed $names times under different names.
     *
     * @param string $out The file to write.
     * @param array $names The names the central directory lists, all pointing at the one entry.
     * @param int $size How large the entry is.
     */
    public static function overlapping(string $out, array $names, int $size = 4096): void {
        $bytes = str_repeat('x', $size);
        self::write($out, [[$names[0], $bytes]], array_map(fn($name) => [$name, 0, null], $names));
    }
}
