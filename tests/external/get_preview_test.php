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

namespace mod_vrroom\external;

use core_external\external_api;

/**
 * Tests of mod_vrroom_get_preview with a draft: the Story tab's "Preview from here" previews unsaved edits, only for
 * someone who may edit the room, and never stores them.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(get_preview::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\local\editor\editor_manager::class)]
final class get_preview_test extends \advanced_testcase {
    /**
     * A course with a gallery, a student, a non-editing teacher, an editing teacher and an outsider.
     *
     * @return \stdClass
     */
    private function setup_activity(): \stdClass {
        $this->resetAfterTest();
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id, 'stationtitles' => 'Vase|Portrait']);
        return (object)[
            'course' => $course,
            'module' => $module,
            'student' => $generator->create_and_enrol($course, 'student'),
            'teacher' => $generator->create_and_enrol($course, 'teacher'),
            'editor' => $generator->create_and_enrol($course, 'editingteacher'),
            'outsider' => $generator->create_user(),
        ];
    }

    /**
     * The editor's document as the editing teacher loads it, with the first task renamed (an unsaved edit).
     *
     * @param \stdClass $fx fixture
     * @param string $title the first task's new title
     * @return string the draft
     */
    private function draft(\stdClass $fx, string $title): string {
        $this->setUser($fx->editor);
        $loaded = external_api::clean_returnvalue(editor_load::execute_returns(), editor_load::execute((int)$fx->module->cmid));
        $document = json_decode($loaded['documentjson'], true);
        $this->assertNotEmpty($document['graph']['objectives']);
        $document['graph']['objectives'][0]['title'] = $title;
        return json_encode([
            'schema' => $document['schema'],
            'revision' => $document['revision'],
            'scenes' => $document['scenes'],
            'graph' => $document['graph'],
            'bindings' => $document['bindings'],
        ]);
    }

    /**
     * What is stored of the activity: its row's graph version, its graphs and its rooms.
     *
     * @param \stdClass $fx fixture
     * @return array
     */
    private function stored(\stdClass $fx): array {
        global $DB;
        $id = (int)$fx->module->id;
        return [
            (int)$DB->get_field('vrroom', 'graphversion', ['id' => $id]),
            $DB->get_records_menu('vrroom_graphs', ['vrroomid' => $id], 'version', 'version, graphjson'),
            $DB->get_records_menu('vrroom_scenes', ['vrroomid' => $id], 'id', 'id, scenejson'),
        ];
    }

    /**
     * The launch config of a preview.
     *
     * @param \stdClass $fx fixture
     * @param string $documentjson the draft, or ''
     * @return array
     */
    private function preview(\stdClass $fx, string $documentjson = ''): array {
        $result = external_api::clean_returnvalue(
            get_preview::execute_returns(),
            get_preview::execute((int)$fx->module->cmid, $documentjson)
        );
        $descriptor = json_decode($result['launchjson'], true);
        return $descriptor['config'] ?? $descriptor;
    }

    /**
     * An editing teacher previews the draft: the preview has the unsaved edit, says it is a draft, and nothing is stored.
     */
    public function test_draft_is_previewed_and_never_stored(): void {
        $fx = $this->setup_activity();
        $draft = $this->draft($fx, 'Draft title not saved');
        $before = $this->stored($fx);

        $this->setUser($fx->editor);
        $config = $this->preview($fx, $draft);
        $this->assertTrue($config['preview']);
        $this->assertTrue($config['previewdraft']);
        $this->assertSame(0, (int)$config['state']['attemptid']);
        $this->assertSame('Draft title not saved', $config['graph']['objectives'][0]['title']);
        $this->assertSame($before, $this->stored($fx), 'the draft is not stored');

        // Without a draft: what is stored, as before.
        $saved = $this->preview($fx);
        $this->assertFalse($saved['previewdraft']);
        $this->assertNotSame('Draft title not saved', $saved['graph']['objectives'][0]['title']);
    }

    /**
     * A student, a non-editing teacher and an outsider calling it with a draft are refused, and nothing is stored.
     */
    public function test_draft_refused_without_the_capability_to_edit(): void {
        $fx = $this->setup_activity();
        $draft = $this->draft($fx, 'Not for students');
        $before = $this->stored($fx);
        foreach (['student', 'teacher', 'outsider'] as $who) {
            $this->setUser($fx->$who);
            try {
                get_preview::execute((int)$fx->module->cmid, $draft);
                $this->fail("{$who} could preview a draft.");
            } catch (\required_capability_exception | \require_login_exception $e) {
                $this->assertNotEmpty($e->getMessage());
            }
        }
        $this->assertSame($before, $this->stored($fx));
    }

    /**
     * A draft the editor's save would refuse is refused here too: not a document, a task naming a room that is not there.
     */
    public function test_invalid_draft_refused(): void {
        $fx = $this->setup_activity();
        $draft = json_decode($this->draft($fx, 'Fine'), true);
        $before = $this->stored($fx);
        $this->setUser($fx->editor);
        $bad = $draft;
        $bad['graph']['objectives'][] = ['id' => 'ghost', 'type' => 'visit_zone', 'title' => 'Ghost', 'zone' => 'nowhere',
            'required' => true];
        foreach (['{"schema": "something-else"}', 'not json', json_encode($bad)] as $documentjson) {
            try {
                get_preview::execute((int)$fx->module->cmid, $documentjson);
                $this->fail('An invalid draft was previewed: ' . substr($documentjson, 0, 40));
            } catch (\moodle_exception $e) {
                $this->assertSame('erroreditorinvalid', $e->errorcode);
            }
        }
        $this->assertSame($before, $this->stored($fx));
    }
}
