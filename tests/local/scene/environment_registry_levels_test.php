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
 * Tests for the environment registry's vertical travel keys (walk, levels, links) and the bundled rooms.
 *
 * Uses the fixture pack tests/fixtures/envpack (room a has a walk.glb beside its room.glb that its
 * manifest entry does not name; the tests add the keys to a copy of the entry).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(environment_registry::class)]
final class environment_registry_levels_test extends \advanced_testcase {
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
     * Fixture room a, decoded.
     *
     * @return array
     */
    private static function room_a(): array {
        $manifest = json_decode(file_get_contents(self::packdir() . '/environments.json'), true);
        return $manifest['rooms']['a'];
    }

    /**
     * Room a with a walk mesh, a gallery level 4 m up (start and one station) and one link.
     *
     * @return array
     */
    private static function two_level_room(): array {
        $room = self::room_a();
        $room['bounds'] = ['min' => [-10, 0, -10], 'max' => [10, 5, 10]];
        $room['walk'] = 'walk.glb';
        $room['levels'] = [
            ['name' => 'level_ground', 'y' => 0],
            [
                'name' => 'level_gallery',
                'y' => 4,
                'start' => ['position' => [0, 4, 0], 'yaw' => 90],
                // Straight above anchors[0]: 4 m apart in y, so the zones do not overlap.
                'anchors' => [['position' => [-8, 4, 4], 'yaw' => 90]],
            ],
        ];
        $room['links'] = [['from' => [2, 0, 2], 'to' => [2, 4, 2], 'yaw' => 180]];
        return $room;
    }

    /**
     * Parse a one-room manifest in a directory.
     *
     * @param array $room manifest room
     * @param string|null $dir pack directory (default the fixture pack)
     * @param string $id room id
     * @return array parse_manifest() result
     */
    private static function parse(array $room, ?string $dir = null, string $id = 'a'): array {
        $json = json_encode(['schema' => environment_registry::SCHEMA, 'rooms' => [$id => $room]]);
        return environment_registry::parse_manifest($json, 'testpack', $dir ?? self::packdir());
    }

    /**
     * A pack directory holding fixture room a's files and a manifest of the given rooms.
     *
     * @param array $rooms room id => manifest room (each gets room a's room.glb and preview.jpg)
     * @return string the directory
     */
    private static function make_pack(array $rooms): string {
        $dir = make_request_directory();
        foreach (array_keys($rooms) as $id) {
            make_writable_directory("{$dir}/rooms/{$id}");
            copy(self::packdir() . '/rooms/a/room.glb', "{$dir}/rooms/{$id}/room.glb");
            copy(self::packdir() . '/rooms/a/preview.jpg', "{$dir}/rooms/{$id}/preview.jpg");
        }
        file_put_contents("{$dir}/environments.json", json_encode(['schema' => environment_registry::SCHEMA, 'rooms' => $rooms]));
        return $dir;
    }

    protected function tearDown(): void {
        environment_registry::phpunit_set_packs(null);
        parent::tearDown();
    }

    /**
     * A room without the new keys has empty levels and links and no walk URL.
     */
    public function test_room_without_vertical_keys(): void {
        environment_registry::phpunit_set_packs(['testpack' => self::packdir()]);
        $b = environment_registry::get('testpack/b');
        $this->assertSame([], $b['levels']);
        $this->assertSame([], $b['links']);
        $this->assertNull($b['walkurl']);
        $this->assertCount(4, $b['anchors']);
        $this->assertNull(environment_registry::get_file('testpack', 'b', 'walk.glb'));
        // Room a has a walk.glb on disk, but its manifest does not name it: not served.
        $this->assertNull(environment_registry::get_file('testpack', 'a', 'walk.glb'));
    }

