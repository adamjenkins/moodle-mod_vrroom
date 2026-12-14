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

use mod_vrroom\local\launch\scene_formatter;
use mod_vrroom\local\story\checker;

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/scene_validator_test.php');

/**
 * Tests of room labels (DESIGN-room-labels): the scene key labels checked, cleaned, given to the runtime as plain text,
 * an empty one pointed at by the story checker, and a room without labels unchanged.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_labels::class)]
final class room_labels_test extends \advanced_testcase {
    /**
     * A valid room with two labels, one with a size.
     *
     * @return array the scene
     */
    private static function scene(): array {
        $scene = scene_validator_test::valid_scene();
        $scene['labels'] = [
            ['id' => 'checkin', 'text' => 'Check-in', 'position' => [0, 2.4, -3]],
            ['id' => 'gate-7', 'text' => 'Gate 7', 'position' => [6.5, 2.6, -8], 'size' => 0.5],
        ];
        return $scene;
    }

    /**
     * Valid labels pass the validator; each broken rule is reported at its label.
     */
    public function test_check(): void {
        $this->assertSame([], scene_validator::validate(self::scene()));
        $scene = self::scene();
        $scene['labels'][] = ['id' => 'empty', 'text' => '', 'position' => [0, 1, 0]];
        $this->assertSame([], scene_validator::validate($scene), 'a label being written may have no text');

        $bad = [
            [['id' => 'Gate', 'text' => 'x', 'position' => [0, 0, 0]], 'labels[0].id must be'],
            [['id' => 'a', 'text' => str_repeat('x', 61), 'position' => [0, 0, 0]], 'labels[0].text must be'],
            [['id' => 'a', 'text' => 7, 'position' => [0, 0, 0]], 'labels[0].text must be'],
            [['id' => 'a', 'text' => 'x', 'position' => [0, 0]], 'labels[0].position must be'],
            [['id' => 'a', 'text' => 'x', 'position' => [0, 'up', 0]], 'labels[0].position must be'],
            [['id' => 'a', 'text' => 'x', 'position' => [0, 2000, 0]], 'labels[0].position must be'],
            [['id' => 'a', 'text' => 'x', 'position' => [0, 0, 0], 'size' => 0.01], 'labels[0].size must be'],
            [['id' => 'a', 'text' => 'x', 'position' => [0, 0, 0], 'size' => 9], 'labels[0].size must be'],
            [['id' => 'a', 'text' => 'x', 'position' => [0, 0, 0], 'colour' => 'red'], 'labels[0]: unknown keys colour'],
            [['a', 'b'], 'labels[0]: not an object'],
        ];
        foreach ($bad as [$label, $expected]) {
            $errors = [];
            room_labels::check([$label], $errors);
            $this->assertCount(1, $errors, json_encode($label));
            $this->assertStringStartsWith($expected, $errors[0]);
        }
        $errors = [];
        room_labels::check([['id' => 'a', 'text' => 'x', 'position' => [0, 0, 0]],
            ['id' => 'a', 'text' => 'y', 'position' => [1, 0, 0]]], $errors);
        $this->assertSame(['labels[1].id "a" is used by another label of the room'], $errors);
        $errors = [];
        room_labels::check('labels', $errors);
        $this->assertSame(['labels must be a list of at most 64 labels'], $errors);
        $errors = [];
        room_labels::check(array_fill(0, 65, ['id' => 'a', 'text' => 'x', 'position' => [0, 0, 0]]), $errors);
        $this->assertSame(['labels must be a list of at most 64 labels'], $errors);
    }

    /**
     * The runtime gets plain text, the size filled in, and no empty or malformed label.
     */
    public function test_prepare_labels(): void {
        $this->resetAfterTest();
        $context = \context_system::instance();
        $scene = self::scene();
        $scene['labels'][] = ['id' => 'html', 'text' => '<b>Gate</b> &amp; "7"', 'position' => [1, 2, 3]];
        $scene['labels'][] = ['id' => 'empty', 'text' => '  ', 'position' => [1, 2, 3]];
        $scene['labels'][] = ['id' => 'broken', 'text' => 'Lost', 'position' => 'here'];
        $prepared = scene_formatter::prepare_scene($scene, $context);
        $this->assertSame([
            ['id' => 'checkin', 'text' => 'Check-in', 'position' => [0.0, 2.4, -3.0], 'size' => 0.3],
            ['id' => 'gate-7', 'text' => 'Gate 7', 'position' => [6.5, 2.6, -8.0], 'size' => 0.5],
            ['id' => 'html', 'text' => 'Gate & "7"', 'position' => [1.0, 2.0, 3.0], 'size' => 0.3],
        ], $prepared['labels']);
    }

    /**
     * A room without labels is unchanged: the formatter adds no labels key and gives the same scene as before.
     */
    public function test_room_without_labels_is_unchanged(): void {
        $this->resetAfterTest();
        $context = \context_system::instance();
        $scene = scene_validator_test::valid_scene();
        $this->assertArrayNotHasKey('labels', $scene);
        $prepared = scene_formatter::prepare_scene($scene, $context);
        $this->assertArrayNotHasKey('labels', $prepared);
        $withlabels = self::scene();
        $preparedwith = scene_formatter::prepare_scene($withlabels, $context);
        unset($preparedwith['labels']);
        $this->assertSame($prepared, $preparedwith, 'labels change nothing else in the scene');
        $this->assertSame([], room_labels::of($scene));
    }

    /**
     * The story checker warns about a label with no text, and only about that.
     */
    public function test_checker_empty_label(): void {
        $scene = self::scene();
        $this->assertSame([], array_values(array_filter(
            checker::check([$scene], ['schema' => 'vrroom-graph/1']),
            fn($p) => $p['code'] === 'label_empty'
        )));
        $scene['labels'][] = ['id' => 'todo', 'text' => ' ', 'position' => [0, 1, 0]];
        $problems = array_values(array_filter(
            checker::check([$scene], ['schema' => 'vrroom-graph/1']),
            fn($p) => $p['code'] === 'label_empty'
        ));
        $this->assertCount(1, $problems);
        $this->assertSame('warning', $problems[0]['severity']);
        $this->assertSame([['kind' => 'label', 'id' => 'todo']], $problems[0]['refs']);
        $this->assertStringContainsString('"todo"', $problems[0]['message']);
    }
}
