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
 * The size of a PNG or JPEG image read from its first bytes, without decoding it (a decompression bomb is refused
 * before anything is decoded).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class image_header {
    /**
     * The width, height and type of an image from its first bytes.
     *
     * @param string $head The image's first bytes (64 KB is plenty for any JPEG header).
     * @return array|null {width, height, mime}, or null when it is neither PNG nor JPEG
     */
    public static function size(string $head): ?array {
        if (strlen($head) >= 24 && str_starts_with($head, "\x89PNG\r\n\x1a\n") && substr($head, 12, 4) === 'IHDR') {
            $wh = unpack('Nwidth/Nheight', substr($head, 16, 8));
            return ['width' => $wh['width'], 'height' => $wh['height'], 'mime' => 'image/png'];
        }
        if (strlen($head) < 4 || !str_starts_with($head, "\xFF\xD8")) {
            return null;
        }
        // Walk the JPEG markers to the first start-of-frame (SOF0-SOF15, not DHT C4, JPG C8 or DAC CC).
        $at = 2;
        $length = strlen($head);
        while ($at + 9 < $length) {
            if (ord($head[$at]) !== 0xFF) {
                return null;
            }
            $marker = ord($head[$at + 1]);
            if ($marker === 0xFF) {
                $at++;
                continue;
            }
            $size = unpack('n', substr($head, $at + 2, 2))[1];
            if ($marker >= 0xC0 && $marker <= 0xCF && !in_array($marker, [0xC4, 0xC8, 0xCC], true)) {
                $hw = unpack('nheight/nwidth', substr($head, $at + 5, 4));
                return ['width' => $hw['width'], 'height' => $hw['height'], 'mime' => 'image/jpeg'];
            }
            if ($size < 2) {
                return null;
            }
            $at += 2 + $size;
        }
        return null;
    }
}