    /**
     * walk, levels and links are accepted; the station list merges the level anchors; walk.glb is served.
     */
    public function test_two_level_room(): void {
        $room = self::two_level_room();
        $result = self::parse($room);
        $this->assertSame([], $result['errors']);
        $this->assertSame(['a'], array_keys($result['rooms']));

        $dir = self::make_pack(['a' => $room]);
        copy(self::packdir() . '/rooms/a/walk.glb', "{$dir}/rooms/a/walk.glb");
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $def = environment_registry::get('testpack/a');
        $this->assertNotNull($def);

        // Top-level anchors first, then the level's.
        $this->assertCount(5, $def['anchors']);
        $this->assertSame([-8, 4, 4], $def['anchors'][4]['position']);
        $this->assertStringEndsWith('/testpack/1/a/walk.glb', $def['walkurl']);
        $this->assertStringContainsString('/mod/vrroom/envfile.php', $def['walkurl']);
        // No vrroomenv_testpack lang file: level names fall back to the key.
        $this->assertSame([
            ['key' => 'level_ground', 'name' => 'level_ground', 'y' => 0.0],
            ['key' => 'level_gallery', 'name' => 'level_gallery', 'y' => 4.0,
                'start' => ['position' => [0, 4, 0], 'yaw' => 90]],
        ], $def['levels']);
        $this->assertSame([['from' => [2.0, 0.0, 2.0], 'to' => [2.0, 4.0, 2.0], 'yaw' => 180.0]], $def['links']);

        $walk = environment_registry::get_file('testpack', 'a', 'walk.glb');
        $this->assertSame(['path' => realpath("{$dir}/rooms/a/walk.glb"), 'mimetype' => 'model/gltf-binary'], $walk);
        $this->assertNull(environment_registry::get_file('testpack', 'a', 'other.glb'));

        // The stored environment block is unchanged by the new keys.
        $this->assertSame(['type', 'pack', 'room', 'sky', 'lights', 'bounds'], array_keys($def['environment']));
        // The snapshot keeps the merged station list and still resolves without the pack.
        $snapshot = environment_registry::snapshot($def);
        $this->assertCount(5, $snapshot['anchors']);
        environment_registry::phpunit_set_packs([]);
        $missing = environment_registry::resolve('testpack/a', $snapshot);
        $this->assertNotNull($missing);
        $this->assertCount(5, $missing['anchors']);
        $this->assertNull($missing['walkurl']);
        $this->assertSame([], $missing['levels']);
    }

    /**
     * Zones of stations on different levels overlap only when the levels are less than a zone height apart.
     */
    public function test_zones_on_levels(): void {
        $room = self::two_level_room();
        $room['levels'][1]['y'] = 1;
        $room['levels'][1]['start']['position'][1] = 1;
        $room['levels'][1]['anchors'][0]['position'][1] = 1;
        $result = self::parse($room);
        $this->assertStringContainsString('the zones of anchors[0] and anchors[4] overlap', implode("\n", $result['errors']));
    }

    /**
     * A walk mesh larger than MAX_WALK_BYTES is refused.
     */
    public function test_walk_size_cap(): void {
        $room = self::two_level_room();
        $dir = self::make_pack(['a' => $room]);
        file_put_contents("{$dir}/rooms/a/walk.glb", str_repeat('x', environment_registry::MAX_WALK_BYTES + 1));
        $result = self::parse($room, $dir);
        // The room stays, without its walk mesh.
        $this->assertArrayNotHasKey('walk', $result['rooms']['a']);
        $this->assertStringContainsString('walk is larger than ' . environment_registry::MAX_WALK_BYTES, $result['errors'][0]);

        file_put_contents("{$dir}/rooms/a/walk.glb", str_repeat('x', environment_registry::MAX_WALK_BYTES));
        $this->assertSame([], self::parse($room, $dir)['errors']);
    }

