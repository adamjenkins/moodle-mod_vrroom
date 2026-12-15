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
 * The room composer's uploaded model, the server's authoritative copy (DESIGN-room-composer.md, "Module contracts,
 * stage 3: an uploaded model"): a .glb read into world-space triangles, its walk floor found from the triangles
 * themselves, the walk floor as a mesh for walk.glb, and the named places checked against it. The browser's preview
 * works out the same result in mod_vrroom/composer_model (amd/src/composer_model-lazy.js); the two must agree exactly on
 * the shared fixtures in tests/fixtures/composer/model-*.json. Change one, change both.
 *
 * Every grid cell is addressed by integer indices (i along x, k along z), c = k * cols + i, and its centre is
 * origin + (index + 0.5) * cell. A cell holds up to LAYERS surfaces, highest first; surface l of cell c is entry
 * c * LAYERS + l of the result's heights, free and reached. The cell size is grid_for()'s choice, never CELL.
 *
 * Comparisons follow composer_walk: an interval "meets" another only when they overlap by more than EPS (the headroom
 * and the body band are both open at their ends).
 *
 * Memory (models up to 1.5 million triangles, grids up to MAX_CELLS cells): nothing here is a PHP array of
 * cols * rows * LAYERS elements. While the triangles are walked, the candidates and the spans go into append-only
 * binary strings as linked lists per cell (one int head per cell); each cell's lists are then read once, in cell order,
 * into compact arrays of its surfaces and of its spans merged where they overlap (merging overlapping spans gives the
 * same answer to "does any span meet this open interval", exactly). The result's heights are a string of float32
 * (pack 'g', NaN for none), free and reached strings of 0 and 1.
 *
 * Cost: the triangle pass is linear in the cells the triangles' plan bounds touch; the dominant cost is the body-band
 * test, which for each surface looks at the spans of every cell within CLEAR (113 cells at 0.05 m). Tiles of TILE x TILE
 * cells carry the highest top and the lowest bottom of their spans, so a surface whose band no span in the nearby tiles
 * can meet (open floor, away from walls and furniture) is passed without the per-cell loop; the loop runs only near
 * obstacles, and its answer is the same either way.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class composer_model {
    /** @var float The kit rooms' cell size (m), and a model's when it fits (composer_walk::CELL). */
    public const CELL = composer_walk::CELL;

    /** @var float The walker's body radius (m), whatever the cell size. */
    public const CLEAR = composer_walk::CLEAR;

    /** @var float Headroom (m). */
    public const HEAD = composer_walk::HEAD;

    /** @var float[] The body band above the floor (m). */
    public const BAND = composer_walk::BAND;

    /** @var int The steepest walkable face (degrees from +y). */
    public const SLOPE = 35;

    /** @var float cos(SLOPE), as the contract gives it, so the browser compares with the same number. */
    public const MIN_NY = 0.8191520442889918;

    /** @var float The most two neighbouring surfaces may differ in height and still join (m). */
    public const STEP = 0.35;

    /** @var float Candidate heights in one cell closer than this are one surface (m). */
    public const SAME = 0.05;

    /** @var int The most surfaces kept per cell (the lowest are dropped first). */
    public const LAYERS = 4;

    /** @var int The most cells (cols x rows) a grid may have. */
    public const MAX_CELLS = 2000000;

    /** @var float[] The cell sizes tried in order (m): the first at which the model's plan bounds fit MAX_CELLS. */
    public const CELLS = [0.05, 0.1, 0.2];

    /** @var float Tolerance for comparisons (m), and for barycentric coordinates. */
    private const EPS = 1e-9;

    /** @var float How far past a triangle's plan projection a cell centre still takes its span, in cells. */
    private const GROW = 0.71;

    /** @var float A face whose unit normal has |ny| above this spans its plane at the cell's corners. */
    private const FLAT = 0.1;

    /** @var float Two neighbours' heights within this are one run of the walk mesh (m). */
    private const RUN = 1e-6;

    /** @var int The fewest surfaces of a group of unreached floor that is reported. */
    private const MIN_GROUP = 20;

    /** @var int The most unreached groups reported. */
    private const MAX_GROUPS = 5;

    /** @var int The side of a tile of the band test's quick pass, in cells. */
    private const TILE = 16;

    /** @var int glTF component type BYTE. */
    private const BYTE = 5120;

    /** @var int glTF component type UNSIGNED_BYTE. */
    private const UNSIGNED_BYTE = 5121;

    /** @var int glTF component type SHORT. */
    private const SHORT = 5122;

    /** @var int glTF component type UNSIGNED_SHORT. */
    private const UNSIGNED_SHORT = 5123;

    /** @var int glTF component type UNSIGNED_INT. */
    private const UNSIGNED_INT = 5125;

    /** @var int glTF component type FLOAT. */
    private const FLOAT = 5126;

    /** @var int[] Bytes per component, by component type. */
    private const COMPONENT_SIZE = [5120 => 1, 5121 => 1, 5122 => 2, 5123 => 2, 5125 => 4, 5126 => 4];

    /** @var int[] Components per element, by accessor type. */
    private const TYPE_SIZE = ['SCALAR' => 1, 'VEC2' => 2, 'VEC3' => 3, 'VEC4' => 4, 'MAT2' => 4, 'MAT3' => 9, 'MAT4' => 16];

    /**
     * A finite number, or a fallback (as the browser's num()).
     *
     * @param mixed $value
     * @param float $fallback
     * @return float
     */
    private static function num($value, float $fallback): float {
        if (is_int($value) || is_float($value)) {
            return is_finite((float) $value) ? (float) $value : $fallback;
        }
        if (is_string($value) && trim($value) !== '' && is_numeric(trim($value))) {
            $n = (float) trim($value);
            return is_finite($n) ? $n : $fallback;
        }
        return $fallback;
    }

    /**
     * A JSON number that is a whole number (the browser's Number.isInteger()), as an int, or null.
     *
     * @param mixed $value
     * @return int|null
     */
    private static function integer($value): ?int {
        if (is_int($value)) {
            return $value;
        }
        if (is_float($value) && is_finite($value) && floor($value) === $value && abs($value) < 9.0e15) {
            return (int) $value;
        }
        return null;
    }

    /**
     * Whether a decoded JSON value was a JSON array (the browser's Array.isArray()).
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_list($value): bool {
        return is_array($value) && array_is_list($value);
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
     * @param float $cell The cell size.
     * @return int
     */
    private static function cell_of(float $v, float $origin, float $cell): int {
        return (int) floor(($v - $origin) / $cell + self::EPS);
    }

    /**
     * The product of two column-major 4 x 4 matrices, a * b, each entry summed in the order k = 0..3.
     *
     * @param float[] $a
     * @param float[] $b
     * @return float[]
     */
    private static function multiply(array $a, array $b): array {
        $out = [];
        for ($col = 0; $col < 4; $col++) {
            for ($row = 0; $row < 4; $row++) {
                $sum = 0.0;
                for ($k = 0; $k < 4; $k++) {
                    $sum += $a[$k * 4 + $row] * $b[$col * 4 + $k];
                }
                $out[$col * 4 + $row] = $sum;
            }
        }
        return $out;
    }

    /**
     * A node's local transform as a column-major matrix: its 'matrix', or its translation, rotation (a quaternion
     * [x, y, z, w]) and scale composed T * R * S.
     *
     * @param array $node A glTF node.
     * @return float[]
     */
    private static function local_matrix(array $node): array {
        if (self::is_list($node['matrix'] ?? null) && count($node['matrix']) === 16) {
            return array_map(fn($v) => self::num($v, 0.0), $node['matrix']);
        }
        $t = self::is_list($node['translation'] ?? null) ? $node['translation'] : [];
        $r = self::is_list($node['rotation'] ?? null) ? $node['rotation'] : [];
        $s = self::is_list($node['scale'] ?? null) ? $node['scale'] : [];
        [$tx, $ty, $tz] = [self::num($t[0] ?? null, 0.0), self::num($t[1] ?? null, 0.0), self::num($t[2] ?? null, 0.0)];
        [$x, $y, $z, $w] = [self::num($r[0] ?? null, 0.0), self::num($r[1] ?? null, 0.0), self::num($r[2] ?? null, 0.0),
            self::num($r[3] ?? null, 1.0)];
        [$sx, $sy, $sz] = [self::num($s[0] ?? null, 1.0), self::num($s[1] ?? null, 1.0), self::num($s[2] ?? null, 1.0)];
        $x2 = $x + $x;
        $y2 = $y + $y;
        $z2 = $z + $z;
        $xx = $x * $x2;
        $xy = $x * $y2;
        $xz = $x * $z2;
        $yy = $y * $y2;
        $yz = $y * $z2;
        $zz = $z * $z2;
        $wx = $w * $x2;
        $wy = $w * $y2;
        $wz = $w * $z2;
        return [
            (1 - ($yy + $zz)) * $sx, ($xy + $wz) * $sx, ($xz - $wy) * $sx, 0.0,
            ($xy - $wz) * $sy, (1 - ($xx + $zz)) * $sy, ($yz + $wx) * $sy, 0.0,
            ($xz + $wy) * $sz, ($yz - $wx) * $sz, (1 - ($xx + $yy)) * $sz, 0.0,
            $tx, $ty, $tz, 1.0,
        ];
    }

    /**
     * The JSON and the binary chunk of a GLB, or null when it is not one.
     *
     * @param string $bytes
     * @return array|null [json array, binary chunk string or null]
     */
    private static function parse_glb(string $bytes): ?array {
        $length = strlen($bytes);
        if ($length < 20 || substr($bytes, 0, 4) !== 'glTF' || unpack('V', $bytes, 4)[1] !== 2) {
            return null;
        }
        $total = min(unpack('V', $bytes, 8)[1], $length);
        $jsonlength = unpack('V', $bytes, 12)[1];
        if (substr($bytes, 16, 4) !== 'JSON' || 20 + $jsonlength > $total) {
            return null;
        }
        $text = substr($bytes, 20, $jsonlength);
        // The browser's TextDecoder drops a byte order mark and replaces bytes that are not UTF-8.
        if (str_starts_with($text, "\xEF\xBB\xBF")) {
            $text = substr($text, 3);
        }
        if (substr(ltrim($text), 0, 1) !== '{') {
            return null;
        }
        $json = json_decode($text, true, 512, JSON_INVALID_UTF8_SUBSTITUTE);
        if (!is_array($json)) {
            return null;
        }
        $bin = null;
        $at = 20 + $jsonlength;
        if ($at + 8 <= $total && substr($bytes, $at + 4, 4) === "BIN\0") {
            $binlength = unpack('V', $bytes, $at)[1];
            if ($at + 8 + $binlength <= $total) {
                $bin = substr($bytes, $at + 8, $binlength);
            }
        }
        return [$json, $bin];
    }

    /**
     * An accessor's values as numbers (count * components), normalized values mapped as glTF says, or null when it cannot
     * be read (sparse, no bufferView, an external buffer, out of range, or a component type not in the allowed list).
     * Negative or fractional offsets and strides, which the browser's DataView would throw on, are refused too.
     *
     * @param array $json The glTF JSON.
     * @param string|null $bin The binary chunk.
     * @param int $index The accessor's index.
     * @param string $type The accessor type wanted ('VEC3', 'SCALAR').
     * @param int[] $allowed The component types allowed.
     * @return float[]|null
     */
    private static function read_accessor(array $json, ?string $bin, int $index, string $type, array $allowed): ?array {
        $accessors = self::is_list($json['accessors'] ?? null) ? $json['accessors'] : [];
        $acc = $accessors[$index] ?? null;
        if (!is_array($acc) || array_key_exists('sparse', $acc) || ($acc['type'] ?? null) !== $type) {
            return null;
        }
        $ctype = self::integer($acc['componentType'] ?? null);
        $viewindex = self::integer($acc['bufferView'] ?? null);
        if ($ctype === null || !in_array($ctype, $allowed, true) || $viewindex === null) {
            return null;
        }
        $views = self::is_list($json['bufferViews'] ?? null) ? $json['bufferViews'] : [];
        $bv = $views[$viewindex] ?? null;
        $buffers = self::is_list($json['buffers'] ?? null) ? $json['buffers'] : [];
        $buffer0 = $buffers[0] ?? null;
        if (
            !is_array($bv) || $bin === null || self::num($bv['buffer'] ?? null, 0.0) !== 0.0
                || (!is_array($buffer0) && !$buffer0) || (is_array($buffer0) && array_key_exists('uri', $buffer0))
        ) {
            return null;
        }
        $count = self::integer($acc['count'] ?? null);
        if ($count === null || $count < 0) {
            return null;
        }
        $ncomp = self::TYPE_SIZE[$type];
        $size = self::COMPONENT_SIZE[$ctype];
        $viewstart = self::integer($bv['byteOffset'] ?? 0);
        $viewlength = self::integer($bv['byteLength'] ?? -1);
        $stride = self::integer($bv['byteStride'] ?? 0);
        $accoffset = self::integer($acc['byteOffset'] ?? 0);
        if ($viewstart === null || $viewlength === null || $stride === null || $accoffset === null) {
            return null;
        }
        if ($viewstart < 0 || $stride < 0 || $accoffset < 0) {
            return null;
        }
        $stride = $stride ?: $ncomp * $size;
        $start = $viewstart + $accoffset;
        if (
            $viewlength < 0 || $viewstart + $viewlength > strlen($bin)
                || ($count > 0 && $start + $stride * ($count - 1) + $ncomp * $size > $viewstart + $viewlength)
        ) {
            return null;
        }
        $format = [
            self::FLOAT => 'g', self::BYTE => 'c', self::UNSIGNED_BYTE => 'C', self::SHORT => 'v',
            self::UNSIGNED_SHORT => 'v', self::UNSIGNED_INT => 'V',
        ][$ctype];
        if ($count === 0) {
            return [];
        }
        if ($stride === $ncomp * $size) {
            $raw = array_values(unpack($format . '*', substr($bin, $start, $count * $ncomp * $size)));
        } else {
            $raw = [];
            for ($e = 0; $e < $count; $e++) {
                foreach (unpack($format . $ncomp, $bin, $start + $e * $stride) as $v) {
                    $raw[] = $v;
                }
            }
        }
        $norm = ($acc['normalized'] ?? null) === true;
        switch ($ctype) {
            case self::FLOAT:
                return $raw;
            case self::BYTE:
                return array_map(fn($v) => $norm ? (float) max($v / 127, -1) : (float) $v, $raw);
            case self::UNSIGNED_BYTE:
                return array_map(fn($v) => $norm ? (float) ($v / 255) : (float) $v, $raw);
            case self::SHORT:
                return array_map(function ($v) use ($norm): float {
                    $v = $v >= 32768 ? $v - 65536 : $v;
                    return $norm ? (float) max($v / 32767, -1) : (float) $v;
                }, $raw);
            case self::UNSIGNED_SHORT:
                return array_map(fn($v) => $norm ? (float) ($v / 65535) : (float) $v, $raw);
            default:
                return array_map(fn($v) => (float) $v, $raw);
        }
    }

    /**
     * The root nodes of a glTF's default scene ('scene', else 0). A file with no scenes at all walks the nodes that are no
     * node's child.
     *
     * @param array $json The glTF JSON.
     * @return int[]
     */
    private static function root_nodes(array $json): array {
        $nodes = self::is_list($json['nodes'] ?? null) ? $json['nodes'] : [];
        if (self::is_list($json['scenes'] ?? null)) {
            $index = self::integer($json['scene'] ?? null) ?? 0;
            $scene = $json['scenes'][$index] ?? null;
            if (!is_array($scene) || !self::is_list($scene['nodes'] ?? null)) {
                return [];
            }
            $out = [];
            foreach ($scene['nodes'] as $n) {
                $n = self::integer($n);
                if ($n !== null) {
                    $out[] = $n;
                }
            }
            return $out;
        }
        $children = [];
        foreach ($nodes as $node) {
            if (is_array($node) && self::is_list($node['children'] ?? null)) {
                foreach ($node['children'] as $child) {
                    $child = self::integer($child);
                    if ($child !== null) {
                        $children[$child] = true;
                    }
                }
            }
        }
        $out = [];
        foreach (array_keys($nodes) as $index) {
            if (!isset($children[$index])) {
                $out[] = $index;
            }
        }
        return $out;
    }

    /**
     * Read a .glb into world-space triangles: the default scene walked from its root nodes (world = parent * local), every
     * primitive of mode 4 (triangles) with its POSITION (FLOAT, or a BYTE/UNSIGNED_BYTE/SHORT/UNSIGNED_SHORT accessor,
     * normalized or not) and its indices (UNSIGNED_BYTE/SHORT/INT, or none). Other modes are skipped; a primitive that
     * cannot be read (a sparse accessor, a missing bufferView) is skipped with the problem 'unreadable', reported once. A
     * file that is not a GLB at all is 'unreadable' too. The server trusts a file only after editor_manager::is_glb().
     *
     * @param string $bytes The file.
     * @return array ['triangles' => ['positions' => float[] (x, y, z per vertex, 3 vertices per triangle), 'decal' =>
     *     int[] (1 per triangle whose material's name starts "decal-")], 'bounds' => ['min' => float[3], 'max' =>
     *     float[3]] ([0, 0, 0] both when there is no triangle), 'problems' => [['code' => 'unreadable']] or []]
     */
    public static function read_glb(string $bytes): array {
        $positions = [];
        $decal = [];
        $problems = [];
        $unreadable = function () use (&$problems): void {
            if (!$problems) {
                $problems[] = ['code' => 'unreadable'];
            }
        };
        $glb = self::parse_glb($bytes);
        if ($glb === null) {
            $unreadable();
        } else {
            [$json, $bin] = $glb;
            $nodes = self::is_list($json['nodes'] ?? null) ? $json['nodes'] : [];
            $meshes = self::is_list($json['meshes'] ?? null) ? $json['meshes'] : [];
            $materials = self::is_list($json['materials'] ?? null) ? $json['materials'] : [];
            $visited = [];
            $identity = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0];
            $stack = [];
            foreach (array_reverse(self::root_nodes($json)) as $index) {
                $stack[] = [$index, $identity];
            }
            $allowedpos = [self::FLOAT, self::BYTE, self::UNSIGNED_BYTE, self::SHORT, self::UNSIGNED_SHORT];
            $allowedidx = [self::UNSIGNED_BYTE, self::UNSIGNED_SHORT, self::UNSIGNED_INT];
            while ($stack) {
                [$index, $parent] = array_pop($stack);
                $node = $nodes[$index] ?? null;
                if (!is_array($node) || isset($visited[$index])) {
                    continue;
                }
                $visited[$index] = true;
                $m = self::multiply($parent, self::local_matrix($node));
                $meshindex = self::integer($node['mesh'] ?? null);
                $mesh = $meshindex !== null ? ($meshes[$meshindex] ?? null) : null;
                $primitives = is_array($mesh) && self::is_list($mesh['primitives'] ?? null) ? $mesh['primitives'] : [];
                foreach ($primitives as $prim) {
                    if (!is_array($prim) || self::num($prim['mode'] ?? null, 4.0) !== 4.0) {
                        continue;
                    }
                    $attributes = is_array($prim['attributes'] ?? null) ? $prim['attributes'] : [];
                    $posindex = self::integer($attributes['POSITION'] ?? null);
                    if ($posindex === null) {
                        $unreadable();
                        continue;
                    }
                    $pos = self::read_accessor($json, $bin, $posindex, 'VEC3', $allowedpos);
                    if ($pos === null) {
                        $unreadable();
                        continue;
                    }
                    $vertices = intdiv(count($pos), 3);
                    $indices = null;
                    if (array_key_exists('indices', $prim)) {
                        $idxindex = self::integer($prim['indices']);
                        $indices = $idxindex !== null
                            ? self::read_accessor($json, $bin, $idxindex, 'SCALAR', $allowedidx)
                            : null;
                        if ($indices === null || ($indices && max($indices) >= $vertices)) {
                            $unreadable();
                            continue;
                        }
                    }
                    $matindex = self::integer($prim['material'] ?? null);
                    $material = $matindex !== null ? ($materials[$matindex] ?? null) : null;
                    $isdecal = is_array($material) && is_string($material['name'] ?? null)
                        && str_starts_with($material['name'], 'decal-') ? 1 : 0;
                    $n = $indices !== null ? count($indices) : $vertices;
                    $triangles = intdiv($n, 3);
                    for ($t = 0; $t < $triangles; $t++) {
                        for ($v = 0; $v < 3; $v++) {
                            $at = ($indices !== null ? (int) $indices[$t * 3 + $v] : $t * 3 + $v) * 3;
                            $x = $pos[$at];
                            $y = $pos[$at + 1];
                            $z = $pos[$at + 2];
                            $positions[] = $m[0] * $x + $m[4] * $y + $m[8] * $z + $m[12];
                            $positions[] = $m[1] * $x + $m[5] * $y + $m[9] * $z + $m[13];
                            $positions[] = $m[2] * $x + $m[6] * $y + $m[10] * $z + $m[14];
                        }
                        $decal[] = $isdecal;
                    }
                    unset($pos, $indices);
                }
                $children = self::is_list($node['children'] ?? null) ? $node['children'] : [];
                for ($c = count($children) - 1; $c >= 0; $c--) {
                    $child = self::integer($children[$c]);
                    if ($child !== null) {
                        $stack[] = [$child, $m];
                    }
                }
            }
        }
        $min = [0.0, 0.0, 0.0];
        $max = [0.0, 0.0, 0.0];
        $total = count($positions);
        if ($total) {
            $min = [INF, INF, INF];
            $max = [-INF, -INF, -INF];
            for ($p = 0; $p < $total; $p += 3) {
                for ($a = 0; $a < 3; $a++) {
                    $v = $positions[$p + $a];
                    // As the browser's Math.min and Math.max: NaN stays NaN.
                    $min[$a] = is_nan($min[$a]) || is_nan($v) ? NAN : min($min[$a], $v);
                    $max[$a] = is_nan($max[$a]) || is_nan($v) ? NAN : max($max[$a], $v);
                }
            }
        }
        return ['triangles' => ['positions' => $positions, 'decal' => $decal], 'bounds' => ['min' => $min, 'max' => $max],
            'problems' => $problems];
    }

    /**
     * The plan bounds [x0, z0, x1, z1] of a bounds array: {min: [x, y, z], max: [x, y, z]} (read_glb()'s), or plan
     * vectors {min: [x, z], max: [x, z]}.
     *
     * @param array $bounds
     * @return float[]|null null when they are not finite numbers
     */
    private static function plan_of(array $bounds): ?array {
        $min = is_array($bounds['min'] ?? null) ? array_values($bounds['min']) : [];
        $max = is_array($bounds['max'] ?? null) ? array_values($bounds['max']) : [];
        $zi = count($min) >= 3 && count($max) >= 3 ? 2 : 1;
        $out = [self::num($min[0] ?? null, NAN), self::num($min[$zi] ?? null, NAN), self::num($max[0] ?? null, NAN),
            self::num($max[$zi] ?? null, NAN)];
        foreach ($out as $v) {
            if (!is_finite($v)) {
                return null;
            }
        }
        return $out;
    }

    /**
     * The grid of a model's walk floor (the contract's gridFor): the first cell size of CELLS at which the model's plan
     * bounds fit in MAX_CELLS, origin floor(min / cell) * cell, cols x rows. A model larger still gets a window of at most
     * MAX_CELLS at the last cell size, centred on the start (on the bounds' middle when there is none) and shifted to
     * stay within the bounds: an axis that fits whole is kept whole and the other gets MAX_CELLS / that many cells;
     * when neither fits, both get floor(sqrt(MAX_CELLS)) cells. The window's origin is the full grid's origin plus a whole
     * number of cells, so its cells are the full grid's.
     *
     * @param array $bounds The model's bounds {min: [x, y, z], max: [x, y, z]} (or plan vectors [x, z]).
     * @param array|null $start The start [x, y, z], or null.
     * @return array ['cell' => float, 'origin' => [x0, z0], 'cols' => int, 'rows' => int, 'cut' => bool]
     */
    public static function grid_for(array $bounds, ?array $start): array {
        $plan = self::plan_of($bounds);
        if ($plan === null) {
            return ['cell' => self::CELLS[0], 'origin' => [0.0, 0.0], 'cols' => 0, 'rows' => 0, 'cut' => false];
        }
        [$lox, $loz, $hix, $hiz] = $plan;
        $cell = self::CELLS[0];
        $x0 = $z0 = 0.0;
        $cols = $rows = 0;
        foreach (self::CELLS as $cell) {
            $x0 = floor($lox / $cell) * $cell;
            $z0 = floor($loz / $cell) * $cell;
            $cols = (int) max(0, ceil(($hix - $x0) / $cell - self::EPS));
            $rows = (int) max(0, ceil(($hiz - $z0) / $cell - self::EPS));
            if ($cols * $rows <= self::MAX_CELLS) {
                return ['cell' => $cell, 'origin' => [$x0, $z0], 'cols' => $cols, 'rows' => $rows, 'cut' => false];
            }
        }
        $side = (int) floor(sqrt(self::MAX_CELLS));
        if ($cols <= $side) {
            $wc = $cols;
            $wr = min($rows, intdiv(self::MAX_CELLS, $cols));
        } else if ($rows <= $side) {
            $wr = $rows;
            $wc = min($cols, intdiv(self::MAX_CELLS, $rows));
        } else {
            $wc = $side;
            $wr = $side;
        }
        $cx = ($lox + $hix) / 2;
        $cz = ($loz + $hiz) / 2;
        if (is_array($start) && count($start) >= 3) {
            $s = array_values($start);
            $sx = self::num($s[0], NAN);
            $sz = self::num($s[2], NAN);
            if (is_finite($sx) && is_finite($sz)) {
                $cx = $sx;
                $cz = $sz;
            }
        }
        $a = max(0, min($cols - $wc, self::cell_of($cx, $x0, $cell) - intdiv($wc, 2)));
        $b = max(0, min($rows - $wr, self::cell_of($cz, $z0, $cell) - intdiv($wr, 2)));
        return ['cell' => $cell, 'origin' => [$x0 + $a * $cell, $z0 + $b * $cell], 'cols' => $wc, 'rows' => $wr,
            'cut' => true];
    }

    /**
     * The squared plan distance from a point to a segment.
     *
     * @param float $px
     * @param float $pz
     * @param float $ax
     * @param float $az
     * @param float $bx
     * @param float $bz
     * @return float
     */
    private static function segment2(float $px, float $pz, float $ax, float $az, float $bx, float $bz): float {
        $dx = $bx - $ax;
        $dz = $bz - $az;
        $len2 = $dx * $dx + $dz * $dz;
        $t = 0.0;
        if ($len2 > 0) {
            $t = max(0.0, min(1.0, (($px - $ax) * $dx + ($pz - $az) * $dz) / $len2));
        }
        $ex = $ax + $dx * $t - $px;
        $ez = $az + $dz * $t - $pz;
        return $ex * $ex + $ez * $ez;
    }

    /**
     * Work out a model's walk floor from its triangles (DESIGN-room-composer.md, "The walk floor"):
     * - candidates: every cell centre inside the plan projection of a non-decal face within SLOPE of +y gives the face's
     *   height there;
     * - spans: every non-decal face adds [ylo, yhi] to each cell it touches (grown by half a cell): its plane at the
     *   cell's corners clamped to its own y range, or its whole y range when it is nearly vertical;
     * - surfaces: per cell, the candidates high to low, merged within SAME, at most LAYERS;
     * - free: no span of the cell meets (h + SAME, h + HEAD), and no span of a cell within CLEAR meets
     *   (h + BAND[0], h + BAND[1]);
     * - reach: a flood fill from the start's surface over free 4-neighbours within STEP.
     * A triangle with a coordinate that is not finite is skipped (the browser skips one with NaN, whose normal is NaN);
     * a plan coordinate that is not finite anywhere leaves no grid (startblocked), as in the browser.
     *
     * @param array $triangles read_glb()'s 'triangles' ['positions' => float[], 'decal' => int[]] (read_glb()'s whole
     *     result is taken too, and its 'unreadable' problem is carried over).
     * @param array|null $start The start's position [x, y, z].
     * @return array ['cell' => float, 'origin' => [x0, z0], 'cols' => int, 'rows' => int, 'layers' => LAYERS,
     *     'heights' => string (float32 per surface, pack 'g', NaN for none), 'free' => string of 0/1, 'reached' =>
     *     string of 0/1 (each cols * rows * LAYERS entries, entry c * LAYERS + l), 'freeCount' => int, 'reachedCount' =>
     *     int, 'problems' => [['code' => 'startblocked'] | ['code' => 'unreached', 'cells' => int, 'centre' => [x, z]] |
     *     ['code' => 'outsidewindow'] | ['code' => 'unreadable']]]
     */
    public static function walk(array $triangles, ?array $start): array {
        $carried = [];
        if (isset($triangles['triangles']) && is_array($triangles['triangles'])) {
            foreach (is_array($triangles['problems'] ?? null) ? $triangles['problems'] : [] as $p) {
                if (is_array($p) && ($p['code'] ?? null) === 'unreadable' && !$carried) {
                    $carried[] = ['code' => 'unreadable'];
                }
            }
            $triangles = $triangles['triangles'];
        }
        $pos = is_array($triangles['positions'] ?? null) ? $triangles['positions'] : [];
        if (!array_is_list($pos)) {
            $pos = array_values($pos);
        }
        $decal = is_array($triangles['decal'] ?? null) ? array_values($triangles['decal']) : [];
        $count = intdiv(count($pos), 9);
        $result = ['cell' => self::CELLS[0], 'origin' => [0.0, 0.0], 'cols' => 0, 'rows' => 0, 'layers' => self::LAYERS,
            'heights' => '', 'free' => '', 'reached' => '', 'freeCount' => 0, 'reachedCount' => 0, 'problems' => []];
        $begin = null;
        if (is_array($start) && count($start) >= 3) {
            $s = array_values($start);
            $b = [self::num($s[0], NAN), self::num($s[1], NAN), self::num($s[2], NAN)];
            if (is_finite($b[0]) && is_finite($b[1]) && is_finite($b[2])) {
                $begin = $b;
            }
        }
        // The plan bounds of the whole model, decals included.
        $lox = $loz = INF;
        $hix = $hiz = -INF;
        $finite = true;
        for ($p = 0; $p < $count * 9; $p += 3) {
            $x = (float) $pos[$p];
            $z = (float) $pos[$p + 2];
            if (!is_finite($x) || !is_finite($z)) {
                $finite = false;
                break;
            }
            $lox = min($lox, $x);
            $hix = max($hix, $x);
            $loz = min($loz, $z);
            $hiz = max($hiz, $z);
        }
        if (!$count || !$finite) {
            $result['problems'] = array_merge([['code' => 'startblocked']], $carried);
            return $result;
        }
        $grid = self::grid_for(['min' => [$lox, 0.0, $loz], 'max' => [$hix, 0.0, $hiz]], $begin);
        $cell = (float) $grid['cell'];
        [$x0, $z0] = $grid['origin'];
        $cols = (int) $grid['cols'];
        $rows = (int) $grid['rows'];
        $n = $cols * $rows;
        $result['cell'] = $cell;
        $result['origin'] = [$x0, $z0];
        $result['cols'] = $cols;
        $result['rows'] = $rows;
        $wx1 = $x0 + $cols * $cell;
        $wz1 = $z0 + $rows * $cell;
        $grow2 = ($cell * self::GROW) * ($cell * self::GROW);

        // Candidates and spans as linked lists per cell in append-only strings: head = 1-based entry, 0 = none.
        $candhead = $n ? array_fill(0, $n, 0) : [];
        $candbuf = '';
        $candn = 0;
        $spanhead = $n ? array_fill(0, $n, 0) : [];
        $spanbuf = '';
        $spann = 0;
        $outside = false;
        for ($t = 0; $t < $count; $t++) {
            $d = $decal[$t] ?? 0;
            if ($d === true || (is_numeric($d) && (float) $d === 1.0)) {
                continue;
            }
            $b = $t * 9;
            $ax = (float) $pos[$b];
            $ay = (float) $pos[$b + 1];
            $az = (float) $pos[$b + 2];
            $bx = (float) $pos[$b + 3];
            $by = (float) $pos[$b + 4];
            $bz = (float) $pos[$b + 5];
            $cx = (float) $pos[$b + 6];
            $cy = (float) $pos[$b + 7];
            $cz = (float) $pos[$b + 8];
            if (!is_finite($ay) || !is_finite($by) || !is_finite($cy)) {
                continue;
            }
            $ux = $bx - $ax;
            $uy = $by - $ay;
            $uz = $bz - $az;
            $vx = $cx - $ax;
            $vy = $cy - $ay;
            $vz = $cz - $az;
            $nx = $uy * $vz - $uz * $vy;
            $ny = $uz * $vx - $ux * $vz;
            $nz = $ux * $vy - $uy * $vx;
            $len = sqrt($nx * $nx + $ny * $ny + $nz * $nz);
            if (!($len > 0)) {
                continue;
            }
            $unity = $ny / $len;
            $tminx = min($ax, $bx, $cx);
            $tmaxx = max($ax, $bx, $cx);
            $tminz = min($az, $bz, $cz);
            $tmaxz = max($az, $bz, $cz);
            $ymin = min($ay, $by, $cy);
            $ymax = max($ay, $by, $cy);
            $walkable = $unity >= self::MIN_NY;
            if (
                $walkable && $grid['cut'] && ($tminx < $x0 - self::EPS || $tmaxx > $wx1 + self::EPS
                    || $tminz < $z0 - self::EPS || $tmaxz > $wz1 + self::EPS)
            ) {
                $outside = true;
            }
            $ia = max(0, (int) floor(($tminx - $x0) / $cell) - 1);
            $ib = min($cols - 1, (int) ceil(($tmaxx - $x0) / $cell) + 1);
            $ka = max(0, (int) floor(($tminz - $z0) / $cell) - 1);
            $kb = min($rows - 1, (int) ceil(($tmaxz - $z0) / $cell) + 1);
            if ($ia > $ib || $ka > $kb) {
                // The triangle's plan bounds miss the grid.
                continue;
            }
            // The plan barycentric denominator, the same number the browser computes per cell.
            $den = ($bz - $cz) * ($ax - $cx) + ($cx - $bx) * ($az - $cz);
            $flat = abs($den) < 1e-12;
            $corners = abs($unity) > self::FLAT;
            for ($k = $ka; $k <= $kb; $k++) {
                $sz0 = $z0 + $k * $cell;
                $sz1 = $z0 + ($k + 1) * $cell;
                if ($sz1 < $tminz - self::EPS || $sz0 > $tmaxz + self::EPS) {
                    continue;
                }
                $pz = $z0 + ($k + 0.5) * $cell;
                for ($i = $ia; $i <= $ib; $i++) {
                    $sx0 = $x0 + $i * $cell;
                    $sx1 = $x0 + ($i + 1) * $cell;
                    if ($sx1 < $tminx - self::EPS || $sx0 > $tmaxx + self::EPS) {
                        continue;
                    }
                    $px = $x0 + ($i + 0.5) * $cell;
                    $isin = false;
                    $l1 = $l2 = $l3 = 0.0;
                    if (!$flat) {
                        $l1 = (($bz - $cz) * ($px - $cx) + ($cx - $bx) * ($pz - $cz)) / $den;
                        $l2 = (($cz - $az) * ($px - $cx) + ($ax - $cx) * ($pz - $cz)) / $den;
                        $l3 = 1 - $l1 - $l2;
                        $isin = $l1 >= -self::EPS && $l2 >= -self::EPS && $l3 >= -self::EPS;
                    }
                    $c = $k * $cols + $i;
                    if ($walkable && $isin) {
                        $candbuf .= pack('eV', $l1 * $ay + $l2 * $by + $l3 * $cy, $candhead[$c]);
                        $candhead[$c] = ++$candn;
                    }
                    if (!$isin) {
                        $d2 = min(
                            self::segment2($px, $pz, $ax, $az, $bx, $bz),
                            self::segment2($px, $pz, $bx, $bz, $cx, $cz),
                            self::segment2($px, $pz, $cx, $cz, $ax, $az)
                        );
                        if ($d2 > $grow2) {
                            continue;
                        }
                    }
                    $slo = $ymin;
                    $shi = $ymax;
                    if ($corners) {
                        $y1 = $ay - ($nx * ($sx0 - $ax) + $nz * ($sz0 - $az)) / $ny;
                        $y2 = $ay - ($nx * ($sx1 - $ax) + $nz * ($sz0 - $az)) / $ny;
                        $y3 = $ay - ($nx * ($sx1 - $ax) + $nz * ($sz1 - $az)) / $ny;
                        $y4 = $ay - ($nx * ($sx0 - $ax) + $nz * ($sz1 - $az)) / $ny;
                        $slo = min($ymax, max($ymin, min($y1, $y2, $y3, $y4)));
                        $shi = min($ymax, max($ymin, max($y1, $y2, $y3, $y4)));
                    }
                    $spanbuf .= pack('eeV', $slo, $shi, $spanhead[$c]);
                    $spanhead[$c] = ++$spann;
                }
            }
        }
        unset($pos, $decal, $triangles);

        // Per cell, in cell order: the surfaces (candidates high to low, merged within SAME, at most LAYERS) into $sh with
        // offsets $soff (reusing $candhead), and the spans merged where they overlap into $mlo/$mhi with offsets $moff
        // (reusing $spanhead). Tiles keep their spans' highest top and lowest bottom.
        $soff = $candhead;
        unset($candhead);
        $moff = $spanhead;
        unset($spanhead);
        $sh = [];
        $mlo = [];
        $mhi = [];
        $tilecols = intdiv($cols + self::TILE - 1, self::TILE);
        $tilerows = intdiv($rows + self::TILE - 1, self::TILE);
        $tilehi = $tilecols * $tilerows ? array_fill(0, $tilecols * $tilerows, -INF) : [];
        $tilelo = $tilecols * $tilerows ? array_fill(0, $tilecols * $tilerows, INF) : [];
        for ($c = 0; $c < $n; $c++) {
            $e = $soff[$c];
            $soff[$c] = count($sh);
            if ($e) {
                $list = [];
                while ($e) {
                    $entry = unpack('eh/Vn', $candbuf, ($e - 1) * 12);
                    $list[] = $entry['h'];
                    $e = $entry['n'];
                }
                rsort($list, SORT_NUMERIC);
                $l = 0;
                $top = NAN;
                foreach ($list as $h) {
                    if ($l >= self::LAYERS) {
                        break;
                    }
                    if ($l === 0 || $top - $h >= self::SAME) {
                        $sh[] = $h;
                        $top = $h;
                        $l++;
                    }
                }
            }
            $e = $moff[$c];
            $moff[$c] = count($mlo);
            if ($e) {
                $los = [];
                $his = [];
                while ($e) {
                    $entry = unpack('elo/ehi/Vn', $spanbuf, ($e - 1) * 20);
                    $los[] = $entry['lo'];
                    $his[] = $entry['hi'];
                    $e = $entry['n'];
                }
                if (count($los) > 1) {
                    array_multisort($los, SORT_NUMERIC, $his, SORT_NUMERIC);
                }
                $curlo = $los[0];
                $curhi = $his[0];
                $cellhi = -INF;
                $celllo = $curlo;
                $last = count($los);
                for ($j = 1; $j <= $last; $j++) {
                    if ($j < $last && $los[$j] <= $curhi) {
                        $curhi = max($curhi, $his[$j]);
                        continue;
                    }
                    $mlo[] = $curlo;
                    $mhi[] = $curhi;
                    $cellhi = max($cellhi, $curhi);
                    if ($j < $last) {
                        $curlo = $los[$j];
                        $curhi = $his[$j];
                    }
                }
                $tile = intdiv(intdiv($c, $cols), self::TILE) * $tilecols + intdiv($c % $cols, self::TILE);
                $tilehi[$tile] = max($tilehi[$tile], $cellhi);
                $tilelo[$tile] = min($tilelo[$tile], $celllo);
            }
        }
        $soff[$n] = count($sh);
        $moff[$n] = count($mlo);
        unset($candbuf, $spanbuf);

        // The cells within CLEAR of a cell (centre to centre), in cells.
        $ratio = self::CLEAR / $cell;
        $reach = (int) floor($ratio + self::EPS);
        $around = [];
        for ($dk = -$reach; $dk <= $reach; $dk++) {
            for ($di = -$reach; $di <= $reach; $di++) {
                if ($di * $di + $dk * $dk <= $ratio * $ratio + 1e-6) {
                    $around[] = [$di, $dk];
                }
            }
        }

        // Free surfaces, as a string over the compact surfaces (index u, in cell order then layer order).
        $freeu = '';
        $freecount = 0;
        for ($k = 0; $k < $rows; $k++) {
            $tk0 = intdiv(max(0, $k - $reach), self::TILE);
            $tk1 = intdiv(min($rows - 1, $k + $reach), self::TILE);
            for ($i = 0; $i < $cols; $i++) {
                $c = $k * $cols + $i;
                $u1 = $soff[$c + 1];
                if ($soff[$c] === $u1) {
                    continue;
                }
                $ti0 = intdiv(max(0, $i - $reach), self::TILE);
                $ti1 = intdiv(min($cols - 1, $i + $reach), self::TILE);
                $nearhi = -INF;
                $nearlo = INF;
                for ($tk = $tk0; $tk <= $tk1; $tk++) {
                    for ($ti = $ti0; $ti <= $ti1; $ti++) {
                        $nearhi = max($nearhi, $tilehi[$tk * $tilecols + $ti]);
                        $nearlo = min($nearlo, $tilelo[$tk * $tilecols + $ti]);
                    }
                }
                for ($u = $soff[$c]; $u < $u1; $u++) {
                    $h = $sh[$u];
                    $isfree = true;
                    // Headroom: the cell's own spans against (h + SAME, h + HEAD).
                    $a = $h + self::SAME + self::EPS;
                    $bb = $h + self::HEAD - self::EPS;
                    for ($e = $moff[$c]; $e < $moff[$c + 1]; $e++) {
                        if ($mhi[$e] > $a && $mlo[$e] < $bb) {
                            $isfree = false;
                            break;
                        }
                    }
                    if ($isfree) {
                        // The body band, against every span of every cell within CLEAR.
                        $a = $h + self::BAND[0] + self::EPS;
                        $bb = $h + self::BAND[1] - self::EPS;
                        if ($nearhi > $a && $nearlo < $bb) {
                            foreach ($around as [$di, $dk]) {
                                $mi = $i + $di;
                                $mk = $k + $dk;
                                if ($mi < 0 || $mi >= $cols || $mk < 0 || $mk >= $rows) {
                                    continue;
                                }
                                $m = $mk * $cols + $mi;
                                for ($e = $moff[$m]; $e < $moff[$m + 1]; $e++) {
                                    if ($mhi[$e] > $a && $mlo[$e] < $bb) {
                                        $isfree = false;
                                        break 2;
                                    }
                                }
                            }
                        }
                    }
                    $freeu .= $isfree ? '1' : '0';
                    if ($isfree) {
                        $freecount++;
                    }
                }
            }
        }
        unset($mlo, $mhi, $moff, $tilehi, $tilelo);
        $result['freeCount'] = $freecount;

        // Reach: the start's surface, then the flood fill; then the groups of free but unreached floor.
        $seen = str_repeat('0', count($sh));
        $startu = -1;
        $startc = -1;
        if ($begin !== null && $n > 0) {
            $i = self::cell_of($begin[0], $x0, $cell);
            $k = self::cell_of($begin[2], $z0, $cell);
            if ($i >= 0 && $i < $cols && $k >= 0 && $k < $rows) {
                $c = $k * $cols + $i;
                $gap = INF;
                for ($u = $soff[$c]; $u < $soff[$c + 1]; $u++) {
                    $g = abs($sh[$u] - $begin[1]);
                    if ($freeu[$u] === '1' && $g <= self::STEP + self::EPS && $g < $gap) {
                        $gap = $g;
                        $startu = $u;
                        $startc = $c;
                    }
                }
            }
        }
        $grid = ['soff' => $soff, 'sh' => $sh, 'free' => $freeu, 'cols' => $cols, 'rows' => $rows, 'x0' => $x0,
            'z0' => $z0, 'cell' => $cell];
        if ($startu < 0) {
            $result['problems'][] = ['code' => 'startblocked'];
        } else {
            $result['reachedCount'] = self::fill($grid, $seen, $startu, $startc, '1')[0];
            $groups = [];
            for ($c = 0; $c < $n; $c++) {
                for ($u = $soff[$c]; $u < $soff[$c + 1]; $u++) {
                    if ($freeu[$u] === '1' && $seen[$u] === '0') {
                        $group = self::fill($grid, $seen, $u, $c, '2');
                        if ($group[0] >= self::MIN_GROUP) {
                            $groups[] = $group;
                        }
                    }
                }
            }
            usort($groups, fn(array $p, array $q): int => $q[0] <=> $p[0]);
            foreach (array_slice($groups, 0, self::MAX_GROUPS) as [$cells, $sx, $sz]) {
                $result['problems'][] = ['code' => 'unreached', 'cells' => $cells,
                    'centre' => [self::round2($sx / $cells), self::round2($sz / $cells)]];
            }
        }
        if ($outside) {
            $result['problems'][] = ['code' => 'outsidewindow'];
        }
        $result['problems'] = array_merge($result['problems'], $carried);

        // The result's per-surface strings, entry c * LAYERS + l.
        $nan = pack('g', NAN);
        $nonecell = str_repeat($nan, self::LAYERS);
        $zeros = str_repeat('0', self::LAYERS);
        $heights = '';
        $free = '';
        $reached = '';
        for ($c = 0; $c < $n; $c++) {
            $u0 = $soff[$c];
            $have = $soff[$c + 1] - $u0;
            if (!$have) {
                $heights .= $nonecell;
                $free .= $zeros;
                $reached .= $zeros;
                continue;
            }
            for ($l = 0; $l < self::LAYERS; $l++) {
                if ($l < $have) {
                    $heights .= pack('g', $sh[$u0 + $l]);
                    $free .= $freeu[$u0 + $l];
                    $reached .= $seen[$u0 + $l] === '1' ? '1' : '0';
                } else {
                    $heights .= $nan;
                    $free .= '0';
                    $reached .= '0';
                }
            }
        }
        $result['heights'] = $heights;
        $result['free'] = $free;
        $result['reached'] = $reached;
        return $result;
    }

    /**
     * Flood-fill the free surfaces from one, joining 4-neighbours within STEP, marking them with a character, in the
     * browser's order (a stack; neighbours -x, +x, -z, +z, each cell's surfaces highest first).
     *
     * @param array $grid ['soff' => int[] (each cell's first surface, n + 1 entries), 'sh' => float[] (heights), 'free'
     *     => string of 0/1 per surface, 'cols', 'rows', 'x0', 'z0', 'cell']
     * @param string $seen The marks per surface ('0' = none), updated.
     * @param int $from The first surface.
     * @param int $fromcell Its cell.
     * @param string $mark The mark ('1' reached, '2' a group of unreached floor).
     * @return array [surfaces marked, sum of their cells' centre x, sum of their cells' centre z]
     */
    private static function fill(array $grid, string &$seen, int $from, int $fromcell, string $mark): array {
        $soff = $grid['soff'];
        $sh = $grid['sh'];
        $free = $grid['free'];
        $cols = $grid['cols'];
        $rows = $grid['rows'];
        $x0 = $grid['x0'];
        $z0 = $grid['z0'];
        $cell = $grid['cell'];
        $limit = self::STEP + self::EPS;
        $stack = [$fromcell, $from];
        $seen[$from] = $mark;
        $filled = 0;
        $sx = 0.0;
        $sz = 0.0;
        while ($stack) {
            $u = array_pop($stack);
            $c = array_pop($stack);
            $h = $sh[$u];
            $i = $c % $cols;
            $k = intdiv($c - $i, $cols);
            $filled++;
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
                for ($o = $soff[$m]; $o < $soff[$m + 1]; $o++) {
                    if ($free[$o] === '1' && $seen[$o] === '0' && abs($sh[$o] - $h) <= $limit) {
                        $seen[$o] = $mark;
                        $stack[] = $m;
                        $stack[] = $o;
                    }
                }
            }
        }
        return [$filled, $sx, $sz];
    }

    /**
     * A surface's height from a result: walk()'s string of float32, or an array of numbers with null (or NaN) for none.
     *
     * @param array $result walk()'s result.
     * @param int $s The surface's index (c * LAYERS + l).
     * @return float NaN when there is none
     */
    private static function height_of(array $result, int $s): float {
        $heights = $result['heights'] ?? null;
        if (is_string($heights)) {
            return $s >= 0 && ($s + 1) * 4 <= strlen($heights) ? unpack('g', $heights, $s * 4)[1] : NAN;
        }
        if (is_array($heights)) {
            $h = $heights[$s] ?? null;
            return is_int($h) || is_float($h) ? (float) $h : NAN;
        }
        return NAN;
    }

    /**
     * Whether a surface is reached (a string of 0 and 1, or an array of 0/1 or booleans).
     *
     * @param array $result walk()'s result.
     * @param int $s The surface's index.
     * @return bool
     */
    private static function reached_at(array $result, int $s): bool {
        $reached = $result['reached'] ?? null;
        if (is_string($reached)) {
            return ($reached[$s] ?? '0') === '1';
        }
        if (is_array($reached)) {
            $r = $reached[$s] ?? 0;
            return $r === true || (is_numeric($r) && (float) $r === 1.0);
        }
        return false;
    }

    /**
     * A result's reached surfaces as a string of 0 and 1 of a given length (padded with 0, or cut).
     *
     * @param array $result walk()'s result.
     * @param int $total The number of surfaces.
     * @return string
     */
    private static function reached_string(array $result, int $total): string {
        $reached = $result['reached'] ?? null;
        if (is_string($reached)) {
            return substr(str_pad($reached, $total, '0'), 0, $total);
        }
        $out = '';
        for ($s = 0; $s < $total; $s++) {
            $out .= self::reached_at($result, $s) ? '1' : '0';
        }
        return $out;
    }

    /**
     * The layers per cell of a result.
     *
     * @param array $result walk()'s result.
     * @return int
     */
    private static function layers_of(array $result): int {
        $layers = $result['layers'] ?? null;
        return is_int($layers) && $layers > 0 ? $layers : self::LAYERS;
    }

    /**
     * The walk floor as a mesh for composer_walk::glb(): one quad per reached surface at its height (two triangles,
     * counter-clockwise seen from above, so their normals point up), merged into runs along a row (+x) while the next
     * cell has a reached surface within 1e-6 of the previous one's height. Rows in order of k, runs in order of their
     * first cell, then of its layer.
     *
     * @param array $result walk()'s result.
     * @return array ['positions' => float[] (x, y, z per vertex), 'normals' => float[], 'indices' => int[]]
     */
    public static function walk_mesh(array $result): array {
        $positions = [];
        $indices = [];
        $cols = max(0, (int) self::num($result['cols'] ?? null, 0.0));
        $rows = max(0, (int) self::num($result['rows'] ?? null, 0.0));
        if ($cols && $rows) {
            $layers = self::layers_of($result);
            $origin = is_array($result['origin'] ?? null) ? array_values($result['origin']) : [0.0, 0.0];
            $x0 = self::num($origin[0] ?? null, 0.0);
            $z0 = self::num($origin[1] ?? null, 0.0);
            $cell = self::num($result['cell'] ?? null, self::CELL);
            $total = $cols * $rows * $layers;
            $reached = self::reached_string($result, $total);
            $used = str_repeat("\0", $total);
            for ($k = 0; $k < $rows; $k++) {
                for ($i = 0; $i < $cols; $i++) {
                    for ($l = 0; $l < $layers; $l++) {
                        $s = ($k * $cols + $i) * $layers + $l;
                        if ($reached[$s] !== '1' || $used[$s] !== "\0") {
                            continue;
                        }
                        $used[$s] = "\1";
                        $h = self::height_of($result, $s);
                        $prev = $h;
                        $j = $i + 1;
                        $more = true;
                        while ($more && $j < $cols) {
                            $more = false;
                            for ($m = 0; $m < $layers; $m++) {
                                $t = ($k * $cols + $j) * $layers + $m;
                                if (
                                    $reached[$t] === '1' && $used[$t] === "\0"
                                        && abs(self::height_of($result, $t) - $prev) <= self::RUN
                                ) {
                                    $used[$t] = "\1";
                                    $prev = self::height_of($result, $t);
                                    $more = true;
                                    $j++;
                                    break;
                                }
                            }
                        }
                        $xa = $x0 + $i * $cell;
                        $xb = $x0 + $j * $cell;
                        $za = $z0 + $k * $cell;
                        $zb = $z0 + ($k + 1) * $cell;
                        $base = intdiv(count($positions), 3);
                        array_push($positions, $xa, $h, $za, $xb, $h, $za, $xb, $h, $zb, $xa, $h, $zb);
                        array_push($indices, $base, $base + 3, $base + 2, $base, $base + 2, $base + 1);
                    }
                }
            }
        }
        $normals = [];
        $vertices = intdiv(count($positions), 3);
        for ($v = 0; $v < $vertices; $v++) {
            array_push($normals, 0.0, 1.0, 0.0);
        }
        return ['positions' => $positions, 'normals' => $normals, 'indices' => $indices];
    }

    /**
     * The reached surface of the cell under a plan point nearest a height: used to snap a clicked place onto the floor.
     *
     * @param array $result walk()'s result.
     * @param float $x
     * @param float $z
     * @param float|null $yhint The height wanted; when it is null or not finite, the highest reached surface.
     * @return float|null null when the cell has no reached surface or is off the grid
     */
    public static function height_at(array $result, float $x, float $z, ?float $yhint = null): ?float {
        if (!is_finite($x) || !is_finite($z) || !is_array($result['origin'] ?? null)) {
            return null;
        }
        $origin = array_values($result['origin']);
        $cell = self::num($result['cell'] ?? null, self::CELL);
        $cols = (int) ($result['cols'] ?? 0);
        $rows = (int) ($result['rows'] ?? 0);
        $i = self::cell_of($x, self::num($origin[0] ?? null, 0.0), $cell);
        $k = self::cell_of($z, self::num($origin[1] ?? null, 0.0), $cell);
        if ($i < 0 || $i >= $cols || $k < 0 || $k >= $rows) {
            return null;
        }
        $layers = self::layers_of($result);
        $c = $k * $cols + $i;
        $best = null;
        $gap = INF;
        for ($l = 0; $l < $layers; $l++) {
            $s = $c * $layers + $l;
            if (!self::reached_at($result, $s)) {
                continue;
            }
            $h = self::height_of($result, $s);
            if ($yhint === null || !is_finite($yhint)) {
                return $h;
            }
            $g = abs($h - $yhint);
            if ($g < $gap) {
                $gap = $g;
                $best = $h;
            }
        }
        return $best;
    }

    /**
     * Whether a point is on reached floor: its cell has a reached surface within STEP of its y.
     *
     * @param array $result walk()'s result.
     * @param float $x
     * @param float $y
     * @param float $z
     * @return bool
     */
    private static function on_reached(array $result, float $x, float $y, float $z): bool {
        if (!is_finite($y)) {
            return false;
        }
        $h = self::height_at($result, $x, $z, $y);
        return $h !== null && abs($h - $y) <= self::STEP + self::EPS;
    }

    /**
     * The named places that are not on reached floor: the start, spots and the PA by their position (not screens,
     * which hang above the floor, as in composer_walk), each seat by its approach point (its position when it has
     * none) and each zone by its centre at the height of its min corner. Places of other kinds are not checked.
     *
     * @param array $result walk()'s result.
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
            if (in_array($kind, ['start', 'spot', 'pa'], true)) {
                $point = $place['position'] ?? null;
            } else if ($kind === 'seat') {
                $point = self::is_list($place['approach'] ?? null) ? $place['approach'] : ($place['position'] ?? null);
            } else if ($kind === 'zone') {
                $min = $place['min'] ?? null;
                $max = $place['max'] ?? null;
                if (self::is_list($min) && self::is_list($max) && count($min) >= 3 && count($max) >= 3) {
                    $point = [(self::num($min[0], NAN) + self::num($max[0], NAN)) / 2, self::num($min[1], NAN),
                        (self::num($min[2], NAN) + self::num($max[2], NAN)) / 2];
                }
            } else {
                continue;
            }
            $ok = false;
            if (self::is_list($point) && count($point) >= 3) {
                $ok = self::on_reached(
                    $result,
                    self::num($point[0], NAN),
                    self::num($point[1], NAN),
                    self::num($point[2], NAN)
                );
            }
            if (!$ok) {
                $name = $place['name'] ?? '';
                $out[] = ['code' => 'placeunreached', 'name' => is_scalar($name) ? (string) $name : ''];
            }
        }
        return $out;
    }
}
