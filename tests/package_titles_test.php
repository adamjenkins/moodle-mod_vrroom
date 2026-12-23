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

namespace mod_vrroom;

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/fixtures/page_output.php');

/**
 * Tests that a room package's title is escaped once where it is shown.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\form\package_licence::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom_mod_form::class)]
final class package_titles_test extends \advanced_testcase {
    use page_output;

    /**
     * An activity with a package whose title holds an ampersand.
     *
     * @return \stdClass course, module, packageid
     */
    private function setup_package(): \stdClass {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $id = $DB->insert_record('vrroom_packages', (object)['vrroomid' => $module->id, 'packageid' => 'test-room',
            'version' => '1.0.0', 'kind' => 'room', 'title' => 'Bed & breakfast', 'sha256' => str_repeat('b', 64),
            'manifest' => '{}', 'userid' => 2, 'timecreated' => time()]);
        return (object)['course' => $course, 'module' => $module, 'packageid' => $id];
    }

    /**
     * On the licence page.
     */
    public function test_licence_page(): void {
        $fx = $this->setup_package();
        $html = $this->page_output('packagelicence.php', ['id' => $fx->packageid]);
        $this->assertStringContainsString('Bed &amp; breakfast', $html);
        $this->assertStringNotContainsString('&amp;amp;', $html);
    }

    /**
     * In the settings form: the list and the names of its links.
     */
    public function test_settings_form(): void {
        global $CFG, $PAGE;
        require_once($CFG->dirroot . '/course/modlib.php');
        require_once($CFG->dirroot . '/mod/vrroom/mod_form.php');
        $fx = $this->setup_package();
        $cm = get_coursemodule_from_id('vrroom', $fx->module->cmid, 0, false, MUST_EXIST);
        $PAGE = new \moodle_page();
        $PAGE->set_course($fx->course);
        $PAGE->set_url('/course/modedit.php', ['update' => $cm->id]);
        [$cm, , , $data, $cw] = get_moduleinfo_data($cm, $fx->course);
        $form = new \mod_vrroom_mod_form($data, $cw->section, $cm, $fx->course);
        $form->set_data($data);
        $html = $form->render();
        $this->assertStringContainsString(
            'aria-label="' . get_string('packagedownload', 'vrroom') . ': Bed &amp; breakfast (1.0.0;',
            $html
        );
        $this->assertStringNotContainsString('Bed &amp;amp;', $html);
    }
}
