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

use mod_vrroom\local\packages\glb_inspector;

/**
 * The room composer's uploaded model, the server's authoritative copy (DESIGN-room-composer.md, "Module contracts,
 * stage 3: an uploaded model"): a .glb read into world-space triangles, its walk floor found from the triangles
 * themselves, the walk floor as a mesh for walk.glb, and the named places checked against it. The browser's preview
 * works out the same result in mod_vrroom/composer_model (amd/src/composer_model-lazy.js); the two must agree exactly on
 * the shared fixtures in tests/fixtures/composer/model-*.json. Change one, change both.
 *
 * Every grid cell is addressed by integer indices (i along x, k along z), c = k * cols + i, and its centre is
 * origin + (index + 0.5) * cell. A cell holds up to LAYERS surfaces, highest first; surface l of cell c is entry
 * c * LAYERS + l of the result's heights, free and reached. The cell size is grid_for()'s choice over the content's
 * bounds (content_bounds(): the walls and furniture near the floor, not the scenery round them), never CELL.
 *
 * Comparisons follow composer_walk: an interval "meets" another only when they overlap by more than EPS (the headroom
 * and the body band are both open at their ends).
 *
 * Memory (models up to 1.5 million triangles, grids up to MAX_CELLS cells; the airport and campsite room models, whose
 * 500 m ground and 300 m sky are scenery, measured 2026-12-15 at about 2.7 s and 80-90 MB in all): nothing here is a PHP
 * array of cols * rows * LAYERS elements. While the triangles are walked, the candidates and the spans go into append-only
 * binary strings as linked lists per cell (one int head per cell); each cell's lists are then read once, in cell order,
 * into compact arrays of its surfaces and of its spans merged where they overlap (merging overlapping spans gives the
 * same answer to "does any span meet this open interval", exactly). The result's heights are a string of float32
 * (pack 'g', NaN for none), free and reached strings of 0 and 1.
 *
 * A span no surface near it could meet (a sky dome's, a model's underside) is not stored at all (see the tiles' walkable
 * height ranges in walk()), and each row of a face visits only the cells near it.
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
    public const MAX_CELLS = 400000;

    /** @var float[] The cell sizes tried in order (m): the first at which the content's plan bounds fit MAX_CELLS. */
    public const CELLS = [0.05, 0.1, 0.15, 0.2];

    /** @var float The margin round the content that the grid covers too, so the floor outside a door is walkable (m). */
    public const MARGIN = 5.0;

    /** @var float Content reaches no higher than this above the floor's height (m): above it is scenery (a sky dome). */
    public const TALL = 10.0;

    /** @var float The smallest cell of the coarse plan grid that groups the content (m). */
    public const GROUP_CELL = 4.0;

    /** @var int The most coarse cells along a side: a larger model gets larger coarse cells. */
    private const GROUP_SIDE = 256;

    /** @var float The height bins (m) of the floor's height when there is no start: the bin with the most floor. */
    private const HEIGHT_BIN = 0.5;

    /** @var float Tolerance for comparisons (m), and for barycentric coordinates. */
    private const EPS = 1e-9;

    /** @var int The most triangles a model for a composed room may draw: about 650 MB and 10 s to read and walk. */
    public const MAX_TRIANGLES = 1500000;

    /** @var float How far past a triangle's plan projection a cell centre still takes its span, in cells. */
    private const GROW = 0.71;

    /** @var float A face whose unit normal has |ny| above this spans its plane at the cell's corners. */
    private const FLAT = 0.1;

    /** @var float Two neighbours' heights within this are one run of the walk mesh (m). */
    private const RUN = 1e-6;

    /** @var int The fewest surfaces of a group of unreached floor that is reported. */
    private const MIN_GROUP = 20;

    /** @var int The most unreached groups reported, and the most groups of content left out. */
    private const MAX_GROUPS = 5;

    /** @var float What a span must miss every surface of its tiles by to be left out (m). */
    private const SLACK = 1e-6;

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
     * The JSON and the binary chunk of a GLB, or null when it is not one (glb_inspector::chunks(), the check every model
     * passes).
     *
     * @param string $bytes
     * @return array|null [json array, binary chunk string or null]
     */
    private static function parse_glb(string $bytes): ?array {
        $chunks = glb_inspector::chunks(strlen($bytes), fn(int $at, int $length): string => substr($bytes, $at, $length));
        if ($chunks === null) {
            return null;
        }
        $text = substr($bytes, ...$chunks['json']);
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
        $bin = $chunks['bin'] ? substr($bytes, ...$chunks['bin']) : null;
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
     * How many triangles a model says it draws, by its accessors' counts: a mesh counts for every node that uses it, as it
     * is read. Nothing but the JSON is looked at.
     *
     * @param array $json The model's JSON.
     * @return float
     */
    private static function count_triangles(array $json): float {
        $lists = [];
        foreach (['nodes', 'meshes', 'accessors'] as $key) {
            $lists[$key] = self::is_list($json[$key] ?? null) ? $json[$key] : [];
        }
        $permesh = [];
        foreach ($lists['meshes'] as $i => $mesh) {
            $permesh[$i] = 0.0;
            foreach (is_array($mesh) && self::is_list($mesh['primitives'] ?? null) ? $mesh['primitives'] : [] as $prim) {
                if (is_array($prim) && self::num($prim['mode'] ?? null, 4.0) === 4.0) {
                    $index = self::integer($prim['indices'] ?? $prim['attributes']['POSITION'] ?? null);
                    $permesh[$i] += max(0.0, self::num($lists['accessors'][$index ?? -1]['count'] ?? null, 0.0)) / 3;
                }
            }
        }
        $total = 0.0;
        $visited = [];
        $stack = self::root_nodes($json);
        while ($stack) {
            $index = array_pop($stack);
            if (isset($visited[$index]) || !is_array($lists['nodes'][$index] ?? null)) {
                continue;
            }
            $visited[$index] = true;
            $node = $lists['nodes'][$index];
            $total += $permesh[self::integer($node['mesh'] ?? null) ?? -1] ?? 0.0;
            foreach (self::is_list($node['children'] ?? null) ? $node['children'] : [] as $child) {
                if (($child = self::integer($child)) !== null) {
                    $stack[] = $child;
                }
            }
        }
        return $total;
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
     *     float[3]] ([0, 0, 0] both when there is no triangle), 'problems' => [['code' => 'unreadable']], [['code' =>
     *     'toomany']] (more than MAX_TRIANGLES: none is read) or []]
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
        } else if (self::count_triangles($glb[0]) > self::MAX_TRIANGLES) {
            $problems[] = ['code' => 'toomany'];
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
     * The start [x, y, z] as three finite numbers, or null.
     *
     * @param array|null $start
     * @return float[]|null
     */
    private static function start_of(?array $start): ?array {
        if (is_array($start) && count($start) >= 3) {
            $s = array_values($start);
            $b = [self::num($s[0], NAN), self::num($s[1], NAN), self::num($s[2], NAN)];
            if (is_finite($b[0]) && is_finite($b[1]) && is_finite($b[2])) {
                return $b;
            }
        }
        return null;
    }

    /**
     * The plan bounds [x0, z0, x1, z1] of the grid that covers a plan box: the box grown by MARGIN on every side, kept
     * within the model's plan bounds.
     *
     * @param float[] $box [x0, z0, x1, z1]
     * @param float[] $model The model's plan bounds [x0, z0, x1, z1].
     * @return float[]
     */
    private static function grown(array $box, array $model): array {
        return [max($model[0], $box[0] - self::MARGIN), max($model[1], $box[1] - self::MARGIN),
            min($model[2], $box[2] + self::MARGIN), min($model[3], $box[3] + self::MARGIN)];
    }

    /**
     * The cell size of the grid over a plan box grown by MARGIN (within the model), or null when it fits no cell size.
     *
     * @param float[] $box [x0, z0, x1, z1]
     * @param float[] $model The model's plan bounds [x0, z0, x1, z1].
     * @return float|null
     */
    private static function cell_for(array $box, array $model): ?float {
        $g = self::grown($box, $model);
        $grid = self::grid_for(['min' => [$g[0], $g[1]], 'max' => [$g[2], $g[3]]], null);
        return $grid['cut'] ? null : (float) $grid['cell'];
    }

    /**
     * The plan bounds the walk grid covers: the content's, not the scenery's (DESIGN-room-composer.md, "Stage 3
     * follow-ups", 1). The browser's contentBounds() is the same function.
     *
     * - The floor's height is the start's y; with no start, the height (in bins of HEIGHT_BIN, by plan area) with the
     *   most walkable floor.
     * - Content is every non-decal face that is not walkable (walls, furniture, steep slopes, ceilings) and reaches into
     *   the body above the floor (its top above the floor's height + BAND[0]) but not from far above it (its bottom
     *   below the floor's height + TALL). A sky dome or a cloud ring is above; a floor slab's underside and edges are
     *   below the body; walkable ground is not content at all.
     * - The content is grouped on a coarse plan grid (cells of GROUP_CELL, larger when the content spans more than
     *   GROUP_SIDE of them): a face marks every coarse cell whose centre is inside its plan projection or within 0.71
     *   of a coarse cell of it; marked cells that touch (8 ways) are one group. A group's bounds are its faces'.
     * - The start's group is the one with a marked cell nearest the start (with no start, the group of the most faces).
     *   The grid covers it and the start; then the other groups, nearest first, each when the grid then stays at the
     *   same cell size.
     * - A group left out is reported as {code: 'outsidecontent', centre: [x, z], size: [w, d]} (the largest by plan area
     *   first, at most MAX_GROUPS), unless its bounds hold the start's group's: such a group is round the content, not
     *   beside it (the rim of a sky dome, a ring of hills).
     * - The bounds are then grown by MARGIN, within the model's plan bounds. A model with no content (a bare floor)
     *   keeps its whole plan bounds.
     *
     * @param array $triangles read_glb()'s 'triangles' ['positions' => float[], 'decal' => int[]] (or its whole result).
     * @param array|null $start The start's position [x, y, z], or null.
     * @return array ['min' => [x0, z0], 'max' => [x1, z1], 'problems' => [['code' => 'outsidecontent', 'centre' =>
     *     [x, z], 'size' => [w, d]], ...]]; [0, 0] both when there is no triangle or a coordinate is not finite
     */
    public static function content_bounds(array $triangles, ?array $start): array {
        if (isset($triangles['triangles']) && is_array($triangles['triangles'])) {
            $triangles = $triangles['triangles'];
        }
        $pos = is_array($triangles['positions'] ?? null) ? $triangles['positions'] : [];
        if (!array_is_list($pos)) {
            $pos = array_values($pos);
        }
        $decal = is_array($triangles['decal'] ?? null) ? array_values($triangles['decal']) : [];
        $count = intdiv(count($pos), 9);
        $none = ['min' => [0.0, 0.0], 'max' => [0.0, 0.0], 'problems' => []];
        // The model's plan bounds, decals included, and its lowest point.
        $model = [INF, INF, -INF, -INF];
        $lowy = INF;
        for ($p = 0; $p < $count * 9; $p += 3) {
            $x = (float) $pos[$p];
            $z = (float) $pos[$p + 2];
            if (!is_finite($x) || !is_finite($z)) {
                return $none;
            }
            $model = [min($model[0], $x), min($model[1], $z), max($model[2], $x), max($model[3], $z)];
            $y = (float) $pos[$p + 1];
            if (is_finite($y)) {
                $lowy = min($lowy, $y);
            }
        }
        if (!$count) {
            return $none;
        }
        $whole = ['min' => [$model[0], $model[1]], 'max' => [$model[2], $model[3]], 'problems' => []];
        $begin = self::start_of($start);

        // The floor's height.
        if ($begin !== null) {
            $floory = $begin[1];
        } else {
            $bins = [];
            for ($t = 0; $t < $count; $t++) {
                $f = self::face($pos, $decal, $t);
                if ($f === null || $f[0] < self::MIN_NY) {
                    continue;
                }
                [, $ax, $ay, $az, $bx, $by, $bz, $cx, $cy, $cz] = $f;
                $area = abs(($bz - $cz) * ($ax - $cx) + ($cx - $bx) * ($az - $cz)) / 2;
                $bin = (int) floor(($ay + $by + $cy) / 3 / self::HEIGHT_BIN);
                $bins[$bin] = ($bins[$bin] ?? 0.0) + $area;
            }
            $best = null;
            foreach ($bins as $bin => $area) {
                if ($best === null || $area > $bins[$best] || ($area === $bins[$best] && $bin < $best)) {
                    $best = $bin;
                }
            }
            $floory = $best !== null ? ($best + 0.5) * self::HEIGHT_BIN : (is_finite($lowy) ? $lowy : 0.0);
        }
        $bodylow = $floory + self::BAND[0];
        $bodyhigh = $floory + self::TALL;

        // The content faces (their indices, packed) and their plan bounds.
        $content = '';
        $cbox = [INF, INF, -INF, -INF];
        for ($t = 0; $t < $count; $t++) {
            $f = self::face($pos, $decal, $t);
            if ($f === null || $f[0] >= self::MIN_NY) {
                continue;
            }
            [, $ax, $ay, $az, $bx, $by, $bz, $cx, $cy, $cz] = $f;
            if (max($ay, $by, $cy) <= $bodylow || min($ay, $by, $cy) >= $bodyhigh) {
                continue;
            }
            $content .= pack('V', $t);
            $cbox = [min($cbox[0], $ax, $bx, $cx), min($cbox[1], $az, $bz, $cz), max($cbox[2], $ax, $bx, $cx),
                max($cbox[3], $az, $bz, $cz)];
        }
        if ($content === '') {
            return $whole;
        }

        // The coarse grid: each face marks its cells; the first cell it marks holds its count and its bounds.
        $coarse = max(self::GROUP_CELL, max($cbox[2] - $cbox[0], $cbox[3] - $cbox[1]) / self::GROUP_SIDE);
        $gcols = (int) floor(($cbox[2] - $cbox[0]) / $coarse) + 1;
        $grows = (int) floor(($cbox[3] - $cbox[1]) / $coarse) + 1;
        $gn = $gcols * $grows;
        $marked = str_repeat('0', $gn);
        $faces = array_fill(0, $gn, 0);
        $boxes = [];
        $grow2 = ($coarse * self::GROW) * ($coarse * self::GROW);
        foreach (unpack('V*', $content) as $t) {
            [, $ax, , $az, $bx, , $bz, $cx, , $cz] = self::face($pos, $decal, $t);
            $tminx = min($ax, $bx, $cx);
            $tmaxx = max($ax, $bx, $cx);
            $tminz = min($az, $bz, $cz);
            $tmaxz = max($az, $bz, $cz);
            $ia = max(0, (int) floor(($tminx - $cbox[0]) / $coarse) - 1);
            $ib = min($gcols - 1, (int) floor(($tmaxx - $cbox[0]) / $coarse) + 1);
            $ka = max(0, (int) floor(($tminz - $cbox[1]) / $coarse) - 1);
            $kb = min($grows - 1, (int) floor(($tmaxz - $cbox[1]) / $coarse) + 1);
            $den = ($bz - $cz) * ($ax - $cx) + ($cx - $bx) * ($az - $cz);
            $flat = abs($den) < 1e-12;
            $first = -1;
            for ($k = $ka; $k <= $kb; $k++) {
                $pz = $cbox[1] + ($k + 0.5) * $coarse;
                for ($i = $ia; $i <= $ib; $i++) {
                    $px = $cbox[0] + ($i + 0.5) * $coarse;
                    $isin = false;
                    if (!$flat) {
                        $l1 = (($bz - $cz) * ($px - $cx) + ($cx - $bx) * ($pz - $cz)) / $den;
                        $l2 = (($cz - $az) * ($px - $cx) + ($ax - $cx) * ($pz - $cz)) / $den;
                        $l3 = 1 - $l1 - $l2;
                        $isin = $l1 >= -self::EPS && $l2 >= -self::EPS && $l3 >= -self::EPS;
                    }
                    if (
                        !$isin && min(
                            self::segment2($px, $pz, $ax, $az, $bx, $bz),
                            self::segment2($px, $pz, $bx, $bz, $cx, $cz),
                            self::segment2($px, $pz, $cx, $cz, $ax, $az)
                        ) > $grow2
                    ) {
                        continue;
                    }
                    $g = $k * $gcols + $i;
                    $marked[$g] = '1';
                    if ($first < 0) {
                        $first = $g;
                    }
                }
            }
            if ($first < 0) {
                continue;
            }
            $faces[$first]++;
            $box = $boxes[$first] ?? [INF, INF, -INF, -INF];
            $boxes[$first] = [min($box[0], $tminx), min($box[1], $tminz), max($box[2], $tmaxx), max($box[3], $tmaxz)];
        }
        unset($content);

        // The groups: marked cells joined 8 ways, numbered in cell order.
        $label = array_fill(0, $gn, -1);
        $groups = [];
        for ($g = 0; $g < $gn; $g++) {
            if ($marked[$g] !== '1' || $label[$g] >= 0) {
                continue;
            }
            $id = count($groups);
            $group = ['id' => $id, 'faces' => 0, 'box' => [INF, INF, -INF, -INF], 'near' => INF];
            $label[$g] = $id;
            $stack = [$g];
            while ($stack) {
                $c = array_pop($stack);
                $group['faces'] += $faces[$c];
                if (isset($boxes[$c])) {
                    $b = $boxes[$c];
                    $group['box'] = [min($group['box'][0], $b[0]), min($group['box'][1], $b[1]),
                        max($group['box'][2], $b[2]), max($group['box'][3], $b[3])];
                }
                $ci = $c % $gcols;
                $ck = intdiv($c, $gcols);
                for ($dk = -1; $dk <= 1; $dk++) {
                    for ($di = -1; $di <= 1; $di++) {
                        $mi = $ci + $di;
                        $mk = $ck + $dk;
                        if ($mi < 0 || $mi >= $gcols || $mk < 0 || $mk >= $grows) {
                            continue;
                        }
                        $m = $mk * $gcols + $mi;
                        if ($marked[$m] === '1' && $label[$m] < 0) {
                            $label[$m] = $id;
                            $stack[] = $m;
                        }
                    }
                }
            }
            $groups[] = $group;
        }
        $n = count($groups);

        // The start's group, and each group's nearest marked cell centre from the start (or from the middle of the
        // group of the most faces, when there is no start).
        $nearest = function (float $x, float $z) use (&$groups, $label, $gn, $gcols, $cbox, $coarse): void {
            for ($g = 0; $g < $gn; $g++) {
                if ($label[$g] < 0) {
                    continue;
                }
                $dx = $cbox[0] + ($g % $gcols + 0.5) * $coarse - $x;
                $dz = $cbox[1] + (intdiv($g, $gcols) + 0.5) * $coarse - $z;
                $groups[$label[$g]]['near'] = min($groups[$label[$g]]['near'], $dx * $dx + $dz * $dz);
            }
        };
        $main = 0;
        if ($begin !== null) {
            $nearest($begin[0], $begin[2]);
            for ($j = 1; $j < $n; $j++) {
                $p = $groups[$j];
                $q = $groups[$main];
                if ($p['near'] < $q['near'] || ($p['near'] === $q['near'] && $p['faces'] > $q['faces'])) {
                    $main = $j;
                }
            }
        } else {
            for ($j = 1; $j < $n; $j++) {
                if ($groups[$j]['faces'] > $groups[$main]['faces']) {
                    $main = $j;
                }
            }
            $mb = $groups[$main]['box'];
            $nearest(($mb[0] + $mb[2]) / 2, ($mb[1] + $mb[3]) / 2);
        }

        // The grid covers the start's group and the start, then each other group that keeps its cell size.
        $box = $groups[$main]['box'];
        if ($begin !== null) {
            $box = [min($box[0], $begin[0]), min($box[1], $begin[2]), max($box[2], $begin[0]), max($box[3], $begin[2])];
        }
        $cell = self::cell_for($box, $model);
        $order = $groups;
        usort($order, fn(array $p, array $q): int => [$p['near'], $p['id']] <=> [$q['near'], $q['id']]);
        $inside = [$main => true];
        foreach ($order as $group) {
            if ($cell === null || isset($inside[$group['id']])) {
                continue;
            }
            $b = $group['box'];
            $union = [min($box[0], $b[0]), min($box[1], $b[1]), max($box[2], $b[2]), max($box[3], $b[3])];
            if (self::cell_for($union, $model) === $cell) {
                $box = $union;
                $inside[$group['id']] = true;
            }
        }

        // The groups left out, except those round the start's group.
        $mb = $groups[$main]['box'];
        $left = [];
        foreach ($groups as $group) {
            $b = $group['box'];
            if (isset($inside[$group['id']]) || ($b[0] <= $mb[0] && $b[1] <= $mb[1] && $b[2] >= $mb[2] && $b[3] >= $mb[3])) {
                continue;
            }
            $group['area'] = ($b[2] - $b[0]) * ($b[3] - $b[1]);
            $left[] = $group;
        }
        usort($left, fn(array $p, array $q): int => [$q['area'], $q['faces'], $p['id']] <=> [$p['area'], $p['faces'], $q['id']]);
        $problems = [];
        foreach (array_slice($left, 0, self::MAX_GROUPS) as $group) {
            $b = $group['box'];
            $problems[] = ['code' => 'outsidecontent', 'centre' => [self::round2(($b[0] + $b[2]) / 2),
                self::round2(($b[1] + $b[3]) / 2)], 'size' => [self::round2($b[2] - $b[0]), self::round2($b[3] - $b[1])]];
        }
        $g = self::grown($box, $model);
        return ['min' => [$g[0], $g[1]], 'max' => [$g[2], $g[3]], 'problems' => $problems];
    }

    /**
     * A face of the triangles as [its unit normal's y, ax, ay, az, bx, by, bz, cx, cy, cz], or null for a decal, a face
     * with no area, or one whose height is not finite (walk() skips them all).
     *
     * @param array $pos The positions (x, y, z per vertex, 3 vertices per face).
     * @param array $decal 1 per decal face.
     * @param int $t The face.
     * @return float[]|null
     */
    private static function face(array $pos, array $decal, int $t): ?array {
        $d = $decal[$t] ?? 0;
        if ($d === true || (is_numeric($d) && (float) $d === 1.0)) {
            return null;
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
            return null;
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
            return null;
        }
        return [$ny / $len, $ax, $ay, $az, $bx, $by, $bz, $cx, $cy, $cz];
    }

    /**
     * The x extent of a face's plan projection between two z values (the face is convex, so its extreme x there are on
     * its edges), or null when it does not reach between them.
     *
     * @param float $ax
     * @param float $az
     * @param float $bx
     * @param float $bz
     * @param float $cx
     * @param float $cz
     * @param float $zlo
     * @param float $zhi
     * @return float[]|null [xmin, xmax]
     */
    private static function row_span(
        float $ax,
        float $az,
        float $bx,
        float $bz,
        float $cx,
        float $cz,
        float $zlo,
        float $zhi
    ): ?array {
        $lo = INF;
        $hi = -INF;
        foreach ([[$ax, $az, $bx, $bz], [$bx, $bz, $cx, $cz], [$cx, $cz, $ax, $az]] as [$px, $pz, $qx, $qz]) {
            $dz = $qz - $pz;
            if ($dz == 0) {
                if ($pz >= $zlo && $pz <= $zhi) {
                    $lo = min($lo, $px, $qx);
                    $hi = max($hi, $px, $qx);
                }
                continue;
            }
            $t0 = ($zlo - $pz) / $dz;
            $t1 = ($zhi - $pz) / $dz;
            $ta = max(0.0, min($t0, $t1));
            $tb = min(1.0, max($t0, $t1));
            if ($ta <= $tb) {
                $xa = $px + ($qx - $px) * $ta;
                $xb = $px + ($qx - $px) * $tb;
                $lo = min($lo, $xa, $xb);
                $hi = max($hi, $xa, $xb);
            }
        }
        return $lo <= $hi ? [$lo, $hi] : null;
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
     * The grid covers content_bounds(): the content round the start, and each group of content left out is reported.
     * A triangle with a coordinate that is not finite is skipped (the browser skips one with NaN, whose normal is NaN);
     * a plan coordinate that is not finite anywhere leaves no grid (startblocked), as in the browser.
     *
     * @param array $triangles read_glb()'s 'triangles' ['positions' => float[], 'decal' => int[]] (read_glb()'s whole
     *     result is taken too, and its 'unreadable' problem is carried over).
     * @param array|null $start The start's position [x, y, z].
     * @return array ['cell' => float, 'origin' => [x0, z0], 'cols' => int, 'rows' => int, 'layers' => LAYERS,
     *     'heights' => string (float32 per surface, pack 'g', NaN for none), 'free' => string of 0/1, 'reached' =>
     *     string of 0/1 (each cols * rows * LAYERS entries, entry c * LAYERS + l), 'freeCount' => int, 'reachedCount' =>
     *     int, 'problems' => [['code' => 'startblocked'] | ['code' => 'unreached', 'cells' => int, 'centre' => [x, z], 'y'] |
     *     ['code' => 'outsidewindow'] | ['code' => 'outsidecontent', 'centre' => [x, z], 'size' => [w, d]] |
     *     ['code' => 'unreadable']]]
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
        // The grid covers the content, not the scenery (content_bounds()).
        $content = self::content_bounds(['positions' => $pos, 'decal' => $decal], $begin);
        $grid = self::grid_for($content, $begin);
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

        // The tiles' walkable height ranges, from each walkable face's y range over the tiles its plan bounds touch, then
        // widened to the 3 x 3 tiles round each (a cell's neighbours within CLEAR are in them: CLEAR / cell <= TILE). A
        // span that no surface of those tiles could meet ((h + SAME, h + HEAD) holds both the headroom and the body band)
        // is never stored: it cannot change any answer, and a model's sky and underside would otherwise give every cell
        // spans of their own.
        $tilecols = intdiv($cols + self::TILE - 1, self::TILE);
        $tilerows = intdiv($rows + self::TILE - 1, self::TILE);
        $tn = $tilecols * $tilerows;
        $walklo = $tn ? array_fill(0, $tn, INF) : [];
        $walkhi = $tn ? array_fill(0, $tn, -INF) : [];
        for ($t = 0; $t < $count; $t++) {
            $f = self::face($pos, $decal, $t);
            if ($f === null || $f[0] < self::MIN_NY) {
                continue;
            }
            [, $ax, $ay, $az, $bx, $by, $bz, $cx, $cy, $cz] = $f;
            $ia = max(0, (int) floor((min($ax, $bx, $cx) - $x0) / $cell) - 1);
            $ib = min($cols - 1, (int) ceil((max($ax, $bx, $cx) - $x0) / $cell) + 1);
            $ka = max(0, (int) floor((min($az, $bz, $cz) - $z0) / $cell) - 1);
            $kb = min($rows - 1, (int) ceil((max($az, $bz, $cz) - $z0) / $cell) + 1);
            $ymin = min($ay, $by, $cy);
            $ymax = max($ay, $by, $cy);
            for ($tk = intdiv(max(0, $ka), self::TILE); $ka <= $kb && $tk <= intdiv($kb, self::TILE); $tk++) {
                for ($ti = intdiv(max(0, $ia), self::TILE); $ia <= $ib && $ti <= intdiv($ib, self::TILE); $ti++) {
                    $walklo[$tk * $tilecols + $ti] = min($walklo[$tk * $tilecols + $ti], $ymin);
                    $walkhi[$tk * $tilecols + $ti] = max($walkhi[$tk * $tilecols + $ti], $ymax);
                }
            }
        }
        $keeplo = $tn ? array_fill(0, $tn, INF) : [];
        $keephi = $tn ? array_fill(0, $tn, -INF) : [];
        for ($tk = 0; $tk < $tilerows; $tk++) {
            for ($ti = 0; $ti < $tilecols; $ti++) {
                $lo = INF;
                $hi = -INF;
                for ($dk = max(0, $tk - 1); $dk <= min($tilerows - 1, $tk + 1); $dk++) {
                    for ($di = max(0, $ti - 1); $di <= min($tilecols - 1, $ti + 1); $di++) {
                        $lo = min($lo, $walklo[$dk * $tilecols + $di]);
                        $hi = max($hi, $walkhi[$dk * $tilecols + $di]);
                    }
                }
                // A span is kept when its top is above lo + SAME and its bottom below hi + HEAD (with SLACK to spare, as a
                // candidate's height may stray from its face's y range by a rounding error).
                $keeplo[$tk * $tilecols + $ti] = $lo + self::SAME - self::SLACK;
                $keephi[$tk * $tilecols + $ti] = $hi + self::HEAD + self::SLACK;
            }
        }
        unset($walklo, $walkhi);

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
            if (!$walkable) {
                // A face with no candidate whose y range every tile it touches leaves out adds nothing (a sky dome).
                $needed = false;
                for ($tk = intdiv($ka, self::TILE); !$needed && $tk <= intdiv($kb, self::TILE); $tk++) {
                    for ($ti = intdiv($ia, self::TILE); $ti <= intdiv($ib, self::TILE); $ti++) {
                        if ($ymax > $keeplo[$tk * $tilecols + $ti] && $ymin < $keephi[$tk * $tilecols + $ti]) {
                            $needed = true;
                            break;
                        }
                    }
                }
                if (!$needed) {
                    continue;
                }
            }
            // The plan barycentric denominator, the same number the browser computes per cell.
            $den = ($bz - $cz) * ($ax - $cx) + ($cx - $bx) * ($az - $cz);
            $flat = abs($den) < 1e-12;
            $corners = abs($unity) > self::FLAT;
            $reachx = $cell * self::GROW + $cell;
            // The barycentric terms, worked out once per face and per row (the same sums, in the same order, as per cell).
            $e1 = $bz - $cz;
            $e2 = $cx - $bx;
            $e3 = $cz - $az;
            $e4 = $ax - $cx;
            for ($k = $ka; $k <= $kb; $k++) {
                $sz0 = $z0 + $k * $cell;
                $sz1 = $z0 + ($k + 1) * $cell;
                if ($sz1 < $tminz - self::EPS || $sz0 > $tmaxz + self::EPS) {
                    continue;
                }
                $pz = $z0 + ($k + 0.5) * $cell;
                // Only the cells whose centres may be within GROW cells of the face along this row (a cell to spare).
                $across = self::row_span($ax, $az, $bx, $bz, $cx, $cz, $pz - $reachx, $pz + $reachx);
                if ($across === null) {
                    continue;
                }
                $i0 = max($ia, (int) floor(($across[0] - $reachx - $x0) / $cell) - 1);
                $i1 = min($ib, (int) ceil(($across[1] + $reachx - $x0) / $cell) + 1);
                $tilerow = intdiv($k, self::TILE) * $tilecols;
                $dzc = $pz - $cz;
                $r1 = $e2 * $dzc;
                $r2 = $e4 * $dzc;
                $q0 = $nz * ($sz0 - $az);
                $q1 = $nz * ($sz1 - $az);
                for ($i = $i0; $i <= $i1; $i++) {
                    $sx0 = $x0 + $i * $cell;
                    $sx1 = $x0 + ($i + 1) * $cell;
                    if ($sx1 < $tminx - self::EPS || $sx0 > $tmaxx + self::EPS) {
                        continue;
                    }
                    $px = $x0 + ($i + 0.5) * $cell;
                    $isin = false;
                    $l1 = $l2 = $l3 = 0.0;
                    if (!$flat) {
                        $dxc = $px - $cx;
                        $l1 = ($e1 * $dxc + $r1) / $den;
                        $l2 = ($e3 * $dxc + $r2) / $den;
                        $l3 = 1 - $l1 - $l2;
                        $isin = $l1 >= -self::EPS && $l2 >= -self::EPS && $l3 >= -self::EPS;
                    }
                    $c = $k * $cols + $i;
                    if ($walkable && $isin) {
                        $candbuf .= pack('eV', $l1 * $ay + $l2 * $by + $l3 * $cy, $candhead[$c]);
                        $candhead[$c] = ++$candn;
                    }
                    // The span lies within [ymin, ymax]: when that is left out here, so is the span (see below).
                    $tile = $tilerow + intdiv($i, self::TILE);
                    if ($ymax <= $keeplo[$tile] || $ymin >= $keephi[$tile]) {
                        continue;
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
                        $p0 = $nx * ($sx0 - $ax);
                        $p1 = $nx * ($sx1 - $ax);
                        $y1 = $ay - ($p0 + $q0) / $ny;
                        $y2 = $ay - ($p1 + $q0) / $ny;
                        $y3 = $ay - ($p1 + $q1) / $ny;
                        $y4 = $ay - ($p0 + $q1) / $ny;
                        $slo = min($ymax, max($ymin, min($y1, $y2, $y3, $y4)));
                        $shi = min($ymax, max($ymin, max($y1, $y2, $y3, $y4)));
                    }
                    if ($shi <= $keeplo[$tile] || $slo >= $keephi[$tile]) {
                        continue;
                    }
                    $spanbuf .= pack('eeV', $slo, $shi, $spanhead[$c]);
                    $spanhead[$c] = ++$spann;
                }
            }
        }
        unset($pos, $decal, $triangles, $keeplo, $keephi);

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
        $tilehi = $tilecols * $tilerows ? array_fill(0, $tilecols * $tilerows, -INF) : [];
        $tilelo = $tilecols * $tilerows ? array_fill(0, $tilecols * $tilerows, INF) : [];
        for ($c = 0; $c < $n; $c++) {
            $e = $soff[$c];
            $soff[$c] = count($sh);
            if ($e) {
                $entry = unpack('eh/Vn', $candbuf, ($e - 1) * 12);
                if (!$entry['n']) {
                    // One candidate (most cells): it is the cell's surface.
                    $sh[] = $entry['h'];
                    $e = 0;
                }
            }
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
            foreach (array_slice($groups, 0, self::MAX_GROUPS) as [$cells, $sx, $sz, $sy]) {
                $result['problems'][] = ['code' => 'unreached', 'cells' => $cells,
                    'centre' => [self::round2($sx / $cells), self::round2($sz / $cells)], 'y' => self::round2($sy / $cells)];
            }
        }
        if ($outside) {
            $result['problems'][] = ['code' => 'outsidewindow'];
        }
        $result['problems'] = array_merge($result['problems'], $content['problems'], $carried);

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
     * @return array [surfaces marked, sum of their cells' centre x, sum of their cells' centre z, sum of their heights]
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
        $sy = 0.0;
        $sz = 0.0;
        while ($stack) {
            $u = array_pop($stack);
            $c = array_pop($stack);
            $h = $sh[$u];
            $i = $c % $cols;
            $k = intdiv($c - $i, $cols);
            $filled++;
            $sx += $x0 + ($i + 0.5) * $cell;
            $sy += $h;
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
        return [$filled, $sx, $sz, $sy];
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
     * @return array ['positions' => float[] (x, y, z per vertex), 'indices' => int[]] (no normals: they all point up, and
     *     composer_walk::glb() writes none; leaving them out keeps a large floor's mesh within the memory target)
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
        return ['positions' => $positions, 'indices' => $indices];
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
