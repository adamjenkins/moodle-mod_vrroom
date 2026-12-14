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
 * Tests of the room composer's walk floor and safety pass on the server. The same fixtures (tests/fixtures/composer)
 * are run against the browser's copy by tests/js/composer_walk.test.mjs.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_vrroom\local\composer\composer_walk
 */
#[\PHPUnit\Framework\Attributes\CoversClass(composer_walk::class)]
final class composer_walk_test extends \advanced_testcase {
    /**
     * The default parts catalogue.
     *
     * @return array
     */
    private static function catalogue(): array {
        $file = __DIR__ . '/../../../environments/composer/catalogue.json';
        return json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * Every composer fixture, shared with the node tests.
     *
     * @return array fixture name => [absolute path]
     */
    public static function fixture_provider(): array {
        $cases = [];
        $files = glob(__DIR__ . '/../../fixtures/composer/*.json');
        sort($files);
        foreach ($files as $file) {
            $cases[basename($file, '.json')] = [$file];
        }
        return $cases;
    }

    /**
     * There are at least five fixtures.
     */
    public function test_fixture_count(): void {
        $this->assertGreaterThanOrEqual(5, count(self::fixture_provider()));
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
        $this->assertSame(0, strlen($glb) % 4);
        $chunk = unpack('Vlength/a4type', substr($glb, 12, 8));
        $this->assertSame('JSON', $chunk['type']);
        $this->assertSame(0, $chunk['length'] % 4);
        $json = json_decode(substr($glb, 20, $chunk['length']), true, 512, JSON_THROW_ON_ERROR);
        $bin = '';
        $offset = 20 + $chunk['length'];
        if ($offset < strlen($glb)) {
            $binchunk = unpack('Vlength', substr($glb, $offset, 4));
            $this->assertSame("BIN\0", substr($glb, $offset + 4, 4));
            $this->assertSame(0, $binchunk['length'] % 4);
            $bin = substr($glb, $offset + 8, $binchunk['length']);
        }
        return [$json, $bin];
    }

    /**
     * Each fixture gives the expected free and reached cells, problems and unreached places, and a valid walk.glb.
     *
     * @param string $file The fixture's path.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('fixture_provider')]
    public function test_fixture(string $file): void {
        $fixture = json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
        $catalogue = $fixture['catalogue'] === 'default' ? self::catalogue() : $fixture['catalogue'];
        $doc = $fixture['composition'];
        $expect = $fixture['expect'];

        $walk = composer_walk::walk($doc, $catalogue);
        $result = $walk['result'];
        $this->assertSame($expect['freeCount'], $result['freeCount'], 'freeCount');
        $this->assertSame($expect['reachedCount'], $result['reachedCount'], 'reachedCount');
        $this->assertSame($expect['problems'], array_column($result['problems'], 'code'), 'problems');
        $this->assertSame($result['reachedCount'], substr_count($result['reached'], '1'));
        $this->assertSame($result['cols'] * $result['rows'], strlen($result['reached']));
        if (isset($expect['placeProblems'])) {
            $places = composer_walk::place_problems($result, $doc['places']);
            $this->assertSame($expect['placeProblems'], array_column($places, 'name'), 'placeProblems');
            $this->assertSame(array_merge($result['problems'], $places), $walk['problems']);
        }

        // The same result through the separate calls.
        $floors = composer_walk::floors($doc, $catalogue);
        $boxes = composer_walk::obstacles($doc, $catalogue);
        $again = composer_walk::compute($floors, $boxes, $doc['places'][0]['position']);
        $this->assertSame($result['reached'], $again['reached']);

        // The walk mesh covers the reached cells, facing up.
        $mesh = composer_walk::walk_mesh($result, 0.0);
        $this->assertSame(0, count($mesh['indices']) % 6);
        $area = 0.0;
        $p = $mesh['positions'];
        for ($t = 0; $t < count($mesh['indices']); $t += 3) {
            [$a, $b, $c] = [$mesh['indices'][$t] * 3, $mesh['indices'][$t + 1] * 3, $mesh['indices'][$t + 2] * 3];
            $up = ($p[$b + 2] - $p[$a + 2]) * ($p[$c] - $p[$a]) - ($p[$b] - $p[$a]) * ($p[$c + 2] - $p[$a + 2]);
            $this->assertGreaterThan(0, $up);
            $area += $up / 2;
        }
        $this->assertEqualsWithDelta($result['reachedCount'] * composer_walk::CELL * composer_walk::CELL, $area, 1e-3);

        // The GLB parses: one node named walk, positions and 32-bit indices.
        [$json, $bin] = $this->parse_glb($walk['glb']);
        $this->assertCount(1, $json['nodes']);
        $this->assertSame('walk', $json['nodes'][0]['name']);
        if ($result['reachedCount'] > 0) {
            $this->assertSame(0, $json['nodes'][0]['mesh']);
            $primitive = $json['meshes'][0]['primitives'][0];
            $positions = $json['accessors'][$primitive['attributes']['POSITION']];
            $indices = $json['accessors'][$primitive['indices']];
            $this->assertSame(5126, $positions['componentType']);
            $this->assertSame(5125, $indices['componentType']);
            $this->assertSame(count($mesh['positions']) / 3, $positions['count']);
            $this->assertSame(count($mesh['indices']), $indices['count']);
            $this->assertCount(3, $positions['min']);
            $this->assertCount(3, $positions['max']);
            $this->assertSame($json['buffers'][0]['byteLength'], strlen($bin));
            $this->assertSame(0.0, (float) $json['materials'][0]['pbrMetallicRoughness']['metallicFactor']);
            foreach ($json['bufferViews'] as $view) {
                $this->assertSame(0, $view['byteOffset'] % 4);
                $this->assertLessThanOrEqual(strlen($bin), $view['byteOffset'] + $view['byteLength']);
            }
            $last = unpack('V', substr($bin, $json['bufferViews'][1]['byteOffset'] + 4 * ($indices['count'] - 1), 4))[1];
            $this->assertSame($mesh['indices'][count($mesh['indices']) - 1], $last);
        } else {
            $this->assertArrayNotHasKey('mesh', $json['nodes'][0]);
        }
    }

    /**
     * A part turned 90 degrees swaps its width and depth in plan.
     */
    public function test_rotation_swaps_width_and_depth(): void {
        $doc = ['levels' => [['y' => 0]], 'parts' => [['type' => 'table', 'x' => 1, 'z' => 2, 'w' => 2, 'd' => 0.8, 'rot' => 90]]];
        [$box] = composer_walk::obstacles($doc, self::catalogue());
        $this->assertEqualsWithDelta([0.6, 0.0, 1.0], $box['min'], 1e-9);
        $this->assertEqualsWithDelta([1.4, 0.75, 3.0], $box['max'], 1e-9);
    }

    /**
     * A hung sign and screen block the body band at their own height (as the room kit's safety pass sees them); floors
     * are not obstacles.
     */
    public function test_hung_sign_and_screen_are_obstacles_at_their_height(): void {
        $doc = ['parts' => [['type' => 'floor', 'x' => 0, 'z' => 0, 'w' => 4, 'd' => 4], ['type' => 'sign', 'x' => 0, 'z' => 0],
            ['type' => 'screen', 'x' => 0, 'z' => 0]]];
        $boxes = composer_walk::obstacles($doc, self::catalogue());
        $this->assertCount(2, $boxes);
        $this->assertEqualsWithDelta([1.6, 2.0], [$boxes[0]['min'][1], $boxes[0]['max'][1]], 1e-9);
        $this->assertEqualsWithDelta([1.15, 2.05], [$boxes[1]['min'][1], $boxes[1]['max'][1]], 1e-9);
    }

    /**
     * A door leaves the floor open to 2.1 m; a window leaves boxes below its sill and above its top.
     */
    public function test_openings(): void {
        $door = composer_walk::obstacles(['parts' => [['type' => 'wall', 'x1' => 0, 'z1' => 0, 'x2' => 4, 'z2' => 0,
            'openings' => [['kind' => 'door', 'at' => 2]]]]], self::catalogue());
        $this->assertCount(3, $door);
        $this->assertEqualsWithDelta([1.55, 2.1, -0.075], $door[1]['min'], 1e-9);
        $this->assertEqualsWithDelta([2.45, 2.6, 0.075], $door[1]['max'], 1e-9);
        $window = composer_walk::obstacles(['parts' => [['type' => 'wall', 'x1' => 0, 'z1' => 0, 'x2' => 0, 'z2' => 4,
            'openings' => [['kind' => 'window', 'at' => 2]]]]], self::catalogue());
        $this->assertCount(4, $window);
        $this->assertEqualsWithDelta(0.9, $window[1]['max'][1], 1e-9);
        $this->assertEqualsWithDelta(1.9, $window[2]['min'][1], 1e-9);
    }

    /**
     * A start off the floor is blocked, and an empty walk floor still makes a GLB with its one node.
     */
    public function test_start_off_the_floor(): void {
        $doc = ['levels' => [['y' => 0]], 'parts' => [['type' => 'floor', 'x' => 0, 'z' => 0, 'w' => 2, 'd' => 2]],
            'places' => [['kind' => 'start', 'name' => 'start', 'position' => [5, 0, 5]]]];
        $walk = composer_walk::walk($doc, self::catalogue());
        $this->assertSame(['startblocked', 'placeunreached'], array_column($walk['problems'], 'code'));
        $this->assertSame(0, $walk['result']['reachedCount']);
        [$json] = $this->parse_glb($walk['glb']);
        $this->assertSame('walk', $json['nodes'][0]['name']);
    }
}
