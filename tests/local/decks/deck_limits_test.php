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

/**
 * Tests that preparing a slide deck always ends: size limits, errors and stopped runs give a failed deck with a reason.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(deck_manager::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\task\render_deck::class)]
final class deck_limits_test extends \advanced_testcase {
    /**
     * The ordinary file storage again.
     */
    protected function tearDown(): void {
        global $CFG;
        unset($CFG->alternative_file_system_class);
        get_file_storage(true);
        parent::tearDown();
    }

    /**
     * An activity and its teacher.
     *
     * @return \stdClass
     */
    private function setup_activity(): \stdClass {
        global $DB;
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        return (object)[
            'vrroom' => $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST),
            'context' => \context_module::instance($module->cmid),
            'teacher' => $generator->create_and_enrol($course, 'editingteacher'),
        ];
    }

    /**
     * Upload one file as the deck of the screen.
     *
     * @param \stdClass $fx the activity (setup_activity())
     * @param string $name file name
     * @param string $content
     * @return \stdClass the deck row
     */
    private function upload(\stdClass $fx, string $name, string $content): \stdClass {
        $file = get_file_storage()->create_file_from_string([
            'contextid' => \context_user::instance($fx->teacher->id)->id, 'component' => 'user', 'filearea' => 'draft',
            'itemid' => random_int(1, 999999999), 'filepath' => '/', 'filename' => $name,
        ], $content);
        return deck_manager::store($fx->vrroom, $fx->context, 'screen', [$file], (int)$fx->teacher->id);
    }

    /**
     * A PNG picture (with a palette: small in memory).
     *
     * @param int $width
     * @param int $height
     * @return string
     */
    private static function png(int $width, int $height): string {
        $image = imagecreate($width, $height);
        imagecolorallocate($image, 200, 220, 240);
        ob_start();
        imagepng($image);
        return (string)ob_get_clean();
    }

    /**
     * Do something each time a stored file's content is read.
     *
     * @param \Closure $onread
     */
    private function on_read(\Closure $onread): void {
        global $CFG;
        require_once($CFG->libdir . '/filestorage/file_system_filedir.php');
        $system = new class extends \file_system_filedir {
            /** @var \Closure|null What to do before a file is read. */
            public static ?\Closure $onread = null;

            /**
             * The content of a file.
             *
             * @param \stored_file $file
             * @return string
             */
            public function get_content(\stored_file $file) {
                (self::$onread)($file);
                return parent::get_content($file);
            }
        };
        $system::$onread = $onread;
        $CFG->alternative_file_system_class = get_class($system);
        get_file_storage(true);
    }

    /**
     * Run the queued render tasks once.
     *
     * @return string the error a task ended with, '' for none
     */
    private function run_render_tasks(): string {
        ob_start();
        try {
            $this->runAdhocTasks(\mod_vrroom\task\render_deck::class);
        } catch (\Throwable $e) {
            return get_class($e) . ': ' . $e->getMessage();
        } finally {
            ob_end_clean();
        }
        return '';
    }

    /**
     * The width and height of a deck's first page.
     *
     * @param \stdClass $fx the activity (setup_activity())
     * @param int $deckid
     * @return int[]
     */
    private static function page_size(\stdClass $fx, int $deckid): array {
        $page = get_file_storage()->get_file($fx->context->id, 'mod_vrroom', deck_manager::PAGES_AREA, $deckid, '/', '1.png');
        return array_slice(getimagesizefromstring($page->get_content()), 0, 2);
    }

    /**
     * The start of a PNG file that says it has 30000 x 30000 pixels (its header only: there is no picture to open).
     *
     * @return string
     */
    private static function large_png_header(): string {
        $header = 'IHDR' . pack('NN', 30000, 30000) . "\x08\x02\0\0\0";
        return "\x89PNG\r\n\x1a\n" . pack('N', 13) . $header . pack('N', crc32($header));
    }

    /**
     * Check that a deck failed for a reason the teacher can read.
     *
     * @param \stdClass $fx the activity (setup_activity())
     * @param int $deckid
     * @param string $error the reason: a string key
     * @param string $thrown what the task ended with
     */
    private function assert_failed(\stdClass $fx, int $deckid, string $error, string $thrown): void {
        global $DB;
        $deck = $DB->get_record('vrroom_decks', ['id' => $deckid], '*', MUST_EXIST);
        $this->assertSame('failed', $deck->state, $thrown);
        $this->assertSame($error, $deck->error);
        $this->assertNotSame('', deck_manager::describe($deck, $fx->context)['error']);
        $this->assertSame(0, $DB->count_records('task_adhoc', ['classname' => '\\mod_vrroom\\task\\render_deck']));
    }

    /**
     * A picture over the limit of pixels is refused by its header, with a reason of its own.
     */
    public function test_picture_over_the_limit(): void {
        $fx = $this->setup_activity();
        $deck = $this->upload($fx, 'large.png', self::large_png_header());
        $thrown = $this->run_render_tasks();
        $this->assert_failed($fx, (int)$deck->id, 'deckpicturetoolarge', $thrown);
    }

    /**
     * A PDF's rendered page is measured in the same way before it is opened.
     */
    public function test_pdf_page_over_the_limit(): void {
        global $CFG;
        $fx = $this->setup_activity();
        // In the place of Ghostscript: a program that leaves the large picture as page 1.
        $dir = make_request_directory();
        file_put_contents($dir . '/large.png', self::large_png_header());
        file_put_contents($dir . '/gs', "#!/bin/sh\nfor a in \"\$@\"; do case \"\$a\" in -sOutputFile=*)\n"
            . 'cp ' . escapeshellarg($dir . '/large.png') . ' "$(dirname "${a#-sOutputFile=}")/page-1.png";;' . "\nesac; done\n");
        chmod($dir . '/gs', 0700);
        if (!is_executable($dir . '/gs')) {
            $this->markTestSkipped('Programs cannot be run from the temporary directory here.');
        }
        $CFG->pathtogs = $dir . '/gs';
        $deck = $this->upload($fx, 'large.pdf', '%PDF-1.4');
        $thrown = $this->run_render_tasks();
        $this->assert_failed($fx, (int)$deck->id, 'deckpicturetoolarge', $thrown);
    }

    /**
     * Any error while a deck is prepared makes it failed.
     */
    public function test_any_error_makes_the_deck_failed(): void {
        $fx = $this->setup_activity();
        $deck = $this->upload($fx, 'a.png', self::png(40, 30));
        $this->on_read(function (): void {
            throw new \RuntimeException('The disk is gone');
        });
        $thrown = $this->run_render_tasks();
        $this->assert_failed($fx, (int)$deck->id, 'deckrenderfailed', $thrown);
    }

    /**
     * A task whose run was stopped is not tried on the deck again: the deck is failed and the task done.
     */
    public function test_stopped_run_is_not_repeated(): void {
        global $DB;
        $fx = $this->setup_activity();
        $deck = $this->upload($fx, 'a.png', self::png(40, 30));
        // As core leaves a task whose process ended in the middle.
        $DB->set_field('task_adhoc', 'faildelay', 60, ['classname' => '\\mod_vrroom\\task\\render_deck']);
        $thrown = $this->run_render_tasks();
        $this->assert_failed($fx, (int)$deck->id, 'deckrenderfailed', $thrown);
    }

    /**
     * A very flat picture and a large photo are ordinary slides.
     */
    public function test_ordinary_pictures(): void {
        global $DB;
        $fx = $this->setup_activity();
        foreach ([[5000, 1, 1], [6000, 4000, 1067]] as [$width, $height, $expected]) {
            $deck = $this->upload($fx, 'a.png', self::png($width, $height));
            $thrown = $this->run_render_tasks();
            $this->assertSame('ready', $DB->get_field('vrroom_decks', 'state', ['id' => $deck->id]), $thrown);
            $this->assertSame([deck_manager::PAGE_WIDTH, $expected], self::page_size($fx, (int)$deck->id));
        }
    }
}
