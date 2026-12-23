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

namespace mod_vrroom\local\scene;

/**
 * Tests for the environment registry's optional room keys view, ambient, env, roleplay and slides.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(environment_registry::class)]
final class environment_registry_polish_test extends \advanced_testcase {
    /**
     * Directory of the fixture pack.
     *
     * @return string
     */
    private static function packdir(): string {
        global $CFG;
        return $CFG->dirroot . '/mod/vrroom/tests/fixtures/envpack';
    }

    /**
     * Fixture room a with every polish key.
     *
     * @return array
     */
    private static function polished_room(): array {
        $manifest = json_decode(file_get_contents(self::packdir() . '/environments.json'), true);
        $room = $manifest['rooms']['a'];
        $room['view'] = ['position' => [0, 1.6, 8], 'look' => [0, 1.2, 0]];
        $room['ambient'] = ['src' => 'ambient.ogg', 'gain' => 0.5];
        $room['env'] = 'env.jpg';
        // A room with an upper floor 3 m up, for the slide.
        $room['bounds']['max'][1] = 4;
        $room['slides'] = [[
            'name' => 'fire_pole',
            'trigger' => 'pole',
            'axis' => [5, -5],
            'top' => [4.2, 3, -5],
            'bottom' => [5.8, 0, -5],
        ]];
        $room['slots'] = [
            ['name' => 'north_wall_1', 'kind' => 'frame', 'position' => [0, 1.6, -9.9], 'yaw' => 0, 'size' => [1.6, 1.2],
                'node' => 'frame-1-picture'],
            ['name' => 'front_screen', 'kind' => 'screen', 'position' => [0, 2.2, -9.9], 'yaw' => 0, 'size' => [4, 2.25]],
        ];
        $room['stages'] = [['name' => 'stage', 'min' => [-2, 0, -9], 'max' => [2, 2, -7]]];
        $room['stairs'] = [['name' => 'main', 'foot' => [0, 0, 0], 'head' => [0, 2.8, -4], 'width' => 1, 'nodes' => ['Stair']]];
        $room['creatures'] = [['name' => 'cat', 'kind' => 'cat', 'coat' => 'ginger', 'home' => [1, 0, 1],
            'perches' => [[0, 1, -2], ['at' => [1, 1, -2], 'from' => [1, 0, -1.2]]],
            'behaviour' => ['walk' => 0.5, 'rest' => [8, 40], 'floors' => true]]];
        $room['seats'] = [
            ['name' => 'row1_seat1', 'position' => [-1, 0.45, 2], 'yaw' => 180, 'approach' => [-1, 0, 2.6], 'trigger' => 'chair-1'],
            ['name' => 'row1_seat2', 'position' => [1, 0.45, 2], 'yaw' => 180, 'approach' => [1, 0, 2.6]],
        ];
        $room['roleplay'] = [[
            'name' => 'counter',
            'a' => ['position' => [2, 0, 2], 'yaw' => 0],
            'b' => ['position' => [2, 0, 4], 'yaw' => 180],
            'roles' => [
                ['name' => 'customer', 'prompt' => 'Order a coffee.'],
                ['name' => 'pluginname', 'prompt' => 'Take the order.'],
            ],
        ]];
        return $room;
    }

    /**
     * A pack directory holding fixture room a's files, an ambient sound and an environment map.
     *
     * @param array $room manifest room a
     * @return string the directory
     */
    private static function make_pack(array $room): string {
        $dir = make_request_directory();
        make_writable_directory("{$dir}/rooms/a");
        foreach (['room.glb', 'preview.jpg'] as $file) {
            copy(self::packdir() . "/rooms/a/{$file}", "{$dir}/rooms/a/{$file}");
        }
        file_put_contents("{$dir}/rooms/a/ambient.ogg", 'OggS');
        file_put_contents("{$dir}/rooms/a/env.jpg", 'jpg');
        $manifest = ['schema' => environment_registry::SCHEMA, 'rooms' => ['a' => $room]];
        file_put_contents("{$dir}/environments.json", json_encode($manifest));
        return $dir;
    }

    protected function tearDown(): void {
        environment_registry::phpunit_set_packs(null);
        parent::tearDown();
    }

    /**
     * The keys are accepted, passed to the definition with URLs and display text, and the files are served.
     */
    public function test_polished_room(): void {
        $dir = self::make_pack(self::polished_room());
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertSame([], $parsed['errors']);

        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $def = environment_registry::get('testpack/a');
        $this->assertSame(['position' => [0.0, 1.6, 8.0], 'look' => [0.0, 1.2, 0.0]], $def['view']);
        $this->assertMatchesRegularExpression('#/testpack/1-[0-9a-f]{10}/a/ambient\.ogg$#', $def['ambient']['url']);
        $this->assertSame(0.5, $def['ambient']['gain']);
        $this->assertMatchesRegularExpression('#/testpack/1-[0-9a-f]{10}/a/env\.jpg$#', $def['env']);
        $this->assertSame('counter', $def['roleplay'][0]['name']);
        $this->assertSame([2.0, 0.0, 4.0], $def['roleplay'][0]['b']['position']);
        // Plain text stays as written; a mod_vrroom string key becomes the string.
        $this->assertSame('customer', $def['roleplay'][0]['roles'][0]['name']);
        $this->assertSame(get_string('pluginname', 'mod_vrroom'), $def['roleplay'][0]['roles'][1]['name']);
        $this->assertSame(['name' => 'fire_pole', 'trigger' => 'pole', 'axis' => [5.0, -5.0], 'top' => [4.2, 3.0, -5.0],
            'bottom' => [5.8, 0.0, -5.0]], $def['slides'][0]);
        $this->assertSame(['name' => 'north_wall_1', 'kind' => 'frame', 'position' => [0.0, 1.6, -9.9], 'yaw' => 0.0,
            'size' => [1.6, 1.2], 'node' => 'frame-1-picture'], $def['slots'][0]);
        $this->assertNull($def['slots'][1]['node']);
        $this->assertSame(['name' => 'row1_seat1', 'position' => [-1.0, 0.45, 2.0], 'yaw' => 180.0,
            'approach' => [-1.0, 0.0, 2.6], 'trigger' => 'chair-1', 'staff' => false, 'audience' => false], $def['seats'][0]);
        $this->assertNull($def['seats'][1]['trigger']);
        // No walk mesh, no cut-back.
        $this->assertSame(0.0, $def['walkclear']);
        $this->assertSame([['name' => 'stage', 'min' => [-2.0, 0.0, -9.0], 'max' => [2.0, 2.0, -7.0]]], $def['stages']);
        // The cat: defaults filled in (body), numbers as floats; no floor file, so no floor URL.
        $this->assertSame([['name' => 'cat', 'kind' => 'cat', 'coat' => 'ginger', 'home' => [1.0, 0.0, 1.0],
            'perches' => [['at' => [0.0, 1.0, -2.0], 'from' => null],
                ['at' => [1.0, 1.0, -2.0], 'from' => [1.0, 0.0, -1.2]]], 'body' => ['radius' => 0.15, 'height' => 0.3],
            'behaviour' => ['walk' => 0.5, 'rest' => [8.0, 40.0], 'floors' => true]]], $def['creatures']);
        $this->assertNull($def['floorurl']);
        $this->assertSame([['name' => 'main', 'foot' => [0.0, 0.0, 0.0], 'head' => [0.0, 2.8, -4.0], 'width' => 1.0,
            'nodes' => ['Stair']]], $def['stairs']);

        $this->assertSame('audio/ogg', environment_registry::get_file('testpack', 'a', 'ambient.ogg')['mimetype']);
        $this->assertSame('image/jpeg', environment_registry::get_file('testpack', 'a', 'env.jpg')['mimetype']);
        $this->assertNull(environment_registry::get_file('testpack', 'a', 'other.ogg'));
    }

    /**
     * A seat's number is its place in the manifest's list plus 1 (live rooms send it); a lecture hall's 400
     * seats are kept in order, and a 401st makes the room lose its seats, never the room.
     */
    public function test_seat_order_and_limit(): void {
        $room = self::polished_room();
        $room['seats'] = [];
        for ($i = 0; $i < environment_registry::MAX_SEATS; $i++) {
            $room['seats'][] = ['name' => 'seat_' . $i, 'position' => [-9 + ($i % 19), 0.45, -9 + intdiv($i, 19) * 0.8],
                'yaw' => 0, 'approach' => [-9 + ($i % 19), 0, -8.7 + intdiv($i, 19) * 0.8]];
        }
        $dir = self::make_pack($room);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $def = environment_registry::get('testpack/a');
        $this->assertCount(environment_registry::MAX_SEATS, $def['seats']);
        foreach ($def['seats'] as $i => $seat) {
            $this->assertSame('seat_' . $i, $seat['name']);
        }

        $room['seats'][] = ['name' => 'one_too_many', 'position' => [0, 0.45, 9], 'yaw' => 0, 'approach' => [0, 0, 8.5]];
        $dir = self::make_pack($room);
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertArrayHasKey('a', $parsed['rooms']);
        $this->assertArrayNotHasKey('seats', $parsed['rooms']['a']);
    }

    /**
     * A seat's look pitch: kept when a seat sets one, absent otherwise (the room defined as before), refused outside
     * ±60° or when not a number.
     */
    public function test_seat_pitch(): void {
        $room = self::polished_room();
        $room['seats'][0]['pitch'] = -25;
        $dir = self::make_pack($room);
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertSame([], $parsed['errors']);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $seats = environment_registry::get('testpack/a')['seats'];
        $this->assertSame(-25.0, $seats[0]['pitch']);
        // A seat without one is defined exactly as before: no pitch key, a level look.
        $this->assertArrayNotHasKey('pitch', $seats[1]);

        foreach ([61, -90, 'down', null] as $bad) {
            $room['seats'][0]['pitch'] = $bad;
            $dir = self::make_pack($room);
            $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
            $errors = implode("\n", $parsed['errors']);
            $this->assertStringContainsString('seats[0].pitch must be -60 to 60', $errors, json_encode($bad));
        }
    }

    /**
     * Audience seating: a room's audience flag reaches each of its seats, and a seat's own flag wins either way.
     */
    public function test_audience_seats(): void {
        $room = self::polished_room();
        $room['audience'] = true;
        $room['seats'][1]['audience'] = false;
        $dir = self::make_pack($room);
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertSame([], $parsed['errors']);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $def = environment_registry::get('testpack/a');
        $this->assertSame([true, false], array_column($def['seats'], 'audience'));

        unset($room['audience']);
        $room['seats'][1]['audience'] = true;
        $dir = self::make_pack($room);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $this->assertSame([false, true], array_column(environment_registry::get('testpack/a')['seats'], 'audience'));
    }

    /**
     * Environment colours are accepted as an object.
     */
    public function test_env_colours(): void {
        $room = self::polished_room();
        $room['env'] = ['sky' => '#a0c0e0', 'ground' => '#403020', 'sun' => ['color' => '#fff0d0', 'direction' => [1, -2, 1]]];
        $dir = self::make_pack($room);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $def = environment_registry::get('testpack/a');
        $this->assertSame('#a0c0e0', $def['env']['sky']);
        $this->assertSame([1.0, -2.0, 1.0], $def['env']['sun']['direction']);
    }

    /**
     * A bad value in one optional key drops that key only, with a message naming the rule; the room stays.
     *
     * @param string $key the key that is dropped
     * @param mixed $value its bad value
     * @param string $expected part of the expected error
     */
    /**
     * A room's real dimensions are kept, not capped (owner, 2026-12-02; the SIST courtyard's flights are 7.2 m and 10 m
     * wide): wide stairs and a large screen.
     */
    public function test_real_sizes_kept(): void {
        $room = self::polished_room();
        $room['stairs'] = [['name' => 'main', 'foot' => [0, 0, 0], 'head' => [0, 2, -2], 'width' => 10]];
        $room['slots'][1]['size'] = [30, 12];
        $dir = self::make_pack($room);
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertSame([], $parsed['errors']);
        $this->assertSame(10, $parsed['rooms']['a']['stairs'][0]['width']);
        $this->assertSame([30, 12], $parsed['rooms']['a']['slots'][1]['size']);
    }

    /**
     * A named place outside the room costs only itself, not the room's other places of that kind (the airport's PA spot,
     * 2026-12-14: one spot out of bounds had dropped every spot, and the café queue and the suitcase with them).
     */
    public function test_bad_place_drops_only_itself(): void {
        $room = self::polished_room();
        $room['spots'] = [
            ['name' => 'cafe_queue_1', 'position' => [1, 0, 1], 'yaw' => 90],
            ['name' => 'pa', 'position' => [500, 0, 1]],
            ['name' => 'cafe_suitcase', 'position' => [-1, 0, 2]],
            ['name' => 'cafe_queue_1', 'position' => [2, 0, 2]],
        ];
        $room['zones'] = [['name' => 'landside', 'min' => [-2, 0, -2], 'max' => [2, 3, 2]]];
        $dir = self::make_pack($room);
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertArrayHasKey('a', $parsed['rooms']);
        $this->assertSame(['cafe_queue_1', 'cafe_suitcase'], array_column($parsed['rooms']['a']['spots'], 'name'));
        $this->assertSame([1, 0, 1], $parsed['rooms']['a']['spots'][0]['position']);
        $this->assertCount(1, $parsed['rooms']['a']['zones']);
        $errors = implode("\n", $parsed['errors']);
        $this->assertStringContainsString('spots[1] is not a valid entry of spots', $errors);
        $this->assertStringContainsString('spots[3].name must be a unique name', $errors);
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('bad_provider')]
    public function test_bad_key_dropped(string $key, $value, string $expected): void {
        $room = self::polished_room();
        $room[$key] = $value;
        $dir = self::make_pack($room);
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertArrayHasKey('a', $parsed['rooms']);
        $this->assertArrayNotHasKey($key, $parsed['rooms']['a']);
        $this->assertStringContainsString($expected, implode("\n", $parsed['errors']));
        $this->assertStringContainsString("({$key} ignored)", implode("\n", $parsed['errors']));
        // The other optional keys survive.
        $keys = ['view', 'ambient', 'env', 'roleplay', 'slides', 'slots', 'seats', 'stages', 'creatures', 'stairs'];
        foreach (array_diff($keys, [$key]) as $other) {
            $this->assertArrayHasKey($other, $parsed['rooms']['a']);
        }
    }

    /**
     * Bad values of the optional keys.
     *
     * @return array
     */
    public static function bad_provider(): array {
        $spot = [
            'name' => 'counter',
            'a' => ['position' => [2, 0, 2], 'yaw' => 0],
            'b' => ['position' => [2, 0, 4], 'yaw' => 180],
        ];
        $seat = ['name' => 'seat_1', 'position' => [0, 0.45, 2], 'yaw' => 0, 'approach' => [0, 0, 2.5]];
        $slot = ['name' => 'wall_1', 'kind' => 'frame', 'position' => [0, 1.6, -9.9], 'yaw' => 0, 'size' => [1.6, 1.2]];
        return [
            'view not vectors' => ['view', ['position' => [0, 1.6], 'look' => [0, 1, 0]], 'view must have a position'],
            'view outside bounds' => ['view', ['position' => [40, 1.6, 0], 'look' => [0, 1, 0]], 'view.position is outside'],
            'view looks at itself' => ['view', ['position' => [0, 1.6, 0], 'look' => [0, 1.6, 0]], 'view.look must differ'],
            'ambient climbs out' => ['ambient', ['src' => '../b/ambient.ogg'], 'ambient.src must be the file name'],
            'ambient absolute' => ['ambient', ['src' => '/etc/passwd'], 'ambient.src must be the file name'],
            'ambient wrong type' => ['ambient', ['src' => 'ambient.flac'], 'ambient.src must be the file name'],
            'ambient missing' => ['ambient', ['src' => 'nowhere.ogg'], 'ambient.src does not exist'],
            'ambient gain' => ['ambient', ['src' => 'ambient.ogg', 'gain' => 2], 'ambient.gain must be a number'],
            'env hdr' => ['env', 'env.hdr', 'env must be the file name'],
            'env colours' => ['env', ['sky' => 'blue', 'ground' => '#000000'], 'env.sky and env.ground'],
            'env sun' => ['env', ['sky' => '#ffffff', 'ground' => '#000000', 'sun' => ['color' => '#ffffff',
                'direction' => [0, 0, 0]]], 'env.sun must have'],
            'slides not a list' => ['slides', ['a' => 1], 'slides must be a list'],
            'slide bad trigger' => ['slides', [['name' => 'pole', 'trigger' => 'a pole', 'axis' => [5, -5], 'top' => [4.2, 3, -5],
                'bottom' => [5.8, 0, -5]]], 'slides[0].trigger must match'],
            'slide bad axis' => ['slides', [['name' => 'pole', 'trigger' => 'pole', 'axis' => [5, 0, -5], 'top' => [4.2, 3, -5],
                'bottom' => [5.8, 0, -5]]], 'slides[0].axis must be [x, z]'],
            'slide going up' => ['slides', [['name' => 'pole', 'trigger' => 'pole', 'axis' => [5, -5], 'top' => [4.2, 0, -5],
                'bottom' => [5.8, 3, -5]]], 'slides[0].bottom must be at least 0.5 m below top'],
            'slide outside' => ['slides', [['name' => 'pole', 'trigger' => 'pole', 'axis' => [5, -5], 'top' => [4.2, 3, -50],
                'bottom' => [5.8, 0, -5]]], 'slides[0].top is outside bounds'],
            'slots not a list' => ['slots', ['a' => 1], 'slots must be a list'],
            'slot bad name' => ['slots', [['name' => 'North wall'] + $slot], 'slots[0].name must match'],
            'slot twice' => ['slots', [$slot, $slot], 'slots[1].name "wall_1" is not unique'],
            'slot bad kind' => ['slots', [array_merge($slot, ['kind' => 'poster'])], 'slots[0].kind must be one of'],
            'slot outside' => ['slots', [array_merge($slot, ['position' => [0, 1.6, -50]])], 'slots[0].position is outside'],
            'slot no yaw' => ['slots', [array_diff_key($slot, ['yaw' => 1])], 'slots[0].yaw must be a finite number'],
            'slot no width' => ['slots', [array_merge($slot, ['size' => [0, 1]])], 'slots[0].size must be [width, height]'],
            'slot three sizes' => ['slots', [array_merge($slot, ['size' => [1, 1, 1]])], 'slots[0].size must be [width, height]'],
            'slot bad node' => ['slots', [array_merge($slot, ['node' => 'a node'])], 'slots[0].node must match'],
            'walkclear negative' => ['walkclear', -0.1, 'walkclear must be 0 m or more'],
            'stage upside down' => ['stages', [['name' => 'stage', 'min' => [0, 1, 0], 'max' => [1, 0, 1]]],
                'stages[0] must have min and max'],
            'stage outside' => ['stages', [['name' => 'stage', 'min' => [0, 0, 0], 'max' => [1, 2, 50]]],
                'stages[0] is outside bounds'],
            'creature kind' => ['creatures', [['name' => 'cow', 'kind' => 'cow', 'home' => [0, 0, 0]]],
                'creatures[0].kind must be one of'],
            'creature coat of another kind' => ['creatures', [['name' => 'dog', 'kind' => 'dog', 'coat' => 'tabby',
                'home' => [0, 0, 0]]], 'creatures[0].coat must be one of'],
            'creature home outside' => ['creatures', [['name' => 'cat', 'kind' => 'cat', 'home' => [0, 0, 50]]],
                'creatures[0].home must be a point inside bounds'],
            'creature rest' => ['creatures', [['name' => 'cat', 'kind' => 'cat', 'home' => [0, 0, 0],
                'behaviour' => ['rest' => [40, 8]]]], 'creatures[0].behaviour.rest must be'],
            'perch from too far' => ['creatures', [['name' => 'cat', 'kind' => 'cat', 'home' => [0, 0, 0],
                'perches' => [['at' => [0, 1, -2], 'from' => [0, 0, 2]]]]], 'creatures[0].perches[0] must be'],
            'stair head below foot' => ['stairs', [['name' => 'main', 'foot' => [0, 1, 0], 'head' => [0, 0, -2], 'width' => 1]],
                'stairs[0] must have foot and head'],
            'stair width' => ['stairs', [['name' => 'main', 'foot' => [0, 0, 0], 'head' => [0, 2, -2], 'width' => 0]],
                'stairs[0].width must be'],
            'floor missing' => ['floor', 'floor.glb', 'floor does not exist inside the pack'],
            'seats not a list' => ['seats', ['a' => 1], 'seats must be a list'],
            'seat bad name' => ['seats', [['name' => 'Row 1'] + $seat], 'seats[0].name must match'],
            'seat twice' => ['seats', [$seat, $seat], 'seats[1].name "seat_1" is not unique'],
            'seat outside' => ['seats', [array_merge($seat, ['position' => [0, 0.45, 50]])], 'seats[0].position is outside'],
            'seat far approach' => ['seats', [array_merge($seat, ['approach' => [0, 0, 4]])], 'seats[0].approach is more than'],
            'seat no yaw' => ['seats', [array_diff_key($seat, ['yaw' => 1])], 'seats[0].yaw must be a finite number'],
            'seat bad trigger' => ['seats', [array_merge($seat, ['trigger' => 'a chair'])], 'seats[0].trigger must match'],
            'seat bad staff' => ['seats', [array_merge($seat, ['staff' => 'yes'])], 'seats[0].staff must be true or false'],
            'seat bad audience' => ['seats', [array_merge($seat, ['audience' => 1])], 'seats[0].audience must be true or false'],
            'audience not a boolean' => ['audience', 'yes', 'audience must be true or false'],
            'roleplay bad staff' => ['roleplay', [array_merge($spot, ['a' => ['position' => [2, 0, 2], 'yaw' => 0, 'staff' => 1]])],
                'roleplay[0].a.staff must be true or false'],
            'roleplay not a list' => ['roleplay', ['a' => $spot], 'roleplay must be a list'],
            'roleplay bad name' => ['roleplay', [['name' => 'Counter!'] + $spot], 'roleplay[0].name must match'],
            'roleplay outside' => ['roleplay', [array_merge($spot, ['b' => ['position' => [2, 0, 40], 'yaw' => 0]])],
                'roleplay[0].b is outside bounds'],
            'roleplay one role' => ['roleplay', [$spot + ['roles' => [['name' => 'x', 'prompt' => 'y']]]],
                'roleplay[0].roles must be a list of two'],
            'roleplay empty prompt' => ['roleplay', [$spot + ['roles' => [['name' => 'x', 'prompt' => ''],
                ['name' => 'y', 'prompt' => 'z']]]], 'roleplay[0].roles[0] must have'],
        ];
    }
}
