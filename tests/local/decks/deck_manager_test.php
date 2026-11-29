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

namespace mod_vrroom\local\decks;

use core_external\external_api;
use mod_vrroom\external\editor_decks;

/**
 * Tests of slide decks on the rooms' screens: storing, rendering (pictures, PDF), failures, deletion, the editor
 * service, privacy and backup.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(deck_manager::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\task\render_deck::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(editor_decks::class)]
final class deck_manager_test extends \advanced_testcase {
    /**
     * Course functions (deleting and duplicating a module).
     */
    public static function setUpBeforeClass(): void {
        global $CFG;
        require_once($CFG->dirroot . '/course/lib.php');
        parent::setUpBeforeClass();
    }

    /**
     * A course with an activity and its editing teacher.
     *
     * @return \stdClass
     */
    private function setup_activity(): \stdClass {
        global $DB;
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id, 'stationtitles' => 'Vase|Portrait']);
        return (object)[
            'course' => $course,
            'module' => $module,
            'vrroom' => $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST),
            'context' => \context_module::instance($module->cmid),
            'teacher' => $generator->create_and_enrol($course, 'editingteacher'),
            'student' => $generator->create_and_enrol($course, 'student'),
        ];
    }

    /**
     * A file in the teacher's draft area.
     *
     * @param int $userid
     * @param string $name
     * @param string $content
     * @return \stored_file
     */
    private static function draft(int $userid, string $name, string $content): \stored_file {
        return get_file_storage()->create_file_from_string([
            'contextid' => \context_user::instance($userid)->id, 'component' => 'user', 'filearea' => 'draft',
            'itemid' => random_int(1, 999999999), 'filepath' => '/', 'filename' => $name,
        ], $content);
    }

    /**
     * A PNG picture.
     *
     * @param int $width
     * @param int $height
     * @return string
     */
    private static function png(int $width, int $height): string {
        $image = imagecreatetruecolor($width, $height);
        ob_start();
        imagepng($image);
        return (string)ob_get_clean();
    }

    /**
     * A two-page PDF (one line of text on each page).
     *
     * @return string
     */
    private static function pdf(): string {
        $objects = [
            '<< /Type /Catalog /Pages 2 0 R >>',
            '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 640 360] /Contents 5 0 R /Resources << /Font << /F1 6 0 R >> >> >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 640 360] /Contents 5 0 R /Resources << /Font << /F1 6 0 R >> >> >>',
            "<< /Length 39 >>\nstream\nBT /F1 48 Tf 100 150 Td (A slide) Tj ET\nendstream",
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        ];
        $pdf = "%PDF-1.4\n";
        $offsets = [];
        foreach ($objects as $i => $object) {
            $offsets[] = strlen($pdf);
            $pdf .= ($i + 1) . " 0 obj\n{$object}\nendobj\n";
        }
        $xref = strlen($pdf);
        $pdf .= "xref\n0 " . (count($objects) + 1) . "\n0000000000 65535 f \n";
        foreach ($offsets as $offset) {
            $pdf .= sprintf("%010d 00000 n \n", $offset);
        }
        return $pdf . "trailer\n<< /Size " . (count($objects) + 1) . " /Root 1 0 R >>\nstartxref\n{$xref}\n%%EOF\n";
    }

    /**
     * Run the queued render tasks.
     */
    private function run_render_tasks(): void {
        ob_start();
        $this->runAdhocTasks(\mod_vrroom\task\render_deck::class);
        ob_end_clean();
    }

    /**
     * Pictures become pages, scaled down to PAGE_WIDTH; the deck is ready and described for the room.
     */
    public function test_pictures(): void {
        global $DB;
        $fx = $this->setup_activity();
        $files = [self::draft((int)$fx->teacher->id, 'b.png', self::png(2000, 1000)),
            self::draft((int)$fx->teacher->id, 'a.png', self::png(800, 600))];
        $deck = deck_manager::store($fx->vrroom, $fx->context, 'screen', $files, (int)$fx->teacher->id);
        $this->assertSame('preparing', $deck->state);
        $this->assertSame('a.png, b.png', $deck->title);
        $this->run_render_tasks();
        $deck = $DB->get_record('vrroom_decks', ['id' => $deck->id]);
        $this->assertSame('ready', $deck->state);
        $this->assertEquals(2, $deck->pages);
        $page = get_file_storage()->get_file($fx->context->id, 'mod_vrroom', deck_manager::PAGES_AREA, $deck->id, '/', '2.png');
        $this->assertSame(deck_manager::PAGE_WIDTH, getimagesizefromstring($page->get_content())[0]);
        $described = deck_manager::describe($deck, $fx->context);
        $this->assertSame(2, $described['pages']);
        $this->assertStringContainsString('/deckpages/' . $deck->id . '/{n}.png', $described['pageurl']);
    }

    /**
     * A PDF is rendered page by page with Ghostscript.
     */
    public function test_pdf(): void {
        global $CFG, $DB;
        if (!is_executable('/usr/bin/gs')) {
            $this->markTestSkipped('Ghostscript is not installed here.');
        }
        $fx = $this->setup_activity();
        $CFG->pathtogs = '/usr/bin/gs';
        $deck = deck_manager::store(
            $fx->vrroom,
            $fx->context,
            'screen',
            [self::draft((int)$fx->teacher->id, 'talk.pdf', self::pdf())],
            (int)$fx->teacher->id
        );
        $this->run_render_tasks();
        $deck = $DB->get_record('vrroom_decks', ['id' => $deck->id]);
        $this->assertSame('ready', $deck->state, $deck->error);
        $this->assertEquals(2, $deck->pages);
    }

    /**
     * Failures say why: no Ghostscript for a PDF, no converter for a presentation, an unreadable picture, too many
     * pages; a replaced deck keeps its old pages until the new ones are ready.
     */
    public function test_failures_and_replacing(): void {
        global $CFG, $DB;
        $fx = $this->setup_activity();
        $teacher = (int)$fx->teacher->id;
        $first = [self::draft($teacher, 'a.png', self::png(40, 30))];
        $deck = deck_manager::store($fx->vrroom, $fx->context, 'screen', $first, $teacher);
        $this->run_render_tasks();

        $CFG->pathtogs = '';
        deck_manager::store($fx->vrroom, $fx->context, 'screen', [self::draft($teacher, 't.pdf', self::pdf())], $teacher);
        $replaced = $DB->get_record('vrroom_decks', ['id' => $deck->id]);
        $this->assertSame('preparing', $replaced->state);
        $this->assertEquals(1, $replaced->pages, 'the old pages stay until the new ones are ready');
        $this->run_render_tasks();
        $this->assertSame('decknogs', $DB->get_field('vrroom_decks', 'error', ['id' => $deck->id]));
        $this->assertSame('failed', $DB->get_field('vrroom_decks', 'state', ['id' => $deck->id]));

        deck_manager::store($fx->vrroom, $fx->context, 'screen', [self::draft($teacher, 't.pptx', 'PK not really')], $teacher);
        $this->run_render_tasks();
        $this->assertSame('decknoconverter', $DB->get_field('vrroom_decks', 'error', ['id' => $deck->id]));

        deck_manager::store($fx->vrroom, $fx->context, 'screen', [self::draft($teacher, 'x.png', 'not a picture')], $teacher);
        $this->run_render_tasks();
        $this->assertSame('deckunreadable', $DB->get_field('vrroom_decks', 'error', ['id' => $deck->id]));

        set_config('slidesmaxpages', 1, 'mod_vrroom');
        deck_manager::store(
            $fx->vrroom,
            $fx->context,
            'screen',
            [self::draft($teacher, 'a.png', self::png(40, 30)), self::draft($teacher, 'b.png', self::png(40, 30))],
            $teacher
        );
        $this->run_render_tasks();
        $this->assertSame('decktoomanypages', $DB->get_field('vrroom_decks', 'error', ['id' => $deck->id]));
        $this->assertStringContainsString('more slides', deck_manager::describe(
            $DB->get_record('vrroom_decks', ['id' => $deck->id]),
            $fx->context
        )['error']);
    }

    /**
     * The server keeps the size limit and the one folder, whatever the file picker was told: nothing is stored.
     */
    public function test_too_large_or_in_a_folder_refused(): void {
        global $DB;
        $fx = $this->setup_activity();
        $teacher = (int)$fx->teacher->id;
        set_config('slidesmaxsize', 1, 'mod_vrroom');
        $big = self::draft($teacher, 'big.png', str_repeat('x', 1048577));
        try {
            deck_manager::store($fx->vrroom, $fx->context, 'screen', [$big], $teacher);
            $this->fail('A deck over the size limit was stored.');
        } catch (\moodle_exception $e) {
            $this->assertSame('decktoolarge', $e->errorcode);
        }
        $nested = get_file_storage()->create_file_from_string([
            'contextid' => \context_user::instance($teacher)->id, 'component' => 'user', 'filearea' => 'draft',
            'itemid' => random_int(1, 999999999), 'filepath' => '/sub/', 'filename' => 'a.png',
        ], self::png(40, 30));
        try {
            deck_manager::store($fx->vrroom, $fx->context, 'screen', [$nested], $teacher);
            $this->fail('A deck file in a folder was stored.');
        } catch (\moodle_exception $e) {
            $this->assertSame('deckbadupload', $e->errorcode);
        }
        $this->assertSame(0, $DB->count_records('vrroom_decks', ['vrroomid' => $fx->vrroom->id]));
    }

    /**
     * The editor's service lists the decks and takes one away (files too); students may not use it.
     */
    public function test_editor_service_and_deletion(): void {
        global $DB;
        $fx = $this->setup_activity();
        $this->setUser($fx->teacher);
        $deck = deck_manager::store(
            $fx->vrroom,
            $fx->context,
            'screen',
            [self::draft((int)$fx->teacher->id, 'a.png', self::png(40, 30))],
            (int)$fx->teacher->id
        );
        $this->run_render_tasks();
        $result = external_api::clean_returnvalue(editor_decks::execute_returns(), editor_decks::execute($fx->module->cmid));
        $this->assertSame('screen', $result['decks'][0]['screen']);
        $this->assertSame('ready', $result['decks'][0]['state']);

        $result = external_api::clean_returnvalue(
            editor_decks::execute_returns(),
            editor_decks::execute($fx->module->cmid, 'screen')
        );
        $this->assertSame([], $result['decks']);
        $fs = get_file_storage();
        $this->assertTrue($fs->is_area_empty($fx->context->id, 'mod_vrroom', deck_manager::PAGES_AREA, $deck->id));
        $this->assertTrue($fs->is_area_empty($fx->context->id, 'mod_vrroom', deck_manager::SOURCE_AREA, $deck->id));

        // Deleting the activity takes its decks.
        deck_manager::store(
            $fx->vrroom,
            $fx->context,
            'screen',
            [self::draft((int)$fx->teacher->id, 'a.png', self::png(40, 30))],
            (int)$fx->teacher->id
        );
        course_delete_module($fx->module->cmid);
        // Deprecated in Moodle 5.3 (core_courseformat cmactions), not in 5.2: the notice is not what is tested here.
        $this->resetDebugging();
        $this->assertFalse($DB->record_exists('vrroom_decks', ['vrroomid' => $fx->vrroom->id]));
    }

    /**
     * Students may not list or remove decks.
     */
    public function test_editor_service_refuses_students(): void {
        $fx = $this->setup_activity();
        $this->setUser($fx->student);
        $this->expectException(\required_capability_exception::class);
        editor_decks::execute($fx->module->cmid);
    }

    /**
     * Privacy: the uploader is found, exported and forgotten (the deck stays, as the activity's content).
     */
    public function test_privacy(): void {
        global $DB;
        $fx = $this->setup_activity();
        $deck = deck_manager::store(
            $fx->vrroom,
            $fx->context,
            'screen',
            [self::draft((int)$fx->teacher->id, 'a.png', self::png(40, 30))],
            (int)$fx->teacher->id
        );
        $contexts = \mod_vrroom\privacy\provider::get_contexts_for_userid((int)$fx->teacher->id)->get_contextids();
        $this->assertContains((int)$fx->context->id, array_map('intval', $contexts));
        $list = new \core_privacy\local\request\approved_contextlist($fx->teacher, 'mod_vrroom', [$fx->context->id]);
        \mod_vrroom\privacy\provider::export_user_data($list);
        $exported = \core_privacy\local\request\writer::with_context($fx->context)
            ->get_data([get_string('privacy:decks', 'mod_vrroom')]);
        $this->assertSame('a.png', $exported->decks[0]->title);
        \mod_vrroom\privacy\provider::delete_data_for_user($list);
        $this->assertEquals(0, $DB->get_field('vrroom_decks', 'userid', ['id' => $deck->id]));
        $this->assertTrue($DB->record_exists('vrroom_decks', ['id' => $deck->id]));
    }

    /**
     * Backup and restore (as an activity duplicate) bring the deck and its pages, under the new deck's id.
     */
    public function test_duplicate(): void {
        global $DB;
        $fx = $this->setup_activity();
        $this->setAdminUser();
        $deck = deck_manager::store(
            $fx->vrroom,
            $fx->context,
            'screen',
            [self::draft((int)$fx->teacher->id, 'a.png', self::png(40, 30))],
            (int)$fx->teacher->id
        );
        $this->run_render_tasks();
        $cm = get_coursemodule_from_id('vrroom', $fx->module->cmid, 0, false, MUST_EXIST);
        $newcm = duplicate_module($fx->course, $cm);
        // Deprecated in Moodle 5.3 (core_courseformat cmactions), not in 5.2: the notice is not what is tested here.
        $this->resetDebugging();
        $newcontext = \context_module::instance($newcm->id);
        $copy = $DB->get_record('vrroom_decks', ['vrroomid' => $newcm->instance], '*', MUST_EXIST);
        $this->assertNotEquals($deck->id, $copy->id);
        $this->assertSame('ready', $copy->state);
        $this->assertEquals(1, $copy->pages);
        $this->assertTrue(get_file_storage()->file_exists(
            $newcontext->id,
            'mod_vrroom',
            deck_manager::PAGES_AREA,
            $copy->id,
            '/',
            '1.png'
        ));
    }
}
