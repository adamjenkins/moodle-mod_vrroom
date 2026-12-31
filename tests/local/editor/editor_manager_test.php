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

namespace mod_vrroom\local\editor;

use mod_vrroom\local\instance_manager;
use mod_vrroom\local\panorama;
use mod_vrroom\local\panorama_test_image;
use mod_vrroom\local\questions\slots;
use mod_vrroom\local\scene\environment_registry;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/mod/vrroom/tests/fixtures/panorama_test_image.php');

/**
 * Tests for the room editor's document: load, revision, validation and save.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(editor_manager::class)]
final class editor_manager_test extends \advanced_testcase {
    protected function tearDown(): void {
        environment_registry::phpunit_set_packs(null);
        parent::tearDown();
    }

    /**
     * A course with a two-station gallery, as the admin.
     *
     * @return \stdClass course, cm (cm_info), context, vrroomid
     */
    private function setup_activity(): \stdClass {
        $this->resetAfterTest();
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course();
        $module = $generator->create_module('vrroom', ['course' => $course->id, 'stationtitles' => 'Vase|Portrait']);
        [, $cm] = get_course_and_cm_from_cmid($module->cmid, 'vrroom');
        return (object)[
            'course' => $course,
            'cm' => $cm,
            'context' => \context_module::instance($cm->id),
            'vrroomid' => (int)$module->id,
        ];
    }

    /**
     * The stored vrroom row.
     *
     * @param \stdClass $fx fixture
     * @return \stdClass
     */
    private function vrroom(\stdClass $fx): \stdClass {
        global $DB;
        return $DB->get_record('vrroom', ['id' => $fx->vrroomid], '*', MUST_EXIST);
    }

    /**
     * The editor document as the editor receives it, decoded to arrays.
     *
     * @param \stdClass $fx fixture
     * @return array
     */
    private function load_document(\stdClass $fx): array {
        $loaded = editor_manager::load($fx->cm, $fx->context, $this->vrroom($fx));
        return json_decode($loaded['documentjson'], true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * Save a document as the editor would send it.
     *
     * @param \stdClass $fx fixture
     * @param array $document document
     * @return array save() result
     */
    private function save_document(\stdClass $fx, array $document): array {
        $payload = [
            'schema' => $document['schema'],
            'revision' => $document['revision'],
            'scenes' => $document['scenes'],
            'graph' => $document['graph'],
            'bindings' => $document['bindings'],
        ];
        return editor_manager::save($fx->cm, $fx->context, $this->vrroom($fx), json_encode($payload, JSON_THROW_ON_ERROR));
    }

    /**
     * Assert that saving a document fails with an error code.
     *
     * @param \stdClass $fx fixture
     * @param array $document document
     * @param string $errorcode expected mod_vrroom error code
     * @param string|null $contains text the message must contain
     */
    private function assert_save_fails(\stdClass $fx, array $document, string $errorcode, ?string $contains = null): void {
        try {
            $this->save_document($fx, $document);
            $this->fail("Saving did not fail with {$errorcode}.");
        } catch (\moodle_exception $e) {
            $this->assertSame($errorcode, $e->errorcode, $e->getMessage());
            if ($contains !== null) {
                $this->assertStringContainsString($contains, $e->getMessage());
            }
        }
    }

    /**
     * Store a file in an area of the activity.
     *
     * @param \context $context context
     * @param string $area file area
     * @param int $itemid item id
     * @param string $filename file name
     * @param string $component component
     * @param string|null $content file content; null for a line of text naming the file
     * @return \stored_file
     */
    private static function store_file(
        \context $context,
        string $area,
        int $itemid,
        string $filename,
        string $component = 'mod_vrroom',
        ?string $content = null
    ): \stored_file {
        return get_file_storage()->create_file_from_string([
            'contextid' => $context->id,
            'component' => $component,
            'filearea' => $area,
            'itemid' => $itemid,
            'filepath' => '/',
            'filename' => $filename,
        ], $content ?? 'content of ' . $filename);
    }

    /**
     * A real binary glTF 2.0 model.
     *
     * @return string
     */
    private static function glb(): string {
        global $CFG;
        return file_get_contents($CFG->dirroot . '/mod/vrroom/tests/fixtures/cube.glb');
    }

    /**
     * A second room with one start point.
     *
     * @param array $first the first room (its environment is reused)
     * @param string $id room id
     * @param string $spawnid start point id
     * @return array
     */
    private static function second_room(array $first, string $id, string $spawnid): array {
        return [
            'schema' => 'vrroom-scene/1',
            'id' => $id,
            'name' => 'Cellar',
            'environment' => $first['environment'],
            'spawn' => [['id' => $spawnid, 'position' => [0, 0, 0], 'yaw' => 0]],
            'zones' => [],
            'props' => [],
            'interactables' => [],
        ];
    }

    /**
     * load() returns the five documents with the stored rooms, tasks and limits.
     */
    public function test_load_shape_and_revision(): void {
        $fx = $this->setup_activity();
        $vrroom = $this->vrroom($fx);
        $loaded = editor_manager::load($fx->cm, $fx->context, $vrroom);
        $this->assertSame(['documentjson', 'assetsjson', 'presetsjson', 'questionsjson', 'infojson'], array_keys($loaded));

        $document = json_decode($loaded['documentjson'], true);
        $this->assertSame(editor_manager::DOC_SCHEMA, $document['schema']);
        $this->assertMatchesRegularExpression('/^[0-9a-f]{40}$/', $document['revision']);
        $this->assertSame(editor_manager::revision($vrroom, $fx->context), $document['revision']);
        $this->assertSame('gallery', $document['template']);
        $this->assertSame(0, $document['customised']);
        $this->assertFalse($document['hasattempts']);
        $this->assertCount(1, $document['scenes']);
        $this->assertSame(instance_manager::get_scenes($fx->vrroomid), $document['scenes']);
        $this->assertSame(instance_manager::get_graph($fx->vrroomid), $document['graph']);
        $this->assertSame([], $document['bindings']);

        $this->assertSame([], json_decode($loaded['assetsjson'], true));
        $presets = json_decode($loaded['presetsjson'], true);
        $this->assertArrayHasKey('gallery-hall', $presets);
        $this->assertSame(get_string('preset_galleryhall', 'mod_vrroom'), $presets['gallery-hall']['name']);
        $airport = json_decode($loaded['presetsjson'], true)['vrroom/airport'];
        // The airport's cut-scene camera sets, for a house rule's reset (the examples use checkin and noreturn).
        $this->assertContains('checkin', $airport['camerasets']);
        $this->assertContains('noreturn', $airport['camerasets']);
        $this->assertSame(['a', 'b'], editor_manager::camera_sets([['name' => 'cutscene_b_grab'],
            ['name' => 'cutscene_a_walk_1_end'], ['name' => 'cutscene_grab'], ['name' => 'gate'],
            ['name' => 'cutscene_b_walk_2']]));
        // The room's own props, which a thing can be: the airport's suitcase.
        $this->assertContains('suitcase', array_column($airport['props'], 'name'));
        // A person's avatar part by part, when the avatar designer is installed (optional).
        $info = json_decode($loaded['infojson'], true);
        if (class_exists('\\local_vravatar\\local\\design')) {
            $parts = array_column($info['avatar']['parts'], null, 'key');
            $this->assertContains('short', array_column($parts['hair']['options'], 'value'));
            $this->assertTrue($parts['glasses']['flag']);
            $this->assertArrayNotHasKey('outfit', $parts, 'The outfit is the editor\'s Clothes.');
            $this->assertSame('vrroom-avatar/1', $info['avatar']['defaults']['schema']);
            // The Clothes of a person with a design: the whole wardrobe, the airport traveller's sari too.
            $outfits = array_column($info['avatar']['outfits'], 'label', 'value');
            $this->assertSame('Sari', $outfits['sari']);
            $this->assertArrayHasKey('groundstaff', $outfits);
        } else {
            $this->assertNull($info['avatar']);
        }
        // The story editor's screens: the airport's names, and what each says when no scene changes it.
        $screens = array_column($presets['vrroom/airport']['screens'], 'today', 'name');
        $this->assertSame('sheet', $screens['gate7']['layout']);
        $this->assertSame('cell', $screens['board_vr214_remarks']['layout']);
        // Presets carry the URL of their preview picture (pix/environments/<id>.jpg).
        $this->assertStringContainsString('environments/gallery-hall', $presets['gallery-hall']['previewurl']);
        $this->assertStringContainsString('environments/courtyard', $presets['courtyard']['previewurl']);
        $this->assertIsArray(json_decode($loaded['questionsjson'], true));

        $info = json_decode($loaded['infojson'], true);
        $this->assertSame((int)$fx->cm->id, $info['cmid']);
        $this->assertSame((int)$fx->course->id, $info['courseid']);
        $this->assertSame((int)$fx->context->id, $info['contextid']);
        // No cap on rooms or on the document's size: the editor is not told one.
        $this->assertArrayNotHasKey('maxscenes', $info);
        $this->assertArrayNotHasKey('maxdocumentbytes', $info);
        $this->assertSame(20 * 1048576, $info['maxbytes']);
        $this->assertSame(panorama::limits(), $info['panorama']);
        $this->assertSame(['logic' => true, 'questions' => true, 'packages' => true], $info['features']);
    }

    /**
     * Rooms from room packs: listed in presetsjson, saved without their runtime keys, and a room the
     * site lacks is listed as missing.
     */
    public function test_pack_environment(): void {
        global $CFG;
        $fx = $this->setup_activity();
        environment_registry::phpunit_set_packs(['testpack' => $CFG->dirroot . '/mod/vrroom/tests/fixtures/envpack']);

        $loaded = editor_manager::load($fx->cm, $fx->context, $this->vrroom($fx));
        // The fixture's invalid room c is reported once.
        $this->assertDebuggingCalled();
        $presets = json_decode($loaded['presetsjson'], true);
        $this->assertSame(
            ['gallery-hall', 'courtyard', 'escape-room', 'testpack/a', 'testpack/b', 'testpack/d'],
            array_keys($presets)
        );
        $this->assertSame('preset', $presets['gallery-hall']['kind']);
        $this->assertSame(get_string('envgroup_builtin', 'mod_vrroom'), $presets['gallery-hall']['group']);
        $a = $presets['testpack/a'];
        $this->assertSame('pack', $a['kind']);
        $this->assertSame('testpack', $a['pack']);
        $this->assertSame('a', $a['room']);
        $this->assertMatchesRegularExpression('#/testpack/1-[0-9a-f]{10}/a/room\.glb$#', $a['url']);
        $this->assertMatchesRegularExpression('#/testpack/1-[0-9a-f]{10}/a/preview\.jpg$#', $a['previewurl']);
        $this->assertSame(get_string('envcategory_learning', 'mod_vrroom'), $a['group']);
        $this->assertSame(get_string('editorenvironmentcredit', 'mod_vrroom', $a['credit']), $a['creditlabel']);

        // Save a pack environment carrying what the launch config adds: stored without it.
        $document = json_decode($loaded['documentjson'], true);
        $document['scenes'][0]['environment'] = environment_registry::get('testpack/a')['environment'] + [
            'url' => 'https://example.com/room.glb',
            'roomname' => 'Room A',
            'credit' => 'Someone',
            'missing' => false,
        ];
        // The start point and the zones move into the smaller room, as the editor does when the room changes.
        $document['scenes'][0]['spawn'][0]['position'] = environment_registry::get('testpack/a')['spawn']['position'];
        foreach ($document['scenes'][0]['zones'] as $z => $zone) {
            $document['scenes'][0]['zones'][$z]['center'] = [-6.0 + 4 * $z, 1.5, 0.0];
        }
        $result = $this->save_document($fx, $document);
        $this->assertTrue($result['scenesupdated']);
        $stored = instance_manager::get_scenes($fx->vrroomid)[0]['environment'];
        $this->assertSame(environment_registry::get('testpack/a')['environment'], $stored);

        // Without the pack the room stays loadable and is listed as missing.
        environment_registry::phpunit_set_packs([]);
        $presets = json_decode(editor_manager::load($fx->cm, $fx->context, $this->vrroom($fx))['presetsjson'], true);
        $this->assertSame(['gallery-hall', 'courtyard', 'escape-room', 'testpack/a'], array_keys($presets));
        $this->assertTrue($presets['testpack/a']['missing']);
        $this->assertSame(get_string('envgroup_missing', 'mod_vrroom'), $presets['testpack/a']['group']);
        $this->assertSame($stored['bounds'], $presets['testpack/a']['bounds']);
        $this->assertArrayHasKey('previewurl', $presets['testpack/a']);
        $this->assertNull($presets['testpack/a']['previewurl']);

        // And it can still be saved (the validator checks the shape only).
        $document = $this->load_document($fx);
        $document['scenes'][0]['name'] = 'Renamed';
        $this->save_document($fx, $document);
        $this->assertSame('Renamed', instance_manager::get_scenes($fx->vrroomid)[0]['name']);
    }

    /**
     * Saving the unchanged document changes nothing, and does not mark the room customised (which
     * would lock its template).
     */
    public function test_save_unchanged_round_trip(): void {
        global $DB;
        $fx = $this->setup_activity();
        $before = $this->vrroom($fx);
        $document = $this->load_document($fx);

        $sink = $this->redirectEvents();
        $result = $this->save_document($fx, $document);
        $events = $sink->get_events();
        $sink->close();

        $this->assertFalse($result['scenesupdated']);
        $this->assertFalse($result['graphupdated']);
        $this->assertSame((int)$before->graphversion, $result['graphversion']);
        $this->assertSame(0, $result['customised']);
        $this->assertSame($document['revision'], $result['revision']);
        $this->assertSame(editor_manager::revision($this->vrroom($fx), $fx->context), $result['revision']);
        $after = $this->vrroom($fx);
        $this->assertEquals(0, $after->customised);
        $this->assertEquals($before->timemodified, $after->timemodified);
        $this->assertSame(1, $DB->count_records('vrroom_graphs', ['vrroomid' => $fx->vrroomid]));
        foreach ($events as $event) {
            $this->assertNotInstanceOf(\mod_vrroom\event\scene_updated::class, $event);
            $this->assertNotInstanceOf(\mod_vrroom\event\graph_updated::class, $event);
        }
    }

    /**
     * A tour with two ways, a guide who runs, begins on arrival and stays at the end is kept by a save as it is.
     */
    public function test_save_keeps_a_tour_with_ways(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $line = fn(string $text, array ...$replies): array => ['text' => $text, 'replies' => $replies];
        $tour = ['along' => 'stay', 'pace' => 'run', 'begins' => 'arrival', 'after' => 'stay', 'ways' => [
            ['stops' => [['line' => 'en1', 'at' => [0, 0, 1]]]], ['stops' => [['line' => 'ja1']]]]];
        $document['scenes'][0]['characters'] = [['id' => 'c-akiko', 'name' => 'Akiko', 'place' => ['position' => [0, 0, 0],
            'yaw' => 0], 'tour' => $tour, 'dialogue' => ['start' => 'hello', 'lines' => [
                'hello' => $line(
                    'English or Japanese?',
                    ['text' => 'English', 'next' => 'en1'],
                    ['text' => '日本語', 'next' => 'ja1']
                ),
                'en1' => $line('Here.', ['text' => 'Thank you', 'end' => 'Tour_done']),
                'ja1' => $line('ここです。', ['text' => 'ありがとう', 'end' => 'Tour_done']),
            ]]]];
        $this->assertTrue($this->save_document($fx, $document)['scenesupdated']);
        $document = $this->load_document($fx);
        $this->assertSame($tour, $document['scenes'][0]['characters'][0]['tour']);
        $this->assertFalse($this->save_document($fx, $document)['scenesupdated']);
    }

    /**
     * A physical thing with the standard settings ({}) stays physical after a save: PHP decodes {} as [], and the
     * room editor reads [] as "not physical" (found in the browser, 2026-12-03).
     */
    public function test_save_keeps_empty_physics_as_objects(): void {
        global $DB;
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $document['scenes'][0]['interactables'][] = ['id' => 'g-ball', 'kind' => 'grabbable', 'name' => 'Ball',
            'position' => [0, 1.5, 9], 'shape' => 'sphere', 'size' => [0.25, 0.25, 0.25], 'physics' => []];
        $document['scenes'][0]['props'][] = ['id' => 'p-tub', 'name' => 'Tub', 'shape' => 'cylinder',
            'position' => [1, 0.25, 9], 'size' => [0.8, 0.5, 0.8],
            'physics' => ['body' => 'fixed', 'container' => [], 'plate' => ['weight' => 3, 'opens' => []]]];
        $this->save_document($fx, $document);

        $json = $DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $fx->vrroomid,
            'idnumber' => $document['scenes'][0]['id']]);
        $scene = json_decode($json, false);
        $ball = array_values(array_filter($scene->interactables, fn($i) => $i->id === 'g-ball'))[0];
        $tub = array_values(array_filter($scene->props, fn($p) => $p->id === 'p-tub'))[0];
        $this->assertInstanceOf(\stdClass::class, $ball->physics);
        $this->assertInstanceOf(\stdClass::class, $tub->physics->container);
        // A list stays a list.
        $this->assertSame([], $tub->physics->plate->opens);
        $this->assertStringContainsString('"physics":{}', $json);
    }

    /**
     * A "press the plate" task: a floor plate (a prop), the door it opens and an interact objective on the plate save,
     * and the cross-check takes the plate as an object (it is not something to collect).
     */
    public function test_save_plate_task(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $document['scenes'][0]['props'][] = ['id' => 'door-1', 'name' => 'Door', 'shape' => 'box',
            'position' => [2, 1.1, 6], 'size' => [1.2, 2.2, 0.15]];
        $document['scenes'][0]['props'][] = ['id' => 'plate-1', 'name' => 'Plate', 'shape' => 'box',
            'position' => [2, 0.025, 8.5], 'size' => [1, 0.05, 1],
            'physics' => ['body' => 'fixed', 'plate' => ['weight' => 70, 'opens' => ['door-1']]]];
        $document['graph']['objectives'][] = ['id' => 'press', 'type' => 'interact', 'title' => 'Press the plate',
            'target' => 'plate-1'];
        $result = $this->save_document($fx, $document);
        $this->assertTrue($result['graphupdated']);
        $graph = instance_manager::get_graph($fx->vrroomid);
        $this->assertSame('plate-1', array_column($graph['objectives'], null, 'id')['press']['target']);

        // A plate is pressed, not collected; a plain block is neither.
        $scene = ['id' => 'r', 'props' => $document['scenes'][0]['props']];
        $graph = ['objectives' => [
            ['id' => 'c', 'type' => 'collect', 'targets' => ['plate-1']],
            ['id' => 'd', 'type' => 'interact', 'target' => 'door-1'],
        ]];
        $this->assertSame([
            'objectives[0].targets[0] "plate-1" is not an object in any room',
            'objectives[1].target "door-1" is not an object in any room',
        ], editor_manager::cross_check([$scene], $graph, []));
    }

    /**
     * A rule may hide, show and move a person of a room: to a start point or a zone of that room, not of another; without a
     * person it moves the student, to a start point only.
     */
    public function test_people_shown_and_moved(): void {
        $kai = ['id' => 'kai', 'name' => 'Kai', 'place' => ['position' => [0, 0, 0]], 'dialogue' => ['start' => 'a',
            'lines' => ['a' => ['text' => 'Hi']]]];
        $scenes = [
            ['id' => 'r', 'characters' => [$kai], 'spawn' => [['id' => 's-1']], 'zones' => [['id' => 'z-1']]],
            ['id' => 'q', 'spawn' => [['id' => 's-2']], 'zones' => []],
        ];
        $move = fn(string $target, ?string $who = null) => ['do' => 'teleport', 'target' => $target]
            + ($who === null ? [] : ['character' => $who]);
        $graph = ['hidden' => ['kai'], 'objectives' => [], 'rules' => [['id' => 'x', 'on' => ['on' => 'start'], 'actions' => [
            ['do' => 'show', 'target' => 'kai'], $move('s-1', 'kai'), $move('z-1', 'kai'), $move('s-2'),
            $move('s-2', 'kai'), $move('s-1', 'nobody'), $move('z-1'),
        ]]]];
        $where = 'which is not a start point or zone of a room with that person';
        $this->assertSame([
            "rules[0].actions[4] moves \"kai\" to \"s-2\", {$where}",
            "rules[0].actions[5] moves \"nobody\" to \"s-1\", {$where}",
            'rules[0].actions[6].target "z-1" is not a start point of any room',
        ], editor_manager::cross_check($scenes, $graph, []));
    }

    /**
     * Anybody may join the visitor and go home again; who walks with the visitor may be left in any room, others may not.
     */
    public function test_people_who_walk_along(): void {
        $person = fn(string $id, string $kind) => ['id' => $id, 'name' => $id, 'place' => ['position' => [0, 0, 0]],
            'routine' => ['kind' => $kind]];
        $scenes = [
            ['id' => 'r', 'characters' => [$person('kai', 'companion'), $person('mika', 'stand'), $person('ada', 'stand')],
                'spawn' => [['id' => 's-1']], 'zones' => []],
            ['id' => 'q', 'spawn' => [['id' => 's-2']], 'zones' => [['id' => 'z-2']]],
        ];
        $move = fn(string $who, string $target) => ['do' => 'teleport', 'character' => $who, 'target' => $target];
        $graph = ['hidden' => [], 'objectives' => [], 'rules' => [['id' => 'x', 'on' => ['on' => 'start'], 'actions' => [
            $move('kai', '@home'), $move('kai', 's-2'), $move('mika', '@visitor'), $move('mika', 'z-2'), $move('ada', '@home'),
            $move('ada', 's-2'), $move('nobody', '@visitor'), $move('kai', 's-3'),
        ]]]];
        $where = 'which is not a start point or zone of a room with that person';
        $this->assertSame([
            "rules[0].actions[5] moves \"ada\" to \"s-2\", {$where}",
            "rules[0].actions[6] moves \"nobody\" to \"@visitor\", {$where}",
            "rules[0].actions[7] moves \"kai\" to \"s-3\", {$where}",
        ], editor_manager::cross_check($scenes, $graph, []));
    }

    /**
     * Somebody comes and goes on foot by a start point or a zone of their own room, or goes on as another person of it; an
     * action waits for the walk of a person of some room.
     */
    public function test_people_on_foot(): void {
        $scenes = [
            ['id' => 'r', 'characters' => [
                ['id' => 'kai', 'place' => ['position' => [0, 0, 0]]],
                ['id' => 'kai-2', 'place' => ['position' => [1, 0, 0]]],
            ], 'spawn' => [['id' => 's-1']], 'zones' => [['id' => 'z-1']]],
            ['id' => 'q', 'characters' => [['id' => 'mika', 'place' => ['position' => [0, 0, 0]]]],
                'spawn' => [['id' => 's-2']], 'zones' => []],
        ];
        $actions = [
            ['do' => 'hide', 'target' => 'kai', 'by' => 'z-1'],
            ['do' => 'show', 'target' => 'kai', 'by' => 's-1'],
            ['do' => 'show', 'target' => 'kai-2', 'by' => 'kai'],
            ['do' => 'teleport', 'target' => 's-2', 'after' => 'kai'],
            ['do' => 'hide', 'target' => 'kai', 'by' => 's-2'],
            ['do' => 'hide', 'target' => 'kai', 'by' => 'kai-2'],
            ['do' => 'show', 'target' => 'mika', 'by' => 'kai'],
            ['do' => 'hide', 'target' => 'box', 'by' => 'z-1'],
            ['do' => 'teleport', 'target' => 's-1', 'after' => 'nobody'],
            ['do' => 'say', 'character' => 'kai', 'to' => 'mika', 'text' => 'Hi.'],
            ['do' => 'say', 'character' => 'kai', 'to' => 'nobody', 'text' => 'Hi.'],
        ];
        $graph = ['objectives' => [], 'rules' => [['id' => 'x', 'on' => ['on' => 'start'], 'actions' => $actions]]];
        $problems = array_filter(
            editor_manager::cross_check($scenes, $graph, []),
            fn(string $problem): bool => str_contains($problem, 'it can mean')
        );
        $what = 'is no person, start point or zone it can mean';
        $this->assertSame([
            "rules[0].actions[4]: \"s-2\" {$what}",
            "rules[0].actions[5]: \"kai-2\" {$what}",
            "rules[0].actions[6]: \"kai\" {$what}",
            "rules[0].actions[7]: \"box\" {$what}",
            "rules[0].actions[8]: \"nobody\" {$what}",
            "rules[0].actions[10]: \"nobody\" {$what}",
        ], array_values($problems));
    }

    /**
     * A thing the student can pick up and carry (a prop with physics, as the logs of "put three logs on the fire") is
     * something a collect task can name; a fixed prop or one that cannot be carried is not. Before, every prop was
     * refused, so a room with such a task could not be saved, and a backup of it was restored with its room rebuilt
     * from the template.
     */
    public function test_carryable_prop_is_collected(): void {
        $scene = ['id' => 'r', 'props' => [
            ['id' => 'logs', 'name' => 'Log', 'shape' => 'box', 'position' => [2.2, 0.1, 9.4], 'size' => [0.6, 0.15, 0.15],
                'physics' => ['mass' => 2, 'set' => ['count' => 3, 'spacing' => [0, 0, 0.35]], 'respawn' => ['every' => 10]]],
            ['id' => 'bench', 'name' => 'Bench', 'shape' => 'box', 'position' => [0, 0.2, 0], 'size' => [2, 0.4, 0.5],
                'physics' => ['body' => 'fixed']],
            ['id' => 'anvil', 'name' => 'Anvil', 'shape' => 'box', 'position' => [1, 0.2, 0], 'size' => [0.5, 0.4, 0.3],
                'physics' => ['mass' => 50, 'carry' => false]],
            ['id' => 'sign', 'name' => 'Sign', 'shape' => 'box', 'position' => [3, 1, 0], 'size' => [1, 1, 0.1]],
        ]];
        $graph = ['objectives' => [
            ['id' => 'c', 'type' => 'collect', 'targets' => ['logs'], 'count' => 3, 'into' => 'pit'],
            ['id' => 'd', 'type' => 'collect', 'targets' => ['bench', 'anvil', 'sign']],
        ]];
        $this->assertSame([
            'objectives[1].targets[0] "bench" is not an object in any room',
            'objectives[1].targets[1] "anvil" is not an object in any room',
            'objectives[1].targets[2] "sign" is not an object in any room',
        ], editor_manager::cross_check([$scene], $graph, []));
    }

    /**
     * A moved zone is stored and fires scene_updated only; the customised time is kept on later saves.
     */
    public function test_save_moved_zone(): void {
        global $DB;
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $zoneid = $document['scenes'][0]['zones'][0]['id'];
        $document['scenes'][0]['zones'][0]['center'] = [2.5, 1.5, 9.0];

        $sink = $this->redirectEvents();
        $result = $this->save_document($fx, $document);
        $events = $sink->get_events();
        $sink->close();

        $this->assertTrue($result['scenesupdated']);
        $this->assertFalse($result['graphupdated']);
        $scenes = instance_manager::get_scenes($fx->vrroomid);
        $this->assertSame($zoneid, $scenes[0]['zones'][0]['id']);
        $this->assertEquals([2.5, 1.5, 9.0], $scenes[0]['zones'][0]['center']);

        $sceneevents = array_values(array_filter($events, fn($e) => $e instanceof \mod_vrroom\event\scene_updated));
        $graphevents = array_values(array_filter($events, fn($e) => $e instanceof \mod_vrroom\event\graph_updated));
        $this->assertCount(1, $sceneevents);
        $this->assertCount(0, $graphevents);
        $this->assertSame($fx->vrroomid, (int)$sceneevents[0]->objectid);
        $this->assertSame(1, $sceneevents[0]->other['scenecount']);

        // The first save's time stays.
        $DB->set_field('vrroom', 'customised', 12345, ['id' => $fx->vrroomid]);
        $document = $this->load_document($fx);
        $document['scenes'][0]['zones'][0]['center'] = [3.0, 1.5, 9.0];
        $result = $this->save_document($fx, $document);
        $this->assertSame(12345, $result['customised']);
        $this->assertEquals(12345, $DB->get_field('vrroom', 'customised', ['id' => $fx->vrroomid]));
    }

    /**
     * A changed task makes a new graph version and fires graph_updated with that version's row.
     */
    public function test_graph_change_makes_new_version(): void {
        global $DB;
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $document['graph']['objectives'][0]['title'] = 'Find the vase';

        $sink = $this->redirectEvents();
        $result = $this->save_document($fx, $document);
        $events = $sink->get_events();
        $sink->close();

        $this->assertTrue($result['graphupdated']);
        $this->assertSame(2, $result['graphversion']);
        $this->assertSame('Find the vase', instance_manager::get_graph($fx->vrroomid)['objectives'][0]['title']);
        $graphevents = array_values(array_filter($events, fn($e) => $e instanceof \mod_vrroom\event\graph_updated));
        $this->assertCount(1, $graphevents);
        $graphid = (int)$DB->get_field('vrroom_graphs', 'id', ['vrroomid' => $fx->vrroomid, 'version' => 2]);
        $this->assertSame($graphid, (int)$graphevents[0]->objectid);
        $this->assertSame(2, $graphevents[0]->other['version']);
        $this->assertSame($fx->vrroomid, $graphevents[0]->other['vrroomid']);

        // The same graph again, with whole numbers as a browser sends them: no new version.
        $document = $this->load_document($fx);
        foreach ($document['graph']['objectives'] as $i => $objective) {
            $document['graph']['objectives'][$i]['points'] = (int)$objective['points'];
        }
        $result = $this->save_document($fx, $document);
        $this->assertFalse($result['graphupdated']);
        $this->assertSame(2, $result['graphversion']);
    }

    /**
     * A save over someone else's save is refused.
     */
    public function test_conflict(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $stale = $document;
        $document['scenes'][0]['zones'][0]['center'] = [1.0, 1.5, 9.0];
        $this->save_document($fx, $document);

        $stale['scenes'][0]['zones'][0]['center'] = [-1.0, 1.5, 9.0];
        $this->assert_save_fails($fx, $stale, 'erroreditorconflict');
        $this->assertEquals([1.0, 1.5, 9.0], instance_manager::get_scenes($fx->vrroomid)[0]['zones'][0]['center']);
    }

    /**
     * Broken JSON and wrong schemas are refused; a document past the old 2 MB bound is not refused for its size (the
     * save has no size limit of its own: blank space around a bad document still gets the shape refusal, not a size one).
     */
    public function test_too_large_and_bad_json(): void {
        $fx = $this->setup_activity();
        $vrroom = $this->vrroom($fx);

        try {
            editor_manager::save($fx->cm, $fx->context, $vrroom, str_repeat(' ', 2097153) . '[]');
            $this->fail('A bad document was accepted.');
        } catch (\moodle_exception $e) {
            $this->assertSame('erroreditorinvalid', $e->errorcode);
        }
        foreach (['not json', '[]', '{"schema": "vrroom-editdoc/2"}', '"text"'] as $json) {
            try {
                editor_manager::save($fx->cm, $fx->context, $vrroom, $json);
                $this->fail("The document {$json} was accepted.");
            } catch (\moodle_exception $e) {
                $this->assertSame('erroreditorinvalid', $e->errorcode);
            }
        }
    }

    /**
     * Invalid rooms, rooms that clash and portals to nowhere are refused with the validator's message.
     */
    public function test_invalid_rooms(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $first = $document['scenes'][0];

        $broken = $document;
        $broken['scenes'][0]['interactables'][0]['kind'] = 'teleporter';
        $this->assert_save_fails($fx, $broken, 'erroreditorinvalid', 'kind');

        $broken = $document;
        $broken['scenes'] = [];
        $this->assert_save_fails($fx, $broken, 'erroreditorinvalid', 'at least 1 room');

        $broken = $document;
        $second = self::second_room($first, '1f5e7c2a-9b3d-4e8f-a1c6-5d2e0b7f3a99', 's-cellar');
        $second['zones'][] = $first['zones'][0];
        $broken['scenes'][] = $second;
        $this->assert_save_fails($fx, $broken, 'erroreditorinvalid', 'is used in more than one room');

        $broken = $document;
        $broken['scenes'][0]['interactables'][] = ['id' => 'pt-cellar', 'kind' => 'portal', 'name' => 'Door',
            'position' => [0, 0, 0], 'target' => ['scene' => '1f5e7c2a-9b3d-4e8f-a1c6-5d2e0b7f3a99', 'spawn' => 's-cellar']];
        $this->assert_save_fails($fx, $broken, 'erroreditorinvalid', 'does not name a start point');

        // With the room it leads to, the portal is fine.
        $broken['scenes'][] = self::second_room($first, '1f5e7c2a-9b3d-4e8f-a1c6-5d2e0b7f3a99', 's-cellar');
        $result = $this->save_document($fx, $broken);
        $this->assertTrue($result['scenesupdated']);
        $this->assertCount(2, instance_manager::get_scenes($fx->vrroomid));

        $document = $this->load_document($fx);
        $document['scenes'][0]['interactables'][0]['content']['textformat'] = '9';
        $this->assert_save_fails($fx, $document, 'erroreditorinvalid', 'textformat');
    }

    /**
     * A document the validators refuse tells the teacher in plain words; their English goes into the debugging details.
     */
    public function test_invalid_document_message_is_for_teachers(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $plain = s(get_string('erroreditorinvalidgeneric', 'mod_vrroom'));
        $cases = [];
        $broken = $document;
        $broken['scenes'] = ['a' => $document['scenes'][0]];
        $cases['scenes not a list'] = [$broken, 'scenes must be a list'];
        $broken = $document;
        $broken['graph'] = [1, 2];
        $cases['graph not an object'] = [$broken, 'graph must be an object'];
        $broken = $document;
        $broken['scenes'][0]['interactables'][0]['content']['textformat'] = '9';
        $cases['an unknown text format'] = [$broken, 'textformat'];
        foreach ($cases as $name => [$broken, $debug]) {
            try {
                $this->save_document($fx, $broken);
                $this->fail("{$name}: saving did not fail.");
            } catch (\moodle_exception $e) {
                $this->assertSame('erroreditorinvalid', $e->errorcode, $name);
                $this->assertSame($plain, $e->a, "{$name}: the teacher sees the validator's text");
                $this->assertStringContainsString($debug, (string)$e->debuginfo, $name);
            }
        }
    }

    /**
     * Bug (2026-12-15, the 00:48 cut scene save): a room the room check refused for a reason no item names (a cut scene's
     * script) told the teacher only "a form VR room cannot store". The check's own words now reach the alert, the cut
     * scene named by its title.
     */
    public function test_invalid_cutscene_says_the_check(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $document['scenes'][0]['cutscenes'] = [['id' => 'helmet', 'title' => 'Helmet on in the bay', 'script' => [
            'needs' => ['cameras' => [], 'doors' => 0],
            'marks' => ['desk' => ['at' => [1, 0, 2]]],
            'dirs' => ['post_to_desk' => ['from' => 'post', 'to' => 'desk']],
            'moves' => [['who' => 'visitor', 'from' => 0, 'to' => 2000, 'path' => ['start', 'desk'],
                'face' => ['going' => 'post_to_desk']]],
            'cues' => [['at' => 2000, 'end' => true, 'when' => 'after']],
            'shots' => [['from' => 0, 'to' => 2000, 'view' => ['position' => [0, 1.6, 3], 'look' => [1, 1, 2]]]],
        ]]];
        try {
            $this->save_document($fx, $document);
            $this->fail('saving did not fail.');
        } catch (\moodle_exception $e) {
            $this->assertSame('erroreditorinvalid', $e->errorcode);
            $this->assertStringContainsString('Helmet on in the bay', $e->a, 'the cut scene is named');
            $said = s('the walk "post to desk" starts at "post", which is not a mark or a person in the scene');
            $this->assertStringContainsString($said, $e->a, 'the check says what is wrong, in words');
            $this->assertStringNotContainsString(get_string('erroreditorinvalidgeneric', 'mod_vrroom'), $e->a);
            $this->assertStringNotContainsString('script.', $e->a, 'no data path for the teacher');
            $this->assertStringNotContainsString('dirs.', $e->a, 'no data path for the teacher');
            $this->assertStringContainsString('dirs.post_to_desk.from', (string)$e->debuginfo, 'the path is in the details');
        }
        $this->assertSame([], instance_manager::get_scenes($fx->vrroomid)[0]['cutscenes'] ?? [], 'nothing was stored');
    }

    /**
     * Bug: a room the validator refuses for one item told the teacher only "a form VR room cannot store". The message
     * names the room, the item and the field (the airport proof: a removed person left as a house rule's enforcer).
     */
    public function test_invalid_item_is_named_for_teachers(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $broken = $document;
        $broken['scenes'][0]['zones'][] = ['id' => 'z-hall', 'name' => 'Hall', 'center' => [0, 1, 0], 'size' => [2, 2, 2]];
        $broken['scenes'][0]['houserules'] = [['id' => 'hr-hall', 'name' => 'Keep out of the hall', 'zone' => 'z-hall',
            'until' => [], 'enforcers' => ['c-gone'], 'roles' => [], 'strikes' => 3, 'warnings' => ['Stop.', 'Last warning.'],
            'reset' => ['show' => 'fade', 'line' => 'Again.']]];
        try {
            $this->save_document($fx, $broken);
            $this->fail('saving did not fail.');
        } catch (\moodle_exception $e) {
            $this->assertSame('erroreditorinvalid', $e->errorcode);
            $this->assertStringContainsString('Keep out of the hall', $e->a, 'the item is named');
            $this->assertStringContainsString(s(get_string('editorhouseruleenforcers', 'mod_vrroom')), $e->a, 'the field');
            $this->assertStringContainsString('enforcers[0]', (string)$e->debuginfo);
        }
        // A task the graph validator refuses: named by its number when it has no title, with the field.
        $broken = $document;
        $broken['graph']['objectives'][] = ['id' => 'x-1', 'type' => 'teleport_everyone'];
        $n = count($broken['graph']['objectives']);
        try {
            $this->save_document($fx, $broken);
            $this->fail('saving did not fail.');
        } catch (\moodle_exception $e) {
            $this->assertStringContainsString(s(get_string('erroreditoritem_task', 'mod_vrroom')), $e->a);
            $this->assertStringContainsString(get_string('erroreditoritemnumber', 'mod_vrroom', $n), $e->a);
            $this->assertStringContainsString('type', (string)$e->debuginfo);
        }
        // A person: named, and the field (Clothes).
        $broken = $document;
        $broken['scenes'][0]['characters'] = [['id' => 'c-ann', 'name' => 'Ann', 'look' => ['costume' => 'NOT A COSTUME'],
            'place' => ['position' => [0, 0, 0], 'yaw' => 0], 'routine' => ['kind' => 'stand']]];
        try {
            $this->save_document($fx, $broken);
            $this->fail('saving did not fail.');
        } catch (\moodle_exception $e) {
            $this->assertStringContainsString('Ann', $e->a);
            $this->assertStringContainsString(s(get_string('editorcharactercostume', 'mod_vrroom')), $e->a);
        }
    }

    /**
     * Bug (2026-12-24, seen on the site): the save told the teacher places in the data ("rules[0].actions[2].delay",
     * "scenes[0]: items[1].icon"). It names the rule or the thing and the field by the page's words, or says no more than it can.
     */
    public function test_refusals_name_no_place_in_the_data(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $delay = $document;
        $delay['graph']['rules'][] = ['id' => 'r-late', 'on' => ['on' => 'start'], 'actions' => [
            ['do' => 'give', 'item' => 'card'], ['do' => 'give', 'item' => 'card', 'delay' => 31]]];
        $delay['scenes'][0]['items'] = [['id' => 'card', 'name' => 'Library card', 'icon' => 'ticket']];
        $icon = $document;
        $icon['scenes'][0]['items'] = [['id' => 'note', 'name' => 'Note from the guard', 'icon' => 'letter']];
        $animal = $document;
        $animal['scenes'][0]['creatures'] = [['kind' => 'dragon', 'position' => [0, 0, 0]]];
        $weather = $document;
        $weather['scenes'][0]['environment'] = 'nowhere';
        $cases = [
            'a delay' => [$delay, [get_string('erroreditoritem_rule', 'mod_vrroom'), get_string('logicactionno', 'mod_vrroom', 2),
                get_string('logicdelay', 'mod_vrroom')], 'actions[1].delay'],
            'an item' => [$icon, ['Note from the guard', get_string('itemsicon', 'mod_vrroom')], 'items[0].icon'],
            'an animal' => [$animal, [get_string('erroreditoritem_animal', 'mod_vrroom')], 'creatures[0]'],
            'the surroundings' => [$weather, [], 'environment'],
        ];
        foreach ($cases as $name => [$broken, $words, $path]) {
            try {
                $this->save_document($fx, $broken);
                $this->fail("{$name}: saving did not fail.");
            } catch (\moodle_exception $e) {
                $this->assertSame('erroreditorinvalid', $e->errorcode, $name);
                foreach ($words as $word) {
                    $this->assertStringContainsString(s($word), $e->a, $name);
                }
                $this->assertDoesNotMatchRegularExpression('/[a-z]\[\d+\]|scenes\[|"actions"/', $e->a, $name);
                $this->assertStringContainsString($path, (string)$e->debuginfo, "{$name}: the path is in the details");
            }
        }
    }

    /**
     * A person whose brain refuses its card: the message names the person and says why, in the brain's own words.
     */
    public function test_invalid_brain_card_says_why(): void {
        global $CFG;
        require_once($CFG->dirroot . '/mod/vrroom/tests/fixtures/character/test_brain.php');
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $document['scenes'][0]['characters'] = [['id' => 'c-ann', 'name' => 'Ann', 'place' => ['position' => [0, 0, 0], 'yaw' => 0],
            'routine' => ['kind' => 'stand'], 'test' => ['enabled' => true]]];
        \vrroomcharacter_test\brain::reset();
        \vrroomcharacter_test\brain::$errors = ['One goal is needed.'];
        \mod_vrroom\local\character\host::set_brains_for_testing(['test' => new \vrroomcharacter_test\brain()]);
        try {
            $this->save_document($fx, $document);
            $this->fail('saving did not fail.');
        } catch (\moodle_exception $e) {
            $this->assertStringContainsString('Ann', $e->a);
            $this->assertStringContainsString('One goal is needed.', $e->a);
        } finally {
            \mod_vrroom\local\character\host::set_brains_for_testing(null);
            \vrroomcharacter_test\brain::reset();
        }
    }

    /**
     * A goal's right answer and what a person wants are saved, and come back as they were, also where the brain is too old to
     * know them.
     */
    public function test_right_answer_and_wants_are_kept(): void {
        global $CFG;
        require_once($CFG->dirroot . '/mod/vrroom/tests/fixtures/character/test_brain.php');
        $fx = $this->setup_activity();
        $card = ['enabled' => true, 'goals' => [['id' => 'g1', 'text' => 'Says how often', 'right' => 'twice a day']],
            'wants' => [['text' => 'To go home.'], ['text' => 'A coffee.', 'opening' => 'a']]];
        \vrroomcharacter_test\brain::reset();
        \vrroomcharacter_test\brain::$check = fn($character) => isset($character['test']['wants'])
            || isset($character['test']['goals'][0]['right']) ? ['Not known.'] : [];
        \mod_vrroom\local\character\host::set_brains_for_testing(['test' => new \vrroomcharacter_test\brain()]);
        try {
            $document = $this->load_document($fx);
            $document['scenes'][0]['characters'] = [['id' => 'c-ann', 'name' => 'Ann',
                'place' => ['position' => [0, 0, 0], 'yaw' => 0], 'routine' => ['kind' => 'stand'],
                'dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'Hello.']]], 'test' => $card]];
            $this->save_document($fx, $document);
            $this->assertSame($card, $this->load_document($fx)['scenes'][0]['characters'][0]['test']);
        } finally {
            \mod_vrroom\local\character\host::set_brains_for_testing(null);
            \vrroomcharacter_test\brain::reset();
        }
    }

    /**
     * File references must name files of this activity; a save keeps unused editor uploads.
     */
    public function test_file_references(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $model = ['id' => 'm-skull', 'kind' => 'model', 'name' => 'Skull', 'position' => [1, 0, 1],
            'file' => ['area' => 'assets', 'itemid' => 1, 'filepath' => '/', 'filename' => 'skull.glb']];

        // Missing file.
        $broken = $document;
        $broken['scenes'][0]['interactables'][] = $model;
        $this->assert_save_fails($fx, $broken, 'erroreditorasset', 'skull.glb');

        // A file of another activity does not count.
        $course2 = $this->getDataGenerator()->create_course();
        $other = $this->getDataGenerator()->create_module('vrroom', ['course' => $course2->id]);
        self::store_file(\context_module::instance($other->cmid), 'assets', 1, 'skull.glb');
        $this->assert_save_fails($fx, $broken, 'erroreditorasset');

        // A text file named .glb is not a model.
        self::store_file($fx->context, 'assets', 1, 'skull.glb');
        $this->assert_save_fails($fx, $broken, 'erroreditorbadglb', 'skull.glb');
        get_file_storage()->delete_area_files($fx->context->id, 'mod_vrroom', 'assets', 1);

        // A runtime URL is stripped, and with the file in place the save goes through.
        self::store_file($fx->context, 'assets', 1, 'skull.glb', 'mod_vrroom', self::glb());
        self::store_file($fx->context, 'assets', 2, 'unused.png');
        $this->assertSame(3, editor_manager::next_asset_itemid($fx->context));
        $broken['scenes'][0]['interactables'][count($broken['scenes'][0]['interactables']) - 1]['file']['url'] =
            'https://example.com/evil.glb';
        $this->save_document($fx, $broken);

        $stored = instance_manager::get_scenes($fx->vrroomid)[0]['interactables'];
        $skull = array_values(array_filter($stored, fn($i) => $i['id'] === 'm-skull'))[0];
        $this->assertArrayNotHasKey('url', $skull['file']);

        $fs = get_file_storage();
        $this->assertTrue($fs->file_exists($fx->context->id, 'mod_vrroom', 'assets', 1, '/', 'skull.glb'));
        $this->assertTrue($fs->file_exists($fx->context->id, 'mod_vrroom', 'assets', 2, '/', 'unused.png'));
        $this->assertSame(3, editor_manager::next_asset_itemid($fx->context));

        $assets = editor_manager::list_assets($fx->context);
        $this->assertCount(2, $assets);
        $this->assertSame('model', $assets[0]['kind']);
        $this->assertSame('skull.glb', $assets[0]['filename']);
        $this->assertStringContainsString('/mod_vrroom/assets/1/skull.glb', $assets[0]['url']);
    }

    /**
     * Bindings are checked against the question bank, may not repeat a question, and take their
     * objective from the graph.
     */
    public function test_bindings(): void {
        global $DB;
        $fx = $this->setup_activity();
        $generator = $this->getDataGenerator();
        $qbank = $generator->create_module('qbank', ['course' => $fx->course->id]);
        $qgen = $generator->get_plugin_generator('core_question');
        $category = $qgen->create_question_category(['contextid' => \context_module::instance($qbank->cmid)->id]);
        $q1 = $qgen->create_question('truefalse', null, ['category' => $category->id]);
        $q2 = $qgen->create_question('truefalse', null, ['category' => $category->id]);

        $document = $this->load_document($fx);
        $document['graph']['objectives'][] = ['id' => 'q-safe', 'type' => 'answer_question', 'title' => 'Safe',
            'slot' => 1, 'points' => 2, 'required' => false];
        $document['graph']['objectives'][] = ['id' => 'q-box', 'type' => 'answer_question', 'title' => 'Box',
            'slot' => 2, 'points' => 1, 'required' => false];

        // No binding for the slots.
        $this->assert_save_fails($fx, $document, 'erroreditorinvalid', 'question slot 1 has no question');

        // An entry that does not exist.
        $broken = $document;
        $broken['bindings'] = [
            ['slot' => 1, 'questionbankentryid' => 999999, 'maxmark' => 2],
            ['slot' => 2, 'questionbankentryid' => (int)$q2->questionbankentryid, 'maxmark' => 1],
        ];
        $this->assert_save_fails($fx, $broken, 'erroreditorinvalid', get_string('errorquestionnotfound', 'mod_vrroom'));

        // The same question twice.
        $broken['bindings'][0]['questionbankentryid'] = (int)$q2->questionbankentryid;
        $this->assert_save_fails($fx, $broken, 'errorquestionduplicate');

        // Bad shapes.
        $broken['bindings'][0] = ['slot' => 1, 'questionbankentryid' => (int)$q1->questionbankentryid, 'maxmark' => 0];
        $this->assert_save_fails($fx, $broken, 'erroreditorinvalid', 'maxmark');
        $broken['bindings'][0] = ['slot' => '1', 'questionbankentryid' => (int)$q1->questionbankentryid, 'maxmark' => 2];
        $this->assert_save_fails($fx, $broken, 'erroreditorinvalid', 'slot');

        // A good set: the client's objective id is ignored.
        $document['bindings'] = [
            ['slot' => 1, 'questionbankentryid' => (int)$q1->questionbankentryid, 'maxmark' => 2, 'objectiveid' => 'wrong'],
            ['slot' => 2, 'questionbankentryid' => (int)$q2->questionbankentryid, 'maxmark' => 1],
        ];
        $result = $this->save_document($fx, $document);
        $this->assertTrue($result['graphupdated']);
        $slots = slots::get_slots($fx->vrroomid, $fx->context);
        $this->assertSame('q-safe', $slots[1]->objectiveid);
        $this->assertSame((int)$q1->questionbankentryid, $slots[1]->questionbankentryid);
        $this->assertEquals(2.0, $slots[1]->maxmark);
        $this->assertSame('q-box', $slots[2]->objectiveid);
        $this->assertSame(2, $DB->count_records('question_references', ['usingcontextid' => $fx->context->id,
            'component' => 'mod_vrroom', 'questionarea' => 'slot']));

        // The loaded bindings show what is stored.
        $loaded = $this->load_document($fx);
        $this->assertEquals([
            ['slot' => 1, 'questionbankentryid' => (int)$q1->questionbankentryid, 'maxmark' => 2.0],
            ['slot' => 2, 'questionbankentryid' => (int)$q2->questionbankentryid, 'maxmark' => 1.0],
        ], $loaded['bindings']);
    }

    /**
     * The cross-check names everything the tasks refer to that the rooms do not hold.
     */
    public function test_cross_check(): void {
        $scene = [
            'id' => 'room-1',
            'spawn' => [['id' => 's-1']],
            'zones' => [['id' => 'z-1']],
            'props' => [['id' => 'p-1']],
            'interactables' => [
                ['id' => 'h-1', 'kind' => 'hotspot', 'content' => ['question' => 3]],
                ['id' => 'a-1', 'kind' => 'media'],
                ['id' => 'g-1', 'kind' => 'grabbable'],
            ],
        ];
        $graph = [
            'schema' => 'vrroom-graph/1',
            'hidden' => ['p-1', 'nothing'],
            'objectives' => [
                ['id' => 'v-1', 'type' => 'visit_zone', 'zone' => 'z-9'],
                ['id' => 'v-2', 'type' => 'visit_zone', 'zone' => 'z-1', 'scene' => 'room-2'],
                ['id' => 'x-1', 'type' => 'interact', 'target' => 'g-1'],
                ['id' => 'x-2', 'type' => 'interact', 'target' => 'g-9'],
                ['id' => 'c-1', 'type' => 'collect', 'targets' => ['g-1', 'k-9']],
                ['id' => 'q-1', 'type' => 'answer_question', 'slot' => 1],
            ],
            'rules' => [
                ['id' => 'r-1', 'on' => ['on' => 'start'], 'actions' => [
                    ['do' => 'show', 'target' => 'g-1'],
                    ['do' => 'hide', 'target' => 'gone'],
                    ['do' => 'play_media', 'target' => 'g-1'],
                    ['do' => 'teleport', 'target' => 's-9'],
                ]],
                ['id' => 'r-2', 'on' => ['on' => 'event', 'verb' => 'entered', 'type' => 'zone', 'id' => 'z-8'],
                    'actions' => [['do' => 'finish']]],
                ['id' => 'r-3', 'on' => ['on' => 'event', 'type' => 'scene', 'id' => 'room-7'],
                    'actions' => [['do' => 'finish']]],
            ],
        ];
        $errors = editor_manager::cross_check([$scene], $graph, [['slot' => 2]]);
        $this->assertSame([
            'objectives[0].zone "z-9" is not a zone of any room',
            'objectives[1].zone "z-1" is not a zone of room "room-2"',
            'objectives[3].target "g-9" is not an object in any room',
            'objectives[4].targets[1] "k-9" is not an object in any room',
            'hidden[1] "nothing" is not an object or block in any room',
            'rules[0].actions[1].target "gone" is not an object or block in any room',
            'rules[0].actions[2].target "g-1" is not an audio or video object',
            'rules[0].actions[3].target "s-9" is not a start point of any room',
            'rules[1].on.id "z-8" is not a zone of any room',
            'rules[2].on.id "room-7" is not a room of this activity',
            'question slot 1 has no question',
            'question slot 2 is bound but no objective answers it',
            'scenes[0].interactables[0].content.question names slot 3, which no objective answers',
        ], $errors);

        // A task may be hidden too, and shown by a rule: it is out of the student's list until then.
        $graph = ['schema' => 'vrroom-graph/1', 'hidden' => ['g-1', 'v-1'], 'objectives' => [
            ['id' => 'v-1', 'type' => 'visit_zone', 'zone' => 'z-1', 'scene' => 'room-1'],
            ['id' => 'q-3', 'type' => 'answer_question', 'slot' => 3],
        ], 'rules' => [['id' => 'r-1', 'on' => ['on' => 'start'], 'actions' => [['do' => 'play_media', 'target' => 'a-1'],
            ['do' => 'show', 'target' => 'v-1']]]]];
        $this->assertSame([], editor_manager::cross_check([$scene], $graph, [['slot' => 3]]));
    }

    /**
     * A zone and a meter can be hidden at the start, and shown and hidden by a rule.
     */
    public function test_cross_check_hides_zones_and_meters(): void {
        $this->resetAfterTest();
        $scene = ['id' => 'room-1', 'zones' => [['id' => 'cellar']], 'interactables' => []];
        $graph = [
            'hidden' => ['cellar', 'heat', 'nothing'],
            'meters' => [['id' => 'heat', 'name' => 'Heat']],
            'objectives' => [],
            'rules' => [['id' => 'r-1', 'on' => ['on' => 'start'], 'actions' => [
                ['do' => 'show', 'target' => 'cellar'],
                ['do' => 'hide', 'target' => 'heat'],
            ]]],
        ];
        $this->assertSame(
            ['hidden[2] "nothing" is not an object or block in any room'],
            editor_manager::cross_check([$scene], $graph, [])
        );
    }

    /**
     * What appears with a card of a random order stands in a room, and a rule that asks for a card names what every card has.
     */
    public function test_cross_check_random_orders(): void {
        $this->resetAfterTest();
        $scene = ['id' => 'room-1', 'spawn' => [['id' => 's-1']], 'zones' => [['id' => 'mill'], ['id' => 'bridge']],
            'interactables' => [['id' => 'cat', 'kind' => 'model']]];
        $card = fn(string $id, string $goes, array $shows): array => ['id' => $id, 'task' => "to-{$id}", 'shows' => $shows,
            'things' => ['goes' => $goes]];
        $task = fn(string $id): array => ['id' => "to-{$id}", 'type' => 'visit_zone', 'zone' => $id];
        $graph = ['objectives' => [$task('mill'), $task('bridge')],
            'shuffles' => [['id' => 'race', 'cards' => [$card('mill', 's-1', ['cat']), $card('bridge', 'nowhere', ['dog'])]]],
            'rules' => [['id' => 'r-1', 'on' => ['on' => 'start'], 'actions' => [
                ['do' => 'teleport', 'target' => '{card:race.next.goes}']]]]];
        $errors = implode("\n", editor_manager::cross_check([$scene], $graph, []));
        $this->assertStringContainsString('"nowhere" is not a start point of any room', $errors);
        $this->assertStringContainsString('shuffle "race" shows "dog", which is in no room', $errors);
        $this->assertSame(1, substr_count($errors, "\n"), $errors);
    }

    /**
     * Asset kinds come from the file extension.
     */
    public function test_asset_kind(): void {
        $this->assertSame('model', editor_manager::asset_kind('Skull.GLB'));
        $this->assertSame('image', editor_manager::asset_kind('a.webp'));
        $this->assertSame('audio', editor_manager::asset_kind('tape.m4a'));
        $this->assertSame('video', editor_manager::asset_kind('film.webm'));
        $this->assertSame('other', editor_manager::asset_kind('notes.txt'));
    }

    /**
     * Two saves made from the same revision: the second is refused even when its caller read the
     * vrroom row before the first save (the row is read again under the activity's lock).
     */
    public function test_conflict_with_stale_row(): void {
        $fx = $this->setup_activity();
        $stalerow = $this->vrroom($fx);
        $document = $this->load_document($fx);
        $stale = $document;

        // Only the tasks change, so only the vrroom row's graph differs afterwards.
        $document['graph']['objectives'][0]['title'] = 'First save';
        $this->save_document($fx, $document);

        $stale['graph']['objectives'][0]['title'] = 'Second save';
        $payload = json_encode([
            'schema' => $stale['schema'],
            'revision' => $stale['revision'],
            'scenes' => $stale['scenes'],
            'graph' => $stale['graph'],
            'bindings' => $stale['bindings'],
        ], JSON_THROW_ON_ERROR);
        try {
            editor_manager::save($fx->cm, $fx->context, $stalerow, $payload);
            $this->fail('A save over another save was accepted.');
        } catch (\moodle_exception $e) {
            $this->assertSame('erroreditorconflict', $e->errorcode);
        }
        $this->assertSame('First save', instance_manager::get_graph($fx->vrroomid)['objectives'][0]['title']);
    }

    /**
     * Start points and zone centres outside the room's walkable area are refused by name; what was
     * stored like that before stays saveable while the room's area does not change.
     */
    public function test_bounds(): void {
        global $DB;
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $room = $document['scenes'][0]['name'];

        // A start point far outside the gallery hall.
        $broken = $document;
        $broken['scenes'][0]['spawn'][0]['position'] = [500, 0, -500];
        $broken['scenes'][0]['spawn'][0]['name'] = 'Entrance';
        $expected = get_string('erroreditorspawnoutside', 'mod_vrroom', (object)['name' => 'Entrance', 'room' => $room]);
        $this->assert_save_fails($fx, $broken, 'erroreditorinvalid', s($expected));
        unset($broken['scenes'][0]['spawn'][0]['name']);
        $expected = get_string('erroreditorspawnoutsideunnamed', 'mod_vrroom', (object)['name' => '', 'room' => $room]);
        $this->assert_save_fails($fx, $broken, 'erroreditorinvalid', s($expected));

        // A zone whose centre is outside, named by its name and not its id.
        $broken = $document;
        $zone = $broken['scenes'][0]['zones'][0];
        $broken['scenes'][0]['zones'][0]['center'] = [200, 1.5, 200];
        $expected = get_string('erroreditorzoneoutside', 'mod_vrroom', (object)['name' => $zone['name'], 'room' => $room]);
        $this->assert_save_fails($fx, $broken, 'erroreditorinvalid', s($expected));

        // A zone that does not reach down to the floor can never be entered.
        $broken = $document;
        $broken['scenes'][0]['zones'][0]['center'] = [5.6, 40, -14.6];
        $this->assert_save_fails($fx, $broken, 'erroreditorinvalid', s($expected));

        // The edge of the area is inside, and a zone may reach above and below the floor.
        $half = abs((float)$zone['size'][1]) / 2;
        $document['scenes'][0]['zones'][0]['center'] = [5.6, $half, -14.6];
        $this->save_document($fx, $document);

        // A start point stored outside before this check: the room can still be saved unchanged in that respect.
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroomid], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['spawn'][0]['position'] = [40, 0, 40];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $document = $this->load_document($fx);
        $document['scenes'][0]['name'] = 'Renamed';
        $this->save_document($fx, $document);

        // But not once the room's area changes.
        $document = $this->load_document($fx);
        $document['scenes'][0]['environment'] = environment_registry::get('courtyard')['environment'];
        $this->assert_save_fails($fx, $document, 'erroreditorinvalid', 'outside the area students can walk in');
    }

    /**
     * In a room with levels a zone may stand on any of its floors (the 3D room tests the walker's feet on the floor
     * they are on), and one that reaches none of them is refused.
     */
    public function test_bounds_levels(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $def = environment_registry::get('vrroom/airport');
        $this->assertNotNull($def, 'The built-in airport room is there.');
        $this->assertSame(3.8, $def['levels'][1]['y']);
        $document['scenes'][0]['environment'] = $def['environment'];
        $document['scenes'][0]['spawn'][0]['position'] = $def['spawn']['position'];
        $zone = $document['scenes'][0]['zones'][0];
        $room = $document['scenes'][0]['name'];

        // On the gallery (3.8 m), at a station's height above it: saved.
        $document['scenes'][0]['zones'][0]['center'] = [13.45, 5.3, -5];
        $document['scenes'][0]['zones'][0]['size'] = [3, 3, 3];
        $this->save_document($fx, $document);

        // Between the floors, reaching neither: refused by name.
        $document = $this->load_document($fx);
        $document['scenes'][0]['zones'][0]['center'] = [13.45, 9, -5];
        $expected = get_string('erroreditorzoneoutside', 'mod_vrroom', (object)['name' => $zone['name'], 'room' => $room]);
        $this->assert_save_fails($fx, $document, 'erroreditorinvalid', s($expected));
    }

    /**
     * A room model uploaded without bounds is not checked for bounds, but must be a real GLB file.
     */
    public function test_model_environment(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $document['scenes'][0]['environment'] = [
            'type' => 'model',
            'file' => ['area' => 'environment', 'itemid' => 0, 'filepath' => '/', 'filename' => 'hall.glb'],
        ];
        $document['scenes'][0]['spawn'][0]['position'] = [40, 0, 40];

        self::store_file($fx->context, 'environment', 0, 'hall.glb', 'mod_vrroom', "glTF\x01\x00\x00\x00" . str_repeat("\0", 20));
        $this->assert_save_fails($fx, $document, 'erroreditorbadglb', 'hall.glb');

        get_file_storage()->delete_area_files($fx->context->id, 'mod_vrroom', 'environment');
        self::store_file($fx->context, 'environment', 0, 'hall.glb', 'mod_vrroom', self::glb());
        $result = $this->save_document($fx, $document);
        $this->assertTrue($result['scenesupdated']);
    }

    /**
     * Only binary glTF 2.0 files whose header length fits the file, with no data outside it, count as GLB.
     */
    public function test_is_glb(): void {
        $this->resetAfterTest();
        $context = \context_system::instance();
        $this->assertTrue(editor_manager::is_glb(self::store_file($context, 'test', 1, 'a.glb', 'mod_vrroom', self::glb())));
        $this->assertFalse(editor_manager::is_glb(self::store_file($context, 'test', 2, 'b.glb')));
        $this->assertFalse(editor_manager::is_glb(self::store_file($context, 'test', 3, 'c.glb', 'mod_vrroom', 'glTF')));
        $v1 = 'glTF' . pack('V', 1) . pack('V', 12);
        $this->assertFalse(editor_manager::is_glb(self::store_file($context, 'test', 4, 'd.glb', 'mod_vrroom', $v1)));
        $toolong = 'glTF' . pack('V', 2) . pack('V', 4000);
        $this->assertFalse(editor_manager::is_glb(self::store_file($context, 'test', 5, 'e.glb', 'mod_vrroom', $toolong)));
        // A header with no JSON chunk is not a model (glb_inspector).
        $headeronly = 'glTF' . pack('V', 2) . pack('V', 12);
        $this->assertFalse(editor_manager::is_glb(self::store_file($context, 'test', 6, 'f.glb', 'mod_vrroom', $headeronly)));
        // Data outside the file (an external address every student's browser would fetch) is refused, with the reason.
        $json = json_encode(['asset' => ['version' => '2.0'], 'buffers' => [['uri' => 'https://example.invalid/b.bin',
            'byteLength' => 4]]]);
        $json .= str_repeat(' ', (4 - strlen($json) % 4) % 4);
        $external = 'glTF' . pack('VV', 2, 20 + strlen($json)) . pack('VV', strlen($json), 0x4E4F534A) . $json;
        $file = self::store_file($context, 'test', 7, 'g.glb', 'mod_vrroom', $external);
        $this->assertFalse(editor_manager::is_glb($file));
        $problem = (string)editor_manager::glb_problem($file);
        $this->assertStringContainsString('g.glb keeps part of the model outside the file (an external file or address)', $problem);
    }

    /**
     * A task that refers to something deleted is explained with the objective's title, not ids.
     */
    public function test_teacher_messages(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $zoneid = $document['scenes'][0]['zones'][0]['id'];
        $objective = array_values(array_filter(
            $document['graph']['objectives'],
            fn($o) => ($o['type'] ?? null) === 'visit_zone' && $o['zone'] === $zoneid
        ))[0];

        // The zone goes; the objects in it are left without a zone.
        array_shift($document['scenes'][0]['zones']);
        foreach ($document['scenes'][0]['interactables'] as $j => $item) {
            if (($item['zone'] ?? null) === $zoneid) {
                $document['scenes'][0]['interactables'][$j]['zone'] = null;
            }
        }
        $expected = get_string('erroreditorobjectivezone', 'mod_vrroom', $objective['title']);
        $this->assert_save_fails($fx, $document, 'erroreditorinvalid', s($expected));
        try {
            $this->save_document($fx, $document);
        } catch (\moodle_exception $e) {
            // The id is in the debug information only (PHPUnit appends it to the message).
            $this->assertStringContainsString($zoneid, $e->debuginfo);
            $this->assertStringNotContainsString($zoneid, $e->a);
        }

        // A portal into a room that is gone.
        $document = $this->load_document($fx);
        $document['scenes'][0]['interactables'][] = ['id' => 'pt-x', 'kind' => 'portal', 'name' => 'Cellar door',
            'position' => [0, 0, 0], 'target' => ['scene' => 'gone', 'spawn' => 's-gone']];
        $a = (object)['name' => 'Cellar door', 'room' => $document['scenes'][0]['name']];
        $expected = get_string('erroreditorportaltarget', 'mod_vrroom', $a);
        $this->assert_save_fails($fx, $document, 'erroreditorinvalid', s($expected));

        // No rooms at all.
        $document = $this->load_document($fx);
        $document['scenes'] = [];
        $expected = get_string('erroreditornorooms', 'mod_vrroom');
        $this->assert_save_fails($fx, $document, 'erroreditorinvalid', s($expected));
    }

    /**
     * Rooms that an attempt in progress still needs cannot be removed: the graph version of every
     * open attempt must still find its zones in the new rooms.
     */
    public function test_attempts_in_progress(): void {
        global $DB;
        $fx = $this->setup_activity();
        $student = $this->getDataGenerator()->create_and_enrol($fx->course, 'student');
        $vrroom = $this->vrroom($fx);
        $attemptid = $DB->insert_record('vrroom_attempts', (object)[
            'vrroomid' => $fx->vrroomid,
            'userid' => $student->id,
            'attempt' => 1,
            'state' => 'inprogress',
            'uniqueid' => 0,
            'slotmap' => '{}',
            'graphversion' => (int)$vrroom->graphversion,
            'requireddone' => 0,
            'timestart' => time(),
            'timefinish' => 0,
            'timedue' => 0,
            'timemodified' => time(),
        ]);

        // The second station's zone gets a new id everywhere: the new tasks are consistent, but the
        // attempt's tasks still name the old zone.
        $document = $this->load_document($fx);
        $zone = $document['scenes'][0]['zones'][1];
        $changed = json_decode(str_replace(
            json_encode($zone['id']),
            json_encode('z-renamed'),
            json_encode($document, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)
        ), true);
        $changed['revision'] = $document['revision'];
        $expected = get_string('erroreditorinprogressone', 'mod_vrroom', (object)['count' => 1, 'name' => $zone['name']]);
        $this->assert_save_fails($fx, $changed, 'erroreditorinvalid', s($expected));

        // Moving the zone is fine.
        $moved = $document;
        $moved['scenes'][0]['zones'][1]['center'][0] -= 0.5;
        $this->save_document($fx, $moved);

        // An attempt whose time is up does not hold the room.
        $DB->set_field('vrroom_attempts', 'timedue', time() - 60, ['id' => $attemptid]);
        $changed['revision'] = $this->load_document($fx)['revision'];
        $changed['scenes'][0]['zones'][1]['center'] = $moved['scenes'][0]['zones'][1]['center'];
        $this->save_document($fx, $changed);
        $this->assertSame('z-renamed', instance_manager::get_scenes($fx->vrroomid)[0]['zones'][1]['id']);
    }

    /**
     * A 360° photo room saves when its photo is within the limits (of any shape), and its runtime keys are stripped.
     */
    public function test_panorama_environment(): void {
        $fx = $this->setup_activity();
        $document = $this->load_document($fx);
        $photo = self::store_file($fx->context, 'environment', 1, 'yard.jpg', 'mod_vrroom', panorama_test_image::make(2048, 1024));
        $scene = &$document['scenes'][0];
        $scene['environment'] = [
            'type' => 'panorama',
            'file' => ['area' => 'environment', 'itemid' => 1, 'filepath' => '/', 'filename' => 'yard.jpg',
                'url' => 'https://example.com/x.jpg'],
            'northoffset' => 12,
            'variants' => ['desktop' => 'https://example.com/d.jpg'],
        ];
        // A photo room's spawn is at the centre; its zero walkable area is not checked against zones.
        $scene['spawn'][0]['position'] = [0, 0, 0];
        foreach ($scene['interactables'] as $j => $item) {
            if ($item['kind'] === 'hotspot') {
                $scene['interactables'][$j]['placement'] = ['yaw' => 15, 'pitch' => 5, 'distance' => 3];
                $scene['interactables'][$j]['position'] = panorama::placement_position(15, 5, 3);
            }
        }
        unset($scene);
        $result = $this->save_document($fx, $document);
        $this->assertTrue($result['scenesupdated']);
        $stored = instance_manager::get_scenes($fx->vrroomid)[0];
        $this->assertSame('panorama', $stored['environment']['type']);
        $this->assertArrayNotHasKey('variants', $stored['environment']);
        $this->assertArrayNotHasKey('url', $stored['environment']['file']);
        $this->assertSame(12, $stored['environment']['northoffset']);

        // A photo wider than the site allows is refused with the room's name and the reason.
        $document = $this->load_document($fx);
        set_config('panomaxwidth', 1500, 'mod_vrroom');
        $this->assert_save_fails($fx, $document, 'erroreditorinvalid', s(get_string('panoramatoolarge', 'mod_vrroom')));
        $this->assertNotNull($photo);

        // A photo that is not 2:1 is fine.
        self::store_file($fx->context, 'environment', 2, 'square.jpg', 'mod_vrroom', panorama_test_image::make(1024, 1024));
        $document['scenes'][0]['environment']['file'] = ['area' => 'environment', 'itemid' => 2, 'filepath' => '/',
            'filename' => 'square.jpg'];
        $this->assertTrue($this->save_document($fx, $document)['scenesupdated']);
        $this->assertSame('square.jpg', instance_manager::get_scenes($fx->vrroomid)[0]['environment']['file']['filename']);
    }

    /**
     * A room saved as a photo and then, after an Undo in the editor, saved as it was before has its role-play places again,
     * with the teacher's names, texts and positions.
     */
    public function test_places_come_back_after_a_saved_photo(): void {
        $fx = $this->setup_activity();
        self::store_file($fx->context, 'environment', 1, 'yard.jpg', 'mod_vrroom', panorama_test_image::make(2048, 1024));
        $document = $this->load_document($fx);
        $document['scenes'][0]['roleplaces'] = [
            ['id' => 'rp-pair1-a', 'pair' => 'pair1', 'side' => 'a', 'position' => [0.5, 0, 0], 'yaw' => -90, 'staff' => true,
                'name' => 'Doctor', 'prompt' => 'Ask what hurts.'],
            ['id' => 'rp-pair1-b', 'pair' => 'pair1', 'side' => 'b', 'position' => [-0.5, 0, 0], 'yaw' => 90, 'staff' => false,
                'name' => 'Patient', 'prompt' => 'Your arm hurts.'],
        ];
        $this->save_document($fx, $document);
        $before = instance_manager::get_scenes($fx->vrroomid)[0];
        $this->assertSame(['Doctor', 'Patient'], array_column($before['roleplaces'], 'name'));

        $document = $this->load_document($fx);
        $photo = $document;
        $photo['scenes'][0]['environment'] = ['type' => 'panorama',
            'file' => ['area' => 'environment', 'itemid' => 1, 'filepath' => '/', 'filename' => 'yard.jpg']];
        $photo['scenes'][0]['roleplaces'] = [];
        $photo['scenes'][0]['spawn'][0]['position'] = [0, 0, 0];
        $result = $this->save_document($fx, $photo);
        $this->assertSame('panorama', instance_manager::get_scenes($fx->vrroomid)[0]['environment']['type']);

        // The Undo: the document from before, on the revision that the save gave.
        $document['revision'] = $result['revision'];
        $this->save_document($fx, $document);
        $this->assertEquals($before, instance_manager::get_scenes($fx->vrroomid)[0]);
    }

    /**
     * A 360° photo in the editor's file list carries a picture the details panel can show: its phone-sized copy, or
     * the photo itself when it is no wider than that copy would be (no copy is made then). A wider photo without
     * copies gets none (too large for a page to load). Before, no photo had one, and the panel showed a placeholder.
     */
    public function test_panorama_preview_url(): void {
        $fx = $this->setup_activity();
        set_config('panodesktopwidth', 1536, 'mod_vrroom');
        set_config('panomobilewidth', 1024, 'mod_vrroom');
        $wide = self::store_file($fx->context, 'assets', 1, 'yard.jpg', 'mod_vrroom', panorama_test_image::make(2048, 1024));
        $this->assertSame(['desktop', 'mobile'], panorama::make_variants($wide));
        $small = self::store_file(
            $fx->context,
            'environment',
            2,
            'venice.jpg',
            'mod_vrroom',
            panorama_test_image::make(1024, 512)
        );
        $this->assertSame([], panorama::make_variants($small));
        self::store_file($fx->context, 'assets', 3, 'band.png', 'mod_vrroom', panorama_test_image::make(1600, 400, 'png'));
        self::store_file($fx->context, 'assets', 4, 'map.png', 'mod_vrroom', panorama_test_image::make(64, 64, 'png'));

        $byname = array_column(editor_manager::list_assets($fx->context), null, 'filename');
        $this->assertStringEndsWith('/mod_vrroom/assets/1/variants/mobile.jpg', $byname['yard.jpg']['previewurl'] ?? '');
        $this->assertSame($byname['venice.jpg']['url'], $byname['venice.jpg']['previewurl'] ?? null);
        $this->assertArrayNotHasKey('previewurl', $byname['band.png']);
        $this->assertArrayNotHasKey('previewurl', $byname['map.png']);
    }

    /**
     * The editor's file list hides the smaller copies and marks 360° photos; an unused photo goes with its copies.
     */
    public function test_panorama_assets(): void {
        $fx = $this->setup_activity();
        set_config('panodesktopwidth', 1536, 'mod_vrroom');
        set_config('panomobilewidth', 1024, 'mod_vrroom');
        $kept = self::store_file($fx->context, 'assets', 1, 'yard.jpg', 'mod_vrroom', panorama_test_image::make(2048, 1024));
        $this->assertSame(['desktop', 'mobile'], panorama::make_variants($kept));
        $dropped = self::store_file($fx->context, 'assets', 2, 'hall.jpg', 'mod_vrroom', panorama_test_image::make(2048, 1024));
        $this->assertSame(['desktop', 'mobile'], panorama::make_variants($dropped));
        self::store_file($fx->context, 'assets', 3, 'map.png', 'mod_vrroom', panorama_test_image::make(64, 64, 'png'));
        // An image in the environment area counts as a 360° photo, whatever its shape; a wide one without copies does too.
        self::store_file($fx->context, 'environment', 4, 'flat.png', 'mod_vrroom', panorama_test_image::make(1200, 900, 'png'));
        self::store_file($fx->context, 'assets', 5, 'band.png', 'mod_vrroom', panorama_test_image::make(1600, 400, 'png'));

        $assets = editor_manager::list_assets($fx->context);
        $names = array_column($assets, 'filename');
        // Areas in editor_manager::AREAS order (environment before assets).
        $this->assertSame(['flat.png', 'yard.jpg', 'hall.jpg', 'map.png', 'band.png'], $names);
        $this->assertNotContains('desktop.jpg', $names);
        $this->assertNotContains('mobile.jpg', $names);
        $byname = array_combine($names, $assets);
        $this->assertSame('image', $byname['yard.jpg']['kind']);
        $this->assertTrue($byname['yard.jpg']['panorama']);
        $this->assertTrue($byname['hall.jpg']['panorama']);
        $this->assertTrue($byname['flat.png']['panorama']);
        $this->assertTrue($byname['band.png']['panorama']);
        $this->assertArrayNotHasKey('panorama', $byname['map.png']);

        // Save a photo room on the kept photo: thirty days later the other uploads go, the kept photo's copies stay.
        $clock = $this->mock_clock_with_frozen();
        $document = $this->load_document($fx);
        $document['scenes'][0]['environment'] = [
            'type' => 'panorama',
            'file' => ['area' => 'assets', 'itemid' => 1, 'filepath' => '/', 'filename' => 'yard.jpg'],
        ];
        $document['scenes'][0]['spawn'][0]['position'] = [0, 0, 0];
        $this->save_document($fx, $document);
        $clock->bump(31 * DAYSECS);
        $this->assertSame(3, \mod_vrroom\local\unused_files::clear($fx->vrroomid, $fx->context));
        $fs = get_file_storage();
        $this->assertTrue($fs->file_exists($fx->context->id, 'mod_vrroom', 'assets', 1, '/variants/', 'desktop.jpg'));
        $this->assertTrue($fs->file_exists($fx->context->id, 'mod_vrroom', 'assets', 1, '/variants/', 'mobile.jpg'));
        $this->assertFalse($fs->file_exists($fx->context->id, 'mod_vrroom', 'assets', 2, '/', 'hall.jpg'));
        $this->assertFalse($fs->file_exists($fx->context->id, 'mod_vrroom', 'assets', 2, '/variants/', 'mobile.jpg'));
        $this->assertTrue(panorama::has_variants($kept));
    }

    /**
     * Runtime keys of photo rooms and hotspot media are removed before validation.
     */
    public function test_strip_runtime_keys(): void {
        $scene = [
            'environment' => ['type' => 'panorama', 'file' => ['area' => 'assets', 'url' => 'u'], 'variants' => ['mobile' => 'm']],
            'interactables' => [[
                'kind' => 'hotspot',
                'content' => ['html' => '<p>x</p>', 'media' => [['area' => 'media', 'url' => 'u', 'kind' => 'audio']]],
            ]],
        ];
        $this->assertSame([
            'environment' => ['type' => 'panorama', 'file' => ['area' => 'assets']],
            'interactables' => [['kind' => 'hotspot', 'content' => ['media' => [['area' => 'media']]]]],
        ], editor_manager::strip_runtime_keys($scene));

        // A pack room's slots and a slot picture's fitted box are the launch's, never stored.
        $scene = [
            'environment' => ['type' => 'pack', 'pack' => 'p', 'room' => 'r', 'slots' => [['name' => 'a']]],
            'interactables' => [['kind' => 'image', 'slot' => 'a', 'alt' => 'x', 'fitbox' => [1, 1], 'slotkind' => 'frame']],
        ];
        $this->assertSame([
            'environment' => ['type' => 'pack', 'pack' => 'p', 'room' => 'r'],
            'interactables' => [['kind' => 'image', 'slot' => 'a', 'alt' => 'x']],
        ], editor_manager::strip_runtime_keys($scene));
    }

    /**
     * The activity's document with a machine that has a goal, and Pia, whose talk ends in "Job".
     *
     * @param \stdClass $fx fixture
     * @param array $goal Changes to the goal.
     * @param bool $pia Whether Pia is there.
     * @return array
     */
    private function with_goal(\stdClass $fx, array $goal, bool $pia = true): array {
        $param = \mod_vrroom\local\packages\exhibit_view::describe_builtin('orrery')['sim']['params'][0];
        $goal += ['id' => 'g1', 'when' => [['of' => $param['id'], 'is' => $param['min']]]];
        $document = $this->load_document($fx);
        $scene = &$document['scenes'][0];
        $at = $scene['interactables'][0]['position'];
        $scene['interactables'][] = ['id' => 'machine', 'kind' => 'exhibit', 'name' => 'Orrery', 'position' => $at,
            'builtin' => 'orrery', 'goals' => [$goal]];
        if ($pia) {
            $scene['characters'] = [['id' => 'pia', 'name' => 'Pia', 'place' => ['position' => [$at[0], 0, $at[2]]], 'dialogue' => [
                'start' => 'hello', 'lines' => ['hello' => ['text' => 'Hello!',
                    'replies' => [['text' => 'Yes?', 'end' => 'Job']]]]]]];
        }
        return $document;
    }

    /**
     * A machine's goals as a room is saved: malformed ones are said to be so (no PHP error), and a
     * name the machine does not have is refused.
     */
    public function test_goals_of_an_exhibit(): void {
        $fx = $this->setup_activity();
        foreach ([null, ['of' => 'slices', 'is' => 3]] as $when) {
            $this->assert_save_fails($fx, $this->with_goal($fx, ['when' => $when]), 'erroreditorinvalid');
        }
        $wrong = $this->with_goal($fx, ['when' => [['of' => 'slices', 'is' => 3]]]);
        $this->assert_save_fails($fx, $wrong, 'erroreditorgoal', 'g1: slices');
    }

    /**
     * A goal that waits for something nobody in the rooms does is refused: it could never be reached, nor those after it.
     */
    public function test_goal_waits_for_somebody(): void {
        $fx = $this->setup_activity();
        $work = ['asked' => 'pia-Work'];
        $this->assert_save_fails($fx, $this->with_goal($fx, $work), 'erroreditorinvalid', 'waits for "pia-Work"');
        $job = ['asked' => 'pia-Job'];
        $this->assert_save_fails($fx, $this->with_goal($fx, $job, false), 'erroreditorinvalid', 'waits for "pia-Job"');
        $this->save_document($fx, $this->with_goal($fx, $job));
        $scenes = instance_manager::get_scenes($fx->vrroomid);
        $items = array_column($scenes[0]['interactables'], null, 'id');
        $this->assertSame('pia-Job', $items['machine']['goals'][0]['asked']);
    }
}
