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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

namespace mod_vrroom\local\scene;

use mod_vrroom\local\launch\config_builder;
use mod_vrroom\local\weather;

/**
 * A room's weathers (room_looks, contract C5, DESIGN-weather-moods.md) and an activity's weather (weather).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_looks::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(weather::class)]
final class room_weathers_test extends \advanced_testcase {
    protected function tearDown(): void {
        environment_registry::phpunit_set_packs(null);
        parent::tearDown();
    }

    /**
     * Fixture room a with the three weathers.
     *
     * @return array
     */
    private static function room(): array {
        global $CFG;
        $manifest = json_decode(file_get_contents($CFG->dirroot . '/mod/vrroom/tests/fixtures/envpack/environments.json'), true);
        $room = $manifest['rooms']['a'];
        $room['weathers'] = [
            ['name' => 'rain', 'fog' => ['color' => '#9aa4ac', 'near' => 25, 'far' => 220], 'dim' => 0.7,
                'tint' => ['land' => '#5f7a45'],
                'particles' => ['area' => ['center' => [0, 8, 0], 'size' => [40, 16, 40]], 'follow' => true,
                    'keepout' => [['min' => [-2, 0, -2], 'max' => [2, 3, 2]]]]],
            ['name' => 'snow', 'sky' => '#a9b4c0', 'light' => '#e8f0ff', 'tint' => ['land' => ['color' => '#eef2f5', 'mix' => 1],
                'pine-green' => '#5e7a6a']],
            ['name' => 'autumn', 'particles' => ['area' => ['center' => [0, 6, 0], 'size' => [30, 12, 30]]]],
        ];
        return $room;
    }

    /**
     * A pack directory holding the room.
     *
     * @param array $room manifest room a
     * @return string the directory
     */
    private static function make_pack(array $room): string {
        global $CFG;
        $dir = make_request_directory();
        make_writable_directory("{$dir}/rooms/a");
        foreach (['room.glb', 'preview.jpg'] as $file) {
            copy($CFG->dirroot . "/mod/vrroom/tests/fixtures/envpack/rooms/a/{$file}", "{$dir}/rooms/a/{$file}");
        }
        $manifest = ['schema' => environment_registry::SCHEMA, 'rooms' => ['a' => $room]];
        file_put_contents("{$dir}/environments.json", json_encode($manifest));
        return $dir;
    }

    /**
     * The weathers are accepted and reach the room's definition with numbers as numbers.
     */
    public function test_room_with_weathers(): void {
        $dir = self::make_pack(self::room());
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertSame([], $parsed['errors']);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $def = environment_registry::get('testpack/a');
        $this->assertSame(['rain', 'snow', 'autumn'], array_column($def['weathers'], 'name'));
        $this->assertSame(['color' => '#9aa4ac', 'near' => 25.0, 'far' => 220.0], $def['weathers'][0]['fog']);
        $this->assertSame(0.7, $def['weathers'][0]['dim']);
        $this->assertSame(['area' => ['center' => [0.0, 8.0, 0.0], 'size' => [40.0, 16.0, 40.0]], 'follow' => true,
            'keepout' => [['min' => [-2.0, 0.0, -2.0], 'max' => [2.0, 3.0, 2.0]]]], $def['weathers'][0]['particles']);
        // A wash keeps its mix as a number; a colour stays a colour (a multiply).
        $this->assertSame(['name' => 'snow', 'sky' => '#a9b4c0', 'light' => '#e8f0ff',
            'tint' => ['land' => ['color' => '#eef2f5', 'mix' => 1.0],
            'pine-green' => '#5e7a6a']], $def['weathers'][1]);
        $this->assertFalse($def['weathers'][2]['particles']['follow']);
    }

    /**
     * A room may have every weather an activity can be set to and a rule can turn to: a storm, mist, sand and ash too.
     */
    public function test_every_weather(): void {
        $room = self::room();
        $names = array_diff(\mod_vrroom\local\graph\graph_validator::WEATHER_TO, ['clear']);
        $this->assertSame([], array_diff(['storm', 'mist', 'sand', 'ash'], $names));
        $room['weathers'] = array_map(fn($name) => ['name' => $name], array_values($names));
        environment_registry::phpunit_set_packs(['testpack' => self::make_pack($room)]);
        $this->assertSame(array_values($names), array_column(environment_registry::get('testpack/a')['weathers'], 'name'));
        $this->assertSame('storm', weather::clean_weather('storm'));
    }

    /**
     * A room without weathers has none: it is drawn as before.
     */
    public function test_room_without_weathers(): void {
        $room = self::room();
        unset($room['weathers']);
        environment_registry::phpunit_set_packs(['testpack' => self::make_pack($room)]);
        $this->assertSame([], environment_registry::get('testpack/a')['weathers']);
    }

    /**
     * A bad weathers key costs only that key, with a message saying what is wrong.
     *
     * @param mixed $value its bad value
     * @param string $expected part of the message
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('bad_provider')]
    public function test_bad_weathers_dropped($value, string $expected): void {
        $room = self::room();
        $room['weathers'] = $value;
        $dir = self::make_pack($room);
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertArrayHasKey('a', $parsed['rooms']);
        $this->assertArrayNotHasKey('weathers', $parsed['rooms']['a']);
        $this->assertStringContainsString($expected, implode("\n", $parsed['errors']));
    }

    /**
     * Bad values of weathers.
     *
     * @return array
     */
    public static function bad_provider(): array {
        $area = ['center' => [0, 5, 0], 'size' => [20, 10, 20]];
        return [
            'not a list' => [['name' => 'rain'], 'weathers must be a list of 1 to 10'],
            'unknown name' => [[['name' => 'hail']],
                'weathers[0].name must be one of rain, snow, autumn, winter, spring, summer, storm, mist, sand, ash'],
            'twice' => [[['name' => 'rain'], ['name' => 'rain']], 'weathers[1].name must be one of'],
            'too dark' => [[['name' => 'rain', 'dim' => 0.1]], 'weathers[0].dim must be a number from 0.3 to 1'],
            'fog backwards' => [[['name' => 'rain', 'fog' => ['color' => '#000000', 'near' => 50, 'far' => 10]]],
                'weathers[0].fog must be'],
            'tint list' => [[['name' => 'snow', 'tint' => ['#ffffff']]], 'weathers[0].tint must map'],
            'wash mix above 1' => [[['name' => 'snow', 'tint' => ['land' => ['color' => '#ffffff', 'mix' => 1.5]]]],
                'weathers[0].tint must map'],
            'wash with another key' => [[['name' => 'snow', 'tint' => ['land' => ['color' => '#ffffff', 'mix' => 0.5,
                'glow' => 1]]]], 'weathers[0].tint must map'],
            'wash without a colour' => [[['name' => 'snow', 'tint' => ['land' => ['mix' => 0.5]]]], 'weathers[0].tint must map'],
            'sky not a colour' => [[['name' => 'snow', 'sky' => 'grey']], 'weathers[0].sky must be a #rrggbb colour'],
            'light not a colour' => [[['name' => 'snow', 'light' => '#fff']], 'weathers[0].light must be a #rrggbb colour'],
            'flat box' => [[['name' => 'rain', 'particles' => ['area' => ['center' => [0, 5, 0], 'size' => [20, 0, 20]]]]],
                'weathers[0].particles must be'],
            'huge box' => [[['name' => 'rain', 'particles' => ['area' => ['center' => [0, 5, 0], 'size' => [500, 10, 20]]]]],
                'weathers[0].particles must be'],
            'follow word' => [[['name' => 'rain', 'particles' => ['area' => $area, 'follow' => 'yes']]],
                'weathers[0].particles must be'],
            'keepout backwards' => [[['name' => 'rain', 'particles' => ['area' => $area,
                'keepout' => [['min' => [2, 0, 2], 'max' => [-2, 3, -2]]]]]], 'weathers[0].particles must be'],
        ];
    }

    /**
     * The setting is cleaned to what it may be, and the form offers clear, the weathers and the seasons.
     */
    public function test_weather_setting_cleaned(): void {
        $this->resetAfterTest();
        $this->assertSame('', weather::clean_weather(null));
        $this->assertSame('', weather::clean_weather('hail'));
        $this->assertSame('rain', weather::clean_weather('rain'));
        $this->assertSame(
            ['', 'rain', 'snow', 'autumn', 'winter', 'spring', 'summer', 'storm', 'mist', 'sand', 'ash'],
            array_keys(weather::options())
        );
        foreach (['winter', 'spring', 'summer'] as $season) {
            $this->assertSame($season, weather::clean_weather($season));
        }
    }

    /**
     * A room may declare the seasons (2026-12-15: winter, spring and summer, after autumn), with the same keys as a
     * weather; a season the list repeats is refused as a weather is.
     */
    public function test_room_declares_the_seasons(): void {
        $area = ['center' => [0, 6, 0], 'size' => [30, 12, 30]];
        $weathers = [
            ['name' => 'rain'],
            ['name' => 'snow'],
            ['name' => 'autumn'],
            ['name' => 'winter', 'sky' => '#cdd8e2', 'light' => '#dfe8f4', 'dim' => 0.9,
                'fog' => ['color' => '#dfe6ee', 'near' => 40, 'far' => 300],
                'tint' => ['land' => ['color' => '#d6eaf3', 'mix' => 0.9], 'leaves' => ['color' => '#6f6458', 'mix' => 0.6]]],
            ['name' => 'spring', 'tint' => ['leaves-2' => ['color' => '#f2c4d4', 'mix' => 0.55]],
                'particles' => ['area' => $area, 'follow' => true]],
            ['name' => 'summer', 'light' => '#fff2d8', 'sky' => '#8ec5ee'],
        ];
        $room = self::room();
        $room['weathers'] = $weathers;
        $dir = self::make_pack($room);
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertSame([], $parsed['errors']);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $def = environment_registry::get('testpack/a');
        $this->assertSame(['rain', 'snow', 'autumn', 'winter', 'spring', 'summer'], array_column($def['weathers'], 'name'));
        $this->assertSame(0.9, $def['weathers'][3]['dim']);
        $this->assertSame(['color' => '#f2c4d4', 'mix' => 0.55], $def['weathers'][4]['tint']['leaves-2']);
        $room['weathers'] = [['name' => 'winter'], ['name' => 'winter']];
        $dir = self::make_pack($room);
        $twice = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertArrayNotHasKey('weathers', $twice['rooms']['a']);
    }

    /**
     * An activity's weather is saved and reaches the room page; an activity made without one is clear.
     */
    public function test_activity_weather_reaches_the_room_page(): void {
        global $DB, $USER;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'weather' => 'snow']);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $this->assertSame('snow', $vrroom->weather);
        [, $cm] = get_course_and_cm_from_cmid($module->cmid, 'vrroom');
        $config = config_builder::build($cm, \context_module::instance($cm->id), $vrroom, null, $USER);
        $this->assertSame('snow', $config['weather']);
        $plain = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'weather' => 'hail']);
        $this->assertSame('', (string)$DB->get_field('vrroom', 'weather', ['id' => $plain->id]));
    }
}
