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
 * Stage 2 (DESIGN-room-composer.md, "Module contracts, stage 2"): a composition has levels, and flights of stairs
 * between them. Each level with a floor and each flight is a surface, one layer of the one grid; the flood fill steps
 * from one layer to another where their surfaces meet within STEPUP. Upper floors get railings on their open edges.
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

    /** @var float The most a walker steps up or down from one surface to the next (m). */
    public const STEPUP = 0.2;

    /** @var float How deep the clear landing at a flight's foot and at its head must be (m). */
    public const LANDING = 1.2;

    /** @var float A railing's thickness (m). */
    public const RAIL_T = 0.05;

    /** @var float A railing's height above the surface it guards (m). */
    public const RAIL_H = 1.0;

    /** @var float A floor slab's thickness below its level's y (m). */
    public const SLAB = 0.1;

    /** @var float The total rise no flight may have (m): PLAYBOOK §5. */
    public const EXACT_RISE = 1.2;

    /** @var float The highest riser (m): a flight has ceil(rise / RISER) risers. */
    public const RISER = 0.18;

    /** @var float A step's going (m). */
    public const GOING = 0.3;

    /** @var float Tolerance for comparisons (m). */
    private const EPS = 1e-9;

    /** @var float Tolerance for comparing two computed coordinates (m). */
    private const NEAR = 1e-6;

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
     * A whole number, or null.
     *
     * @param mixed $value
     * @return int|null
     */
    private static function whole($value): ?int {
        $n = self::num($value, NAN);
        return is_finite($n) && floor($n) === $n ? (int) $n : null;
    }

    /**
     * The levels of a composition.
     *
     * @param array $doc
     * @return array
     */
    private static function levels(array $doc): array {
        return isset($doc['levels']) && is_array($doc['levels']) ? array_values($doc['levels']) : [];
    }

    /**
     * The index of a part's level: its 'level', whole, 0 when missing.
     *
     * @param array $part
     * @return int
     */
    private static function level_index(array $part): int {
        return (int) self::num($part['level'] ?? 0, 0.0);
    }

    /**
     * The y of a part's level.
     *
     * @param array $doc The composition.
     * @param array $part
     * @return float
     */
    private static function level_y(array $doc, array $part): float {
        $levels = self::levels($doc);
        $index = (int) self::num($part['level'] ?? 0, 0.0);
        if (isset($levels[$index]) && is_array($levels[$index])) {
            return self::num($levels[$index]['y'] ?? 0, 0.0);
        }
        return 0.0;
    }

    /**
     * A turn snapped to a quarter turn, as the geometry builder (composer_parts-lazy.js yawOf()) does.
     *
     * @param mixed $rot Degrees.
     * @return int 0, 90, 180 or 270
     */
    private static function quarter($rot): int {
        return ((((int) floor(self::num($rot, 0.0) / 90 + 0.5) * 90) % 360) + 360) % 360;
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
        $rot = self::quarter($part['rot'] ?? 0);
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
     * The floors of a composition: one plan rectangle per floor part (whole, before any stairwell is cut out of it).
     *
     * @param array $doc The composition (composer.json, decoded as arrays).
     * @param array|null $catalogue The parts catalogue (for a floor's default size).
     * @return array[] [['y' => float, 'level' => int, 'min' => [x, z], 'max' => [x, z], 'part' => int]]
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
            $out[] = ['y' => self::level_y($doc, $part), 'level' => self::level_index($part),
                'min' => [$x - $w / 2, $z - $d / 2], 'max' => [$x + $w / 2, $z + $d / 2], 'part' => $index];
        }
        return $out;
    }

    /**
     * Every stairs part of a composition in order, with its flight when its levels are right.
     *
     * @param array $doc The composition.
     * @param array $catalogue The parts catalogue (for the default width).
     * @return array[] [['index' => int (among the stairs), 'part' => int, 'name' => 'stairs_<index+1>',
     *     'flight' => array|null (null: 'to' not above 'level', or a level missing)]]
     */
    private static function stairs_entries(array $doc, array $catalogue): array {
        $spec = isset($catalogue['parts']['stairs']) && is_array($catalogue['parts']['stairs'])
            ? $catalogue['parts']['stairs'] : [];
        $size = isset($spec['size']) && is_array($spec['size']) ? array_values($spec['size']) : [1.2, 0, 0];
        $levels = self::levels($doc);
        $out = [];
        $count = 0;
        foreach (self::parts($doc) as $index => $part) {
            if (!is_array($part) || ($part['type'] ?? null) !== 'stairs') {
                continue;
            }
            $entry = ['index' => $count, 'part' => $index, 'name' => 'stairs_' . ($count + 1), 'flight' => null];
            $count++;
            $from = self::whole($part['level'] ?? 0);
            $to = self::whole($part['to'] ?? null);
            if (
                $from === null || $to === null || $from < 0 || $to <= $from
                    || !isset($levels[$from]) || !is_array($levels[$from]) || !isset($levels[$to]) || !is_array($levels[$to])
            ) {
                $out[] = $entry;
                continue;
            }
            $y0 = self::num($levels[$from]['y'] ?? 0, 0.0);
            $y1 = self::num($levels[$to]['y'] ?? 0, 0.0);
            $total = $y1 - $y0;
            if (!($total > self::EPS)) {
                $out[] = $entry;
                continue;
            }
            $n = max(1, (int) ceil($total / self::RISER - self::EPS));
            $len = $n * self::GOING;
            $w = max(0.01, self::num($part['w'] ?? null, self::num($size[0] ?? null, 1.2)));
            $x = self::num($part['x'] ?? 0, 0.0);
            $z = self::num($part['z'] ?? 0, 0.0);
            $rot = self::quarter($part['rot'] ?? 0);
            $axis = [0 => [0.0, 1.0], 90 => [1.0, 0.0], 180 => [0.0, -1.0], 270 => [-1.0, 0.0]][$rot];
            $flight = [
                'index' => $entry['index'],
                'part' => $index,
                'name' => $entry['name'],
                'level' => $from,
                'to' => $to,
                'x' => $x,
                'z' => $z,
                'rot' => $rot,
                'w' => $w,
                'n' => $n,
                'rise' => $total / $n,
                'going' => self::GOING,
                'len' => $len,
                'foot' => [$x - $axis[0] * $len / 2, $z - $axis[1] * $len / 2],
                'head' => [$x + $axis[0] * $len / 2, $z + $axis[1] * $len / 2],
                'axis' => $axis,
                'y0' => $y0,
                'y1' => $y1,
            ];
            $box = self::flight_box($flight, 0.0, $len, -$w / 2, $w / 2, 0.0, 0.0);
            $flight['rect'] = ['min' => [$box['min'][0], $box['min'][2]], 'max' => [$box['max'][0], $box['max'][2]]];
            $entry['flight'] = $flight;
            $out[] = $entry;
        }
        return $out;
    }

    /**
     * The flights of stairs of a composition whose levels are right (stairs_<i+1> is the i-th stairs part, counting
     * every stairs part, so a flight keeps its name when one before it is refused).
     *
     * A flight rises H = levels[to].y - levels[level].y in n = ceil(H / RISER) risers of H / n ('rise'), each going
     * GOING, so it is len = n * GOING long. It rises along forward(rot) = (sin rot, cos rot): its foot edge's centre is
     * (x, z) - forward * len / 2 at the lower level's y, its head edge's centre (x, z) + forward * len / 2 at the upper
     * level's y.
     *
     * @param array $doc The composition (composer.json, decoded as arrays).
     * @param array $catalogue The parts catalogue.
     * @return array[] [['index', 'part', 'name', 'level', 'to', 'x', 'z', 'rot', 'w', 'n', 'rise' (one riser), 'going',
     *     'len', 'foot' => [x, z], 'head' => [x, z], 'axis' => [dx, dz], 'y0', 'y1', 'rect' => ['min' => [x, z],
     *     'max' => [x, z]]]]
     */
    public static function stairs_of(array $doc, array $catalogue): array {
        $out = [];
        foreach (self::stairs_entries($doc, $catalogue) as $entry) {
            if ($entry['flight'] !== null) {
                $out[] = $entry['flight'];
            }
        }
        return $out;
    }

    /**
     * A box in a flight's own terms, as an axis-aligned world box: from a0 to a1 along the flight from its foot, from
     * c0 to c1 across it from its centre line, from ylo to yhi.
     *
     * @param array $flight A flight (stairs_of()).
     * @param float $a0
     * @param float $a1
     * @param float $c0
     * @param float $c1
     * @param float $ylo
     * @param float $yhi
     * @return array ['min' => [x, y, z], 'max' => [x, y, z]]
     */
    private static function flight_box(
        array $flight,
        float $a0,
        float $a1,
        float $c0,
        float $c1,
        float $ylo,
        float $yhi
    ): array {
        [$ax, $az] = $flight['axis'];
        // Across: forward turned a quarter turn clockwise seen from above.
        $sx = $az;
        $sz = -$ax;
        $px = $flight['foot'][0] + $ax * $a0 + $sx * $c0;
        $pz = $flight['foot'][1] + $az * $a0 + $sz * $c0;
        $qx = $flight['foot'][0] + $ax * $a1 + $sx * $c1;
        $qz = $flight['foot'][1] + $az * $a1 + $sz * $c1;
        return ['min' => [min($px, $qx), $ylo, min($pz, $qz)], 'max' => [max($px, $qx), $yhi, max($pz, $qz)]];
    }

    /**
     * A rectangle less another: up to four pieces (the strip before the hole along z, the strip after it, then the
     * pieces either side of it along x).
     *
     * @param array $rect ['min' => [x, z], 'max' => [x, z]]
     * @param array $hole ['min' => [x, z], 'max' => [x, z]]
     * @return array[] The pieces.
     */
    private static function subtract(array $rect, array $hole): array {
        $ix0 = max($rect['min'][0], $hole['min'][0]);
        $ix1 = min($rect['max'][0], $hole['max'][0]);
        $iz0 = max($rect['min'][1], $hole['min'][1]);
        $iz1 = min($rect['max'][1], $hole['max'][1]);
        if ($ix1 - $ix0 <= self::EPS || $iz1 - $iz0 <= self::EPS) {
            return [$rect];
        }
        $out = [];
        if ($iz0 - $rect['min'][1] > self::EPS) {
            $out[] = ['min' => [$rect['min'][0], $rect['min'][1]], 'max' => [$rect['max'][0], $iz0]];
        }
        if ($rect['max'][1] - $iz1 > self::EPS) {
            $out[] = ['min' => [$rect['min'][0], $iz1], 'max' => [$rect['max'][0], $rect['max'][1]]];
        }
        if ($ix0 - $rect['min'][0] > self::EPS) {
            $out[] = ['min' => [$rect['min'][0], $iz0], 'max' => [$ix0, $iz1]];
        }
        if ($rect['max'][0] - $ix1 > self::EPS) {
            $out[] = ['min' => [$ix1, $iz0], 'max' => [$rect['max'][0], $iz1]];
        }
        return $out;
    }

    /**
     * Every floor part as the pieces left when the stairwells of the flights landing on its level are cut out of it.
     *
     * @param array $doc The composition.
     * @param array|null $catalogue The parts catalogue.
     * @param array $flights stairs_of() of the composition.
     * @return array[] [['part' => int, 'level' => int, 'y' => float, 'rects' => [['min' => [x, z], 'max' => [x, z]]]]]
     */
    private static function floor_pieces(array $doc, ?array $catalogue, array $flights): array {
        $spec = $catalogue['parts']['floor'] ?? ['size' => [4, 0.1, 4], 'resizable' => ['w', 'd']];
        $out = [];
        foreach (self::parts($doc) as $index => $part) {
            if (!is_array($part) || ($part['type'] ?? null) !== 'floor') {
                continue;
            }
            [$w, , $d] = self::plan_size($part, $spec);
            $x = self::num($part['x'] ?? 0, 0.0);
            $z = self::num($part['z'] ?? 0, 0.0);
            $level = self::level_index($part);
            $rects = [['min' => [$x - $w / 2, $z - $d / 2], 'max' => [$x + $w / 2, $z + $d / 2]]];
            foreach ($flights as $flight) {
                if ($flight['to'] !== $level) {
                    continue;
                }
                $pieces = [];
                foreach ($rects as $rect) {
                    array_push($pieces, ...self::subtract($rect, $flight['rect']));
                }
                $rects = $pieces;
            }
            $out[] = ['part' => $index, 'level' => $level, 'y' => self::level_y($doc, $part), 'rects' => $rects];
        }
        return $out;
    }

    /**
     * The walkable surfaces of a composition: one per level that has a floor, in level order, then one per flight.
     *
     * @param array $doc The composition (composer.json, decoded as arrays).
     * @param array $catalogue The parts catalogue.
     * @return array[] [['id' => 'level:<L>', 'kind' => 'level', 'level' => L, 'y', 'rects' => [['min' => [x, z],
     *     'max' => [x, z]]]] | ['id' => 'flight:<i>', 'kind' => 'flight', 'index' => i, 'level' => L, 'to' => L2, 'part',
     *     'y0', 'y1', 'foot' => [x, z], 'axis' => [dx, dz], 'len', 'w', 'rect' => ['min' => [x, z], 'max' => [x, z]]]]
     */
    public static function surfaces(array $doc, array $catalogue): array {
        $flights = self::stairs_of($doc, $catalogue);
        $bylevel = [];
        foreach (self::floor_pieces($doc, $catalogue, $flights) as $piece) {
            if (!isset($bylevel[$piece['level']])) {
                $bylevel[$piece['level']] = ['id' => 'level:' . $piece['level'], 'kind' => 'level',
                    'level' => $piece['level'], 'y' => $piece['y'], 'rects' => []];
            }
            array_push($bylevel[$piece['level']]['rects'], ...$piece['rects']);
        }
        ksort($bylevel);
        $out = array_values($bylevel);
        foreach ($flights as $flight) {
            $out[] = ['id' => 'flight:' . $flight['index'], 'kind' => 'flight', 'index' => $flight['index'],
                'level' => $flight['level'], 'to' => $flight['to'], 'part' => $flight['part'], 'y0' => $flight['y0'],
                'y1' => $flight['y1'], 'foot' => $flight['foot'], 'axis' => $flight['axis'], 'len' => $flight['len'],
                'w' => $flight['w'], 'rect' => $flight['rect']];
        }
        return $out;
    }

    /**
     * The plan rectangles of a surface.
     *
     * @param array $surface
     * @return array[]
     */
    private static function rects_of(array $surface): array {
        if (($surface['kind'] ?? null) === 'flight') {
            return [$surface['rect']];
        }
        return $surface['rects'] ?? [];
    }

    /**
     * The y of a surface at a plan point: a level's y, or a flight's ramp, y0 + (y1 - y0) * clamp(((p - foot) · axis)
     * / len, 0, 1).
     *
     * @param array $surface
     * @param float $x
     * @param float $z
     * @return float
     */
    private static function surface_y(array $surface, float $x, float $z): float {
        if (($surface['kind'] ?? null) !== 'flight') {
            return (float) $surface['y'];
        }
        $len = (float) $surface['len'];
        $t = $len > 0 ? (($x - $surface['foot'][0]) * $surface['axis'][0] + ($z - $surface['foot'][1]) * $surface['axis'][1])
            / $len : 1.0;
        $t = max(0.0, min(1.0, $t));
        return $surface['y0'] + ($surface['y1'] - $surface['y0']) * $t;
    }

    /**
     * The grid over the plan extent of every surface.
     *
     * @param array $surfaces
     * @return array|null [x0, z0, cols, rows], or null when there is no surface
     */
    private static function grid(array $surfaces): ?array {
        $x0 = INF;
        $z0 = INF;
        $x1 = -INF;
        $z1 = -INF;
        foreach ($surfaces as $surface) {
            foreach (self::rects_of($surface) as $r) {
                $x0 = min($x0, (float) $r['min'][0]);
                $z0 = min($z0, (float) $r['min'][1]);
                $x1 = max($x1, (float) $r['max'][0]);
                $z1 = max($z1, (float) $r['max'][1]);
            }
        }
        if (!is_finite($x0) || !is_finite($z0)) {
            return null;
        }
        $cols = max(0, (int) ceil(($x1 - $x0) / self::CELL - self::EPS));
        $rows = max(0, (int) ceil(($z1 - $z0) / self::CELL - self::EPS));
        return [$x0, $z0, $cols, $rows];
    }

    /**
     * Set every cell of a mask whose centre is inside a rectangle.
     *
     * @param string $mask One character per cell, row-major; changed.
     * @param array $rect ['min' => [x, z], 'max' => [x, z]]
     * @param float $x0 The grid's origin.
     * @param float $z0
     * @param int $cols
     * @param int $rows
     * @param string $ch What to set.
     */
    private static function paint(string &$mask, array $rect, float $x0, float $z0, int $cols, int $rows, string $ch): void {
        $cell = self::CELL;
        $fminx = (float) $rect['min'][0];
        $fminz = (float) $rect['min'][1];
        $fmaxx = (float) $rect['max'][0];
        $fmaxz = (float) $rect['max'][1];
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
                if ($cx >= $fminx - self::EPS && $cx <= $fmaxx + self::EPS) {
                    $mask[$k * $cols + $i] = $ch;
                }
            }
        }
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
     * The step boxes of a flight: n solid boxes down to the lower level, step i covering [i * going, (i + 1) * going]
     * along and its top at y0 + (i + 1) * rise.
     *
     * @param array $flight A flight (stairs_of()).
     * @return array[] [['min', 'max', 'part', 'owner' => 'flight:<i>']]
     */
    private static function step_boxes(array $flight): array {
        $out = [];
        $n = $flight['n'];
        $half = $flight['w'] / 2;
        for ($s = 0; $s < $n; $s++) {
            $a0 = $s * $flight['going'];
            $a1 = ($s + 1) * $flight['going'];
            $top = $flight['y0'] + ($s + 1) * $flight['rise'];
            $box = self::flight_box($flight, $a0, $a1, -$half, $half, $flight['y0'], $top);
            $box['part'] = $flight['part'];
            $box['owner'] = 'flight:' . $flight['index'];
            $out[] = $box;
        }
        return $out;
    }

    /**
     * The obstacle boxes of a composition: every part whose catalogue entry says obstacle, and every prop whose pack says
     * so (composer_document::part_spec(): its size, base on its level), as axis-aligned world boxes;
     * every floor slab (after the stairwells are cut out of it) and every flight's steps, each with the surface it
     * belongs to as its owner; and the railings. Walls are split around their openings. A part hung at a height (a sign,
     * a screen: 'centre' in the catalogue) is a box centred there, so it blocks only when it hangs in the body band, as
     * in the room kit's safety pass. A box with an owner is no obstacle to that surface itself.
     *
     * @param array $doc The composition (composer.json, decoded as arrays).
     * @param array $catalogue The parts catalogue (environments/composer/catalogue.json, decoded as arrays).
     * @return array[] [['min' => [x, y, z], 'max' => [x, y, z], 'part' => int, 'owner'? => 'level:<L>'|'flight:<i>',
     *     'kind'? => 'rail']]
     */
    public static function obstacles(array $doc, array $catalogue): array {
        $specs = isset($catalogue['parts']) && is_array($catalogue['parts']) ? $catalogue['parts'] : [];
        $wallspec = isset($catalogue['wall']) && is_array($catalogue['wall']) ? $catalogue['wall'] : [];
        $flights = self::stairs_of($doc, $catalogue);
        $flightof = [];
        foreach ($flights as $flight) {
            $flightof[$flight['part']] = $flight;
        }
        $slabs = [];
        foreach (self::floor_pieces($doc, $catalogue, $flights) as $piece) {
            $slabs[$piece['part']] = $piece;
        }
        $out = [];
        foreach (self::parts($doc) as $index => $part) {
            if (!is_array($part)) {
                continue;
            }
            $type = $part['type'] ?? null;
            if ($type === 'floor') {
                $piece = $slabs[$index];
                foreach ($piece['rects'] as $r) {
                    $out[] = ['min' => [$r['min'][0], $piece['y'] - self::SLAB, $r['min'][1]],
                        'max' => [$r['max'][0], $piece['y'], $r['max'][1]], 'part' => $index,
                        'owner' => 'level:' . $piece['level']];
                }
                continue;
            }
            if ($type === 'stairs') {
                if (isset($flightof[$index])) {
                    array_push($out, ...self::step_boxes($flightof[$index]));
                }
                continue;
            }
            if ($type === 'prop') {
                // A prop's box: its size from its pack's props.json (stage 4b), never its model.
                $spec = composer_document::part_spec($part, $catalogue);
            } else if (!is_string($type) || !array_key_exists($type, $specs)) {
                continue;
            } else {
                $spec = $specs[$type];
            }
            if (!is_array($spec) || ($spec['obstacle'] ?? false) !== true) {
                continue;
            }
            $y = self::level_y($doc, $part);
            if ($type === 'wall') {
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
        array_push($out, ...self::railings($doc, $catalogue));
        return $out;
    }

    /**
     * The railings of a composition, all of them obstacles and all drawn: RAIL_T thick, RAIL_H high above the surface
     * they guard. First the open edges of every level above the ground, in level order (edge_rails()), then each
     * flight's sides: both long sides, one box per step over the step's length along, RAIL_T inside the side, from that
     * step's top to RAIL_H above it (per step, the side at the flight's local -x first, then +x).
     *
     * @param array $doc The composition (composer.json, decoded as arrays).
     * @param array $catalogue The parts catalogue.
     * @return array[] [['min' => [x, y, z], 'max' => [x, y, z], 'part' => -1 (an edge) or the stairs part's index,
     *     'kind' => 'rail']]
     */
    public static function railings(array $doc, array $catalogue): array {
        $flights = self::stairs_of($doc, $catalogue);
        $out = [];
        foreach (self::surfaces($doc, $catalogue) as $surface) {
            if ($surface['kind'] === 'level' && $surface['level'] >= 1) {
                $landing = array_values(array_filter($flights, fn($f) => $f['to'] === $surface['level']));
                array_push($out, ...self::edge_rails($surface, $landing));
            }
        }
        foreach ($flights as $flight) {
            $half = $flight['w'] / 2;
            for ($s = 0; $s < $flight['n']; $s++) {
                $top = $flight['y0'] + ($s + 1) * $flight['rise'];
                $a0 = $s * $flight['going'];
                $a1 = ($s + 1) * $flight['going'];
                foreach ([[-$half, -$half + self::RAIL_T], [$half - self::RAIL_T, $half]] as [$c0, $c1]) {
                    $box = self::flight_box($flight, $a0, $a1, $c0, $c1, $top, $top + self::RAIL_H);
                    $box['part'] = $flight['part'];
                    $box['kind'] = 'rail';
                    $out[] = $box;
                }
            }
        }
        return $out;
    }

    /**
     * The railings along the open edges of one upper level: its rects on a CELL grid over their own extent; every run
     * of cell edges between a floor cell and a cell that is not floor (or the grid's edge) gets a box RAIL_T deep just
     * inside the edge, from the level's y to y + RAIL_H, merged along the run. The edges along x come first (line by
     * line, z = z0 + k * CELL), then those along z. An edge whose midpoint is on the head edge of a flight landing on
     * this level (within its width) is left open.
     *
     * @param array $surface The level's surface (surfaces()).
     * @param array $landing The flights whose 'to' is this level.
     * @return array[]
     */
    private static function edge_rails(array $surface, array $landing): array {
        $out = [];
        if (!$surface['rects']) {
            return $out;
        }
        $grid = self::grid([$surface]);
        [$x0, $z0, $cols, $rows] = $grid;
        $cell = self::CELL;
        $t = self::RAIL_T;
        $y = (float) $surface['y'];
        $mask = str_repeat('0', $cols * $rows);
        foreach ($surface['rects'] as $r) {
            self::paint($mask, $r, $x0, $z0, $cols, $rows, '1');
        }
        $at = fn(int $i, int $k): bool => $i >= 0 && $i < $cols && $k >= 0 && $k < $rows && $mask[$k * $cols + $i] === '1';
        $side = function (bool $near, bool $far): int {
            if ($far && !$near) {
                return 1;
            }
            if ($near && !$far) {
                return -1;
            }
            return 0;
        };
        $head = function (float $mx, float $mz, bool $alongx) use ($landing): bool {
            foreach ($landing as $f) {
                if ($alongx) {
                    if (
                        $f['axis'][0] === 0.0 && abs($mz - $f['head'][1]) < self::NEAR
                            && abs($mx - $f['head'][0]) <= $f['w'] / 2 + self::EPS
                    ) {
                        return true;
                    }
                } else if (
                    $f['axis'][1] === 0.0 && abs($mx - $f['head'][0]) < self::NEAR
                        && abs($mz - $f['head'][1]) <= $f['w'] / 2 + self::EPS
                ) {
                    return true;
                }
            }
            return false;
        };
        // Edges along x: the lines z = z0 + k * CELL, runs along i.
        for ($k = 0; $k <= $rows; $k++) {
            $line = $z0 + $k * $cell;
            $run = null;
            for ($i = 0; $i <= $cols; $i++) {
                $s = $i < $cols ? $side($at($i, $k - 1), $at($i, $k)) : 0;
                if ($s !== 0 && $head($x0 + ($i + 0.5) * $cell, $line, true)) {
                    $s = 0;
                }
                if ($run !== null && $run['side'] !== $s) {
                    $lo = $run['side'] === 1 ? $line : $line - $t;
                    $out[] = ['min' => [$x0 + $run['a'] * $cell, $y, $lo], 'max' => [$x0 + $i * $cell, $y + self::RAIL_H, $lo + $t],
                        'part' => -1, 'kind' => 'rail'];
                    $run = null;
                }
                if ($s !== 0 && $run === null) {
                    $run = ['side' => $s, 'a' => $i];
                }
            }
        }
        // Edges along z: the lines x = x0 + i * CELL, runs along k.
        for ($i = 0; $i <= $cols; $i++) {
            $line = $x0 + $i * $cell;
            $run = null;
            for ($k = 0; $k <= $rows; $k++) {
                $s = $k < $rows ? $side($at($i - 1, $k), $at($i, $k)) : 0;
                if ($s !== 0 && $head($line, $z0 + ($k + 0.5) * $cell, false)) {
                    $s = 0;
                }
                if ($run !== null && $run['side'] !== $s) {
                    $lo = $run['side'] === 1 ? $line : $line - $t;
                    $out[] = ['min' => [$lo, $y, $z0 + $run['a'] * $cell], 'max' => [$lo + $t, $y + self::RAIL_H, $z0 + $k * $cell],
                        'part' => -1, 'kind' => 'rail'];
                    $run = null;
                }
                if ($s !== 0 && $run === null) {
                    $run = ['side' => $s, 'a' => $k];
                }
            }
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
     * Surfaces as compute() takes them: surfaces() as they are, and stage 1's floors() (plain rectangles, with no kind)
     * grouped into one level surface per level, in the order the levels first appear.
     *
     * @param array $list surfaces(), or stage 1's floors().
     * @return array[]
     */
    private static function as_surfaces(array $list): array {
        $out = [];
        $bylevel = [];
        foreach ($list as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $kind = $entry['kind'] ?? null;
            if ($kind === 'level' || $kind === 'flight') {
                $out[] = $entry;
                continue;
            }
            if (is_array($entry['min'] ?? null) && is_array($entry['max'] ?? null)) {
                $level = is_int($entry['level'] ?? null) ? $entry['level'] : 0;
                if (!isset($bylevel[$level])) {
                    $bylevel[$level] = count($out);
                    $out[] = ['id' => 'level:' . $level, 'kind' => 'level', 'level' => $level,
                        'y' => self::num($entry['y'] ?? 0, 0.0), 'rects' => []];
                }
                $out[$bylevel[$level]]['rects'][] = ['min' => $entry['min'], 'max' => $entry['max']];
            }
        }
        return $out;
    }

    /**
     * Flood-fill from one cell of one layer: to the 4-neighbours in the same layer, and to the 4-neighbour position in
     * another layer when that cell is free, the other layer is no surface at the first cell nor this layer at the other,
     * and their heights (at the cells' centres) differ by STEPUP or less.
     *
     * @param string[] $seen Per layer, per cell: '0' not visited, else the mark it was reached with; changed.
     * @param string[] $states Per layer, per cell: '0' no surface, '1' free, '2' blocked.
     * @param array[] $surfaces The surfaces, one per layer.
     * @param array $grid ['x0', 'z0', 'cols', 'rows']
     * @param int $l0 The first cell's layer.
     * @param int $c0 The first cell.
     * @param string $mark What to mark the cells reached with.
     * @return array ['count' => cells reached, 'sx' => sum of their centres' x, 'sz' => sum of their centres' z]
     */
    private static function fill(
        array &$seen,
        array $states,
        array $surfaces,
        array $grid,
        int $l0,
        int $c0,
        string $mark
    ): array {
        $cell = self::CELL;
        $x0 = $grid['x0'];
        $z0 = $grid['z0'];
        $cols = $grid['cols'];
        $rows = $grid['rows'];
        $n = $cols * $rows;
        $nl = count($surfaces);
        $stack = [$l0 * $n + $c0];
        $seen[$l0][$c0] = $mark;
        $count = 0;
        $sx = 0.0;
        $sz = 0.0;
        while ($stack) {
            $g = array_pop($stack);
            $l = intdiv($g, $n);
            $c = $g - $l * $n;
            $i = $c % $cols;
            $k = intdiv($c - $i, $cols);
            $count++;
            $cx = $x0 + ($i + 0.5) * $cell;
            $cz = $z0 + ($k + 0.5) * $cell;
            $sx += $cx;
            $sz += $cz;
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
            $y = $nl > 1 ? self::surface_y($surfaces[$l], $cx, $cz) : 0.0;
            foreach ($next as $m) {
                if ($states[$l][$m] === '1' && $seen[$l][$m] === '0') {
                    $seen[$l][$m] = $mark;
                    $stack[] = $l * $n + $m;
                }
                for ($l2 = 0; $l2 < $nl; $l2++) {
                    if ($l2 === $l || $states[$l2][$m] !== '1' || $seen[$l2][$m] !== '0') {
                        continue;
                    }
                    // The other layer is no surface where this cell is (nor this layer where that one is).
                    if ($states[$l2][$c] !== '0' || $states[$l][$m] !== '0') {
                        continue;
                    }
                    $mi = $m % $cols;
                    $mk = intdiv($m - $mi, $cols);
                    $y2 = self::surface_y($surfaces[$l2], $x0 + ($mi + 0.5) * $cell, $z0 + ($mk + 0.5) * $cell);
                    if (abs($y - $y2) <= self::STEPUP + self::EPS) {
                        $seen[$l2][$m] = $mark;
                        $stack[] = $l2 * $n + $m;
                    }
                }
            }
        }
        return ['count' => $count, 'sx' => $sx, 'sz' => $sz];
    }

    /**
     * Work out the walk floor: on one grid over every surface, a layer per surface; the cells of each layer clear of
     * every obstacle in the body band above that layer's surface there, flood-filled from the start, stepping from one
     * layer to another where both are free, the other is no surface at the first cell, and their heights differ by
     * STEPUP or less.
     *
     * @param array $surfaces surfaces() of the composition (stage 1's floors() is read as one level per height).
     * @param array $obstacles obstacles() of the composition.
     * @param array|null $start The start's position [x, y, z] (or [x, z], at y 0).
     * @return array ['cell', 'origin' => [x0, z0], 'cols', 'rows', 'layers' => [['id', 'kind', 'level', 'free', 'reached'
     *     (strings of 0/1, row-major, k * cols + i), and the surface's y data: 'y' | 'index', 'to', 'y0', 'y1', 'foot',
     *     'axis', 'len', 'rect']], 'reached' => string of 0/1 (a cell reached on any layer), 'reachedCount', 'freeCount'
     *     (both summed over the layers), 'problems' => [['code' => 'startblocked'] | ['code' => 'unreached', 'cells',
     *     'centre' => [x, z], 'level' (the level's index, or a flight's 'to')]]]
     */
    public static function compute(array $surfaces, array $obstacles, ?array $start): array {
        $result = ['cell' => self::CELL, 'origin' => [0.0, 0.0], 'cols' => 0, 'rows' => 0, 'layers' => [], 'reached' => '',
            'reachedCount' => 0, 'freeCount' => 0, 'problems' => []];
        $surfaces = self::as_surfaces($surfaces);
        $grid = self::grid($surfaces);
        if ($grid === null) {
            $result['problems'][] = ['code' => 'startblocked'];
            return $result;
        }
        [$x0, $z0, $cols, $rows] = $grid;
        $cell = self::CELL;
        $n = $cols * $rows;
        $result['origin'] = [$x0, $z0];
        $result['cols'] = $cols;
        $result['rows'] = $rows;
        if ($n === 0) {
            $result['problems'][] = ['code' => 'startblocked'];
            return $result;
        }
        $nl = count($surfaces);
        // Per layer, per cell: '0' = no surface, '1' = free, '2' = blocked.
        $states = [];
        foreach ($surfaces as $l => $surface) {
            $mask = str_repeat('0', $n);
            foreach (self::rects_of($surface) as $r) {
                self::paint($mask, $r, $x0, $z0, $cols, $rows, '1');
            }
            if ($surface['kind'] !== 'flight') {
                // A level's floor where a flight stands on it is not walkable.
                foreach ($surfaces as $other) {
                    if ($other['kind'] === 'flight' && abs((float) $other['y0'] - (float) $surface['y']) < 1e-6) {
                        self::paint($mask, $other['rect'], $x0, $z0, $cols, $rows, '0');
                    }
                }
            }
            $states[$l] = $mask;
        }

        $limit2 = (self::CLEAR + self::EPS) * (self::CLEAR + self::EPS);
        foreach ($obstacles as $b) {
            $owner = $b['owner'] ?? null;
            $bmin = array_map('floatval', array_values($b['min']));
            $bmax = array_map('floatval', array_values($b['max']));
            $ia = max(0, (int) floor(($bmin[0] - self::CLEAR - $x0) / $cell) - 1);
            $ib = min($cols - 1, (int) ceil(($bmax[0] + self::CLEAR - $x0) / $cell) + 1);
            $ka = max(0, (int) floor(($bmin[2] - self::CLEAR - $z0) / $cell) - 1);
            $kb = min($rows - 1, (int) ceil(($bmax[2] + self::CLEAR - $z0) / $cell) + 1);
            foreach ($surfaces as $l => $surface) {
                if ($owner !== null && $owner === ($surface['id'] ?? null)) {
                    continue;
                }
                $flat = $surface['kind'] !== 'flight';
                if ($flat) {
                    $y = (float) $surface['y'];
                    if (!($bmax[1] > $y + self::BAND[0] + self::EPS && $bmin[1] < $y + self::BAND[1] - self::EPS)) {
                        continue;
                    }
                }
                $state = &$states[$l];
                for ($k = $ka; $k <= $kb; $k++) {
                    $cz = $z0 + ($k + 0.5) * $cell;
                    $dz = max($bmin[2] - $cz, 0.0, $cz - $bmax[2]);
                    for ($i = $ia; $i <= $ib; $i++) {
                        $c = $k * $cols + $i;
                        if ($state[$c] !== '1') {
                            continue;
                        }
                        $cx = $x0 + ($i + 0.5) * $cell;
                        if (!$flat) {
                            $y = self::surface_y($surface, $cx, $cz);
                            if (!($bmax[1] > $y + self::BAND[0] + self::EPS && $bmin[1] < $y + self::BAND[1] - self::EPS)) {
                                continue;
                            }
                        }
                        $dx = max($bmin[0] - $cx, 0.0, $cx - $bmax[0]);
                        if ($dx * $dx + $dz * $dz <= $limit2) {
                            $state[$c] = '2';
                        }
                    }
                }
                unset($state);
            }
        }
        $free = 0;
        foreach ($states as $state) {
            $free += substr_count($state, '1');
        }
        $result['freeCount'] = $free;

        // Per layer, per cell: '0' = not visited; '1' = reached; '2' = in an unreached part already reported.
        $seen = array_fill(0, $nl, str_repeat('0', $n));
        $grid = ['x0' => $x0, 'z0' => $z0, 'cols' => $cols, 'rows' => $rows];

        // The start's level: the layer whose y at the start is nearest the start's y (the first on a tie); the start's
        // cell must be free on it.
        $startlayer = -1;
        $startcell = -1;
        if (is_array($start) && count($start) >= 2) {
            $start = array_values($start);
            $sx = self::num($start[0], NAN);
            $sz = self::num(count($start) >= 3 ? $start[2] : $start[1], NAN);
            $sy = count($start) >= 3 ? self::num($start[1], NAN) : 0.0;
            if (is_finite($sx) && is_finite($sz) && is_finite($sy)) {
                $i = self::cell_of($sx, $x0);
                $k = self::cell_of($sz, $z0);
                $best = INF;
                foreach ($surfaces as $l => $surface) {
                    $gap = abs(self::surface_y($surface, $sx, $sz) - $sy);
                    if ($gap < $best - self::EPS) {
                        $best = $gap;
                        $startlayer = $l;
                    }
                }
                $ingrid = $i >= 0 && $i < $cols && $k >= 0 && $k < $rows;
                if ($startlayer >= 0 && $ingrid && $states[$startlayer][$k * $cols + $i] === '1') {
                    $startcell = $k * $cols + $i;
                }
            }
        }
        $layers = [];
        foreach ($surfaces as $l => $surface) {
            $layer = ['id' => $surface['id'] ?? ('level:' . $l), 'kind' => $surface['kind'], 'level' => $surface['level'] ?? 0,
                'free' => strtr($states[$l], '2', '0')];
            foreach (['y', 'index', 'to', 'y0', 'y1', 'foot', 'axis', 'len', 'rect'] as $key) {
                if (array_key_exists($key, $surface)) {
                    $layer[$key] = $surface[$key];
                }
            }
            $layers[] = $layer;
        }
        if ($startcell < 0) {
            // Nothing can be reached: the whole floor is unreached, and only the blocked start is reported.
            foreach ($layers as $l => $layer) {
                $layers[$l]['reached'] = str_repeat('0', $n);
            }
            $result['layers'] = $layers;
            $result['reached'] = str_repeat('0', $n);
            $result['problems'][] = ['code' => 'startblocked'];
            return $result;
        }
        $result['reachedCount'] = self::fill($seen, $states, $surfaces, $grid, $startlayer, $startcell, '1')['count'];
        $reached = str_repeat('0', $n);
        foreach ($layers as $l => $layer) {
            $mine = strtr($seen[$l], '2', '0');
            $layers[$l]['reached'] = $mine;
            $reached = $reached | $mine;
        }
        foreach ($surfaces as $l => $surface) {
            for ($c = 0; $c < $n; $c++) {
                if ($states[$l][$c] === '1' && $seen[$l][$c] === '0') {
                    $part = self::fill($seen, $states, $surfaces, $grid, $l, $c, '2');
                    $result['problems'][] = ['code' => 'unreached', 'cells' => $part['count'],
                        'centre' => [self::round2($part['sx'] / $part['count']), self::round2($part['sz'] / $part['count'])],
                        'level' => $surface['kind'] === 'flight' ? $surface['to'] : $layers[$l]['level']];
                }
            }
        }
        $result['layers'] = $layers;
        $result['reached'] = $reached;
        return $result;
    }

    /**
     * Whether a cell of a result is reached (on any layer).
     *
     * @param array $result compute()'s result.
     * @param int $c The cell's index.
     * @return bool
     */
    private static function is_reached(array $result, int $c): bool {
        return ($result['reached'][$c] ?? '0') === '1';
    }

    /**
     * The walk floor as a mesh: on every layer, each row's runs of reached cells as one quad (two triangles,
     * counter-clockwise seen from above, so their normals point up), each corner at the layer's height there, so a
     * flight's quads slope with its ramp. The normals are all straight up, as the browser's (walk.glb does not carry
     * them).
     *
     * @param array $result compute()'s result.
     * @param float|null $y Only for a result with no layers (stage 1): the level's y.
     * @return array ['positions' => float[] (x, y, z per vertex), 'normals' => float[], 'indices' => int[]]
     */
    public static function walk_mesh(array $result, ?float $y = null): array {
        $positions = [];
        $normals = [];
        $indices = [];
        $cols = (int) $result['cols'];
        $rows = (int) $result['rows'];
        $x0 = (float) $result['origin'][0];
        $z0 = (float) $result['origin'][1];
        $cell = (float) ($result['cell'] ?: self::CELL);
        $layers = $result['layers'] ?? null;
        if (!is_array($layers) || !$layers) {
            $layers = [['kind' => 'level', 'y' => (float) ($y ?? 0.0), 'reached' => (string) ($result['reached'] ?? '')]];
        }
        foreach ($layers as $layer) {
            $reached = (string) ($layer['reached'] ?? '');
            for ($k = 0; $k < $rows; $k++) {
                $i = 0;
                while ($i < $cols) {
                    if (($reached[$k * $cols + $i] ?? '0') !== '1') {
                        $i++;
                        continue;
                    }
                    $a = $i;
                    while ($i < $cols && ($reached[$k * $cols + $i] ?? '0') === '1') {
                        $i++;
                    }
                    $xa = $x0 + $a * $cell;
                    $xb = $x0 + $i * $cell;
                    $za = $z0 + $k * $cell;
                    $zb = $z0 + ($k + 1) * $cell;
                    $base = intdiv(count($positions), 3);
                    $corners = [[$xa, $za], [$xb, $za], [$xb, $zb], [$xa, $zb]];
                    foreach ($corners as [$px, $pz]) {
                        array_push($positions, $px, self::surface_y($layer, $px, $pz), $pz);
                    }
                    array_push($indices, $base, $base + 3, $base + 2, $base, $base + 2, $base + 1);
                    for ($v = 0; $v < 4; $v++) {
                        array_push($normals, 0.0, 1.0, 0.0);
                    }
                }
            }
        }
        return ['positions' => $positions, 'normals' => $normals, 'indices' => $indices];
    }

    /**
     * The JS name of walk_mesh(), for the contract's walkMesh(result).
     *
     * @param array $result compute()'s result.
     * @param float|null $y Only for a result with no layers (stage 1): the level's y.
     * @return array
     */
    public static function walkmesh(array $result, ?float $y = null): array {
        return self::walk_mesh($result, $y);
    }

    /**
     * Whether a point is on reached floor: a reached cell of a layer whose height at the point is within STEPUP of the
     * point's (for a result with no layers, any reached cell).
     *
     * @param array $result compute()'s result.
     * @param float $x
     * @param float $y
     * @param float $z
     * @return bool
     */
    private static function on_reached(array $result, float $x, float $y, float $z): bool {
        if (!is_finite($x) || !is_finite($z) || empty($result['cols'])) {
            return false;
        }
        $i = self::cell_of($x, (float) $result['origin'][0]);
        $k = self::cell_of($z, (float) $result['origin'][1]);
        if ($i < 0 || $i >= $result['cols'] || $k < 0 || $k >= $result['rows']) {
            return false;
        }
        $c = $k * $result['cols'] + $i;
        if (empty($result['layers'])) {
            return self::is_reached($result, $c);
        }
        if (!is_finite($y)) {
            return false;
        }
        foreach ($result['layers'] as $layer) {
            if (($layer['reached'][$c] ?? '0') === '1' && abs(self::surface_y($layer, $x, $z) - $y) <= self::STEPUP + self::EPS) {
                return true;
            }
        }
        return false;
    }

    /**
     * The named places that are not on reached floor: the start, spots, the PA, each seat's approach point and each
     * zone's centre at its floor (its min y). A point is on reached floor when it is on a reached cell of a layer whose
     * height at the point is within STEPUP of the point's. Screens hang on walls and are not checked.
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
                    $point = [(self::num($min[0], NAN) + self::num($max[0], NAN)) / 2, self::num($min[1], NAN),
                        (self::num($min[2], NAN) + self::num($max[2], NAN)) / 2];
                }
            } else {
                continue;
            }
            $ok = false;
            if (is_array($point) && count($point) >= 3) {
                $point = array_values($point);
                [$px, $py, $pz] = [self::num($point[0], NAN), self::num($point[1], NAN), self::num($point[2], NAN)];
                $ok = self::on_reached($result, $px, $py, $pz);
            }
            if (!$ok) {
                $name = $place['name'] ?? '';
                $out[] = ['code' => 'placeunreached', 'name' => is_scalar($name) ? (string) $name : ''];
            }
        }
        return $out;
    }

    /** @var int[] Turns from a seat's facing (degrees) where one may stand to sit; never behind (composer_document::BEHIND). */
    public const SEAT_TURNS = [0, 45, -45, 90, -90];

    /** @var float The nearest an approach point may be from its seat (m). */
    public const SEAT_NEAR = 0.3;

    /** @var float The farthest (m): the registry's SEAT_REACH. */
    public const SEAT_FAR = 0.8;

    /** @var float The step along each turn (m). */
    public const SEAT_STEP = 0.05;

    /** @var float What a side costs against the front (m). */
    public const SEAT_SIDE = 0.15;

    /**
     * Where one stands to sit on a seat (the owner's seat rule, 2026-12-15): along each of SEAT_TURNS from the seat's
     * facing, the nearest point from SEAT_NEAR to SEAT_FAR that is on reached floor; of those, the one whose distance,
     * plus SEAT_SIDE for a side, is least (the first turn on a tie). The browser's copy is composer_walk.seatApproach(),
     * and both round as it does (half up, to the millimetre).
     *
     * @param array $result compute()'s result.
     * @param array $position The seat's position [x, y, z].
     * @param float $yaw The way the seated person faces, in degrees.
     * @param float $floory The floor's height under the seat.
     * @return float[]|null [x, y, z], or null when no such point is reached.
     */
    public static function seat_approach(array $result, array $position, float $yaw, float $floory): ?array {
        $position = array_values($position);
        $best = null;
        $steps = (int)round((self::SEAT_FAR - self::SEAT_NEAR) / self::SEAT_STEP);
        foreach (self::SEAT_TURNS as $turn) {
            $a = ($yaw + $turn) * M_PI / 180;
            [$dx, $dz] = [sin($a), cos($a)];
            for ($i = 0; $i <= $steps; $i++) {
                $d = self::SEAT_NEAR + $i * self::SEAT_STEP;
                $x = floor((self::num($position[0] ?? null, NAN) + $d * $dx) * 1000 + 0.5) / 1000;
                $z = floor((self::num($position[2] ?? null, NAN) + $d * $dz) * 1000 + 0.5) / 1000;
                if (self::on_reached($result, $x, $floory, $z)) {
                    $score = $d + (abs($turn) > 45 ? self::SEAT_SIDE : 0);
                    if ($best === null || $score < $best['score'] - self::EPS) {
                        $best = ['score' => $score, 'point' => [$x, $floory, $z]];
                    }
                    break;
                }
            }
        }
        return $best === null ? null : $best['point'];
    }

    /**
     * The places with each seat whose approach point is not on reached floor given the best one there is
     * (seat_approach(), at the approach's own height), when there is one. Other places, and seats with nowhere better,
     * are returned as they are. The browser's copy is composer_walk.settleSeats().
     *
     * @param array $result compute()'s result.
     * @param array $places The composition's places.
     * @return array The places.
     */
    public static function settle_seats(array $result, array $places): array {
        foreach ($places as $i => $place) {
            if (
                !is_array($place) || ($place['kind'] ?? null) !== 'seat' || !is_array($place['approach'] ?? null)
                || count($place['approach']) < 3 || !is_array($place['position'] ?? null) || count($place['position']) < 3
            ) {
                continue;
            }
            $approach = array_values($place['approach']);
            $floory = self::num($approach[1], NAN);
            if (self::on_reached($result, self::num($approach[0], NAN), $floory, self::num($approach[2], NAN))) {
                continue;
            }
            $better = self::seat_approach($result, $place['position'], self::num($place['yaw'] ?? 0, 0.0), $floory);
            if ($better !== null) {
                $places[$i]['approach'] = $better;
            }
        }
        return $places;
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
     * Whether a landing is clear: every cell whose centre is in the rectangle (edges included, within EPS) is a free cell
     * of the layer; false when there is no such cell, when one is outside the grid, or when there is no such layer.
     *
     * @param array $result compute()'s result.
     * @param string $id The layer's id ('level:<L>').
     * @param array $box The landing, ['min' => [x, y, z], 'max' => [x, y, z]] (y is not read).
     * @return bool
     */
    private static function landing_clear(array $result, string $id, array $box): bool {
        $free = null;
        foreach ($result['layers'] ?? [] as $layer) {
            if ($free === null && ($layer['id'] ?? null) === $id) {
                $free = (string) $layer['free'];
            }
        }
        if ($free === null) {
            return false;
        }
        $cols = (int) $result['cols'];
        $rows = (int) $result['rows'];
        $x0 = (float) $result['origin'][0];
        $z0 = (float) $result['origin'][1];
        $ia = (int) ceil(($box['min'][0] - self::EPS - $x0) / self::CELL - 0.5);
        $ib = (int) floor(($box['max'][0] + self::EPS - $x0) / self::CELL - 0.5);
        $ka = (int) ceil(($box['min'][2] - self::EPS - $z0) / self::CELL - 0.5);
        $kb = (int) floor(($box['max'][2] + self::EPS - $z0) / self::CELL - 0.5);
        if ($ia > $ib || $ka > $kb) {
            return false;
        }
        for ($k = $ka; $k <= $kb; $k++) {
            for ($i = $ia; $i <= $ib; $i++) {
                if ($i < 0 || $i >= $cols || $k < 0 || $k >= $rows || $free[$k * $cols + $i] !== '1') {
                    return false;
                }
            }
        }
        return true;
    }

    /**
     * The problems of the flights of stairs, in parts order, each named by the stairs' label (stairs_<i+1>):
     * 'stairbadlevels' ('to' not above 'level', or a level missing; nothing else is checked then), 'stairexact' (a total
     * rise of exactly EXACT_RISE: PLAYBOOK §5), and 'stairlanding' with 'end' 'foot' or 'head' (the rectangle LANDING
     * deep beyond that end, as wide as the walk strip w - 2 * (CLEAR + RAIL_T), is not all free cells of the level
     * there: no floor, or something in the way). The server refuses a room with any of them.
     *
     * @param array $doc The composition (composer.json, decoded as arrays).
     * @param array $catalogue The parts catalogue.
     * @param array $result compute()'s result for the composition.
     * @return array[] [['code' => 'stairbadlevels'|'stairexact'|'stairlanding', 'name' => 'stairs_<i+1>',
     *     'end'? => 'foot'|'head']]
     */
    public static function stair_problems(array $doc, array $catalogue, array $result): array {
        $out = [];
        foreach (self::stairs_entries($doc, $catalogue) as $entry) {
            $f = $entry['flight'];
            $name = $entry['name'];
            if ($f === null) {
                $out[] = ['code' => 'stairbadlevels', 'name' => $name];
                continue;
            }
            if (abs(($f['y1'] - $f['y0']) - self::EXACT_RISE) < self::EPS) {
                $out[] = ['code' => 'stairexact', 'name' => $name];
            }
            $strip = $f['w'] - 2 * (self::CLEAR + self::RAIL_T);
            $ends = [['foot', $f['level'], -self::LANDING, 0.0], ['head', $f['to'], $f['len'], $f['len'] + self::LANDING]];
            foreach ($ends as [$end, $level, $a, $b]) {
                $box = self::flight_box($f, $a, $b, -$strip / 2, $strip / 2, 0.0, 0.0);
                if (!($strip > self::EPS && self::landing_clear($result, 'level:' . $level, $box))) {
                    $out[] = ['code' => 'stairlanding', 'name' => $name, 'end' => $end];
                }
            }
        }
        return $out;
    }

    /**
     * The JS name of stair_problems().
     *
     * @param array $doc The composition.
     * @param array $catalogue The parts catalogue.
     * @param array $result compute()'s result.
     * @return array[]
     */
    public static function stairproblems(array $doc, array $catalogue, array $result): array {
        return self::stair_problems($doc, $catalogue, $result);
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
     * The whole pass for the server: the walk floor of a composition over every level and flight, its walk.glb, and
     * every problem: the walk's own, then the stairs', then the places not on reached floor.
     *
     * @param array $doc The composition (composer.json, decoded as arrays).
     * @param array $catalogue The parts catalogue (decoded as arrays).
     * @return array ['result' => compute()'s result, 'glb' => string, 'problems' => array[], 'doc' => the composition
     *     with its seats settled (settle_seats())]
     */
    public static function walk(array $doc, array $catalogue): array {
        $result = self::compute(self::surfaces($doc, $catalogue), self::obstacles($doc, $catalogue), self::start_of($doc));
        $places = isset($doc['places']) && is_array($doc['places']) ? array_values($doc['places']) : [];
        // A seat whose approach point is not reached takes the best one there is (as the page does before it saves).
        $places = self::settle_seats($result, $places);
        $doc['places'] = $places;
        $stairs = self::stair_problems($doc, $catalogue, $result);
        $problems = array_merge($result['problems'], $stairs, self::place_problems($result, $places));
        return ['result' => $result, 'glb' => self::glb(self::walk_mesh($result)), 'problems' => $problems, 'doc' => $doc];
    }
}
