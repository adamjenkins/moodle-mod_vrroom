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

namespace mod_vrroom\local\composer;

/**
 * The room composer's walk floor and safety pass, the server's authoritative copy: the room kit's rules
 * (room-kit/tools/safety.py) ported to a composition of kit parts. The browser's preview works out the same result in
 * mod_vrroom/composer_walk (amd/src/composer_walk-lazy.js); the two must agree exactly, and the shared fixtures in
 * tests/fixtures/composer hold them to it. Change one, change both.
 *
 * Every grid cell is addressed by integer indices (i along x, k along z) and its centre is
 * origin + (index + 0.5) * CELL, so the browser and the server compute the same numbers in the same order. The server
 * never trusts the browser's walk floor: walk() works it out from the composition and writes walk.glb itself.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class composer_walk {
    /** @var float Grid cell size (m). */
    public const CELL = 0.05;

    /** @var float The walker's body radius (m): walkable floor stays this far from anything in the band. */
    public const CLEAR = 0.3;

    /** @var float[] The body band above the floor (m). */
    public const BAND = [0.3, 1.9];

    /** @var float Headroom (m). */
    public const HEAD = 1.9;

    /** @var float Tolerance for comparisons (m). */
    private const EPS = 1e-9;

    /**
     * A finite number, or a fallback.
     *
     * @param mixed $value
     * @param float $fallback
     * @return float
     */
    private static function num($value, float $fallback): float {
        if (is_int($value) || is_float($value)) {
            return is_finite((float) $value) ? (float) $value : $fallback;
        }
        if (is_string($value) && $value !== '' && is_numeric($value)) {
            $n = (float) $value;
            return is_finite($n) ? $n : $fallback;
        }
        return $fallback;
    }

    /**
     * The y of a part's level.
     *
     * @param array $doc The composition.
     * @param array $part
     * @return float
     */
    private static function level_y(array $doc, array $part): float {
        $levels = isset($doc['levels']) && is_array($doc['levels']) ? array_values($doc['levels']) : [];
        $index = (int) self::num($part['level'] ?? 0, 0.0);
        if (isset($levels[$index]) && is_array($levels[$index])) {
            return self::num($levels[$index]['y'] ?? 0, 0.0);
        }
        return 0.0;
    }

    /**
     * A part's plan size after its rotation, and its height: the catalogue's size, with w and d from the part where the
     * catalogue lets that dimension be resized, each at least 0.01 m (as composer_parts-lazy.js sizeOf()).
     *
     * @param array $part
     * @param array $spec The part type's catalogue entry.
     * @return float[] [w, h, d] in plan (rot 90 and 270 swap w and d)
     */
    private static function plan_size(array $part, array $spec): array {
        $size = isset($spec['size']) && is_array($spec['size']) ? array_values($spec['size']) : [0, 0, 0];
        $resizable = isset($spec['resizable']) && is_array($spec['resizable']) ? $spec['resizable'] : [];
        $w = self::num($size[0] ?? 0, 0.0);
        $d = self::num($size[2] ?? 0, 0.0);
        if (in_array('w', $resizable, true)) {
            $w = self::num($part['w'] ?? null, $w);
        }
        if (in_array('d', $resizable, true)) {
            $d = self::num($part['d'] ?? null, $d);
        }
        $w = max(0.01, $w);
        $d = max(0.01, $d);
        $h = max(0.01, self::num($size[1] ?? 0, 0.0));
        // Snapped to a quarter turn as the geometry builder (composer_parts-lazy.js yawOf()) does.
        $rot = ((((int) floor(self::num($part['rot'] ?? 0, 0.0) / 90 + 0.5) * 90) % 360) + 360) % 360;
        if ($rot === 90 || $rot === 270) {
            [$w, $d] = [$d, $w];
        }
        return [$w, $h, $d];
    }

    /**
     * The parts of a composition, by index.
     *
     * @param array $doc
     * @return array
     */
    private static function parts(array $doc): array {
        return isset($doc['parts']) && is_array($doc['parts']) ? array_values($doc['parts']) : [];
    }

    /**
     * The floors of a composition: one plan rectangle per floor part.
     *
     * @param array $doc The composition (composer.json, decoded as arrays).
     * @param array|null $catalogue The parts catalogue (for a floor's default size).
     * @return array[] [['y' => float, 'min' => [x, z], 'max' => [x, z], 'part' => int]]
     */
    public static function floors(array $doc, ?array $catalogue = null): array {
        $spec = $catalogue['parts']['floor'] ?? ['size' => [4, 0.1, 4], 'resizable' => ['w', 'd']];
        $out = [];
        foreach (self::parts($doc) as $index => $part) {
            if (!is_array($part) || ($part['type'] ?? null) !== 'floor') {
                continue;
            }
            [$w, , $d] = self::plan_size($part, $spec);
            $x = self::num($part['x'] ?? 0, 0.0);
            $z = self::num($part['z'] ?? 0, 0.0);
            if ($w <= 0 || $d <= 0) {
                continue;
            }
            $out[] = ['y' => self::level_y($doc, $part), 'min' => [$x - $w / 2, $z - $d / 2],
                'max' => [$x + $w / 2, $z + $d / 2], 'part' => $index];
        }
        return $out;
    }

    /**
     * The boxes of one wall, split around its openings. As in the geometry builder (composer_parts-lazy.js wallPieces()), the
     * wall's ends reach half its thickness past its grid points, and an opening with no 'at' is in the middle.
     *
     * @param array $part The wall part.
     * @param int $index The part's index.
     * @param float $y The level's y.
     * @param array $wallspec The catalogue's wall block.
     * @return array[]
     */
    private static function wall_boxes(array $part, int $index, float $y, array $wallspec): array {
        $t = self::num($wallspec['thickness'] ?? 0.15, 0.15);
        $h = self::num($part['h'] ?? null, self::num($wallspec['height'] ?? 2.6, 2.6));
        $door = isset($wallspec['door']) && is_array($wallspec['door']) ? $wallspec['door'] : ['width' => 0.9, 'height' => 2.1];
        $win = isset($wallspec['window']) && is_array($wallspec['window']) ? $wallspec['window']
            : ['width' => 1.2, 'height' => 1.0, 'sill' => 0.9];
        $x1 = self::num($part['x1'] ?? 0, 0.0);
        $z1 = self::num($part['z1'] ?? 0, 0.0);
        $x2 = self::num($part['x2'] ?? 0, 0.0);
        $z2 = self::num($part['z2'] ?? 0, 0.0);
        $out = [];
        if ($x1 !== $x2 && $z1 !== $z2) {
            // Not axis-aligned (the document check refuses it): block its whole plan box.
            $out[] = ['min' => [min($x1, $x2) - $t / 2, $y, min($z1, $z2) - $t / 2],
                'max' => [max($x1, $x2) + $t / 2, $y + $h, max($z1, $z2) + $t / 2], 'part' => $index];
            return $out;
        }
        $alongx = $z1 === $z2;
        $length = $alongx ? abs($x2 - $x1) : abs($z2 - $z1);
        if ($length <= 0 || $h <= 0) {
            return $out;
        }
        $sign = $alongx ? ($x2 >= $x1 ? 1.0 : -1.0) : ($z2 >= $z1 ? 1.0 : -1.0);
        $add = function (float $a, float $b, float $lo, float $hi) use (&$out, $alongx, $x1, $z1, $sign, $t, $y, $index): void {
            if ($b - $a <= self::EPS || $hi - $lo <= self::EPS) {
                return;
            }
            if ($alongx) {
                $p = $x1 + $sign * $a;
                $q = $x1 + $sign * $b;
                $out[] = ['min' => [min($p, $q), $y + $lo, $z1 - $t / 2], 'max' => [max($p, $q), $y + $hi, $z1 + $t / 2],
                    'part' => $index];
            } else {
                $p = $z1 + $sign * $a;
                $q = $z1 + $sign * $b;
                $out[] = ['min' => [$x1 - $t / 2, $y + $lo, min($p, $q)], 'max' => [$x1 + $t / 2, $y + $hi, max($p, $q)],
                    'part' => $index];
            }
        };
        $openings = [];
        foreach (isset($part['openings']) && is_array($part['openings']) ? $part['openings'] : [] as $o) {
            if (!is_array($o) || !in_array($o['kind'] ?? null, ['door', 'window'], true)) {
                continue;
            }
            $width = $o['kind'] === 'door' ? self::num($door['width'] ?? 0.9, 0.9) : self::num($win['width'] ?? 1.2, 1.2);
            $at = self::num($o['at'] ?? null, $length / 2);
            $a = max(0.0, $at - $width / 2);
            $b = min($length, $at + $width / 2);
            if ($b > $a) {
                $openings[] = ['kind' => $o['kind'], 'a' => $a, 'b' => $b];
            }
        }
        usort($openings, function (array $p, array $q): int {
            return ($p['a'] <=> $q['a']) ?: ($p['b'] <=> $q['b']);
        });
        $cursor = -$t / 2;
        foreach ($openings as $o) {
            $a = max($o['a'], $cursor);
            $add($cursor, $a, 0.0, $h);
            if ($o['b'] > $a) {
                if ($o['kind'] === 'door') {
                    $add($a, $o['b'], min(self::num($door['height'] ?? 2.1, 2.1), $h), $h);
                } else {
                    $sill = self::num($win['sill'] ?? 0.9, 0.9);
                    $add($a, $o['b'], 0.0, min($sill, $h));
                    $add($a, $o['b'], min($sill + self::num($win['height'] ?? 1.0, 1.0), $h), $h);
                }
            }
            $cursor = max($cursor, $o['b']);
        }
        $add($cursor, $length + $t / 2, 0.0, $h);
        return $out;
    }

    /**
     * The obstacle boxes of a composition: every part whose catalogue entry says obstacle, as axis-aligned world boxes.
     * Walls are split around their openings. A part hung at a height (a sign, a screen: 'centre' in the catalogue)
     * is a box centred there, so it blocks only when it hangs in the body band, as in the room kit's safety pass.
     *
     * @param array $doc The composition (composer.json, decoded as arrays).
     * @param array $catalogue The parts catalogue (environments/composer/catalogue.json, decoded as arrays).
     * @return array[] [['min' => [x, y, z], 'max' => [x, y, z], 'part' => int]]
     */
    public static function obstacles(array $doc, array $catalogue): array {
        $specs = isset($catalogue['parts']) && is_array($catalogue['parts']) ? $catalogue['parts'] : [];
        $wallspec = isset($catalogue['wall']) && is_array($catalogue['wall']) ? $catalogue['wall'] : [];
        $out = [];
        foreach (self::parts($doc) as $index => $part) {
            if (!is_array($part) || !is_string($part['type'] ?? null) || !array_key_exists($part['type'], $specs)) {
                continue;
            }
            $spec = $specs[$part['type']];
            if (!is_array($spec) || ($spec['obstacle'] ?? false) !== true) {
                continue;
            }
            $y = self::level_y($doc, $part);
            if ($part['type'] === 'wall') {
                array_push($out, ...self::wall_boxes($part, $index, $y, $wallspec));
                continue;
            }
            [$w, $h, $d] = self::plan_size($part, $spec);
            if ($w <= 0 || $d <= 0 || $h <= 0) {
                continue;
            }
            $x = self::num($part['x'] ?? 0, 0.0);
            $z = self::num($part['z'] ?? 0, 0.0);
            $bottom = is_int($spec['centre'] ?? null) || is_float($spec['centre'] ?? null)
                ? $y + (float)$spec['centre'] - $h / 2 : $y;
            $out[] = ['min' => [$x - $w / 2, $bottom, $z - $d / 2], 'max' => [$x + $w / 2, $bottom + $h, $z + $d / 2],
                'part' => $index];
        }
        return $out;
    }

    /**
     * Round to two decimals, the same way as the browser (half away from zero).
     *
     * @param float $v
     * @return float
     */
    private static function round2(float $v): float {
        return ($v < 0 ? -1 : 1) * floor(abs($v) * 100 + 0.5) / 100;
    }

    /**
     * The grid cell index of a coordinate.
     *
     * @param float $v The coordinate.
     * @param float $origin The grid's origin on that axis.
     * @return int
     */
    private static function cell_of(float $v, float $origin): int {
        return (int) floor(($v - $origin) / self::CELL + self::EPS);
    }

    /**
     * Work out the walk floor: the floor cells clear of every obstacle in the body band, flood-filled from the start.
     *
     * @param array $floors floors() of the composition.
     * @param array $obstacles obstacles() of the composition.
     * @param array|null $start The start's position [x, y, z] (or [x, z]).
     * @return array ['cell', 'origin' => [x0, z0], 'cols', 'rows', 'reached' => string of 0/1 (row-major, k * cols + i),
     *     'reachedCount', 'freeCount', 'problems' => [['code' => 'startblocked'] | ['code' => 'unreached', 'cells',
     *     'centre' => [x, z]]]]
     */
    public static function compute(array $floors, array $obstacles, ?array $start): array {
        $result = ['cell' => self::CELL, 'origin' => [0.0, 0.0], 'cols' => 0, 'rows' => 0, 'reached' => '',
            'reachedCount' => 0, 'freeCount' => 0, 'problems' => []];
        if (!$floors) {
            $result['problems'][] = ['code' => 'startblocked'];
            return $result;
        }
        $x0 = INF;
        $z0 = INF;
        $x1 = -INF;
        $z1 = -INF;
        foreach ($floors as $f) {
            $x0 = min($x0, (float) $f['min'][0]);
            $z0 = min($z0, (float) $f['min'][1]);
            $x1 = max($x1, (float) $f['max'][0]);
            $z1 = max($z1, (float) $f['max'][1]);
        }
        $cell = self::CELL;
        $cols = max(0, (int) ceil(($x1 - $x0) / $cell - self::EPS));
        $rows = max(0, (int) ceil(($z1 - $z0) / $cell - self::EPS));
        $n = $cols * $rows;
        $result['origin'] = [$x0, $z0];
        $result['cols'] = $cols;
        $result['rows'] = $rows;
        if ($n === 0) {
            $result['problems'][] = ['code' => 'startblocked'];
            return $result;
        }
        // 1 = floor, 0 = no floor; then 2 = blocked.
        $state = array_fill(0, $n, 0);
        $level = array_fill(0, $n, 0.0);
        foreach ($floors as $f) {
            $fy = (float) $f['y'];
            $fminx = (float) $f['min'][0];
            $fminz = (float) $f['min'][1];
            $fmaxx = (float) $f['max'][0];
            $fmaxz = (float) $f['max'][1];
            $ia = max(0, (int) floor(($fminx - $x0) / $cell) - 1);
            $ib = min($cols - 1, (int) ceil(($fmaxx - $x0) / $cell) + 1);
            $ka = max(0, (int) floor(($fminz - $z0) / $cell) - 1);
            $kb = min($rows - 1, (int) ceil(($fmaxz - $z0) / $cell) + 1);
            for ($k = $ka; $k <= $kb; $k++) {
                $cz = $z0 + ($k + 0.5) * $cell;
                if ($cz < $fminz - self::EPS || $cz > $fmaxz + self::EPS) {
                    continue;
                }
                for ($i = $ia; $i <= $ib; $i++) {
                    $cx = $x0 + ($i + 0.5) * $cell;
                    $c = $k * $cols + $i;
                    if ($state[$c] === 0 && $cx >= $fminx - self::EPS && $cx <= $fmaxx + self::EPS) {
                        $state[$c] = 1;
                        $level[$c] = $fy;
                    }
                }
            }
        }
        $limit2 = (self::CLEAR + self::EPS) * (self::CLEAR + self::EPS);
        foreach ($obstacles as $b) {
            $bmin = array_map('floatval', array_values($b['min']));
            $bmax = array_map('floatval', array_values($b['max']));
            $ia = max(0, (int) floor(($bmin[0] - self::CLEAR - $x0) / $cell) - 1);
            $ib = min($cols - 1, (int) ceil(($bmax[0] + self::CLEAR - $x0) / $cell) + 1);
            $ka = max(0, (int) floor(($bmin[2] - self::CLEAR - $z0) / $cell) - 1);
            $kb = min($rows - 1, (int) ceil(($bmax[2] + self::CLEAR - $z0) / $cell) + 1);
            for ($k = $ka; $k <= $kb; $k++) {
                $cz = $z0 + ($k + 0.5) * $cell;
                $dz = max($bmin[2] - $cz, 0.0, $cz - $bmax[2]);
                for ($i = $ia; $i <= $ib; $i++) {
                    $c = $k * $cols + $i;
                    if ($state[$c] !== 1) {
                        continue;
                    }
                    $y = $level[$c];
                    if (!($bmax[1] > $y + self::BAND[0] + self::EPS && $bmin[1] < $y + self::BAND[1] - self::EPS)) {
                        continue;
                    }
                    $cx = $x0 + ($i + 0.5) * $cell;
                    $dx = max($bmin[0] - $cx, 0.0, $cx - $bmax[0]);
                    if ($dx * $dx + $dz * $dz <= $limit2) {
                        $state[$c] = 2;
                    }
                }
            }
        }
        $free = 0;
        foreach ($state as $s) {
            if ($s === 1) {
                $free++;
            }
        }
        $result['freeCount'] = $free;

        // 0 = not visited; 1 = reached; 2 = in an unreached component already reported.
        $seen = array_fill(0, $n, 0);
        $fill = function (int $from, int $mark) use (&$seen, $state, $cols, $rows, $x0, $z0, $cell): array {
            $stack = [$from];
            $seen[$from] = $mark;
            $count = 0;
            $sx = 0.0;
            $sz = 0.0;
            while ($stack) {
                $c = array_pop($stack);
                $i = $c % $cols;
                $k = intdiv($c - $i, $cols);
                $count++;
                $sx += $x0 + ($i + 0.5) * $cell;
                $sz += $z0 + ($k + 0.5) * $cell;
                $next = [];
                if ($i > 0) {
                    $next[] = $c - 1;
                }
                if ($i < $cols - 1) {
                    $next[] = $c + 1;
                }
                if ($k > 0) {
                    $next[] = $c - $cols;
                }
                if ($k < $rows - 1) {
                    $next[] = $c + $cols;
                }
                foreach ($next as $m) {
                    if ($state[$m] === 1 && $seen[$m] === 0) {
                        $seen[$m] = $mark;
                        $stack[] = $m;
                    }
                }
            }
            return ['count' => $count, 'sx' => $sx, 'sz' => $sz];
        };

        $startcell = -1;
        if (is_array($start) && count($start) >= 2) {
            $start = array_values($start);
            $sx = self::num($start[0], NAN);
            $sz = self::num(count($start) >= 3 ? $start[2] : $start[1], NAN);
            if (is_finite($sx) && is_finite($sz)) {
                $i = self::cell_of($sx, $x0);
                $k = self::cell_of($sz, $z0);
                if ($i >= 0 && $i < $cols && $k >= 0 && $k < $rows && $state[$k * $cols + $i] === 1) {
                    $startcell = $k * $cols + $i;
                }
            }
        }
        if ($startcell < 0) {
            // Nothing can be reached: the whole floor is unreached, and only the blocked start is reported.
            $result['reached'] = str_repeat('0', $n);
            $result['problems'][] = ['code' => 'startblocked'];
            return $result;
        }
        $result['reachedCount'] = $fill($startcell, 1)['count'];
        $reached = str_repeat('0', $n);
        for ($c = 0; $c < $n; $c++) {
            if ($seen[$c] === 1) {
                $reached[$c] = '1';
            }
        }
        for ($c = 0; $c < $n; $c++) {
            if ($state[$c] === 1 && $seen[$c] === 0) {
                $part = $fill($c, 2);
                $result['problems'][] = ['code' => 'unreached', 'cells' => $part['count'],
                    'centre' => [self::round2($part['sx'] / $part['count']), self::round2($part['sz'] / $part['count'])]];
            }
        }
        $result['reached'] = $reached;
        return $result;
    }

    /**
     * Whether a cell of a result is reached.
     *
     * @param array $result compute()'s result.
     * @param int $c The cell's index.
     * @return bool
     */
    private static function is_reached(array $result, int $c): bool {
        return ($result['reached'][$c] ?? '0') === '1';
    }

    /**
     * The walk floor as a mesh: each row's runs of reached cells as one quad (two triangles, counter-clockwise seen from
     * above, so their normals point up).
     *
     * @param array $result compute()'s result.
     * @param float $y The level's y.
     * @return array ['positions' => float[] (x, y, z per vertex), 'normals' => float[], 'indices' => int[]]
     */
    public static function walk_mesh(array $result, float $y): array {
        $positions = [];
        $indices = [];
        $cols = (int) $result['cols'];
        $rows = (int) $result['rows'];
        $x0 = (float) $result['origin'][0];
        $z0 = (float) $result['origin'][1];
        $cell = (float) ($result['cell'] ?: self::CELL);
        for ($k = 0; $k < $rows; $k++) {
            $i = 0;
            while ($i < $cols) {
                if (!self::is_reached($result, $k * $cols + $i)) {
                    $i++;
                    continue;
                }
                $a = $i;
                while ($i < $cols && self::is_reached($result, $k * $cols + $i)) {
                    $i++;
                }
                $xa = $x0 + $a * $cell;
                $xb = $x0 + $i * $cell;
                $za = $z0 + $k * $cell;
                $zb = $z0 + ($k + 1) * $cell;
                $base = intdiv(count($positions), 3);
                array_push($positions, $xa, $y, $za, $xb, $y, $za, $xb, $y, $zb, $xa, $y, $zb);
                array_push($indices, $base, $base + 3, $base + 2, $base, $base + 2, $base + 1);
            }
        }
        $normals = [];
        for ($v = 0, $nv = intdiv(count($positions), 3); $v < $nv; $v++) {
            array_push($normals, 0.0, 1.0, 0.0);
        }
        return ['positions' => $positions, 'normals' => $normals, 'indices' => $indices];
    }

    /**
     * The JS name of walk_mesh(), for the contract's walkMesh(result, y).
     *
     * @param array $result compute()'s result.
     * @param float $y The level's y.
     * @return array
     */
    public static function walkmesh(array $result, float $y): array {
        return self::walk_mesh($result, $y);
    }

    /**
     * Whether a plan point is on a reached cell.
     *
     * @param array $result compute()'s result.
     * @param float $x
     * @param float $z
     * @return bool
     */
    private static function on_reached(array $result, float $x, float $z): bool {
        if (!is_finite($x) || !is_finite($z)) {
            return false;
        }
        $i = self::cell_of($x, (float) $result['origin'][0]);
        $k = self::cell_of($z, (float) $result['origin'][1]);
        if ($i < 0 || $i >= $result['cols'] || $k < 0 || $k >= $result['rows']) {
            return false;
        }
        return self::is_reached($result, $k * $result['cols'] + $i);
    }

    /**
     * The named places that are not on reached floor: the start, spots, the PA, each seat's approach point and each
     * zone's centre. Screens hang on walls and are not checked.
     *
     * @param array $result compute()'s result.
     * @param array $places The composition's places.
     * @return array[] [['code' => 'placeunreached', 'name' => string]]
     */
    public static function place_problems(array $result, array $places): array {
        $out = [];
        foreach ($places as $place) {
            if (!is_array($place)) {
                continue;
            }
            $kind = $place['kind'] ?? null;
            $point = null;
            if ($kind === 'start' || $kind === 'spot' || $kind === 'pa') {
                $point = $place['position'] ?? null;
            } else if ($kind === 'seat') {
                $point = isset($place['approach']) && is_array($place['approach']) ? $place['approach']
                    : ($place['position'] ?? null);
            } else if ($kind === 'zone') {
                $min = isset($place['min']) && is_array($place['min']) ? array_values($place['min']) : [];
                $max = isset($place['max']) && is_array($place['max']) ? array_values($place['max']) : [];
                if (count($min) >= 3 && count($max) >= 3) {
                    $point = [(self::num($min[0], NAN) + self::num($max[0], NAN)) / 2, 0.0,
                        (self::num($min[2], NAN) + self::num($max[2], NAN)) / 2];
                }
            } else {
                continue;
            }
            $ok = false;
            if (is_array($point) && count($point) >= 3) {
                $point = array_values($point);
                $ok = self::on_reached($result, self::num($point[0], NAN), self::num($point[2], NAN));
            }
            if (!$ok) {
                $name = $place['name'] ?? '';
                $out[] = ['code' => 'placeunreached', 'name' => is_scalar($name) ? (string) $name : ''];
            }
        }
        return $out;
    }

    /**
     * The JS name of place_problems(), for the contract's placeProblems(result, places).
     *
     * @param array $result compute()'s result.
     * @param array $places The composition's places.
     * @return array[]
     */
    public static function placeproblems(array $result, array $places): array {
        return self::place_problems($result, $places);
    }

    /**
     * A float as it is stored in a GLB (single precision).
     *
     * @param float $v
     * @return float
     */
    private static function f32(float $v): float {
        return unpack('g', pack('g', $v))[1];
    }

    /**
     * Write a mesh as a minimal binary glTF: one node named 'walk' with positions and 32-bit indices, and a plain
     * material. With no triangles the node has no mesh.
     *
     * @param array $mesh ['positions' => float[], 'indices' => int[]], as walk_mesh() gives.
     * @return string The GLB bytes.
     */
    public static function glb(array $mesh): string {
        $positions = array_values($mesh['positions'] ?? []);
        $indices = array_values($mesh['indices'] ?? []);
        $json = [
            'asset' => ['version' => '2.0', 'generator' => 'mod_vrroom composer'],
            'scene' => 0,
            'scenes' => [['nodes' => [0]]],
            'nodes' => [['name' => 'walk']],
        ];
        $bin = '';
        $nv = intdiv(count($positions), 3);
        if ($nv > 0 && count($indices) > 0) {
            $min = [INF, INF, INF];
            $max = [-INF, -INF, -INF];
            $posbin = '';
            for ($v = 0; $v < $nv; $v++) {
                for ($a = 0; $a < 3; $a++) {
                    $f = self::f32((float) $positions[$v * 3 + $a]);
                    $min[$a] = min($min[$a], $f);
                    $max[$a] = max($max[$a], $f);
                    $posbin .= pack('g', $f);
                }
            }
            $idxbin = '';
            foreach ($indices as $index) {
                $idxbin .= pack('V', (int) $index);
            }
            $bin = $posbin . $idxbin;
            $json['nodes'][0]['mesh'] = 0;
            $json['meshes'] = [['name' => 'walk', 'primitives' => [[
                'attributes' => ['POSITION' => 0], 'indices' => 1, 'material' => 0, 'mode' => 4]]]];
            $json['materials'] = [['name' => 'walk', 'pbrMetallicRoughness' => [
                'baseColorFactor' => [0.5, 0.5, 0.5, 1.0], 'metallicFactor' => 0.0, 'roughnessFactor' => 0.85]]];
            $json['buffers'] = [['byteLength' => strlen($bin)]];
            $json['bufferViews'] = [
                ['buffer' => 0, 'byteOffset' => 0, 'byteLength' => strlen($posbin), 'target' => 34962],
                ['buffer' => 0, 'byteOffset' => strlen($posbin), 'byteLength' => strlen($idxbin), 'target' => 34963],
            ];
            $json['accessors'] = [
                ['bufferView' => 0, 'componentType' => 5126, 'count' => $nv, 'type' => 'VEC3', 'min' => $min, 'max' => $max],
                ['bufferView' => 1, 'componentType' => 5125, 'count' => count($indices), 'type' => 'SCALAR',
                    'min' => [min($indices)], 'max' => [max($indices)]],
            ];
        }
        $text = json_encode($json, JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR);
        $text .= str_repeat(' ', (4 - strlen($text) % 4) % 4);
        $bin .= str_repeat("\0", (4 - strlen($bin) % 4) % 4);
        $length = 12 + 8 + strlen($text) + ($bin === '' ? 0 : 8 + strlen($bin));
        $out = 'glTF' . pack('V', 2) . pack('V', $length);
        $out .= pack('V', strlen($text)) . 'JSON' . $text;
        if ($bin !== '') {
            $out .= pack('V', strlen($bin)) . "BIN\0" . $bin;
        }
        return $out;
    }

    /**
     * The start's position in a composition, or null.
     *
     * @param array $doc
     * @return array|null
     */
    private static function start_of(array $doc): ?array {
        foreach (isset($doc['places']) && is_array($doc['places']) ? $doc['places'] : [] as $place) {
            if (is_array($place) && ($place['kind'] ?? null) === 'start' && is_array($place['position'] ?? null)) {
                return array_values($place['position']);
            }
        }
        return null;
    }

    /**
     * The whole pass for the server: the walk floor of a composition, its walk.glb, and every problem (the walk's own,
     * then the places not on reached floor).
     *
     * @param array $doc The composition (composer.json, decoded as arrays).
     * @param array $catalogue The parts catalogue (decoded as arrays).
     * @return array ['result' => compute()'s result, 'glb' => string, 'problems' => array[]]
     */
    public static function walk(array $doc, array $catalogue): array {
        $floors = self::floors($doc, $catalogue);
        $result = self::compute($floors, self::obstacles($doc, $catalogue), self::start_of($doc));
        $levels = isset($doc['levels']) && is_array($doc['levels']) ? array_values($doc['levels']) : [];
        $y = isset($levels[0]) && is_array($levels[0]) ? self::num($levels[0]['y'] ?? 0, 0.0) : 0.0;
        $places = isset($doc['places']) && is_array($doc['places']) ? array_values($doc['places']) : [];
        $problems = array_merge($result['problems'], self::place_problems($result, $places));
        return ['result' => $result, 'glb' => self::glb(self::walk_mesh($result, $y)), 'problems' => $problems];
    }
}
