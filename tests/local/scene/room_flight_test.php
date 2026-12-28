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
use mod_vrroom\local\launch\scene_formatter;

/**
 * How one flies in a room: its key flight (environment_registry::check_flight()), and what the viewer is given of it.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(environment_registry::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(scene_formatter::class)]
final class room_flight_test extends \advanced_testcase {
    protected function tearDown(): void {
        environment_registry::phpunit_set_packs(null);
        parent::tearDown();
    }

    /**
     * A pack directory holding fixture room a with more keys.
     *
     * @param array $more manifest keys
     * @return string the directory
     */
    private static function make_pack(array $more): string {
        global $CFG;
        $fixtures = $CFG->dirroot . '/mod/vrroom/tests/fixtures/envpack';
        $manifest = json_decode(file_get_contents("{$fixtures}/environments.json"), true);
        $dir = make_request_directory();
        make_writable_directory("{$dir}/rooms/a");
        foreach (['room.glb', 'preview.jpg'] as $file) {
            copy("{$fixtures}/rooms/a/{$file}", "{$dir}/rooms/a/{$file}");
        }
        $manifest = ['schema' => environment_registry::SCHEMA, 'rooms' => ['a' => $more + $manifest['rooms']['a']]];
        file_put_contents("{$dir}/environments.json", json_encode($manifest));
        return $dir;
    }

    /**
     * What parse_manifest() makes of fixture room a with more keys.
     *
     * @param array $more manifest keys
     * @return array {rooms, errors}
     */
    private static function parse(array $more): array {
        $dir = self::make_pack($more);
        return environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
    }

    /**
     * The room's surroundings in the launch config of a gallery there.
     *
     * @param array $more manifest keys
     * @return array
     */
    private function launched(array $more): array {
        global $DB, $USER;
        environment_registry::phpunit_set_packs(['testpack' => self::make_pack($more)]);
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase|Portrait',
            'gallery_environment' => 'testpack/a',
        ]);
        [, $cm] = get_course_and_cm_from_cmid($module->cmid, 'vrroom');
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $config = config_builder::build($cm, \context_module::instance($cm->id), $vrroom, null, $USER);
        return $config['scenes'][0]['environment'];
    }

    /**
     * The viewer is given what the room says, numbers as numbers, and nothing of a room that says nothing.
     */
    public function test_flight_reaches_the_viewer(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $view = ['position' => [0, 1.5, 8], 'look' => [0, 1, 0]];
        $flight = ['speed' => 30, 'allow' => true, 'ceiling' => 'bounds', 'start' => 'view'];
        $this->assertSame(['speed' => 30.0] + $flight, $this->launched(['view' => $view, 'flight' => $flight])['flight']);
        $this->assertSame(['start' => 40.0], $this->launched(['flight' => ['start' => 40]])['flight']);
        $this->assertSame(['allow' => false], $this->launched(['flight' => ['allow' => false]])['flight']);
        $this->assertArrayNotHasKey('flight', $this->launched([]));
    }

    /**
     * A bad flight costs only that key, with a message saying what is wrong.
     *
     * @param mixed $flight its bad value
     * @param string $expected part of the message
     * @param array $more other keys of the room
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('bad_provider')]
    public function test_bad_flight_dropped($flight, string $expected, array $more = []): void {
        $parsed = self::parse(['flight' => $flight] + $more);
        $this->assertStringContainsString($expected, implode("\n", $parsed['errors']));
        $this->assertArrayHasKey('a', $parsed['rooms']);
        $this->assertArrayNotHasKey('flight', $parsed['rooms']['a']);
        $this->assertSame($more['movement'] ?? null, $parsed['rooms']['a']['movement'] ?? null);
    }

    /**
     * Bad values of flight.
     *
     * @return array
     */
    public static function bad_provider(): array {
        $keys = 'flight must be an object with any of speed, allow, ceiling, start';
        $start = 'flight.start must be "view" (in a room with a valid view) or 1 to 1000';
        $allow = 'flight.allow must not be false';
        return [
            'a word' => ['fast', $keys],
            'a list' => [[30], $keys],
            'an unknown key' => [['speeed' => 30], $keys],
            'too slow' => [['speed' => 0.5], 'flight.speed must be 1 to 100'],
            'too fast' => [['speed' => 101], 'flight.speed must be 1 to 100'],
            'speed as text' => [['speed' => '30'], 'flight.speed must be 1 to 100'],
            'allow as a word' => [['allow' => 'no'], 'flight.allow must be one of true, false'],
            'ceiling as a number' => [['ceiling' => 300], 'flight.ceiling must be one of bounds'],
            'start on the ground' => [['start' => 0], $start],
            'start at no view' => [['start' => 'view'], $start],
            'start in the air without flying' => [['start' => 40, 'allow' => false], $allow],
            'only flying without flying' => [['allow' => false], $allow, ['movement' => 'fly']],
        ];
    }

    /**
     * A view that is not valid takes a start in it along, never the room.
     */
    public function test_bad_view_with_a_start_in_it(): void {
        $parsed = self::parse(['view' => ['position' => [0, 1, 0]], 'flight' => ['start' => 'view']]);
        $this->assertArrayHasKey('a', $parsed['rooms']);
        $this->assertArrayNotHasKey('view', $parsed['rooms']['a']);
        $this->assertArrayNotHasKey('flight', $parsed['rooms']['a']);
    }
}