    /**
     * Each rule of the new keys reports a message naming the rule; a bad optional key is dropped and the
     * room kept without it, a bad core key (bounds) costs the room.
     *
     * @param string $expected part of the expected error
     * @param \Closure $change fn(array $room): array
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('rule_provider')]
    public function test_rules(string $expected, \Closure $change): void {
        $result = self::parse($change(self::two_level_room()));
        $this->assertStringContainsString($expected, implode("\n", $result['errors']));
        $dropped = null;
        foreach (['walk', 'levels', 'links'] as $key) {
            if (str_starts_with($expected, $key) || ($key === 'levels' && str_starts_with($expected, 'anchors'))) {
                $dropped = $key;
            }
        }
        if ($dropped === null) {
            $this->assertSame([], $result['rooms']);
        } else {
            $this->assertArrayHasKey('a', $result['rooms']);
            $this->assertArrayNotHasKey($dropped, $result['rooms']['a']);
            $this->assertStringContainsString("({$dropped} ignored)", implode("\n", $result['errors']));
        }
    }

    /**
     * Broken variants of the two-level room.
     *
     * @return array
     */
    public static function rule_provider(): array {
        $set = function (string $key, $value): \Closure {
            return function (array $room) use ($key, $value): array {
                $room[$key] = $value;
                return $room;
            };
        };
        return [
            'walk outside the room folder' => ['walk must be the file name', $set('walk', '../b/walk.glb')],
            'walk is the model' => ['walk must be the file name', $set('walk', 'room.glb')],
            'walk not a glb' => ['walk must be the file name', $set('walk', 'walk.obj')],
            'walk not a string' => ['walk must be the file name', $set('walk', true)],
            'walk missing' => ['walk does not exist inside the pack', $set('walk', 'nowhere.glb')],
            'levels not a list' => ['levels must be a list', $set('levels', ['a' => ['name' => 'level_a', 'y' => 0]])],
            'too many levels' => ['levels must be a list of at most 8', function (array $room): array {
                $room['levels'] = [];
                for ($i = 0; $i < 9; $i++) {
                    $room['levels'][] = ['name' => "level_{$i}", 'y' => 0];
                }
                return $room;
            }],
            'level not an object' => ['levels[0] must be an object', function (array $room): array {
                $room['levels'][0] = 3;
                return $room;
            }],
            'bad level name' => ['levels[0].name must be a lang string key', function (array $room): array {
                $room['levels'][0]['name'] = 'Ground';
                return $room;
            }],
            'repeated level name' => ['levels[1].name repeats levels[0].name', function (array $room): array {
                $room['levels'][1]['name'] = 'level_ground';
                return $room;
            }],
            'level y not a number' => ['levels[1].y must be a finite number', function (array $room): array {
                $room['levels'][1]['y'] = '4';
                return $room;
            }],
            'bad level start' => ['levels[1].start must have a position', function (array $room): array {
                $room['levels'][1]['start'] = ['position' => [0, 4], 'yaw' => 0];
                return $room;
            }],
            'level start too high' => ['levels[1].start is outside bounds', function (array $room): array {
                $room['levels'][1]['start']['position'][1] = 6;
                return $room;
            }],
            'level anchors not a list' => ['levels[1].anchors must be a list', function (array $room): array {
                $room['levels'][1]['anchors'] = ['position' => [0, 4, 0], 'yaw' => 0];
                return $room;
            }],
            'level anchor outside bounds' => ['anchors[4] is outside bounds', function (array $room): array {
                $room['levels'][1]['anchors'][0]['position'][1] = 9;
                return $room;
            }],
            'too many stations in all' => ['anchors must list 4 to 20 anchors, not 21', function (array $room): array {
                $room['levels'][1]['anchors'] = [];
                for ($i = 0; $i < 17; $i++) {
                    $room['levels'][1]['anchors'][] = ['position' => [-9 + $i, 4, -9 + $i], 'yaw' => 0];
                }
                return $room;
            }],
            'links not a list' => ['links must be a list', $set('links', 'up')],
            'too many links' => ['links must be a list of at most 16', function (array $room): array {
                $room['links'] = array_fill(0, 17, $room['links'][0]);
                return $room;
            }],
            'link without to' => ['links[0] must have from and to', function (array $room): array {
                unset($room['links'][0]['to']);
                return $room;
            }],
            'link without yaw' => ['links[0].yaw must be a finite number', function (array $room): array {
                unset($room['links'][0]['yaw']);
                return $room;
            }],
            'link outside bounds' => ['links[0] is outside bounds', function (array $room): array {
                $room['links'][0]['to'] = [2, 4, 12];
                return $room;
            }],
            'bounds y inverted' => ['bounds.min must not exceed bounds.max', function (array $room): array {
                $room['bounds']['min'][1] = 6;
                return $room;
            }],
        ];
    }

    /**
     * The bundled rooms: pseudo-pack 'vrroom', mod_vrroom's version as revision, names from mod_vrroom,
     * listed in the choices with previews; mod_vrroom's own manifest is valid.
     */
    public function test_builtin_pack(): void {
        global $CFG;
        $room = self::room_a();
        $room['name'] = 'room_builtin_test';
        $dir = self::make_pack(['hall' => array_merge($room, [
            'file' => 'rooms/hall/room.glb',
            'preview' => 'rooms/hall/preview.jpg',
        ])]);
        environment_registry::phpunit_set_packs([environment_registry::BUILTIN_PACK => $dir]);

        $def = environment_registry::get('vrroom/hall');
        $this->assertNotNull($def);
        $this->assertSame('pack', $def['kind']);
        $this->assertSame('vrroom', $def['pack']);
        // No such string in mod_vrroom: the room id.
        $this->assertSame('hall', $def['name']);
        $revision = (int)get_config('mod_vrroom', 'version');
        $this->assertGreaterThan(0, $revision);
        $this->assertSame($revision, environment_registry::get_revision('vrroom'));
        $this->assertStringEndsWith("/vrroom/{$revision}/hall/room.glb", $def['url']);
        $this->assertSame($def['previewurl'], environment_registry::preview_url($def));
        $this->assertNotNull(environment_registry::get_file('vrroom', 'hall', 'room.glb'));
        $this->assertSame($room['credit'], environment_registry::describe_scenes([
            ['environment' => ['type' => 'pack', 'pack' => 'vrroom', 'room' => 'hall']],
        ])['credits'][0]);

        $choices = environment_registry::get_choices();
        $this->assertSame(['vrroom/hall' => 'hall'], $choices[get_string('envcategory_learning', 'mod_vrroom')]);

        // The mod_vrroom built-in manifest parses without errors (an empty one is valid).
        $builtin = $CFG->dirroot . '/mod/vrroom/' . environment_registry::BUILTIN_DIR;
        $parsed = environment_registry::parse_manifest(
            file_get_contents($builtin . '/' . environment_registry::MANIFEST),
            environment_registry::BUILTIN_PACK,
            $builtin
        );
        $this->assertSame([], $parsed['errors']);
        $empty = environment_registry::parse_manifest('{"schema": "vrroom-envpack/1", "rooms": {}}', 'vrroom', $builtin);
        $this->assertSame(['rooms' => [], 'errors' => []], $empty);
    }
}
