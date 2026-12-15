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
            if (str_starts_with(basename($file), 'model-')) {
                // The uploaded-model fixtures (stage 3) have no composition: composer_model_test reads them.
                continue;
            }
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
     * The level indices with at least one reached cell in their level's layer, sorted.
     *
     * @param array $result composer_walk::compute()'s result.
     * @return int[]
     */
    private static function reached_levels(array $result): array {
        $levels = [];
        foreach ($result['layers'] as $layer) {
            if ($layer['kind'] === 'level' && strpos($layer['reached'], '1') !== false) {
                $levels[] = $layer['level'];
            }
        }
        sort($levels);
        return $levels;
    }

    /**
     * The number of flights with at least one reached cell.
     *
     * @param array $result composer_walk::compute()'s result.
     * @return int
     */
    private static function flights_reached(array $result): int {
        $count = 0;
        foreach ($result['layers'] as $layer) {
            if ($layer['kind'] === 'flight' && strpos($layer['reached'], '1') !== false) {
                $count++;
            }
        }
        return $count;
    }

    /**
     * The codes of a walk's problems other than places, sorted: the walk floor's own and the stairs'.
     *
     * @param array $walk composer_walk::walk()'s result.
     * @return string[]
     */
    private static function problem_codes(array $walk): array {
        $codes = array_values(array_filter(array_column($walk['problems'], 'code'), fn($c) => $c !== 'placeunreached'));
        sort($codes);
        return $codes;
    }

    /**
     * Each fixture gives the expected free and reached cells, problems and unreached places, the levels and flights
     * reached, and a valid walk.glb. An expectation the fixture does not give is not checked.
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
        if (array_key_exists('freeCount', $expect)) {
            $this->assertSame($expect['freeCount'], $result['freeCount'], 'freeCount');
        }
        if (array_key_exists('reachedCount', $expect)) {
            $this->assertSame($expect['reachedCount'], $result['reachedCount'], 'reachedCount');
        }
        if (array_key_exists('problems', $expect)) {
            $expected = $expect['problems'];
            sort($expected);
            $this->assertSame($expected, self::problem_codes($walk), 'problems');
        }
        if (array_key_exists('reachedLevels', $expect)) {
            $this->assertSame($expect['reachedLevels'], self::reached_levels($result), 'reachedLevels');
        }
        if (array_key_exists('flightsReached', $expect)) {
            $this->assertSame($expect['flightsReached'], self::flights_reached($result), 'flightsReached');
        }
        $reached = 0;
        foreach ($result['layers'] as $layer) {
            $this->assertSame($result['cols'] * $result['rows'], strlen($layer['reached']));
            $reached += substr_count($layer['reached'], '1');
        }
        $this->assertSame($result['reachedCount'], $reached);
        $this->assertSame($result['cols'] * $result['rows'], strlen($result['reached']));
        $places = composer_walk::place_problems($result, $doc['places']);
        if (array_key_exists('placeProblems', $expect)) {
            $this->assertSame($expect['placeProblems'], array_column($places, 'name'), 'placeProblems');
        }
        // The shared seat rule (the owner's, 2026-12-15): settle_seats() as settleSeats() in the browser.
        $settled = composer_walk::settle_seats($result, $doc['places']);
        if (array_key_exists('settledApproaches', $expect)) {
            foreach ($expect['settledApproaches'] as $name => $approach) {
                $seat = array_values(array_filter($settled, fn($p) => ($p['name'] ?? null) === $name))[0];
                $this->assertSame(
                    array_map('floatval', $approach),
                    array_map('floatval', $seat['approach']),
                    "settled approach of $name"
                );
            }
        }
        $placessettled = composer_walk::place_problems($result, $settled);
        if (array_key_exists('settledPlaceProblems', $expect)) {
            $this->assertSame($expect['settledPlaceProblems'], array_column($placessettled, 'name'), 'settledPlaceProblems');
        }
        $stairs = composer_walk::stair_problems($doc, $catalogue, $result);
        $this->assertSame(array_merge($result['problems'], $stairs, $placessettled), $walk['problems']);

        // The same result through the separate calls.
        $surfaces = composer_walk::surfaces($doc, $catalogue);
        $boxes = composer_walk::obstacles($doc, $catalogue);
        $start = null;
        foreach ($doc['places'] as $place) {
            if ($place['kind'] === 'start') {
                $start = $place['position'];
            }
        }
        $again = composer_walk::compute($surfaces, $boxes, $start);
        $this->assertSame($result['reached'], $again['reached']);
        $this->assertSame(array_column($result['layers'], 'reached'), array_column($again['layers'], 'reached'));

        // The walk mesh covers the reached cells, facing up.
        $mesh = composer_walk::walk_mesh($result);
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
     * A hung sign and screen block the body band at their own height (as the room kit's safety pass sees them); a floor
     * is a slab owned by its level, so it is no obstacle to that level.
     */
    public function test_hung_sign_and_screen_are_obstacles_at_their_height(): void {
        $doc = ['parts' => [['type' => 'floor', 'x' => 0, 'z' => 0, 'w' => 4, 'd' => 4], ['type' => 'sign', 'x' => 0, 'z' => 0],
            ['type' => 'screen', 'x' => 0, 'z' => 0]]];
        $all = composer_walk::obstacles($doc, self::catalogue());
        $this->assertCount(3, $all);
        $this->assertSame('level:0', $all[0]['owner']);
        $this->assertEqualsWithDelta([-2.0, -0.1, -2.0], $all[0]['min'], 1e-9);
        $this->assertEqualsWithDelta([2.0, 0.0, 2.0], $all[0]['max'], 1e-9);
        $boxes = array_values(array_filter($all, fn($b) => !isset($b['owner'])));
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

    /**
     * A composition with a ground floor and an upper floor 3 m up, both 6 x 12 m, and a flight between them.
     *
     * @param float $z Where the flight stands along z (its centre).
     * @param float $upper The upper level's y.
     * @return array The composition.
     */
    private static function two_levels(float $z = 0.0, float $upper = 3.0): array {
        return [
            'schema' => 'vrroom-composer/1',
            'id' => 'two-levels',
            'title' => 'Two levels',
            'levels' => [['name' => 'ground', 'y' => 0], ['name' => 'upstairs', 'y' => $upper]],
            'parts' => [
                ['type' => 'floor', 'level' => 0, 'x' => 0, 'z' => 0, 'w' => 6, 'd' => 12, 'rot' => 0],
                ['type' => 'floor', 'level' => 1, 'x' => 0, 'z' => 0, 'w' => 6, 'd' => 12, 'rot' => 0],
                ['type' => 'stairs', 'level' => 0, 'to' => 1, 'x' => 0, 'z' => $z, 'rot' => 0],
            ],
            'places' => [
                ['kind' => 'start', 'name' => 'start', 'position' => [0, 0, -4.5], 'yaw' => 0],
                ['kind' => 'spot', 'name' => 'upstairs', 'position' => [2, $upper, 4]],
            ],
        ];
    }

    /**
     * A flight rising 3 m has 17 risers (ceil(3 / 0.18)) and is 5.1 m long, its foot and head either side of its centre
     * along the way it faces; turned a quarter, it rises along +x.
     */
    public function test_flight_size(): void {
        $doc = self::two_levels();
        [$flight] = composer_walk::stairs_of($doc, self::catalogue());
        $this->assertSame(17, $flight['n']);
        $this->assertEqualsWithDelta(5.1, $flight['len'], 1e-9);
        $this->assertEqualsWithDelta(3.0 / 17, $flight['rise'], 1e-12);
        $this->assertSame('stairs_1', $flight['name']);
        $this->assertSame(2, $flight['part']);
        $this->assertEqualsWithDelta(1.2, $flight['w'], 1e-9);
        $this->assertEqualsWithDelta([0.0, -2.55], $flight['foot'], 1e-9);
        $this->assertEqualsWithDelta([0.0, 2.55], $flight['head'], 1e-9);
        $this->assertEqualsWithDelta([-0.6, -2.55], $flight['rect']['min'], 1e-9);
        $this->assertEqualsWithDelta([0.6, 2.55], $flight['rect']['max'], 1e-9);

        $doc['parts'][2]['rot'] = 90;
        $doc['parts'][2]['w'] = 2;
        [$turned] = composer_walk::stairs_of($doc, self::catalogue());
        $this->assertEqualsWithDelta([-2.55, 0.0], $turned['foot'], 1e-9);
        $this->assertEqualsWithDelta([2.55, 0.0], $turned['head'], 1e-9);
        $this->assertEqualsWithDelta([-2.55, -1.0], $turned['rect']['min'], 1e-9);
        $this->assertEqualsWithDelta([2.55, 1.0], $turned['rect']['max'], 1e-9);
    }

    /**
     * The upper floor loses the flight's footprint (the stairwell): its slab is split into four boxes round it; the
     * flight's steps are its own boxes, each riser 3 / 17 m, the top one level with the upper floor.
     */
    public function test_stairwell_split(): void {
        $boxes = composer_walk::obstacles(self::two_levels(), self::catalogue());
        $slabs = array_values(array_filter($boxes, fn($b) => ($b['owner'] ?? '') === 'level:1'));
        $this->assertCount(4, $slabs);
        $expected = [
            [[-3.0, 2.9, -6.0], [3.0, 3.0, -2.55]],
            [[-3.0, 2.9, 2.55], [3.0, 3.0, 6.0]],
            [[-3.0, 2.9, -2.55], [-0.6, 3.0, 2.55]],
            [[0.6, 2.9, -2.55], [3.0, 3.0, 2.55]],
        ];
        foreach ($expected as $i => [$min, $max]) {
            $this->assertEqualsWithDelta($min, $slabs[$i]['min'], 1e-9, "slab {$i}");
            $this->assertEqualsWithDelta($max, $slabs[$i]['max'], 1e-9, "slab {$i}");
            $this->assertSame(1, $slabs[$i]['part']);
        }
        // The ground floor is whole.
        $this->assertCount(1, array_filter($boxes, fn($b) => ($b['owner'] ?? '') === 'level:0'));
        $steps = array_values(array_filter($boxes, fn($b) => ($b['owner'] ?? '') === 'flight:0'));
        $this->assertCount(17, $steps);
        $this->assertEqualsWithDelta([-0.6, 0.0, -2.55], $steps[0]['min'], 1e-9);
        $this->assertEqualsWithDelta([0.6, 3.0 / 17, -2.25], $steps[0]['max'], 1e-9);
        $this->assertEqualsWithDelta(3.0, $steps[16]['max'][1], 1e-9);
        $this->assertEqualsWithDelta(2.55, $steps[16]['max'][2], 1e-9);

        // The surfaces: the upper level's rects are the four pieces, and the flight's ramp.
        $surfaces = composer_walk::surfaces(self::two_levels(), self::catalogue());
        $this->assertSame(['level:0', 'level:1', 'flight:0'], array_column($surfaces, 'id'));
        $this->assertCount(1, $surfaces[0]['rects']);
        $this->assertCount(4, $surfaces[1]['rects']);
        $this->assertEqualsWithDelta(0.0, $surfaces[2]['y0'], 1e-9);
        $this->assertEqualsWithDelta(3.0, $surfaces[2]['y1'], 1e-9);
        $this->assertSame([0.0, 1.0], $surfaces[2]['axis']);
    }

    /**
     * An upper floor gets a rail just inside each open edge, the stairwell's sides and foot end included, but not the
     * head edge the flight comes up through; each side of the flight gets one rail per step.
     */
    public function test_railings(): void {
        $rails = composer_walk::railings(self::two_levels(), self::catalogue());
        foreach ($rails as $rail) {
            $this->assertSame('rail', $rail['kind']);
        }
        $edges = array_values(array_filter($rails, fn($r) => $r['part'] === -1));
        $sides = array_values(array_filter($rails, fn($r) => $r['part'] === 2));
        $this->assertCount(7, $edges);
        $this->assertCount(34, $sides);
        foreach ($edges as $rail) {
            $this->assertEqualsWithDelta(3.0, $rail['min'][1], 1e-9);
            $this->assertEqualsWithDelta(4.0, $rail['max'][1], 1e-9);
        }
        $find = function (array $min, array $max) use ($edges): bool {
            foreach ($edges as $rail) {
                if (
                    abs($rail['min'][0] - $min[0]) < 1e-6 && abs($rail['min'][2] - $min[1]) < 1e-6
                        && abs($rail['max'][0] - $max[0]) < 1e-6 && abs($rail['max'][2] - $max[1]) < 1e-6
                ) {
                    return true;
                }
            }
            return false;
        };
        // The outer edges.
        $this->assertTrue($find([-3, -6], [3, -5.95]), 'the -z edge');
        $this->assertTrue($find([-3, 5.95], [3, 6]), 'the +z edge');
        $this->assertTrue($find([-3, -6], [-2.95, 6]), 'the -x edge');
        $this->assertTrue($find([2.95, -6], [3, 6]), 'the +x edge');
        // The stairwell: its foot end and its sides, not its head.
        $this->assertTrue($find([-0.6, -2.6], [0.6, -2.55]), 'the stairwell\'s foot end');
        $this->assertTrue($find([-0.65, -2.55], [-0.6, 2.55]), 'the stairwell\'s -x side');
        $this->assertTrue($find([0.6, -2.55], [0.65, 2.55]), 'the stairwell\'s +x side');
        $this->assertFalse($find([-0.6, 2.55], [0.6, 2.6]), 'the head edge is open');

        // The flight's side rails: RAIL_T inside each side, from each step's top to 1 m above it.
        $this->assertEqualsWithDelta([-0.6, 3.0 / 17, -2.55], $sides[0]['min'], 1e-9);
        $this->assertEqualsWithDelta([-0.55, 3.0 / 17 + 1.0, -2.25], $sides[0]['max'], 1e-9);
        $this->assertEqualsWithDelta([0.55, 3.0, 2.25], $sides[33]['min'], 1e-9);
        $this->assertEqualsWithDelta([0.6, 4.0, 2.55], $sides[33]['max'], 1e-9);

        // The rails are obstacles, after the parts' boxes.
        $boxes = composer_walk::obstacles(self::two_levels(), self::catalogue());
        $this->assertSame($rails, array_slice($boxes, -count($rails)));

        // A one-level room has no railings.
        $one = self::two_levels();
        $one['levels'] = [['name' => 'ground', 'y' => 0]];
        $one['parts'] = [$one['parts'][0]];
        $this->assertSame([], composer_walk::railings($one, self::catalogue()));
    }

    /**
     * From the start on the ground, the walk goes up the flight to the upper floor: every level and the flight are
     * reached, the place upstairs is on reached floor, and the walk mesh's ramp quads slope.
     */
    public function test_walk_up_the_stairs(): void {
        $walk = composer_walk::walk(self::two_levels(), self::catalogue());
        $result = $walk['result'];
        $this->assertSame([], $walk['problems']);
        $this->assertSame([0, 1], self::reached_levels($result));
        $this->assertSame(1, self::flights_reached($result));
        $this->assertSame(['level:0', 'level:1', 'flight:0'], array_column($result['layers'], 'id'));
        // The flight's walk strip is w - 2 * (CLEAR + RAIL_T) = 0.5 m wide: 10 cells across.
        $flight = $result['layers'][2];
        $row = intdiv(strpos($flight['reached'], '1'), $result['cols']);
        $this->assertSame(10, substr_count(substr($flight['reached'], $row * $result['cols'], $result['cols']), '1'));

        $mesh = composer_walk::walk_mesh($result);
        $ys = [];
        for ($v = 1; $v < count($mesh['positions']); $v += 3) {
            $ys[] = round($mesh['positions'][$v], 6);
        }
        $this->assertEqualsWithDelta(0.0, min($ys), 1e-6);
        $this->assertEqualsWithDelta(3.0, max($ys), 1e-6);
        $this->assertGreaterThan(2, count(array_unique($ys)), 'the ramp\'s corners are at heights between the levels');
    }

    /**
     * A flight rising exactly 1.2 m is a problem (PLAYBOOK §5).
     */
    public function test_stairexact(): void {
        $doc = self::two_levels(0.0, 1.2);
        $walk = composer_walk::walk($doc, self::catalogue());
        $exact = ['code' => 'stairexact', 'name' => 'stairs_1'];
        $this->assertContains($exact, $walk['problems']);
        $this->assertNotContains($exact, composer_walk::walk(self::two_levels(), self::catalogue())['problems']);
    }

    /**
     * A flight whose head comes up at the upper floor's edge has no landing there; one whose levels are wrong is a
     * problem too, and has no flight.
     */
    public function test_stairlanding_and_bad_levels(): void {
        // The head at z 6.05: past the upper floor's edge at z 6.
        $walk = composer_walk::walk(self::two_levels(3.5), self::catalogue());
        $this->assertContains(['code' => 'stairlanding', 'name' => 'stairs_1', 'end' => 'head'], $walk['problems']);
        $this->assertNotContains(['code' => 'stairlanding', 'name' => 'stairs_1', 'end' => 'foot'], $walk['problems']);

        // Something standing on the foot's landing.
        $doc = self::two_levels();
        $doc['parts'][] = ['type' => 'plant', 'level' => 0, 'x' => 0, 'z' => -3.2, 'rot' => 0];
        $walk = composer_walk::walk($doc, self::catalogue());
        $this->assertContains(['code' => 'stairlanding', 'name' => 'stairs_1', 'end' => 'foot'], $walk['problems']);

        $doc = self::two_levels();
        $doc['parts'][2]['to'] = 0;
        $this->assertSame([], composer_walk::stairs_of($doc, self::catalogue()));
        $walk = composer_walk::walk($doc, self::catalogue());
        $this->assertContains(['code' => 'stairbadlevels', 'name' => 'stairs_1'], $walk['problems']);
        $doc['parts'][2]['to'] = 5;
        $walk = composer_walk::walk($doc, self::catalogue());
        $this->assertContains(['code' => 'stairbadlevels', 'name' => 'stairs_1'], $walk['problems']);
    }

    /**
     * A chair pulled up to a table, named as a seat with its approach under the table, is sat on from beside it: the
     * save's walk (composer_walk::walk()) finds no unreached place and hands back the seat with a side approach (the
     * owner's seat rule, 2026-12-15; the shared fixture seat-at-table.json, which composer_walk.test.mjs runs too).
     */
    public function test_chair_at_a_table_is_sat_on_from_beside(): void {
        $fixture = json_decode(file_get_contents(__DIR__ . '/../../fixtures/composer/seat-at-table.json'), true);
        $walk = composer_walk::walk($fixture['composition'], self::catalogue());
        $this->assertSame([], array_values(array_filter($walk['problems'], fn($p) => $p['code'] === 'placeunreached')));
        $seat = array_values(array_filter($walk['doc']['places'], fn($p) => $p['kind'] === 'seat'))[0];
        $this->assertEqualsWithDelta([-0.538, 0.0, 0.75], array_map('floatval', $seat['approach']), 1e-9);
    }
}
