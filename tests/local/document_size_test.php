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

namespace mod_vrroom\local;

use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\packages\package_limits;
use mod_vrroom\local\packages\package_reader;
use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\packages\room_exporter;
use mod_vrroom\local\packages\world_reader;

/**
 * The size of a room's document and of a task graph: refused over the limit wherever one comes in, and one stored before
 * there was a limit does not keep the daily clean-up from the other activities.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(editor_manager::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(unused_files::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(world_reader::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(package_limits::class)]
final class document_size_test extends \advanced_testcase {
    protected function tearDown(): void {
        if (method_exists(package_limits::class, 'phpunit_set_free_space')) {
            package_limits::phpunit_set_free_space(null);
        }
        parent::tearDown();
    }

    /**
     * An activity with one empty room.
     *
     * @param \stdClass|null $course Its course, or null for a new one.
     * @return \stdClass {course, vrroom, cm, context}
     */
    private function activity(?\stdClass $course = null): \stdClass {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $course ?? $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'blank']);
        [, $cm] = get_course_and_cm_from_cmid($vrroom->cmid, 'vrroom');
        return (object)['course' => $course, 'vrroom' => $vrroom, 'cm' => $cm, 'context' => \context_module::instance($cm->id)];
    }

    /**
     * The editor refuses to save a room over the limit, and leaves the stored one as it was.
     */
    public function test_editor_refuses_too_large_a_room(): void {
        global $DB;
        $fx = $this->activity();
        $row = $DB->get_record('vrroom', ['id' => $fx->vrroom->id], '*', MUST_EXIST);
        $loaded = editor_manager::load($fx->cm, $fx->context, $row);
        $document = json_decode($loaded['documentjson'], true);
        $before = $DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $row->id]);
        $document['scenes'][0]['note'] = str_repeat('a word ', 450000);
        $refused = '';
        try {
            editor_manager::save($fx->cm, $fx->context, $row, json_encode($document));
        } catch (\moodle_exception $e) {
            $refused = $e->errorcode;
        }
        $this->assertSame('erroreditorinvalid', $refused, 'a room of 3 MB');
        $this->assertSame($before, $DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $row->id]));
    }

    /**
     * The story check refuses a document over the editor's limit before it reads it.
     */
    public function test_story_check_refuses_too_large_a_document(): void {
        global $DB;
        $fx = $this->activity();
        $row = $DB->get_record('vrroom', ['id' => $fx->vrroom->id], '*', MUST_EXIST);
        $document = json_decode(editor_manager::load($fx->cm, $fx->context, $row)['documentjson'], true);
        $document['note'] = str_repeat('a word ', 1300000);
        $this->expectException(\invalid_parameter_exception::class);
        \mod_vrroom\external\check_story::execute((int)$fx->cm->id, json_encode($document));
    }

    /**
     * The daily clean-up leaves an activity with a room over the limit as it is, without reading it, and goes on to the next.
     */
    public function test_clean_up_goes_on_after_too_large_a_room(): void {
        global $DB;
        $clock = $this->mock_clock_with_frozen();
        $large = $this->activity();
        $next = $this->activity($large->course);
        $zip = make_request_directory() . '/cafe-bar.vrpack';
        $this->assertTrue(room_exporter::export('vrroom', 'cafe-bar', $zip)['ok']);
        $kept = package_store::upload($zip, (int)$large->vrroom->id, 2)['id'];
        $gone = package_store::upload($zip, (int)$next->vrroom->id, 2)['id'];
        $DB->set_field('vrroom_scenes', 'scenejson', '{"id":"room","list":[' . implode(',', array_fill(0, 500000, '{"a":1}'))
            . ']}', ['vrroomid' => $large->vrroom->id]);
        $clean = function (): void {
            ob_start();
            (new \mod_vrroom\task\clear_unused_files())->execute();
            ob_end_clean();
        };
        gc_collect_cycles();
        memory_reset_peak_usage();
        $before = memory_get_usage();
        $clean();
        $this->assertLessThan(64 * 1024 * 1024, memory_get_peak_usage() - $before, 'the memory the clean-up needs');
        $clock->bump(31 * DAYSECS);
        $clean();
        $this->assertTrue($DB->record_exists('vrroom_packages', ['id' => $kept]));
        $this->assertFalse($DB->record_exists('vrroom_packages', ['id' => $gone]));
    }

    /**
     * A restored room over the limit is left out; the activity is there, with a room.
     */
    public function test_restore_keeps_a_room_from_before_the_limit(): void {
        global $DB;
        $fx = $this->activity();
        $scene = json_decode($DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $fx->vrroom->id]), true);
        $scene['note'] = str_repeat('a word ', 450000);
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['vrroomid' => $fx->vrroom->id]);
        $newcm = \core_courseformat\formatactions::cm($fx->course->id)->duplicate((int)$fx->cm->id);
        $stored = $DB->get_fieldset_select('vrroom_scenes', 'scenejson', 'vrroomid = ?', [$newcm->instance]);
        $this->assertNotEmpty($stored);
        $this->assertGreaterThan(editor_manager::MAX_DOCUMENT_BYTES, max(array_map('strlen', $stored)));
    }

    /**
     * A world with a room over the limit is refused, with the room's file named.
     */
    public function test_world_with_too_large_a_room_is_refused(): void {
        global $CFG;
        $this->resetAfterTest();
        $zip = make_request_directory() . '/airport.vrpack';
        copy($CFG->dirroot . '/mod/vrroom/stories/airport.vrpack', $zip);
        $archive = new \ZipArchive();
        $this->assertTrue($archive->open($zip));
        $scene = json_decode($archive->getFromName('scenes/airport.json'), true);
        $scene['note'] = str_repeat('a word ', 450000);
        $archive->addFromString('scenes/airport.json', json_encode($scene));
        $archive->setCompressionName('scenes/airport.json', \ZipArchive::CM_STORE);
        $archive->close();
        $read = world_reader::read($zip, make_request_directory());
        $this->assertFalse($read['ok']);
        $this->assertSame('scenes/airport.json', $read['errors'][0]['file']);
    }

    /**
     * A package or a world that would not fit on the disk when unpacked is refused before anything is unpacked.
     */
    public function test_what_does_not_fit_on_the_disk_is_refused(): void {
        global $CFG;
        $this->resetAfterTest();
        $this->setAdminUser();
        $zip = make_request_directory() . '/cafe-bar.vrpack';
        $this->assertTrue(room_exporter::export('vrroom', 'cafe-bar', $zip)['ok']);
        $story = $CFG->dirroot . '/mod/vrroom/stories/airport.vrpack';
        $this->assertTrue(package_reader::read($zip, make_request_directory())['ok']);
        if (method_exists(package_limits::class, 'phpunit_set_free_space')) {
            package_limits::phpunit_set_free_space(1024 * 1024);
        }
        foreach ([[package_reader::class, $zip], [world_reader::class, $story]] as [$reader, $file]) {
            $dir = make_request_directory();
            $this->assertFalse($reader::read($file, $dir)['ok'], $reader);
            $this->assertSame([], array_diff(scandir($dir), ['.', '..']));
        }
    }
}
