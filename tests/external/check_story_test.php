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

namespace mod_vrroom\external;

use core_external\external_api;

/**
 * Tests of mod_vrroom_check_story and the problems editor_save returns.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(check_story::class)]
final class check_story_test extends \advanced_testcase {
    public function test_checks_a_document_being_edited_and_the_saved_one(): void {
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course();
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        $editor = $generator->create_and_enrol($course, 'editingteacher');
        $this->setUser($editor);

        $saved = external_api::clean_returnvalue(check_story::execute_returns(), check_story::execute((int)$module->cmid));
        $this->assertIsArray($saved['problems']);
        $this->assertSame([], array_filter($saved['problems'], fn($p) => $p['severity'] === 'error'));

        $story = json_decode(file_get_contents(__DIR__ . '/../fixtures/story/showcase-cm1146.json'), true);
        foreach ($story['scenes'][0]['houserules'] as &$rule) {
            if ($rule['id'] === 'hr-no-return') {
                $rule['from'] = [];
            }
        }
        unset($rule);
        $edited = external_api::clean_returnvalue(check_story::execute_returns(), check_story::execute(
            (int)$module->cmid,
            json_encode(['schema' => 'vrroom-editdoc/1', 'scenes' => $story['scenes'], 'graph' => $story['graph']])
        ));
        $this->assertContains('boxed_start', array_column($edited['problems'], 'code'));
    }

    public function test_refused_without_manage(): void {
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course();
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        $this->setUser($generator->create_and_enrol($course, 'student'));
        $this->expectException(\required_capability_exception::class);
        check_story::execute((int)$module->cmid);
    }
}
