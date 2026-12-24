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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace mod_vrroom\local\scene;

use mod_vrroom\local\daylight;
use mod_vrroom\local\launch\config_builder;

/**
 * A room's times of day, parts and props (room_looks, contract C4), and an activity's time of day (daylight).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_looks::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(daylight::class)]
final class room_looks_test extends \advanced_testcase {
    protected function tearDown(): void {
        environment_registry::phpunit_set_packs(null);
        parent::tearDown();
    }

    /**
     * Fixture room a with moods, a part and a prop.
     *
     * @return array
     */
    private static function room(): array {
        global $CFG;
        $manifest = json_decode(file_get_contents($CFG->dirroot . '/mod/vrroom/tests/fixtures/envpack/environments.json'), true);
        $room = $manifest['rooms']['a'];
        $room['lights'] = [['type' => 'hemisphere', 'intensity' => 1, 'skycolor' => '#ffffff', 'groundcolor' => '#888888'],
            ['type' => 'directional', 'intensity' => 1, 'position' => [1, 2, 3]]];
        $room['moods'] = [
            ['name' => 'day'],
            ['name' => 'night', 'sky' => '#102040',
                'lights' => [['type' => 'hemisphere', 'intensity' => 0.5, 'skycolor' => '#a0b0f0', 'groundcolor' => '#202820'],
                    ['type' => 'directional', 'intensity' => 0.3, 'color' => '#b8c8ff', 'position' => [-1, 4, 2]]],
                'fog' => ['color' => '#102040', 'near' => 20, 'far' => 200],
                'tint' => ['sky' => '#4050a0'],
                'glow' => [['node' => 'lamp-1', 'color' => '#ffb050', 'intensity' => 2]],
                'partlights' => true],
        ];
        $room['parts'] = [['name' => 'fire', 'nodes' => ['flames', 'smoke'], 'glow' => 'fire-glow',
            'light' => ['position' => [0, 0.7, 0], 'color' => '#ffa040', 'distance' => 8], 'full' => 1.6]];
        $room['props'] = [['name' => 'log', 'file' => 'log.glb', 'size' => [0.45, 0.13, 0.13]]];
        return $room;
    }

    /**
     * A pack directory holding a room and its files (a log prop among them).
     *
     * @param array $room manifest room a
     * @param int $logbytes size of log.glb
     * @return string the directory
     */
    private static function make_pack(array $room, int $logbytes = 100): string {
        global $CFG;
        $dir = make_request_directory();
        make_writable_directory("{$dir}/rooms/a");
        foreach (['room.glb', 'preview.jpg'] as $file) {
            copy($CFG->dirroot . "/mod/vrroom/tests/fixtures/envpack/rooms/a/{$file}", "{$dir}/rooms/a/{$file}");
        }
        file_put_contents("{$dir}/rooms/a/log.glb", str_repeat('x', $logbytes));
        file_put_contents("{$dir}/rooms/a/secret.glb", 'x');
        $manifest = ['schema' => environment_registry::SCHEMA, 'rooms' => ['a' => $room]];
        file_put_contents("{$dir}/environments.json", json_encode($manifest));
        return $dir;
    }

    /**
     * The keys are accepted and reach the room's definition; only the named prop file is served.
     */
    public function test_room_with_moods_parts_and_props(): void {
        $dir = self::make_pack(self::room());
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertSame([], $parsed['errors']);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $def = environment_registry::get('testpack/a');
        $this->assertSame(['day', 'night'], array_column($def['moods'], 'name'));
        $this->assertSame(['name' => 'day'], $def['moods'][0]);
        $this->assertSame(0.3, $def['moods'][1]['lights'][1]['intensity']);
        $this->assertSame([-1.0, 4.0, 2.0], $def['moods'][1]['lights'][1]['position']);
        $this->assertSame(['color' => '#102040', 'near' => 20.0, 'far' => 200.0], $def['moods'][1]['fog']);
        $this->assertSame([['node' => 'lamp-1', 'color' => '#ffb050', 'intensity' => 2.0]], $def['moods'][1]['glow']);
        $this->assertSame([['name' => 'fire', 'nodes' => ['flames', 'smoke'], 'full' => 1.6, 'glow' => 'fire-glow',
            'light' => ['position' => [0.0, 0.7, 0.0], 'color' => '#ffa040', 'distance' => 8.0]]], $def['parts']);
        $this->assertSame('log', $def['props'][0]['name']);
        $this->assertSame([0.45, 0.13, 0.13], $def['props'][0]['size']);
        $this->assertMatchesRegularExpression('#/testpack/1-[0-9a-f]{10}/a/log\.glb$#', $def['props'][0]['url']);
        $this->assertSame('model/gltf-binary', environment_registry::get_file('testpack', 'a', 'log.glb')['mimetype']);
        // A file in the room's folder the manifest does not name is never served.
        $this->assertNull(environment_registry::get_file('testpack', 'a', 'secret.glb'));
    }

    /**
     * A room without the keys has none of them: it is drawn as before.
     */
    public function test_room_without_moods(): void {
        $room = self::room();
        unset($room['moods'], $room['parts'], $room['props']);
        $dir = self::make_pack($room);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $def = environment_registry::get('testpack/a');
        $this->assertSame([], $def['moods']);
        $this->assertSame([], $def['parts']);
        $this->assertSame([], $def['props']);
        $this->assertNull(environment_registry::get_file('testpack', 'a', 'log.glb'));
    }

    /**
     * A bad key costs only that key, with a message saying what is wrong.
     *
     * @param string $key the key spoiled
     * @param mixed $value its bad value
     * @param string $expected part of the message
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('bad_provider')]
    public function test_bad_key_dropped(string $key, $value, string $expected): void {
        $room = self::room();
        $room[$key] = $value;
        $dir = self::make_pack($room);
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertArrayHasKey('a', $parsed['rooms']);
        $this->assertArrayNotHasKey($key, $parsed['rooms']['a']);
        $this->assertStringContainsString($expected, implode("\n", $parsed['errors']));
        foreach (array_diff(['moods', 'parts', 'props'], [$key]) as $other) {
            $this->assertArrayHasKey($other, $parsed['rooms']['a']);
        }
    }

    /**
     * Bad values of the keys.
     *
     * @return array
     */
    public static function bad_provider(): array {
        $night = self::room()['moods'][1];
        return [
            'mood name' => ['moods', [['name' => 'noon']], 'moods[0].name must be one of day, dusk, night'],
            'mood twice' => ['moods', [['name' => 'day'], ['name' => 'day']], 'moods[1].name must be one of'],
            'too many moods' => ['moods', [['name' => 'day'], ['name' => 'dusk'], ['name' => 'night'], ['name' => 'day']],
                'moods must be a list of 1 to 3'],
            'lights in another order' => ['moods', [array_merge($night, ['lights' => array_reverse($night['lights'])])],
                "moods[0].lights must be the room's light types in the same order"],
            'a light missing' => ['moods', [array_merge($night, ['lights' => [$night['lights'][0]]])],
                "moods[0].lights must be the room's light types"],
            'light colour' => ['moods', [array_merge($night, ['lights' => [$night['lights'][0],
                array_merge($night['lights'][1], ['color' => 'blue'])]])], 'moods[0].lights must be'],
            'fog backwards' => ['moods', [array_merge($night, ['fog' => ['color' => '#000000', 'near' => 50, 'far' => 10]])],
                'moods[0].fog must be'],
            'tint list' => ['moods', [array_merge($night, ['tint' => ['#ffffff']])], 'moods[0].tint must map'],
            'glow too bright' => ['moods', [array_merge($night, ['glow' => [['node' => 'lamp', 'color' => '#ffffff',
                'intensity' => 50]]])], 'moods[0].glow must be'],
            'partlights' => ['moods', [array_merge($night, ['partlights' => 'yes'])], 'moods[0].partlights must be'],
            'part name' => ['parts', [['name' => 'Fire!', 'nodes' => ['flames']]], 'parts[0].name must be'],
            'part no nodes' => ['parts', [['name' => 'fire', 'nodes' => []]], 'parts[0].nodes must be'],
            'part too big' => ['parts', [['name' => 'fire', 'nodes' => ['flames'], 'full' => 5]], 'parts[0].full must be'],
            'part light' => ['parts', [['name' => 'fire', 'nodes' => ['flames'], 'light' => ['position' => [0, 0, 0],
                'color' => '#ffffff', 'distance' => 0]]], 'parts[0].light must be'],
            'prop climbs out' => ['props', [['name' => 'log', 'file' => '../b/log.glb', 'size' => [1, 1, 1]]],
                'props[0].file must be the name of a .glb'],
            'prop missing' => ['props', [['name' => 'log', 'file' => 'nowhere.glb', 'size' => [1, 1, 1]]],
                'props[0].file does not exist'],
            'figure at an address' => ['figures', [['name' => 'fox', 'file' => 'https://example.org/fox.glb', 'eye' => 1,
                'height' => 1.2]], 'figures[0].file must be the name of a .glb'],
            'figure missing' => ['figures', [['name' => 'fox', 'file' => 'nowhere.glb', 'eye' => 1, 'height' => 1.2]],
                'figures[0].file does not exist'],
            'figure twice' => ['figures', array_fill(0, 2, ['name' => 'fox', 'file' => 'log.glb', 'eye' => 1, 'height' => 1.2]),
                'figures[1].name must be a unique name'],
            'figure with a rest at an address' => ['figures', [['name' => 'fox', 'file' => 'log.glb', 'eye' => 1, 'height' => 1.2,
                'rests' => ['../hold']]], 'figures[0].rests must be a list'],
            'figure with rests that are no list' => ['figures', [['name' => 'fox', 'file' => 'log.glb', 'eye' => 1,
                'height' => 1.2, 'rests' => 'hold']], 'figures[0].rests must be a list'],
            'figure without eyes' => ['figures', [['name' => 'fox', 'file' => 'log.glb', 'height' => 1.2]],
                'figures[0].eye must be a number of metres'],
            'figure lower than its eyes' => ['figures', [['name' => 'fox', 'file' => 'log.glb', 'eye' => 1, 'height' => 0.8]],
                'figures[0].height must be a number of metres from 1 to 5'],
            'figure seat' => ['figures', [['name' => 'fox', 'file' => 'log.glb', 'eye' => 1, 'height' => 1.2, 'seat' => true]],
                'figures[0].seat must be a number of metres'],
            'prop size' => ['props', [['name' => 'log', 'file' => 'log.glb', 'size' => [0, 1, 1]]], 'props[0].size must be'],
        ];
    }

    /**
     * A prop file larger than MAX_PROP_BYTES is refused.
     */
    public function test_prop_too_large(): void {
        $dir = self::make_pack(self::room(), room_looks::MAX_PROP_BYTES + 1);
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertArrayNotHasKey('props', $parsed['rooms']['a']);
        $this->assertStringContainsString('props[0].file is larger than', implode("\n", $parsed['errors']));
    }

    /**
     * A room's figures reach its definition by name, with where their eyes are and an address of the room's own; only the
     * named file is served.
     */
    public function test_figures(): void {
        $room = self::room();
        $room['figures'] = [['name' => 'barker', 'file' => 'log.glb', 'eye' => 1.1, 'height' => 1.34, 'rests' => ['hold', 'lean']],
            ['name' => 'wader', 'file' => 'log.glb', 'eye' => 1.9, 'height' => 2.2, 'seat' => 0.8]];
        unset($room['props']);
        $dir = self::make_pack($room);
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertSame([], $parsed['errors']);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        [$barker, $wader] = environment_registry::get('testpack/a')['figures'];
        $this->assertSame([['hold', 'lean'], []], [$barker['rests'], $wader['rests']]);
        $this->assertSame(['barker', 1.1, 1.34, null], [$barker['name'], $barker['eye'], $barker['height'], $barker['seat']]);
        $this->assertSame(0.8, $wader['seat']);
        $this->assertMatchesRegularExpression('#/testpack/1-[0-9a-f]{10}/a/log\.glb$#', $barker['url']);
        $this->assertSame('model/gltf-binary', environment_registry::get_file('testpack', 'a', 'log.glb')['mimetype']);
        $this->assertNull(environment_registry::get_file('testpack', 'a', 'secret.glb'));
        // The room page and the editor get them.
        $surroundings = \mod_vrroom\local\launch\scene_formatter::prepare_scene(['id' => 's', 'environment' =>
            ['type' => 'pack', 'pack' => 'testpack', 'room' => 'a']], \context_system::instance())['environment'];
        $this->assertSame(['barker', 'wader'], array_column($surroundings['figures'], 'name'));
        $client = \mod_vrroom\local\editor\editor_manager::client_room('testpack/a');
        $this->assertSame(['barker', 'wader'], array_column($client['figures'], 'name'));
    }

    /**
     * A giant's eyes may be up to 4.5 m above its feet and its top up to 5 m; higher ones are refused.
     */
    public function test_giants(): void {
        $room = self::room();
        unset($room['props']);
        foreach ([[4.5, 5.0, true], [4.6, 5.0, false], [4.5, 5.1, false]] as [$eye, $height, $fits]) {
            $room['figures'] = [['name' => 'giant', 'file' => 'log.glb', 'eye' => $eye, 'height' => $height]];
            $dir = self::make_pack($room);
            $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
            $this->assertSame($fits, $parsed['errors'] === [], "eyes at {$eye} m, top at {$height} m");
        }
    }

    /**
     * A figure too large for a prop is no larger than a figure may be; a larger one is refused.
     */
    public function test_figure_size(): void {
        $room = self::room();
        unset($room['props']);
        $room['figures'] = [['name' => 'barker', 'file' => 'log.glb', 'eye' => 1.1, 'height' => 1.34]];
        foreach ([room_looks::MAX_PROP_BYTES + 1 => true, room_looks::MAX_FIGURE_BYTES + 1 => false] as $bytes => $fits) {
            $dir = self::make_pack($room, $bytes);
            $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
            $this->assertSame($fits, isset($parsed['rooms']['a']['figures']));
        }
        $this->assertStringContainsString('figures[0].file is larger than', implode("\n", $parsed['errors']));
    }

    /**
     * What a figure's model lacks.
     */
    public function test_figure_lacks(): void {
        $this->assertSame([], room_looks::figure_lacks(['hips', 'head'], ['walk', 'rest', 'talk'], false));
        $this->assertSame(['sit'], room_looks::figure_lacks(['head'], ['walk', 'rest'], true));
        $this->assertSame(['head', 'walk'], room_looks::figure_lacks(['Head'], ['rest'], false));
        $this->assertSame(['lean'], room_looks::figure_lacks(['head'], ['walk', 'rest', 'hold'], false, ['hold', 'lean']));
    }

    /**
     * The campsite as shipped: its three moods, the fire and the log are all accepted.
     */
    public function test_campsite_as_shipped(): void {
        $def = environment_registry::get('vrroom/campsite');
        $this->assertSame(['day', 'dusk', 'night'], array_column($def['moods'], 'name'));
        $this->assertSame('fire', $def['parts'][0]['name']);
        $this->assertSame(1.6, $def['parts'][0]['full']);
        $this->assertSame('log', $def['props'][0]['name']);
        $this->assertNotNull(environment_registry::get_file('vrroom', 'campsite', 'log.glb'));
        $this->assertNotEmpty(array_filter($def['places']['zones'] ?? [], fn($z) => $z['name'] === 'fire_ring'));
    }

    /**
     * A scene's grabbable may be one of the room's props (drawn from the room's file, carried as its shape and size).
     */
    public function test_grabbable_prop_in_a_scene(): void {
        $scene = ['schema' => 'vrroom-scene/1', 'id' => 'camp', 'title' => 'Camp',
            'environment' => ['type' => 'pack', 'pack' => 'vrroom', 'room' => 'campsite'],
            'spawn' => [['id' => 's-1', 'position' => [0, 0, 0]]],
            'interactables' => [['id' => 'log', 'kind' => 'grabbable', 'position' => [0, 1, 0], 'shape' => 'cylinder',
                'size' => [0.45, 0.13, 0.13], 'prop' => 'log']]];
        $this->assertSame([], array_filter(scene_validator::validate($scene), fn($e) => str_contains($e, 'prop')));
    }

    /**
     * The settings are cleaned to what they may be.
     */
    public function test_daylight_settings_cleaned(): void {
        $this->assertSame('', daylight::clean_startmood(null));
        $this->assertSame('', daylight::clean_startmood('noon'));
        $this->assertSame('dusk', daylight::clean_startmood('dusk'));
        $this->assertSame(0, daylight::clean_daycycle('abc'));
        $this->assertSame(0, daylight::clean_daycycle(7));
        $this->assertSame(10, daylight::clean_daycycle('10'));
        $this->assertSame(daylight::CYCLES, array_keys(daylight::daycycle_options()));
        $this->assertSame(['', 'day', 'dusk', 'night'], array_keys(daylight::startmood_options()));
    }

    /**
     * An activity's time of day is saved, and the room page gets it with the room's moods.
     */
    public function test_activity_daylight_reaches_the_room_page(): void {
        global $DB, $USER;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'blank',
            'blank_environment' => 'vrroom/campsite', 'startmood' => 'dusk', 'daycycle' => 10]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $this->assertSame('dusk', $vrroom->startmood);
        $this->assertEquals(10, $vrroom->daycycle);
        [, $cm] = get_course_and_cm_from_cmid($module->cmid, 'vrroom');
        $config = config_builder::build($cm, \context_module::instance($cm->id), $vrroom, null, $USER);
        // A preview (no attempt): counted from the page's start.
        $this->assertSame(['start' => 'dusk', 'cycle' => 10, 'since' => 0], $config['daylight']);
        $environment = $config['scenes'][0]['environment'];
        $this->assertSame(['day', 'dusk', 'night'], array_column($environment['moods'], 'name'));
        $this->assertSame('fire', $environment['parts'][0]['name']);
        $this->assertStringEndsWith('/campsite/log.glb', $environment['props'][0]['url']);
        // An activity made without them: the room's own time, still.
        $plain = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $row = $DB->get_record('vrroom', ['id' => $plain->id], '*', MUST_EXIST);
        $this->assertSame('', $row->startmood);
        $this->assertEquals(0, $row->daycycle);
    }
}
