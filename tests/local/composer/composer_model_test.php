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
 * Tests of the room composer's uploaded model on the server: reading a .glb into world-space triangles, the walk floor
 * found from them, its mesh and walk.glb, snapping a height and the places' problems. The model-*.json fixtures
 * (tests/fixtures/composer) are run against the browser's copy by tests/js/composer_model.test.mjs; the GLB cases here
 * mirror that file's.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_vrroom\local\composer\composer_model
 */
#[\PHPUnit\Framework\Attributes\CoversClass(composer_model::class)]
final class composer_model_test extends \advanced_testcase {
    /**
     * Every model fixture, shared with the node tests.
     *
     * @return array fixture name => [absolute path]
     */
    public static function model_fixture_provider(): array {
        $cases = [];
        $files = glob(__DIR__ . '/../../fixtures/composer/model-*.json');
        sort($files);
        foreach ($files as $file) {
            $cases[basename($file, '.json')] = [$file];
        }
        return $cases;
    }

    /**
     * A model fixture by its name.
     *
     * @param string $name The name without "model-" and ".json".
     * @return array
     */
    private static function fixture(string $name): array {
        $file = __DIR__ . '/../../fixtures/composer/model-' . $name . '.json';
        return json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * The walk floor of a fixture.
     *
     * @param array $fixture The fixture.
     * @return array composer_model::walk()'s result.
     */
    private static function walk_fixture(array $fixture): array {
        return composer_model::walk(
            ['positions' => $fixture['positions'], 'decal' => $fixture['decal'] ?? []],
            $fixture['start']
        );
    }

    /**
     * A surface's height in a result (its string of float32).
     *
     * @param array $result composer_model::walk()'s result.
     * @param int $s The surface's index.
     * @return float
     */
    private static function surface_height(array $result, int $s): float {
        return unpack('g', $result['heights'], $s * 4)[1];
    }

    /**
     * Asserts two flat lists of numbers are equal within 1e-9.
     *
     * @param float[] $expected
     * @param float[] $actual
     * @param string $message
     * @return void
     */
    private function assert_numbers(array $expected, array $actual, string $message): void {
        $this->assertCount(count($expected), $actual, $message . ': length');
        foreach (array_values($expected) as $i => $v) {
            $this->assertEqualsWithDelta($v, $actual[$i], 1e-9, $message . ': [' . $i . ']');
        }
    }

    /**
     * Parse a GLB: its header, its JSON chunk and its binary chunk.
     *
     * @param string $glb
     * @return array [json array, binary string]
     */
    private function parse_glb(string $glb): array {
        $this->assertSame('glTF', substr($glb, 0, 4));
        $header = unpack('Vversion/Vlength', substr($glb, 4, 8));
        $this->assertSame(2, $header['version']);
        $this->assertSame(strlen($glb), $header['length']);
        $chunk = unpack('Vlength/a4type', substr($glb, 12, 8));
        $this->assertSame('JSON', $chunk['type']);
        $json = json_decode(substr($glb, 20, $chunk['length']), true, 512, JSON_THROW_ON_ERROR);
        $bin = '';
        $offset = 20 + $chunk['length'];
        if ($offset < strlen($glb)) {
            $binchunk = unpack('Vlength', substr($glb, $offset, 4));
            $this->assertSame("BIN\0", substr($glb, $offset + 4, 4));
            $bin = substr($glb, $offset + 8, $binchunk['length']);
        }
        return [$json, $bin];
    }

    /**
     * A GLB under construction: its JSON and its binary chunk.
     *
     * @return array ['json' => array, 'bin' => string]
     */
    private static function new_glb(): array {
        return [
            'json' => ['asset' => ['version' => '2.0'], 'scene' => 0, 'scenes' => [['nodes' => [0]]], 'nodes' => [],
                'meshes' => [], 'materials' => [], 'accessors' => [], 'bufferViews' => [], 'buffers' => [['byteLength' => 0]]],
            'bin' => '',
        ];
    }

    /**
     * Adds bytes to a GLB's binary chunk (4-byte aligned) as a bufferView.
     *
     * @param array $glb The GLB from new_glb(), changed.
     * @param string $bytes The bytes.
     * @param int|null $stride The bufferView's byteStride.
     * @return int The bufferView's index.
     */
    private static function add_view(array &$glb, string $bytes, ?int $stride = null): int {
        $view = ['buffer' => 0, 'byteOffset' => strlen($glb['bin']), 'byteLength' => strlen($bytes)];
        if ($stride) {
            $view['byteStride'] = $stride;
        }
        $glb['bin'] .= $bytes . str_repeat("\0", (4 - strlen($bytes) % 4) % 4);
        $glb['json']['buffers'][0]['byteLength'] = strlen($glb['bin']);
        $glb['json']['bufferViews'][] = $view;
        return count($glb['json']['bufferViews']) - 1;
    }

    /**
     * Adds an accessor.
     *
     * @param array $glb The GLB from new_glb(), changed.
     * @param array $accessor The accessor's JSON.
     * @return int Its index.
     */
    private static function add_accessor(array &$glb, array $accessor): int {
        $glb['json']['accessors'][] = $accessor;
        return count($glb['json']['accessors']) - 1;
    }

    /**
     * Adds a FLOAT VEC3 position accessor.
     *
     * @param array $glb The GLB from new_glb(), changed.
     * @param float[] $values x, y, z per vertex.
     * @return int The accessor's index.
     */
    private static function add_positions(array &$glb, array $values): int {
        $view = self::add_view($glb, pack('g*', ...$values));
        return self::add_accessor($glb, ['bufferView' => $view, 'componentType' => 5126, 'count' => intdiv(count($values), 3),
            'type' => 'VEC3']);
    }

    /**
     * Adds an index accessor.
     *
     * @param array $glb The GLB from new_glb(), changed.
     * @param int[] $values The indices.
     * @param int $type The component type: 5121, 5123 or 5125.
     * @return int The accessor's index.
     */
    private static function add_indices(array &$glb, array $values, int $type): int {
        $format = [5121 => 'C*', 5123 => 'v*', 5125 => 'V*'][$type];
        $view = self::add_view($glb, pack($format, ...$values));
        return self::add_accessor($glb, ['bufferView' => $view, 'componentType' => $type, 'count' => count($values),
            'type' => 'SCALAR']);
    }

    /**
     * Adds a mesh of primitives.
     *
     * @param array $glb The GLB from new_glb(), changed.
     * @param array $primitives The primitives' JSON.
     * @return int The mesh's index.
     */
    private static function add_mesh(array &$glb, array $primitives): int {
        $glb['json']['meshes'][] = ['primitives' => $primitives];
        return count($glb['json']['meshes']) - 1;
    }

    /**
     * The GLB's bytes: header, JSON chunk (padded with spaces), BIN chunk (padded with zeros).
     *
     * @param array $glb The GLB from new_glb().
     * @return string
     */
    private static function glb_bytes(array $glb): string {
        $text = json_encode($glb['json'], JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR);
        $text .= str_repeat(' ', (4 - strlen($text) % 4) % 4);
        $bin = $glb['bin'];
        $total = 12 + 8 + strlen($text) + ($bin === '' ? 0 : 8 + strlen($bin));
        $out = 'glTF' . pack('V', 2) . pack('V', $total) . pack('V', strlen($text)) . 'JSON' . $text;
        if ($bin !== '') {
            $out .= pack('V', strlen($bin)) . "BIN\0" . $bin;
        }
        return $out;
    }

    /**
     * A GLB with one triangle (0, 0, 0), (1, 0, 0), (0, 0, 1) on node 0, the node's other fields as given.
     *
     * @param array $node The node's fields (translation, rotation, scale, matrix).
     * @return string
     */
    private static function one_triangle(array $node): string {
        $glb = self::new_glb();
        $mesh = self::add_mesh($glb, [['attributes' => ['POSITION' => self::add_positions($glb, [0, 0, 0, 1, 0, 0, 0, 0, 1])]]]);
        $glb['json']['nodes'][] = array_merge(['mesh' => $mesh], $node);
        return self::glb_bytes($glb);
    }

    /**
     * The constants are the contract's.
     */
    public function test_constants(): void {
        $this->assertSame(35, composer_model::SLOPE);
        $this->assertSame(0.35, composer_model::STEP);
        $this->assertSame(0.05, composer_model::SAME);
        $this->assertSame(4, composer_model::LAYERS);
        $this->assertSame(0.8191520442889918, composer_model::MIN_NY);
        $this->assertSame(400000, composer_model::MAX_CELLS);
        $this->assertSame([0.05, 0.1, 0.15, 0.2], composer_model::CELLS);
        $this->assertSame(5.0, composer_model::MARGIN);
        $this->assertSame(10.0, composer_model::TALL);
        $this->assertSame(4.0, composer_model::GROUP_CELL);
        $this->assertSame(composer_walk::CELL, composer_model::CELL);
    }

    /**
     * There are at least nine model fixtures.
     */
    public function test_fixture_count(): void {
        $this->assertGreaterThanOrEqual(9, count(self::model_fixture_provider()));
    }

    /**
     * Each fixture gives the expected free and reached surfaces and problems, exactly as in the browser; the result's
     * strings are consistent; the mesh covers exactly the reached surfaces facing up; and walk.glb from it has one node
     * named walk.
     *
     * @param string $file The fixture's path.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('model_fixture_provider')]
    public function test_fixture(string $file): void {
        $fixture = json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
        $this->assertIsString($fixture['why']);
        $result = self::walk_fixture($fixture);
        $this->assertSame($fixture['expect']['freeCount'], $result['freeCount'], 'freeCount');
        $this->assertSame($fixture['expect']['reachedCount'], $result['reachedCount'], 'reachedCount');
        $codes = array_column($result['problems'], 'code');
        sort($codes);
        $expected = $fixture['expect']['problems'];
        sort($expected);
        $this->assertSame($expected, $codes, 'problems');

        $n = $result['cols'] * $result['rows'] * composer_model::LAYERS;
        $this->assertSame(composer_model::LAYERS, $result['layers']);
        $this->assertSame($n * 4, strlen($result['heights']));
        $this->assertSame($n, strlen($result['free']));
        $this->assertSame($n, strlen($result['reached']));
        $this->assertSame($result['freeCount'], substr_count($result['free'], '1'), 'free entries');
        $this->assertSame($result['reachedCount'], substr_count($result['reached'], '1'), 'reached entries');
        for ($s = 0; $s < $n; $s++) {
            if ($result['reached'][$s] === '1') {
                $this->assertSame('1', $result['free'][$s], 'a reached surface is free');
            }
            if ($result['free'][$s] === '1') {
                $this->assertTrue(is_finite(self::surface_height($result, $s)), 'a free surface has a height');
            }
        }

        // The mesh covers exactly the reached surfaces, every triangle facing up.
        $mesh = composer_model::walk_mesh($result);
        $p = $mesh['positions'];
        $area = 0.0;
        for ($t = 0; $t < count($mesh['indices']); $t += 3) {
            [$a, $b, $c] = [$mesh['indices'][$t] * 3, $mesh['indices'][$t + 1] * 3, $mesh['indices'][$t + 2] * 3];
            $up = ($p[$b + 2] - $p[$a + 2]) * ($p[$c] - $p[$a]) - ($p[$b] - $p[$a]) * ($p[$c + 2] - $p[$a + 2]);
            $this->assertGreaterThan(0, $up, 'triangle faces up');
            $area += $up / 2;
        }
        $this->assertEqualsWithDelta($result['reachedCount'] * $result['cell'] * $result['cell'], $area, 1e-3, 'area');
        foreach ($result['problems'] as $problem) {
            if ($problem['code'] === 'unreached') {
                $this->assertGreaterThanOrEqual(20, $problem['cells']);
                $this->assertCount(2, $problem['centre']);
            }
        }

        // The walk.glb: one node named walk, with the mesh when anything is reached.
        [$json, $bin] = $this->parse_glb(composer_walk::glb($mesh));
        $this->assertCount(1, $json['nodes']);
        $this->assertSame('walk', $json['nodes'][0]['name']);
        if ($result['reachedCount'] > 0) {
            $this->assertSame(0, $json['nodes'][0]['mesh']);
            $this->assertSame(intdiv(count($mesh['positions']), 3), $json['accessors'][0]['count']);
            $this->assertSame(count($mesh['indices']), $json['accessors'][1]['count']);
            $this->assertSame(count($mesh['positions']) * 4 + count($mesh['indices']) * 4, strlen($bin));
        } else {
            $this->assertArrayNotHasKey('mesh', $json['nodes'][0]);
        }
    }

    /**
     * The unreached ground of the two-storey model is one group, centred under it.
     */
    public function test_two_storey_group(): void {
        $result = self::walk_fixture(self::fixture('two-storey'));
        $groups = array_values(array_filter($result['problems'], fn($p) => $p['code'] === 'unreached'));
        $this->assertCount(1, $groups);
        $this->assertSame(4680, $groups[0]['cells']);
        // Columns 123..239: centres 4.175..9.975, mean 7.075; rows symmetric about z 0.
        $x = $groups[0]['centre'][0];
        $this->assertTrue(abs($x - 7.08) < 1e-9 || abs($x - 7.07) < 1e-9, 'x ' . $x);
        $this->assertLessThan(1e-9, abs($groups[0]['centre'][1]));
    }

    /**
     * Two triangles of a level quad facing up, from (x0, z0) to (x1, z1) at height y.
     *
     * @param float $x0
     * @param float $z0
     * @param float $x1
     * @param float $z1
     * @param float $y
     * @return float[] 18 coordinates.
     */
    private static function quad(float $x0, float $z0, float $x1, float $z1, float $y): array {
        return [$x0, $y, $z0, $x0, $y, $z1, $x1, $y, $z1, $x0, $y, $z0, $x1, $y, $z1, $x1, $y, $z0];
    }

    /**
     * An unreached part says its height: the ground group under the two-storey slab at 0, a lone slab at 3.
     */
    public function test_unreached_height(): void {
        $result = self::walk_fixture(self::fixture('two-storey'));
        $ground = array_values(array_filter($result['problems'], fn($p) => $p['code'] === 'unreached'))[0];
        $this->assertEqualsWithDelta(0.0, $ground['y'], 1e-9);
        // A 4 x 4 m floor at 0 with the start on it, and a 2 x 2 m slab 3 m up beside it that nothing leads to (a roof).
        $positions = array_merge(self::quad(-2, -2, 2, 2, 0), self::quad(4, -1, 6, 1, 3));
        $result = composer_model::walk(['positions' => $positions, 'decal' => []], [0, 0, 0]);
        $parts = array_values(array_filter($result['problems'], fn($p) => $p['code'] === 'unreached'));
        $this->assertCount(1, $parts);
        $this->assertSame(1600, $parts[0]['cells']);
        $this->assertEqualsWithDelta(3.0, $parts[0]['y'], 1e-9);
    }

    /**
     * read_glb: a translated node moves its triangle, and the bounds follow.
     */
    public function test_read_glb_translation(): void {
        $out = composer_model::read_glb(self::one_triangle(['translation' => [1, 2, 3]]));
        $this->assert_numbers([1, 2, 3, 2, 2, 3, 1, 2, 4], $out['triangles']['positions'], 'positions');
        $this->assertSame([0], $out['triangles']['decal']);
        $this->assertEquals(['min' => [1, 2, 3], 'max' => [2, 2, 4]], $out['bounds']);
        $this->assertSame([], $out['problems']);
    }

    /**
     * read_glb: translation, rotation and scale compose as T * R * S.
     */
    public function test_read_glb_trs(): void {
        $half = M_SQRT1_2;
        // A quarter turn about +y takes +x to -z and +z to +x.
        $out = composer_model::read_glb(self::one_triangle(['translation' => [0, 0, 5], 'rotation' => [0, $half, 0, $half],
            'scale' => [2, 2, 2]]));
        $this->assert_numbers([0, 0, 5, 0, 0, 3, 2, 0, 5], $out['triangles']['positions'], 'positions');
    }

    /**
     * read_glb: a node matrix is column-major.
     */
    public function test_read_glb_matrix(): void {
        $out = composer_model::read_glb(self::one_triangle(['matrix' => [2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 10, 20, 30, 1]]));
        $this->assert_numbers([10, 20, 30, 12, 20, 30, 10, 20, 34], $out['triangles']['positions'], 'positions');
    }

    /**
     * read_glb: a child is placed in its transformed parent (world = parent * local).
     */
    public function test_read_glb_child(): void {
        $glb = self::new_glb();
        $mesh = self::add_mesh($glb, [['attributes' => ['POSITION' => self::add_positions($glb, [0, 0, 0, 1, 0, 0, 0, 0, 1])]]]);
        $glb['json']['nodes'][] = ['translation' => [10, 0, 0], 'scale' => [2, 2, 2], 'children' => [1]];
        $glb['json']['nodes'][] = ['translation' => [0, 1, 0], 'mesh' => $mesh];
        $out = composer_model::read_glb(self::glb_bytes($glb));
        $this->assert_numbers([10, 2, 0, 12, 2, 0, 10, 2, 2], $out['triangles']['positions'], 'positions');
    }

    /**
     * read_glb: UNSIGNED_SHORT, UNSIGNED_INT and UNSIGNED_BYTE indices, and a primitive with none.
     */
    public function test_read_glb_indices(): void {
        $quad = [0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1];
        $expected = [0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1];
        foreach ([5123, 5125, 5121] as $type) {
            $glb = self::new_glb();
            $mesh = self::add_mesh($glb, [['attributes' => ['POSITION' => self::add_positions($glb, $quad)],
                'indices' => self::add_indices($glb, [0, 1, 2, 2, 1, 3], $type), 'mode' => 4]]);
            $glb['json']['nodes'][] = ['mesh' => $mesh];
            $out = composer_model::read_glb(self::glb_bytes($glb));
            $this->assert_numbers($expected, $out['triangles']['positions'], 'indices of type ' . $type);
            $this->assertCount(2, $out['triangles']['decal']);
        }
        $glb = self::new_glb();
        $mesh = self::add_mesh($glb, [['attributes' => ['POSITION' => self::add_positions($glb, $expected)]]]);
        $glb['json']['nodes'][] = ['mesh' => $mesh];
        $this->assert_numbers(
            $expected,
            composer_model::read_glb(self::glb_bytes($glb))['triangles']['positions'],
            'no indices'
        );
    }

    /**
     * read_glb: a quantized, normalized SHORT position accessor with a byteStride, under a node scale.
     */
    public function test_read_glb_quantized(): void {
        $glb = self::new_glb();
        // Three vertices of 3 shorts each, padded to 8 bytes per vertex.
        $view = self::add_view($glb, pack('v*', 32767, 0, 0, 0, 0, 32767, 0, 0, 0, 0, -32767, 0), 8);
        $position = self::add_accessor($glb, ['bufferView' => $view, 'componentType' => 5122, 'normalized' => true,
            'count' => 3, 'type' => 'VEC3']);
        $mesh = self::add_mesh($glb, [['attributes' => ['POSITION' => $position]]]);
        $glb['json']['nodes'][] = ['mesh' => $mesh, 'scale' => [0.5, 0.5, 0.5]];
        $out = composer_model::read_glb(self::glb_bytes($glb));
        $this->assert_numbers([0.5, 0, 0, 0, 0.5, 0, 0, 0, -0.5], $out['triangles']['positions'], 'positions');
        $this->assertSame([], $out['problems']);
    }

    /**
     * read_glb: a primitive of lines (mode 1) is skipped without a problem.
     */
    public function test_read_glb_lines_skipped(): void {
        $glb = self::new_glb();
        $lines = self::add_positions($glb, [0, 0, 0, 5, 5, 5, 6, 6, 6]);
        $tris = self::add_positions($glb, [0, 0, 0, 1, 0, 0, 0, 0, 1]);
        $mesh = self::add_mesh($glb, [['attributes' => ['POSITION' => $lines], 'mode' => 1],
            ['attributes' => ['POSITION' => $tris]]]);
        $glb['json']['nodes'][] = ['mesh' => $mesh];
        $out = composer_model::read_glb(self::glb_bytes($glb));
        $this->assert_numbers([0, 0, 0, 1, 0, 0, 0, 0, 1], $out['triangles']['positions'], 'positions');
        $this->assertSame([], $out['problems']);
    }

    /**
     * read_glb: sparse accessors and a missing bufferView skip their primitives with one unreadable problem.
     */
    public function test_read_glb_unreadable_primitives(): void {
        $glb = self::new_glb();
        $good = self::add_positions($glb, [0, 0, 0, 1, 0, 0, 0, 0, 1]);
        $sparse = self::add_positions($glb, [0, 0, 0, 2, 0, 0, 0, 0, 2]);
        $glb['json']['accessors'][$sparse]['sparse'] = ['count' => 1,
            'indices' => ['bufferView' => 0, 'componentType' => 5123], 'values' => ['bufferView' => 0]];
        $noview = self::add_accessor($glb, ['componentType' => 5126, 'count' => 3, 'type' => 'VEC3']);
        $mesh = self::add_mesh($glb, [['attributes' => ['POSITION' => $sparse]], ['attributes' => ['POSITION' => $good]],
            ['attributes' => ['POSITION' => $noview]]]);
        $glb['json']['nodes'][] = ['mesh' => $mesh];
        $out = composer_model::read_glb(self::glb_bytes($glb));
        $this->assert_numbers([0, 0, 0, 1, 0, 0, 0, 0, 1], $out['triangles']['positions'], 'positions');
        $this->assertSame([['code' => 'unreadable']], $out['problems']);
    }

    /**
     * read_glb: a triangle whose material is named decal-* is marked.
     */
    public function test_read_glb_decal(): void {
        $glb = self::new_glb();
        $glb['json']['materials'] = [['name' => 'decal-poster'], ['name' => 'wall']];
        $a = self::add_positions($glb, [0, 0, 0, 1, 0, 0, 0, 0, 1]);
        $b = self::add_positions($glb, [0, 1, 0, 1, 1, 0, 0, 1, 1]);
        $mesh = self::add_mesh($glb, [['attributes' => ['POSITION' => $a], 'material' => 0],
            ['attributes' => ['POSITION' => $b], 'material' => 1], ['attributes' => ['POSITION' => $a]]]);
        $glb['json']['nodes'][] = ['mesh' => $mesh];
        $this->assertSame([1, 0, 0], composer_model::read_glb(self::glb_bytes($glb))['triangles']['decal']);
    }

    /**
     * read_glb: bytes that are not a GLB are unreadable, and the walk carries that over.
     */
    public function test_read_glb_not_a_glb(): void {
        $out = composer_model::read_glb('not a glb at all, not at all');
        $this->assertSame([], $out['triangles']['positions']);
        $this->assertEquals(['min' => [0, 0, 0], 'max' => [0, 0, 0]], $out['bounds']);
        $this->assertSame([['code' => 'unreadable']], $out['problems']);
        $this->assertSame(
            ['startblocked', 'unreadable'],
            array_column(composer_model::walk($out, [0, 0, 0])['problems'], 'code')
        );
    }

    /**
     * A GLB read on the server walks the same as its triangles.
     */
    public function test_glb_walks_like_its_triangles(): void {
        $fixture = self::fixture('wall-gap');
        $glb = self::new_glb();
        $mesh = self::add_mesh($glb, [['attributes' => ['POSITION' => self::add_positions($glb, $fixture['positions'])]]]);
        $glb['json']['nodes'][] = ['mesh' => $mesh];
        $result = composer_model::walk(composer_model::read_glb(self::glb_bytes($glb)), $fixture['start']);
        $this->assertSame($fixture['expect']['freeCount'], $result['freeCount']);
        $this->assertSame($fixture['expect']['reachedCount'], $result['reachedCount']);
    }

    /**
     * height_at snaps to the reached surface nearest the hint.
     */
    public function test_height_at(): void {
        $result = self::walk_fixture(self::fixture('two-storey'));
        $this->assertEquals(0, composer_model::height_at($result, -1, 0, 5), 'the ground is the only surface there');
        $this->assertEquals(3, composer_model::height_at($result, 8, 0, 0), 'the ground under the slab is not reached');
        // The x 3.01 is in column 100 (centre 3.025), ramp j 60: 0.0075 + 0.025 * 60.
        $this->assertEqualsWithDelta(1.5075, composer_model::height_at($result, 3.01, 0, 1.5), 1e-6, 'on the ramp');
        // The x 1.01 is in column 60 (centre 1.025, ramp j 20, 0.5075); the ground there is not free.
        $this->assertEqualsWithDelta(
            0.5075,
            composer_model::height_at($result, 1.01, 0, 0),
            1e-6,
            'the ramp, though the hint is the ground'
        );
        $this->assertNull(composer_model::height_at($result, 50, 0, 0), 'off the grid');
        $steps = self::walk_fixture(self::fixture('steps'));
        $this->assertNull(composer_model::height_at($steps, 2.0, 0, 0.7), 'the upper step is not reached');
        $this->assertEqualsWithDelta(0.3, composer_model::height_at($steps, 0.5, 0, 0), 1e-6, 'the middle step');
        $this->assertEqualsWithDelta(0.3, composer_model::height_at($steps, 0.5, 0, null), 1e-6, 'no hint: the highest');
    }

    /**
     * walk_mesh: one quad per row on a flat floor, two where a row has two heights, one per cell along a ramp.
     */
    public function test_walk_mesh_runs(): void {
        $flat = composer_model::walk_mesh(self::walk_fixture(self::fixture('flat-floor')));
        $this->assertCount(80 * 6, $flat['indices'], 'one quad per row');
        $this->assertCount(80 * 12, $flat['positions']);
        $this->assertArrayNotHasKey('normals', $flat, 'walk.glb has no normals: they would only cost memory');
        for ($v = 1; $v < count($flat['positions']); $v += 3) {
            $this->assertEquals(0, $flat['positions'][$v]);
        }
        $steps = composer_model::walk_mesh(self::walk_fixture(self::fixture('steps')));
        $this->assertCount(2 * 40 * 6, $steps['indices'], 'the lower floor and the middle step in each of 40 rows');
        $heights = [];
        for ($v = 1; $v < count($steps['positions']); $v += 3) {
            $heights[(string) round($steps['positions'][$v], 3)] = true;
        }
        $heights = array_keys($heights);
        sort($heights);
        $this->assertEquals(['0', '0.3'], array_map('strval', $heights));
        // The ramp of the two-storey model changes height every cell: a quad per ramp cell.
        $storey = composer_model::walk_mesh(self::walk_fixture(self::fixture('two-storey')));
        // Per row: the ground run (i 0..39), 120 ramp cells (the merged 40..41 too), the slab run (160..239).
        $this->assertCount((1 + 120 + 1) * 40 * 6, $storey['indices']);
    }

    /**
     * place_problems: a seat by its approach, a zone by its centre, a spot by position, screens not at all (they hang
     * above the floor).
     */
    public function test_place_problems(): void {
        $result = self::walk_fixture(self::fixture('steps'));
        $places = [
            ['kind' => 'start', 'name' => 'start', 'position' => [-1, 0, 0]],
            ['kind' => 'seat', 'name' => 'seat_ok', 'position' => [2, 0.7, 0], 'approach' => [0.5, 0.3, 0]],
            ['kind' => 'seat', 'name' => 'seat_up', 'position' => [0.5, 0.3, 0], 'approach' => [2, 0.7, 0]],
            ['kind' => 'zone', 'name' => 'zone_low', 'min' => [-1.5, 0, -0.5], 'max' => [-0.5, 2, 0.5]],
            ['kind' => 'zone', 'name' => 'zone_up', 'min' => [1.8, 0.7, -0.5], 'max' => [2.4, 2.7, 0.5]],
            ['kind' => 'screen', 'name' => 'screen_low', 'position' => [-1, 0, 0.5]],
            ['kind' => 'screen', 'name' => 'screen_high', 'position' => [-1, 1.6, 0.5]],
            ['kind' => 'spot', 'name' => 'spot_on_step', 'position' => [-1, 0.3, 0]],
            ['kind' => 'pa', 'name' => 'pa_off', 'position' => [9, 0, 0]],
            ['kind' => 'other', 'name' => 'ignored', 'position' => [9, 0, 0]],
        ];
        $expected = array_map(
            fn($name) => ['code' => 'placeunreached', 'name' => $name],
            ['seat_up', 'zone_up', 'pa_off']
        );
        $this->assertSame($expected, composer_model::place_problems($result, $places));
    }

    /**
     * grid_for: the first cell size at which the plan fits MAX_CELLS, and a window past the last.
     */
    public function test_grid_for(): void {
        $small = composer_model::grid_for(['min' => [-2, 0, -2], 'max' => [2, 1, 2]], [0, 0, 0]);
        $this->assertSame(0.05, $small['cell']);
        $this->assertFalse($small['cut']);
        $this->assertGreaterThanOrEqual(80, $small['cols']);
        $this->assertLessThanOrEqual(81, $small['cols']);

        // The campsite's walk floor, 84 x 98 m: too many cells at 0.05 and 0.1 m, fits at 0.15 m (about 560 x 654).
        $campsite = composer_model::grid_for(['min' => [-42, 0, -49], 'max' => [42, 5, 49]], null);
        $this->assertSame(0.15, $campsite['cell']);
        $this->assertFalse($campsite['cut']);

        // 120 x 120 m: 600 x 600 cells at 0.2 m.
        $large = composer_model::grid_for(['min' => [0, 0, 0], 'max' => [120, 5, 120]], null);
        $this->assertSame(0.2, $large['cell']);
        $this->assertFalse($large['cut']);
        $this->assertLessThanOrEqual(composer_model::MAX_CELLS, $large['cols'] * $large['rows']);

        // Larger still: a square window of floor(sqrt(MAX_CELLS)) cells a side, the start inside it.
        $huge = composer_model::grid_for(['min' => [-150, 0, -150], 'max' => [150, 5, 150]], [100, 0, -100]);
        $this->assertSame(0.2, $huge['cell']);
        $this->assertTrue($huge['cut']);
        $this->assertSame(632, $huge['cols']);
        $this->assertSame(632, $huge['rows']);
        $this->assertGreaterThanOrEqual(-150.2, $huge['origin'][0]);
        $this->assertLessThanOrEqual(100, $huge['origin'][0]);
        $this->assertGreaterThan(100, $huge['origin'][0] + 632 * 0.2);
        $this->assertLessThanOrEqual(-100, $huge['origin'][1]);
        $this->assertGreaterThan(-100, $huge['origin'][1] + 632 * 0.2);

        // A long strip: the narrow axis is kept whole, the long one gets the rest.
        $strip = composer_model::grid_for(['min' => [0, 0, 0], 'max' => [0.4, 1, 500000]], [0.2, 0, 250000]);
        $this->assertTrue($strip['cut']);
        $this->assertSame(2, $strip['cols']);
        $this->assertSame(200000, $strip['rows']);
    }

    /**
     * A model too large for MAX_CELLS at 0.2 m is walked in a window around the start, and floor beyond it is reported
     * once as outsidewindow, a notice.
     */
    public function test_outside_window(): void {
        // A 4 x 4 m floor around the start, and a walkable triangle 300 m away.
        $positions = [
            -2, 0, -2, -2, 0, 2, 2, 0, -2,
            2, 0, -2, -2, 0, 2, 2, 0, 2,
            299, 0, 299, 299, 0, 300, 300, 0, 299,
        ];
        $result = composer_model::walk(['positions' => $positions, 'decal' => [0, 0, 0]], [0, 0, 0]);
        $this->assertSame(0.2, $result['cell']);
        $this->assertSame(632, $result['cols']);
        $this->assertSame(632, $result['rows']);
        // Cell centres 0.1 m off the cell edges: 20 x 20 inside the floor, whichever cell -2 falls in.
        $this->assertSame(400, $result['freeCount']);
        $this->assertSame(400, $result['reachedCount']);
        $this->assertSame(['outsidewindow'], array_column($result['problems'], 'code'));
    }

    /**
     * Add a quad as two triangles (a, b, c and a, c, d) to a list of positions.
     *
     * @param array $positions The positions, appended to.
     * @param float[] $a
     * @param float[] $b
     * @param float[] $c
     * @param float[] $d
     */
    private static function add_quad(array &$positions, array $a, array $b, array $c, array $d): void {
        array_push($positions, ...$a, ...$b, ...$c, ...$a, ...$c, ...$d);
    }

    /**
     * Add a walkable ground at y 0, facing up.
     *
     * @param array $positions The positions, appended to.
     * @param float $x0
     * @param float $z0
     * @param float $x1
     * @param float $z1
     */
    private static function add_ground(array &$positions, float $x0, float $z0, float $x1, float $z1): void {
        self::add_quad($positions, [$x0, 0, $z0], [$x0, 0, $z1], [$x1, 0, $z1], [$x1, 0, $z0]);
    }

    /**
     * Add a wall 3 m high from one plan point to another (a vertical plane).
     *
     * @param array $positions The positions, appended to.
     * @param float $xa
     * @param float $za
     * @param float $xb
     * @param float $zb
     * @param float $y0 Its bottom.
     * @param float $y1 Its top.
     */
    private static function add_wall(
        array &$positions,
        float $xa,
        float $za,
        float $xb,
        float $zb,
        float $y0 = 0.0,
        float $y1 = 3.0
    ): void {
        self::add_quad($positions, [$xa, $y0, $za], [$xb, $y0, $zb], [$xb, $y1, $zb], [$xa, $y1, $za]);
    }

    /**
     * Add a square building of four 3 m walls, with a 1.2 m door in the middle of its east or west wall.
     *
     * @param array $positions The positions, appended to.
     * @param float $x0 Its west wall.
     * @param float $z0 Its south wall.
     * @param float $size Its side.
     * @param string $door 'east' or 'west'.
     */
    private static function add_building(array &$positions, float $x0, float $z0, float $size, string $door): void {
        $x1 = $x0 + $size;
        $z1 = $z0 + $size;
        $zm = $z0 + $size / 2;
        self::add_wall($positions, $x0, $z0, $x1, $z0);
        self::add_wall($positions, $x0, $z1, $x1, $z1);
        foreach ([[$x0, 'west'], [$x1, 'east']] as [$x, $side]) {
            if ($side === $door) {
                self::add_wall($positions, $x, $z0, $x, $zm - 0.6);
                self::add_wall($positions, $x, $zm + 0.6, $x, $z1);
            } else {
                self::add_wall($positions, $x, $z0, $x, $z1);
            }
        }
    }

    /**
     * Add a ring of 24 vertical panels round a plan point, as a sky's rim.
     *
     * @param array $positions The positions, appended to.
     * @param float $cx
     * @param float $cz
     * @param float $radius
     * @param float $y0 Its bottom.
     * @param float $y1 Its top.
     */
    private static function add_ring(array &$positions, float $cx, float $cz, float $radius, float $y0, float $y1): void {
        for ($s = 0; $s < 24; $s++) {
            $a = 2 * M_PI * $s / 24;
            $b = 2 * M_PI * ($s + 1) / 24;
            self::add_wall(
                $positions,
                $cx + $radius * cos($a),
                $cz + $radius * sin($a),
                $cx + $radius * cos($b),
                $cz + $radius * sin($b),
                $y0,
                $y1
            );
        }
    }

    /**
     * The codes of a result's problems.
     *
     * @param array $result walk()'s or content_bounds()'s result.
     * @return string[]
     */
    private static function codes(array $result): array {
        return array_column($result['problems'], 'code');
    }

    /**
     * Two buildings 40 m apart on one walkable ground, the start in one: when both fit at the start's cell size, both
     * are in the grid and the other is walked to through the doors (stage 3 follow-up 1: no building dropped silently).
     */
    public function test_two_buildings_both_in_grid(): void {
        $positions = [];
        self::add_ground($positions, -20, -20, 80, 20);
        self::add_building($positions, 0, -3, 6, 'east');
        self::add_building($positions, 46, -3, 6, 'west');
        $triangles = ['positions' => $positions, 'decal' => []];
        $start = [3, 0, 0];

        $bounds = composer_model::content_bounds($triangles, $start);
        $this->assertSame([], $bounds['problems']);
        // Both buildings (x 0..52, z -3..3) and 5 m round them.
        $this->assert_numbers([-5, -8], $bounds['min'], 'min');
        $this->assert_numbers([57, 8], $bounds['max'], 'max');

        $result = composer_model::walk($triangles, $start);
        $this->assertSame(0.05, $result['cell']);
        $this->assertLessThanOrEqual(composer_model::MAX_CELLS, $result['cols'] * $result['rows']);
        $this->assertNotContains('outsidecontent', self::codes($result));
        $this->assertNotContains('startblocked', self::codes($result));
        // Inside the other building, through both doors.
        $this->assertSame(0.0, composer_model::height_at($result, 49, 0, 0));
    }

    /**
     * Two buildings 40 m apart on one walkable ground, the start in one: when the other does not fit at the start's
     * cell size, it is named in an outsidecontent notice (its centre and size) instead; the floor just outside the
     * start's door is walkable (the margin). With no start, the group of the most faces is covered (the first on a tie).
     */
    public function test_two_buildings_other_named(): void {
        $positions = [];
        self::add_ground($positions, -20, -20, 80, 20);
        self::add_building($positions, 0, -5, 10, 'east');
        self::add_building($positions, 50, -5, 10, 'west');
        $triangles = ['positions' => $positions, 'decal' => []];
        $notice = ['code' => 'outsidecontent', 'centre' => [55.0, 0.0], 'size' => [10.0, 10.0]];

        $bounds = composer_model::content_bounds($triangles, [5, 0, 0]);
        $this->assertSame([$notice], $bounds['problems']);
        $this->assert_numbers([-5, -10], $bounds['min'], 'min');
        $this->assert_numbers([15, 10], $bounds['max'], 'max');

        $result = composer_model::walk($triangles, [5, 0, 0]);
        $this->assertSame(0.05, $result['cell']);
        $this->assertSame([$notice], array_values(array_filter(
            $result['problems'],
            fn($p) => $p['code'] === 'outsidecontent'
        )));
        $this->assertSame(0.0, composer_model::height_at($result, 12, 0, 0), 'outside the door');
        $this->assertNull(composer_model::height_at($result, 55, 0, 0), 'the other building is off the grid');

        $nostart = composer_model::content_bounds($triangles, null);
        $this->assertSame([$notice], $nostart['problems']);
        $this->assert_numbers([-5, -10], $nostart['min'], 'min with no start');
        $this->assert_numbers([15, 10], $nostart['max'], 'max with no start');
    }

    /**
     * What surrounds a building does not widen the grid: a 500 m ground plane (walkable, not content) and a 300 m sky
     * ring, whether it hangs above (scenery, above TALL) or reaches down through the ground like a sky dome's rim (a
     * group round the content: neither covered nor reported).
     *
     * @return array [name => [ring bottom, ring top]]
     */
    public static function sky_ring_provider(): array {
        return ['above' => [50.0, 80.0], 'down to the ground' => [-30.0, 35.0]];
    }

    /**
     * A sky ring and a 500 m ground plane do not widen the grid.
     *
     * @param float $y0 The ring's bottom.
     * @param float $y1 The ring's top.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('sky_ring_provider')]
    public function test_sky_ring_and_ground_do_not_widen_grid(float $y0, float $y1): void {
        $positions = [];
        self::add_ground($positions, -250, -250, 250, 250);
        self::add_building($positions, 0, -5, 10, 'east');
        self::add_ring($positions, 5, 0, 150, $y0, $y1);
        $triangles = ['positions' => $positions, 'decal' => []];

        $bounds = composer_model::content_bounds($triangles, [5, 0, 0]);
        $this->assertSame([], $bounds['problems']);
        $this->assert_numbers([-5, -10], $bounds['min'], 'min');
        $this->assert_numbers([15, 10], $bounds['max'], 'max');

        $result = composer_model::walk($triangles, [5, 0, 0]);
        $this->assertSame(0.05, $result['cell']);
        $this->assertLessThanOrEqual(401, $result['cols']);
        $this->assertLessThanOrEqual(401, $result['rows']);
        $this->assertNotContains('outsidecontent', self::codes($result));
        $this->assertNotContains('outsidewindow', self::codes($result));
        $this->assertNotContains('startblocked', self::codes($result));
    }
}
