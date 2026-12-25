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
 * A room's sun or moon that the fog leaves out: the manifest key disc and a scene's own.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(sky_disc::class)]
final class sky_disc_test extends \advanced_testcase {
    protected function tearDown(): void {
        environment_registry::phpunit_set_packs(null);
        parent::tearDown();
    }

    /**
     * Fixture room a with a disc, in a pack of its own.
     *
     * @param mixed $disc the disc
     * @return array the parsed manifest
     */
    private function pack_with($disc): array {
        global $CFG;
        $fixture = $CFG->dirroot . '/mod/vrroom/tests/fixtures/envpack';
        $room = json_decode(file_get_contents("{$fixture}/environments.json"), true)['rooms']['a'];
        $room['disc'] = $disc;
        $dir = make_request_directory();
        make_writable_directory("{$dir}/rooms/a");
        foreach (['room.glb', 'preview.jpg'] as $file) {
            copy("{$fixture}/rooms/a/{$file}", "{$dir}/rooms/a/{$file}");
        }
        $manifest = json_encode(['schema' => environment_registry::SCHEMA, 'rooms' => ['a' => $room]]);
        file_put_contents("{$dir}/environments.json", $manifest);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        return environment_registry::parse_manifest($manifest, 'testpack', $dir);
    }

    /**
     * What is a disc and what is not.
     */
    public function test_is_valid(): void {
        foreach ([[], ['yaw' => -180, 'height' => 90, 'size' => 0.5, 'soft' => 1, 'color' => '#FFaa00'], ['size' => 60]] as $disc) {
            $this->assertTrue(sky_disc::is_valid($disc), json_encode($disc));
        }
        $wrong = [null, true, 'sun', [1], ['yaw' => 181], ['height' => '5'], ['size' => 0], ['soft' => 1.1], ['color' => 'red'],
            ['color' => "#ffaa00\n"], ['size' => NAN], ['distance' => 5]];
        foreach ($wrong as $disc) {
            $this->assertFalse(sky_disc::is_valid($disc), var_export($disc, true));
        }
    }

    /**
     * A room's disc reaches its definition, the editor and the viewer; a scene's own goes before it, and so does none.
     */
    public function test_from_the_room_to_the_viewer(): void {
        $this->resetAfterTest();
        $parsed = $this->pack_with(['yaw' => 40, 'size' => 7, 'color' => '#ffdd99']);
        $this->assertSame([], $parsed['errors']);
        $def = environment_registry::get('testpack/a');
        $this->assertEquals(['yaw' => 40.0, 'size' => 7.0, 'color' => '#ffdd99'], $def['disc']);

        $context = \context_system::instance();
        $shown = function (array $own) use ($context, $def): array {
            $scene = ['schema' => 'vrroom-scene/1', 'id' => 'k', 'name' => 'K', 'environment' => $own + $def['environment'],
                'spawn' => [['id' => 'sp-1', 'position' => [0, 0, 0], 'yaw' => 0]]];
            return \mod_vrroom\local\launch\scene_formatter::prepare_scene($scene, $context)['environment'];
        };
        $this->assertEquals($def['disc'], $shown([])['disc']);
        $this->assertSame(['size' => 3], $shown(['disc' => ['size' => 3]])['disc']);
        $this->assertFalse($shown(['disc' => false])['disc']);
    }

    /**
     * A wrong disc is named and left out; the room stays.
     */
    public function test_wrong_in_a_room(): void {
        $parsed = $this->pack_with(['size' => 500]);
        $this->assertStringContainsString(get_string('roomcheck_disc', 'mod_vrroom'), implode("\n", $parsed['errors']));
        $def = environment_registry::get('testpack/a');
        $this->assertNotNull($def);
        $this->assertNull($def['disc']);
    }

    /**
     * A scene's own disc is checked; a 360° photo has none.
     */
    public function test_scene_validator(): void {
        $scene = fn(array $environment): array => ['schema' => 'vrroom-scene/1', 'id' => 'b1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f',
            'name' => 'K', 'environment' => $environment, 'zones' => [], 'interactables' => [], 'props' => [],
            'spawn' => [['id' => 'sp-1', 'position' => [0, 0, 0], 'yaw' => 0]]];
        $errors = fn(array $environment): string => implode("\n", scene_validator::validate($scene($environment)));
        $preset = ['type' => 'preset', 'preset' => 'gallery'];
        $without = $errors($preset);
        $this->assertSame($without, $errors($preset + ['disc' => false]));
        $this->assertSame($without, $errors($preset + ['disc' => ['height' => 5]]));
        $this->assertStringContainsString('environment.disc must be', $errors($preset + ['disc' => ['height' => 95]]));
        $this->assertStringContainsString('environment.disc must be', $errors($preset + ['disc' => true]));
        $photo = ['type' => 'panorama', 'disc' => ['size' => 5]];
        $this->assertStringContainsString('environment.disc is not allowed', $errors($photo));
    }
}
