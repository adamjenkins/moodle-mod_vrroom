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

namespace mod_vrroom\local\packages;

use mod_vrroom\local\instance_manager;
use mod_vrroom\local\questions\slots;
use mod_vrroom\local\scene\environment_registry;

/**
 * World packages (DESIGN-0.2.6 item 6): several rooms, their links, a scene document and a task graph in one file,
 * read, imported as one activity with a scene per room and portals at the links, and exported again (--world).
 *
 * The rooms are the built-in café exported by room_exporter (as package_test's valid package is), twice: rooms/cafe/
 * and rooms/annex/.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(world_reader::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(world_importer::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(world_exporter::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(room_exporter::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(package_store::class)]
final class world_test extends \advanced_testcase {
    /**
     * Where the café's visitors start, [x, y, z].
     *
     * @return float[]
     */
    private static function start(): array {
        $def = environment_registry::get('vrroom/cafe-bar');
        return array_map('floatval', array_values($def['spawn']['position']));
    }

    /**
     * The annex's scene document: physical things (a crate, a plate that opens a gate), a zone, its own start point.
     *
     * @return array
     */
    private static function annex_scene(): array {
        $def = environment_registry::get('vrroom/cafe-bar');
        $at = self::start();
        return [
            'schema' => 'vrroom-scene/1',
            'id' => 'annex-scene',
            'name' => 'Annex',
            'environment' => $def['environment'],
            'physics' => ['calm' => true],
            'spawn' => [['id' => 'annex-door', 'position' => $at, 'yaw' => 0]],
            'zones' => [['id' => 'counter', 'center' => $at, 'size' => [2, 2, 2]]],
            'props' => [
                ['id' => 'crate', 'shape' => 'box', 'position' => $at, 'size' => [0.4, 0.4, 0.4],
                    'physics' => ['body' => 'dynamic', 'mass' => 2.5, 'friction' => 0.6, 'bounce' => 0.1]],
                ['id' => 'plate', 'shape' => 'box', 'position' => $at, 'size' => [1, 0.05, 1],
                    'physics' => ['body' => 'fixed', 'plate' => ['weight' => 2, 'opens' => ['gate']]]],
                ['id' => 'gate', 'shape' => 'box', 'position' => $at, 'size' => [1, 2, 0.1]],
            ],
            'interactables' => [],
        ];
    }

    /**
     * A world of two rooms (the café twice), linked both ways, with the annex's scene document and a task graph that
     * names a question (which must not be carried).
     *
     * @param callable|null $change Gets the open \ZipArchive before it is closed.
     * @param callable|null $annex Gets the annex's scene document and returns it changed.
     * @param callable|null $tasks Gets the task graph and returns it changed.
     * @return string The .vrpack file.
     */
    private function world(?callable $change = null, ?callable $annex = null, ?callable $tasks = null): string {
        $out = make_request_directory() . '/world.vrpack';
        $zip = new \ZipArchive();
        $this->assertTrue($zip->open($out, \ZipArchive::CREATE | \ZipArchive::OVERWRITE));
        $this->assertTrue(room_exporter::add_room($zip, 'rooms/cafe/', 'vrroom', 'cafe-bar'));
        $this->assertTrue(room_exporter::add_room($zip, 'rooms/annex/', 'vrroom', 'cafe-bar'));
        $zip->addFromString('package.json', json_encode(['schema' => package_reader::SCHEMA, 'kind' => 'world',
            'id' => 'two-rooms', 'version' => '1.0.0', 'title' => 'Two rooms']));
        $at = self::start();
        $zip->addFromString('world.json', json_encode([
            'start' => 'cafe',
            'rooms' => [['id' => 'cafe', 'title' => 'Café'], ['id' => 'annex', 'title' => 'Annex']],
            'links' => [
                ['from' => 'cafe', 'at' => $at, 'to' => 'annex', 'arrive' => 'annex-door', 'label' => 'To the annex'],
                ['from' => 'annex', 'at' => $at, 'to' => 'cafe', 'arrive' => 'start', 'label' => 'Back to the café'],
            ],
        ]));
        $scene = self::annex_scene();
        $zip->addFromString('scenes/annex.json', json_encode($annex ? $annex($scene) : $scene));
        $graph = [
            'schema' => 'vrroom-graph/1',
            'hidden' => [],
            'objectives' => [
                ['id' => 'visit-counter', 'type' => 'visit_zone', 'title' => 'Visit the counter', 'zone' => 'counter',
                    'required' => true],
                ['id' => 'quiz', 'type' => 'answer_question', 'title' => 'Answer the question', 'slot' => 1,
                    'questionbankentryid' => 999999],
            ],
            'rules' => [],
        ];
        $zip->addFromString('graph.json', json_encode($tasks ? $tasks($graph) : $graph));
        if ($change) {
            $change($zip);
        }
        $zip->close();
        return $out;
    }

    /**
     * An empty-room activity in a new course.
     *
     * @return array [vrroom row, context]
     */
    private function activity(): array {
        global $DB;
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'blank']);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        return [$vrroom, \context_module::instance($module->cmid)];
    }

    /**
     * The portals of a scene.
     *
     * @param array $scene The scene.
     * @return array[]
     */
    private static function portals(array $scene): array {
        return array_values(array_filter($scene['interactables'] ?? [], fn($item) => ($item['kind'] ?? null) === 'portal'));
    }

    /**
     * Check an activity holds the world: two scenes (the café first), a portal each way to the right start point, the
     * annex's physics, the rooms as the activity's own packages, the question link cleared and no question made.
     *
     * @param \stdClass $vrroom The activity.
     * @param \context_module $context Its context.
     */
    private function assert_world(\stdClass $vrroom, \context_module $context): void {
        global $DB;
        $scenes = instance_manager::get_scenes((int)$vrroom->id);
        $this->assertCount(2, $scenes);
        [$cafe, $annex] = $scenes;
        $this->assertSame('Café', $cafe['name']);
        $this->assertSame('Annex', $annex['name']);
        $this->assertNotSame($cafe['id'], $annex['id']);

        // A portal each way, to the start point the link names.
        $there = self::portals($cafe);
        $back = self::portals($annex);
        $this->assertCount(1, $there);
        $this->assertCount(1, $back);
        $this->assertSame($annex['id'], $there[0]['target']['scene']);
        $this->assertSame('annex-door', $there[0]['target']['spawn']);
        $this->assertSame('To the annex', $there[0]['name']);
        $this->assertEqualsWithDelta(self::start(), $there[0]['position'], 0.0001);
        $this->assertSame($cafe['id'], $back[0]['target']['scene']);
        $this->assertSame($cafe['spawn'][0]['id'], $back[0]['target']['spawn']);

        // The annex's physical things as its scene document had them.
        $this->assertTrue($annex['physics']['calm']);
        $props = array_column($annex['props'], null, 'id');
        $this->assertSame('dynamic', $props['crate']['physics']['body']);
        $this->assertEqualsWithDelta(2.5, $props['crate']['physics']['mass'], 0.0001);
        $this->assertEqualsWithDelta(0.6, $props['crate']['physics']['friction'], 0.0001);
        $this->assertSame(['gate'], $props['plate']['physics']['plate']['opens']);
        $this->assertSame('counter', $annex['zones'][0]['id']);

        // Each room in the activity's own copy of its package.
        foreach ([$cafe, $annex] as $scene) {
            $this->assertSame('pack', $scene['environment']['type']);
            $this->assertMatchesRegularExpression('/^pkg\d+$/', $scene['environment']['pack']);
            $row = package_store::get((int)substr($scene['environment']['pack'], 3));
            $this->assertSame((int)$vrroom->id, (int)$row->vrroomid);
            $this->assertSame('room', $row->kind);
        }

        // The tasks, with the question link cleared: the slot stays, no question is bound.
        $graph = instance_manager::get_graph((int)$vrroom->id);
        $objectives = array_column($graph['objectives'], null, 'id');
        $this->assertSame('counter', $objectives['visit-counter']['zone']);
        $this->assertSame(1, $objectives['quiz']['slot']);
        $this->assertArrayNotHasKey('questionbankentryid', $objectives['quiz']);
        $this->assertSame([], slots::get_slots((int)$vrroom->id, $context));
        $this->assertGreaterThan(0, (int)$DB->get_field('vrroom', 'customised', ['id' => $vrroom->id]));
    }

    public function test_world_reads(): void {
        $this->resetAfterTest();
        $read = world_reader::read($this->world(), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertSame('cafe', $read['world']['start']);
        $this->assertSame(['cafe', 'annex'], array_keys($read['rooms']));
        $this->assertSame('cafe-bar', $read['rooms']['annex']['read']['package']['id']);
        $this->assertSame(['annex'], array_keys($read['scenes']));
        $this->assertCount(2, $read['world']['links']);
        $this->assertSame(['Answer the question'], $read['cleared']);
        $quiz = array_column($read['graph']['objectives'], null, 'id')['quiz'];
        $this->assertArrayNotHasKey('questionbankentryid', $quiz);
        $this->assertTrue(world_reader::is_world($this->world()));
        $cafe = make_request_directory() . '/cafe.vrpack';
        room_exporter::export('vrroom', 'cafe-bar', $cafe);
        $this->assertFalse(world_reader::is_world($cafe));
    }

    public function test_import_makes_scenes_and_portals(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $questions = $DB->count_records('question');
        $result = world_importer::import($this->world(), $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertSame(['cafe', 'annex'], array_keys($result['scenes']));
        $this->assert_world($vrroom, $context);
        // Questions are never carried, and nothing is made in a question bank.
        $this->assertSame($questions, $DB->count_records('question'));
    }

    public function test_export_world_round_trips(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$first, $firstcontext] = $this->activity();
        $this->assertTrue(world_importer::import($this->world(), $first, $firstcontext, 2, true)['ok']);

        $out = make_request_directory() . '/again.vrpack';
        $export = world_exporter::export((int)$first->id, $out);
        $this->assertTrue($export['ok'], $export['message']);
        // The question is noted, and the file reads as a world with both rooms, their scenes and both links.
        $this->assertStringContainsString('Answer the question', implode("\n", $export['notes']));
        $read = world_reader::read($out, make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertCount(2, $read['rooms']);
        $this->assertCount(2, $read['scenes']);
        $this->assertCount(2, $read['world']['links']);
        $this->assertNotEmpty($read['world']['notes']);
        foreach ($read['rooms'] as $room) {
            $this->assertNotNull($room);
        }

        // Imported into another activity, it is the same world (no portal twice: the links name the scenes' portals).
        [$second, $secondcontext] = $this->activity();
        $result = world_importer::import($out, $second, $secondcontext, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assert_world($second, $secondcontext);
    }

    public function test_added_world_gets_new_ids(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $this->assertTrue(world_importer::import($this->world(), $vrroom, $context, 2, true)['ok']);
        $result = world_importer::import($this->world(), $vrroom, $context, 2, false);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $scenes = instance_manager::get_scenes((int)$vrroom->id);
        $this->assertCount(4, $scenes);
        // The second annex's zone, start point and the tasks naming them are renamed; its question slot follows the first.
        $annex = $scenes[3];
        $this->assertSame('counter-2', $annex['zones'][0]['id']);
        $this->assertSame($annex['id'], self::portals($scenes[2])[0]['target']['scene']);
        $this->assertSame('annex-door-2', self::portals($scenes[2])[0]['target']['spawn']);
        $graph = instance_manager::get_graph((int)$vrroom->id);
        $objectives = array_column($graph['objectives'], null, 'id');
        $this->assertCount(4, $objectives);
        $this->assertSame('counter-2', $objectives['visit-counter-2']['zone']);
        $this->assertSame(2, $objectives['quiz-2']['slot']);
    }

    public function test_refusals(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $refusal = function (string $zip): string {
            $read = world_reader::read($zip, make_request_directory());
            $this->assertFalse($read['ok']);
            return implode("\n", array_map(fn($e) => "{$e['file']} [{$e['key']}]: {$e['message']}", $read['errors']));
        };
        $this->assertStringContainsString('must be the id of one of the world\'s rooms', $refusal($this->world(
            function (\ZipArchive $zip): void {
                $world = json_decode($zip->getFromName('world.json'), true);
                $world['links'][0]['to'] = 'nowhere';
                $zip->addFromString('world.json', json_encode($world));
            }
        )));
        $this->assertStringContainsString('no ".."', $refusal($this->world(function (\ZipArchive $zip): void {
            $zip->addFromString('rooms/cafe/../../evil.json', '{}');
        })));
        $this->assertStringContainsString('rooms/annex/room.glb', $refusal($this->world(function (\ZipArchive $zip): void {
            $zip->deleteName('rooms/annex/room.glb');
        })));
        $this->assertStringContainsString('a room world.json does not list', $refusal($this->world(
            function (\ZipArchive $zip): void {
                $zip->addFromString('scenes/attic.json', '{}');
            }
        )));

        // Rooms and tasks with students' attempts are never replaced (and nothing is kept).
        [$vrroom, $context] = $this->activity();
        $DB->insert_record('vrroom_attempts', (object)['vrroomid' => $vrroom->id, 'userid' => 2, 'attempt' => 1,
            'state' => 'inprogress', 'uniqueid' => 987654, 'timestart' => time(), 'timemodified' => time()]);
        $packages = $DB->count_records('vrroom_packages');
        $result = world_importer::import($this->world(), $vrroom, $context, 2, true);
        $this->assertFalse($result['ok']);
        $this->assertSame(get_string('worldhasattempts', 'mod_vrroom'), $result['errors'][0]['message']);
        $this->assertSame($packages, $DB->count_records('vrroom_packages'));
    }
    /**
     * The annex with a 3D model the room editor would have uploaded, its file carried at files/assets/7/cube.glb.
     *
     * @param string $bytes The model file's bytes.
     * @return string The .vrpack file.
     */
    private function world_with_model(string $bytes): string {
        return $this->world(
            fn(\ZipArchive $zip) => $zip->addFromString('files/assets/7/cube.glb', $bytes),
            function (array $scene): array {
                $scene['interactables'][] = ['id' => 'statue', 'kind' => 'model', 'name' => 'Statue',
                    'position' => self::start(), 'rotation' => [0, 0, 0], 'scale' => [1, 1, 1], 'fit' => 1,
                    'file' => ['area' => 'assets', 'itemid' => 7, 'filepath' => '/', 'filename' => 'cube.glb']];
                return $scene;
            }
        );
    }

    /**
     * The model of an activity's annex: its file reference, which must name a real GLB of the activity's editor files.
     *
     * @param \stdClass $vrroom The activity.
     * @param \context_module $context Its context.
     * @return array The reference.
     */
    private function statue_ref(\stdClass $vrroom, \context_module $context): array {
        $annex = instance_manager::get_scenes((int)$vrroom->id)[1];
        $statue = array_column($annex['interactables'], null, 'id')['statue'];
        $ref = $statue['file'];
        $this->assertSame(\mod_vrroom\local\editor\editor_manager::ASSET_AREA, $ref['area']);
        $file = get_file_storage()->get_file($context->id, 'mod_vrroom', $ref['area'], $ref['itemid'], $ref['filepath'],
            $ref['filename']);
        $this->assertNotFalse($file);
        $this->assertTrue(\mod_vrroom\local\editor\editor_manager::is_glb($file));
        return $ref;
    }

    public function test_model_file_carried_both_ways(): void {
        global $CFG;
        $this->resetAfterTest();
        $this->setAdminUser();
        $cube = file_get_contents($CFG->dirroot . '/mod/vrroom/tests/fixtures/cube.glb');
        [$first, $firstcontext] = $this->activity();
        $result = world_importer::import($this->world_with_model($cube), $first, $firstcontext, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        // The reference now names the stored copy, under a new item id of the activity's editor files.
        $ref = $this->statue_ref($first, $firstcontext);
        $this->assertSame('cube.glb', $ref['filename']);

        // Exported, the file is in the world where the scene's reference says, and comes back in another activity.
        $out = make_request_directory() . '/model.vrpack';
        $this->assertTrue(world_exporter::export((int)$first->id, $out)['ok']);
        $zip = new \ZipArchive();
        $this->assertTrue($zip->open($out));
        $this->assertSame($cube, $zip->getFromName(world_reader::file_path($ref)));
        $zip->close();
        [$second, $secondcontext] = $this->activity();
        $result = world_importer::import($out, $second, $secondcontext, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertSame('cube.glb', $this->statue_ref($second, $secondcontext)['filename']);
    }

    public function test_bad_model_file_refused(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $packages = $DB->count_records('vrroom_packages');
        $result = world_importer::import($this->world_with_model('not a model at all'), $vrroom, $context, 2, true);
        $this->assertFalse($result['ok']);
        $errors = array_column($result['errors'], 'message', 'file');
        $this->assertArrayHasKey('files/assets/7/cube.glb', $errors);
        $this->assertStringContainsString('glTF', $errors['files/assets/7/cube.glb']);
        // Nothing kept: no package, no editor file.
        $this->assertSame($packages, $DB->count_records('vrroom_packages'));
        $this->assertSame([], get_file_storage()->get_area_files($context->id, 'mod_vrroom',
            \mod_vrroom\local\editor\editor_manager::ASSET_AREA, false, 'id', false));
    }

    public function test_cleared_question_notice(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $result = world_importer::import($this->world(), $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $notice = get_string('worldquestionscleared', 'mod_vrroom', '"Answer the question"');
        $this->assertContains($notice, array_column($result['warnings'], 'message'));
    }

    public function test_task_naming_missing_object_refused(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $zip = $this->world(null, null, function (array $graph): array {
            $graph['objectives'][] = ['id' => 'touch-ghost', 'type' => 'interact', 'title' => 'Touch the ghost',
                'target' => 'ghost'];
            return $graph;
        });
        $result = world_importer::import($zip, $vrroom, $context, 2, true);
        $this->assertFalse($result['ok']);
        $messages = implode("\n", array_column($result['errors'], 'message'));
        // The task by its name, and the missing thing by its id.
        $this->assertStringContainsString('Touch the ghost', $messages);
        $this->assertStringContainsString(get_string('worldmissing', 'mod_vrroom', 'ghost'), $messages);
    }
}
