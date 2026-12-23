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

namespace mod_vrroom;

/**
 * Tests for db/uninstall.php: what VR room keeps in core tables goes with it, and nothing of anyone else's.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversFunction('xmldb_vrroom_uninstall')]
final class uninstall_test extends \advanced_testcase {
    /**
     * Load the uninstall script and lib.php.
     */
    public static function setUpBeforeClass(): void {
        global $CFG;
        parent::setUpBeforeClass();
        require_once($CFG->dirroot . '/mod/vrroom/db/uninstall.php');
        require_once($CFG->dirroot . '/mod/vrroom/lib.php');
        require_once($CFG->dirroot . '/lib/xapi/tests/helper.php');
    }

    /**
     * Uninstalling removes question usages and references, xAPI states, every preference lib.php declares and the
     * glb file type VR room added; another plugin's rows and preferences stay.
     */
    public function test_uninstall_removes_rows_in_core_tables(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();

        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $qbank = $generator->create_module('qbank', ['course' => $course->id]);
        $qgen = $generator->get_plugin_generator('core_question');
        $category = $qgen->create_question_category(['contextid' => \context_module::instance($qbank->cmid)->id]);
        $question = $qgen->create_question('truefalse', null, ['category' => $category->id]);
        $vrroom = $generator->create_module('vrroom', [
            'course' => $course->id,
            'stations' => [
                ['title' => 'Vase', 'text' => '<p>A vase.</p>', 'questionbankentryid' => $question->questionbankentryid,
                    'required' => 1, 'points' => 2, 'mediatype' => 'none'],
            ],
        ]);
        $context = \context_module::instance($vrroom->cmid);
        $student = $generator->create_and_enrol($course, 'student');
        $attempt = $generator->get_plugin_generator('mod_vrroom')->create_attempt($vrroom->id, $student->id);

        $this->setUser($student);
        \core_xapi\test_helper::create_state([
            'component' => 'mod_vrroom',
            'activity' => \core_xapi\local\statement\item_activity::create_from_id((string)$context->id),
            'stateid' => \mod_vrroom\local\launch\config_builder::resume_stateid((int)$attempt->id),
            'data' => (object)['position' => [0, 0, 0]],
        ], true);
        $this->setAdminUser();

        // A preference named by a pattern (the story problems dismissed, one per activity) is set under a real name.
        $real = \mod_vrroom\local\story\dismissals::name((int)$vrroom->cmid);
        $pattern = \mod_vrroom\local\story\dismissals::NAME_PATTERN;
        $names = array_map(fn($name) => $name === $pattern ? $real : $name, array_keys(vrroom_user_preferences()));
        $this->assertNotEmpty($names);
        foreach ($names as $name) {
            set_user_preference($name, $name === 'mod_vrroom_movement' ? 'run' : 1, $student);
        }
        set_user_preference('block_myoverview_user_sort_preference', 'title', $student);

        if (!array_key_exists('glb', get_mimetypes_array())) {
            \core_filetypes::add_type('glb', 'model/gltf-binary', 'unknown', [], '', 'GL Transmission Format binary');
        }
        set_config('addedglbtype', 1, 'mod_vrroom');

        $this->assertGreaterThan(0, $DB->count_records('question_usages', ['component' => 'mod_vrroom']));
        $this->assertGreaterThan(0, $DB->count_records('question_references', ['component' => 'mod_vrroom']));
        $this->assertGreaterThan(0, $DB->count_records('xapi_states', ['component' => 'mod_vrroom']));

        $this->assertTrue(xmldb_vrroom_uninstall());

        $this->assertEquals(0, $DB->count_records('question_usages', ['component' => 'mod_vrroom']));
        $this->assertEquals(0, $DB->count_records('question_references', ['component' => 'mod_vrroom']));
        $this->assertEquals(0, $DB->count_records('xapi_states', ['component' => 'mod_vrroom']));
        foreach ($names as $name) {
            $this->assertFalse($DB->record_exists('user_preferences', ['name' => $name]), $name);
        }
        $this->assertTrue($DB->record_exists(
            'user_preferences',
            ['name' => 'block_myoverview_user_sort_preference', 'userid' => $student->id]
        ));
        \core_filetypes::reset_caches();
        $this->assertArrayNotHasKey('glb', get_mimetypes_array());
        // The question itself is the course's, not VR room's.
        $this->assertTrue($DB->record_exists('question', ['id' => $question->id]));
    }

    /**
     * The usage of an attempt in a room without question stations goes too. Without the fix this fails on MySQL and MariaDB
     * only: there core deletes a usage through a join on its question attempts, and this one has none.
     */
    public function test_uninstall_removes_usages_without_questions(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $vrroom = $generator->create_module('vrroom', ['course' => $course->id, 'template' => 'blank']);
        $student = $generator->create_and_enrol($course, 'student');
        $generator->get_plugin_generator('mod_vrroom')->create_attempt($vrroom->id, $student->id);
        $usages = $DB->get_fieldset_select('question_usages', 'id', 'component = ?', ['mod_vrroom']);
        $this->assertNotEmpty($usages);
        $this->assertFalse($DB->record_exists_select('question_attempts', 'questionusageid = ?', [$usages[0]]));
        $this->assertTrue(xmldb_vrroom_uninstall());
        $this->assertSame(0, $DB->count_records('question_usages', ['component' => 'mod_vrroom']));
    }

    /**
     * A room package's texts and models are shown to everyone who opens the room: the capability carries RISK_XSS,
     * so admins see the risk when they give it to a role.
     */
    public function test_uploadpackage_carries_xss_risk(): void {
        $info = get_capability_info('mod/vrroom:uploadpackage');
        $this->assertNotEmpty($info);
        $this->assertSame(RISK_XSS, (int)$info->riskbitmask & RISK_XSS);
    }
}
