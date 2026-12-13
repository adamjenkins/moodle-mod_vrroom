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
 * Tests for a role-play pair's label, its display name (2026-12-13).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(environment_registry::class)]
final class environment_registry_roleplay_label_test extends \advanced_testcase {
    /**
     * A pack directory holding the fixture pack's room a with the given role-play pairs.
     *
     * @param array $pairs role-play pairs
     * @return string the directory
     */
    private static function make_pack(array $pairs): string {
        global $CFG;
        $fixture = $CFG->dirroot . '/mod/vrroom/tests/fixtures/envpack';
        $manifest = json_decode(file_get_contents($fixture . '/environments.json'), true);
        $room = $manifest['rooms']['a'];
        $room['roleplay'] = $pairs;
        $dir = make_request_directory();
        make_writable_directory("{$dir}/rooms/a");
        foreach (['room.glb', 'preview.jpg'] as $file) {
            copy("{$fixture}/rooms/a/{$file}", "{$dir}/rooms/a/{$file}");
        }
        file_put_contents("{$dir}/environments.json", json_encode(['schema' => environment_registry::SCHEMA,
            'rooms' => ['a' => $room]]));
        return $dir;
    }

    /**
     * A role-play pair at x 2 with the given extra keys.
     *
     * @param string $name pair name
     * @param array $extra extra keys
     * @return array the pair
     */
    private static function pair(string $name, array $extra = []): array {
        return ['name' => $name, 'a' => ['position' => [2, 0, 2], 'yaw' => 0],
            'b' => ['position' => [2, 0, 4], 'yaw' => 180]] + $extra;
    }

    protected function tearDown(): void {
        environment_registry::phpunit_set_packs(null);
        parent::tearDown();
    }

    /**
     * A string key label becomes the string, plain text stays as written, and a pair without one has no label.
     */
    public function test_label_is_display_text(): void {
        $dir = self::make_pack([
            self::pair('checkin', ['label' => 'roleplay_airport_checkin_label']),
            self::pair('desk', ['label' => 'Front desk']),
            self::pair('corner'),
        ]);
        $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
        $this->assertSame([], $parsed['errors']);

        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $def = environment_registry::get('testpack/a');
        $this->assertSame(get_string('roleplay_airport_checkin_label', 'mod_vrroom'), $def['roleplay'][0]['label']);
        $this->assertSame('Check-in desk', $def['roleplay'][0]['label']);
        $this->assertSame('Front desk', $def['roleplay'][1]['label']);
        $this->assertArrayNotHasKey('label', $def['roleplay'][2]);
    }

    /**
     * An empty or non-text label is reported (and the room's role-play pairs dropped).
     */
    public function test_bad_label_is_an_error(): void {
        foreach (['', '  ', 5, ['x']] as $label) {
            $dir = self::make_pack([self::pair('counter', ['label' => $label])]);
            $parsed = environment_registry::parse_manifest(file_get_contents("{$dir}/environments.json"), 'testpack', $dir);
            $this->assertStringContainsString(
                'testpack/a: roleplay[0].label must be text or a string key',
                implode("\n", $parsed['errors']),
                json_encode($label)
            );
        }
    }

    /**
     * Every role-play pair of the bundled rooms has a label that is a mod_vrroom string.
     */
    public function test_every_bundled_pair_has_a_label(): void {
        global $CFG;
        $manifest = json_decode(file_get_contents($CFG->dirroot . '/mod/vrroom/environments/builtin/environments.json'), true);
        $count = 0;
        foreach ($manifest['rooms'] as $id => $room) {
            foreach ($room['roleplay'] ?? [] as $pair) {
                $key = 'roleplay_' . str_replace('-', '_', $id) . '_' . $pair['name'] . '_label';
                $this->assertSame($key, $pair['label'] ?? null, "{$id}/{$pair['name']}");
                $this->assertTrue(get_string_manager()->string_exists($key, 'mod_vrroom'), $key);
                $count++;
            }
        }
        $this->assertSame(30, $count);
    }
}
