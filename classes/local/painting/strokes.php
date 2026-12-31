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

namespace mod_vrroom\local\painting;

use mod_vrroom\local\scene\room_canvases;

/**
 * The strokes of a painting: what a browser sends is read here, and nothing of it is kept that is not what it must be.
 *
 * A stroke is {"b": brush, "c": "#rrggbb", "s": size, "t": how thick the paint is (0 to 100), "w": seed, "p": points}. Sizes and
 * places are in tenths of a millimetre from the canvas's upper left corner. The points are one list of whole numbers, four to a
 * point: across, down, pressure (0 to 100) and the way the brush lies (0 to 179 degrees); across and down of every point but the
 * first are how far it is from the one before. The browser's side is vrroomruntime_builtin/canvaspaint-lazy.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class strokes {
    /** @var int Most points of one stroke. */
    public const MAX_POINTS = 1500;
    /** @var int Most points of a painting: more takes a phone too long to draw afresh. */
    public const MAX_ALL_POINTS = 300000;
    /** @var int Most strokes in one request. */
    public const MAX_BATCH = 60;
    /** @var int Most bytes of one request's strokes. */
    public const MAX_BYTES = 1048576;
    /** @var int[] The least and the most a brush is wide, in tenths of a millimetre. */
    public const SIZE = [2, 5000];
    /** @var int How far beside the canvas a stroke may go, in tenths of a millimetre. */
    public const BESIDE = 5000;
    /** @var int Largest seed. */
    public const MAX_SEED = 2147483646;
    /** @var int Numbers to a point. */
    public const NUMBERS = 4;

    /**
     * Read strokes as a browser sends them.
     *
     * @param string $json A JSON list of strokes.
     * @param int $width The canvas's width in tenths of a millimetre.
     * @param int $height Its height.
     * @return array[] The strokes, each with nothing but its six keys.
     * @throws \moodle_exception errorstrokes when anything in it is not as it must be
     */
    public static function read(string $json, int $width, int $height): array {
        $list = strlen($json) <= self::MAX_BYTES ? json_decode($json, true, 5) : null;
        if (!is_array($list) || !array_is_list($list) || count($list) > self::MAX_BATCH) {
            throw new \moodle_exception('errorstrokes', 'mod_vrroom');
        }
        return array_map(fn($stroke) => self::check($stroke, $width, $height), $list);
    }

    /**
     * Check one stroke.
     *
     * @param mixed $stroke The stroke.
     * @param int $width The canvas's width in tenths of a millimetre.
     * @param int $height Its height.
     * @return array The stroke, with nothing but its six keys.
     * @throws \moodle_exception errorstrokes
     */
    public static function check($stroke, int $width, int $height): array {
        $whole = fn($value, $least, $most) => is_int($value) && $value >= $least && $value <= $most;
        $points = is_array($stroke) ? ($stroke['p'] ?? null) : null;
        $ok = is_array($points) && array_is_list($points) && $points && count($points) % self::NUMBERS === 0
            && count($points) <= self::MAX_POINTS * self::NUMBERS
            && in_array($stroke['b'] ?? null, room_canvases::BRUSHES, true) && room_canvases::is_colour($stroke['c'] ?? null)
            && $whole($stroke['s'] ?? null, ...self::SIZE) && $whole($stroke['t'] ?? null, 0, 100)
            && $whole($stroke['w'] ?? null, 0, self::MAX_SEED);
        $x = $y = 0;
        for ($i = 0; $ok && $i < count($points); $i += self::NUMBERS) {
            $far = $width + $height + 4 * self::BESIDE;
            $ok = $whole($points[$i], -$far, $far) && $whole($points[$i + 1], -$far, $far)
                && $whole($points[$i + 2], 0, 100) && $whole($points[$i + 3], 0, 179);
            if ($ok) {
                $x += $points[$i];
                $y += $points[$i + 1];
                $ok = $whole($x, -self::BESIDE, $width + self::BESIDE) && $whole($y, -self::BESIDE, $height + self::BESIDE);
            }
        }
        if (!$ok) {
            throw new \moodle_exception('errorstrokes', 'mod_vrroom');
        }
        return ['b' => $stroke['b'], 'c' => strtolower($stroke['c']), 's' => $stroke['s'], 't' => $stroke['t'],
            'w' => $stroke['w'], 'p' => $points];
    }

    /**
     * How many points a stroke has.
     *
     * @param array $stroke The stroke, checked.
     * @return int
     */
    public static function points(array $stroke): int {
        return intdiv(count($stroke['p']), self::NUMBERS);
    }

    /**
     * A painting as a picture that any browser opens: its strokes as plain lines in their colours and widths (the grain of the
     * brushes is drawn only in the page).
     *
     * @param \stdClass $painting The vrroom_paintings row.
     * @param array[] $strokes Its strokes.
     * @return string SVG
     */
    public static function svg(\stdClass $painting, array $strokes): string {
        $width = (int)$painting->width;
        $height = (int)$painting->height;
        $ground = room_canvases::is_colour($painting->ground) ? $painting->ground : room_canvases::GROUND;
        $lines = '';
        foreach ($strokes as $stroke) {
            $x = $y = 0;
            $path = '';
            for ($i = 0; $i < count($stroke['p']); $i += self::NUMBERS) {
                $x += $stroke['p'][$i];
                $y += $stroke['p'][$i + 1];
                $path .= ($i === 0 ? 'M' : 'L') . "{$x} {$y}";
            }
            $path .= count($stroke['p']) === self::NUMBERS ? 'l0 0' : '';
            $colour = $stroke['b'] === 'eraser' ? $ground : $stroke['c'];
            $seen = in_array($stroke['b'], ['wash', 'spray'], true) ? 0.4 : 1;
            $lines .= "<path d=\"{$path}\" stroke=\"{$colour}\" stroke-width=\"{$stroke['s']}\" stroke-opacity=\"{$seen}\"/>\n";
        }
        return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {$width} {$height}\">\n"
            . "<rect width=\"{$width}\" height=\"{$height}\" fill=\"{$ground}\"/>\n"
            . "<g fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n{$lines}</g>\n</svg>\n";
    }
}
