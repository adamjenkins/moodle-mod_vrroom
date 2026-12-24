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
 * What a sound file is, told from its own first bytes, whatever its name says.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class sound_header {
    /** @var int[] Bit rates of MPEG-1 layer III, by a frame's own index (kbit/s; 0: none to go by). */
    private const RATES1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];

    /** @var int[] Bit rates of MPEG-2 and 2.5 layer III, by a frame's own index (kbit/s). */
    private const RATES2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];

    /** @var array Samples a second by the version's bits and a frame's own index. */
    private const HERTZ = [3 => [44100, 48000, 32000], 2 => [22050, 24000, 16000], 0 => [11025, 12000, 8000]];

    /**
     * What a file is.
     *
     * @param string $file Its path.
     * @return string|null 'mp3', 'ogg' (Vorbis or Opus), or null when it is neither
     */
    public static function type(string $file): ?string {
        $start = (string)file_get_contents($file, false, null, 0, 4096);
        if (str_starts_with($start, 'OggS')) {
            // The first page's own bytes come after its table of segments, and say what is in it.
            $body = substr($start, 27 + ord($start[26] ?? "\0"), 8);
            return str_starts_with($body, "\x01vorbis") || $body === 'OpusHead' ? 'ogg' : null;
        }
        $at = 0;
        if (str_starts_with($start, 'ID3') && strlen($start) >= 10) {
            // Titles and pictures before the sound: their length is in four bytes of seven bits.
            foreach ([6, 7, 8, 9] as $i) {
                $at = $at * 128 + (ord($start[$i]) & 127);
            }
            $at += 10;
        }
        // Two frames, one right after the other: a single one can be found in any file by chance.
        $first = self::frame($file, $at);
        return $first && self::frame($file, $at + $first) ? 'mp3' : null;
    }

    /**
     * The length of the MPEG layer III frame at a place of a file.
     *
     * @param string $file Its path.
     * @param int $at The place.
     * @return int Bytes; 0 when there is none
     */
    private static function frame(string $file, int $at): int {
        $head = $at < filesize($file) ? (string)file_get_contents($file, false, null, $at, 4) : '';
        if (strlen($head) < 4 || ord($head[0]) !== 255 || (ord($head[1]) & 0xE6) !== 0xE2) {
            return 0;
        }
        $version = ord($head[1]) >> 3 & 3;
        $rate = ($version === 3 ? self::RATES1 : self::RATES2)[ord($head[2]) >> 4];
        $hertz = self::HERTZ[$version][ord($head[2]) >> 2 & 3] ?? 0;
        if (!$rate || !$hertz) {
            return 0;
        }
        return intdiv(($version === 3 ? 144000 : 72000) * $rate, $hertz) + (ord($head[2]) >> 1 & 1);
    }
}
