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
        $zip->close();
        if ($change) {
            // Changed on the saved file: libzip before 1.10 cannot read back an entry added in the same session.
            $this->assertTrue($zip->open($out));
            $change($zip);
            $zip->close();
        }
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

    /**
     * A chalk arrow and a tool in the hand in one room: both have a "tool", a word and an object. They are taken in, follow their
     * new ids when the world is added again, and come out of the exported file as they were.
     */
    public function test_paint_and_tool_round_trip(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $stick = ['id' => 'stick', 'kind' => 'grabbable', 'name' => 'Stick', 'position' => self::start(), 'rotation' => [0, 0, 0],
            'shape' => 'box', 'size' => [0.1, 0.1, 0.6], 'tool' => ['does' => 'strike', 'on' => ['card']]];
        $arrow = ['id' => 'arrow', 'kind' => 'paint', 'name' => 'Arrow', 'position' => self::start(), 'rotation' => [0, 0, 0],
            'mark' => 'arrow', 'tool' => 'chalk', 'colour' => '#f4f4ef', 'size' => 30, 'seed' => 7, 'high' => 600];
        $card = ['id' => 'card', 'kind' => 'text', 'name' => 'Card', 'text' => 'run', 'width' => 1, 'position' => self::start(),
            'rotation' => [0, 0, 0], 'struck' => ['gone' => true]];
        $annex = fn(array $scene): array => ['interactables' => [$stick, $arrow, $card]] + $scene;
        [$vrroom, $context] = $this->activity();
        foreach ([true, false] as $first) {
            $result = world_importer::import($this->world(null, $annex), $vrroom, $context, 2, $first);
            $this->assertTrue($result['ok'], json_encode($result['errors']));
        }
        $out = make_request_directory() . '/again.vrpack';
        $export = world_exporter::export((int)$vrroom->id, $out);
        $this->assertTrue($export['ok'], $export['message']);
        [$second, $secondcontext] = $this->activity();
        $result = world_importer::import($out, $second, $secondcontext, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));

        foreach ([$vrroom, $second] as $activity) {
            $scenes = instance_manager::get_scenes((int)$activity->id);
            $this->assertCount(4, $scenes);
            foreach ([1 => '', 3 => '-2'] as $i => $ending) {
                $items = array_column($scenes[$i]['interactables'], null, 'id');
                $this->assertSame('chalk', $items["arrow{$ending}"]['tool']);
                $this->assertSame('arrow', $items["arrow{$ending}"]['mark']);
                $this->assertEquals(['does' => 'strike', 'on' => ["card{$ending}"]], $items["stick{$ending}"]['tool']);
            }
        }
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

    /**
     * A goal's right answer and what a person wants go out with a world and come in with it.
     */
    public function test_right_answer_and_wants_round_trip(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $card = ['enabled' => false, 'goals' => [['id' => 'g1', 'text' => 'Says how often', 'right' => 'twice a day']],
            'wants' => [['text' => 'To go home.'], ['text' => 'A coffee.', 'opening' => 'a']]];
        $file = $this->world(null, function (array $scene) use ($card): array {
            $scene['characters'] = [['id' => 'ann', 'name' => 'Ann', 'place' => ['position' => self::start(), 'yaw' => 0],
                'dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'Hello.']]], 'ai' => $card]];
            return $scene;
        });
        foreach (['first', 'second'] as $time) {
            [$vrroom, $context] = $this->activity();
            $result = world_importer::import($file, $vrroom, $context, 2, true);
            $this->assertTrue($result['ok'], json_encode($result['errors']));
            $people = array_merge(...array_column(instance_manager::get_scenes((int)$vrroom->id), 'characters'));
            $this->assertSame([$card], array_column($people, 'ai'), $time);
            $file = make_request_directory() . '/again.vrpack';
            $this->assertTrue(world_exporter::export((int)$vrroom->id, $file)['ok']);
        }
    }

    public function test_world_with_a_pack_room_round_trips(): void {
        global $DB;
        // A world whose room is a room pack's (vrroomenv_rooms's Town square: a model with WebP textures) exports as
        // a file its own import takes, into another activity.
        if (!environment_registry::raw_pack_room('rooms', 'town-square')) {
            $this->markTestSkipped('vrroomenv_rooms is not installed');
        }
        $this->resetAfterTest();
        $this->setAdminUser();
        [$first, $firstcontext] = $this->activity();
        $this->assertTrue(world_importer::import($this->world(), $first, $firstcontext, 2, true)['ok']);
        $row = array_values($DB->get_records('vrroom_scenes', ['vrroomid' => $first->id], 'sortorder, id'))[0];
        $scene = json_decode($row->scenejson, true);
        // As the editor saves a room pack's room: with its bounds.
        $scene['environment'] = ['type' => 'pack', 'pack' => 'rooms', 'room' => 'town-square', 'sky' => '#9cc9ef',
            'lights' => [], 'bounds' => ['min' => [-11.6, 0, -11.6], 'max' => [11.6, 0, 10.4]]];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        $out = make_request_directory() . '/town.vrpack';
        $export = world_exporter::export((int)$first->id, $out);
        $this->assertTrue($export['ok'], $export['message']);
        $read = world_reader::read($out, make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        [$second, $secondcontext] = $this->activity();
        $result = world_importer::import($out, $second, $secondcontext, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertCount(2, instance_manager::get_scenes((int)$second->id));
    }

    /**
     * A campground (a built-in room with times of day, a part and a log prop) exports as a world whose import keeps the
     * room's props: the log's model goes into the room's package as models/log.glb and the imported room names it, so
     * the activity restores with its log (and its moods and fire).
     */
    public function test_room_props_round_trip(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'blank',
            'blank_environment' => 'vrroom/campsite']);
        $first = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $row = array_values($DB->get_records('vrroom_scenes', ['vrroomid' => $first->id], 'sortorder, id'))[0];
        $scene = json_decode($row->scenejson, true);
        $this->assertSame('campsite', $scene['environment']['room']);
        $scene['interactables'][] = ['id' => 'logs', 'kind' => 'grabbable', 'name' => 'Log', 'prop' => 'log',
            'shape' => 'box', 'size' => [0.45, 0.13, 0.13], 'position' => [-9, 1.2, 14.4]];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        $out = make_request_directory() . '/campground.vrpack';
        $export = world_exporter::export((int)$first->id, $out);
        $this->assertTrue($export['ok'], $export['message']);
        [$second, $secondcontext] = $this->activity();
        $result = world_importer::import($out, $second, $secondcontext, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));

        $rows = array_values($DB->get_records('vrroom_scenes', ['vrroomid' => $second->id], 'sortorder, id'));
        $imported = json_decode($rows[0]->scenejson, true);
        $environment = $imported['environment'];
        $this->assertStringStartsWith(environment_registry::PACKAGE_PREFIX, $environment['pack']);
        $def = environment_registry::get($environment['pack'] . '/' . $environment['room']);
        $this->assertSame(['day', 'dusk', 'night'], array_column($def['moods'], 'name'));
        $this->assertSame('fire', $def['parts'][0]['name']);
        // The round trip: the imported room has the campsite's own props (log, and since 2026-12-15 heavy-log), each
        // carried in the package as models/<file>; not a fixed list, so a prop added to the room does not break it.
        $own = environment_registry::get('vrroom/campsite')['props'];
        $this->assertContains('log', array_column($own, 'name'));
        $this->assertSame(array_column($own, 'name'), array_column($def['props'], 'name'));
        $package = package_store::get((int)substr($environment['pack'], strlen(environment_registry::PACKAGE_PREFIX)));
        foreach ($def['props'] as $i => $prop) {
            $file = basename(parse_url($own[$i]['url'], PHP_URL_PATH));
            $this->assertStringEndsWith('/models/' . $file, $prop['url']);
            $this->assertNotNull(package_store::file($package, 'models/' . $file), $file);
        }
        $grabbable = array_values(array_filter($imported['interactables'], fn($i) => ($i['id'] ?? '') === 'logs'))[0];
        $this->assertSame('log', $grabbable['prop']);
    }

    public function test_webp_model_in_a_world_reads(): void {
        // The same without the room pack: the café's model given a WebP picture that it requires (EXT_texture_webp).
        $this->resetAfterTest();
        $read = world_reader::read($this->world(function (\ZipArchive $zip): void {
            $zip->addFromString('rooms/annex/room.glb', self::with_webp((string)$zip->getFromName('rooms/annex/room.glb')));
        }), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
    }

    /**
     * A GLB with one more picture, a WebP one, which it requires (EXT_texture_webp). Read and written as arrays, so
     * empty JSON objects become lists: fine for the readers, which never draw it.
     *
     * @param string $glb The model's bytes (a JSON chunk, then a BIN chunk).
     * @return string The changed model.
     */
    private static function with_webp(string $glb): string {
        $jsonlength = unpack('V', substr($glb, 12, 4))[1];
        $gltf = json_decode(substr($glb, 20, $jsonlength), true);
        $binat = 20 + $jsonlength;
        $bin = substr($glb, $binat + 8, unpack('V', substr($glb, $binat, 4))[1]);
        $chunk = "\x2f" . pack('V', 127 | (63 << 14)) . str_repeat("\0", 11);
        $webp = 'RIFF' . pack('V', 4 + 8 + strlen($chunk)) . 'WEBP' . 'VP8L' . pack('V', strlen($chunk)) . $chunk;
        $gltf['bufferViews'][] = ['buffer' => 0, 'byteOffset' => strlen($bin), 'byteLength' => strlen($webp)];
        $gltf['images'][] = ['bufferView' => count($gltf['bufferViews']) - 1, 'mimeType' => 'image/webp'];
        foreach (['extensionsUsed', 'extensionsRequired'] as $list) {
            $gltf[$list] = array_values(array_unique(array_merge($gltf[$list] ?? [], ['EXT_texture_webp'])));
        }
        $bin .= $webp . str_repeat("\0", (4 - strlen($webp) % 4) % 4);
        $gltf['buffers'][0]['byteLength'] = strlen($bin);
        $json = json_encode($gltf, JSON_UNESCAPED_SLASHES);
        $json .= str_repeat(' ', (4 - strlen($json) % 4) % 4);
        return pack('a4VV', 'glTF', 2, 28 + strlen($json) + strlen($bin)) . pack('VV', strlen($json), 0x4E4F534A) . $json
            . pack('VV', strlen($bin), 0x004E4942) . $bin;
    }

    /**
     * A task hidden at the start and shown by a rule stays that task when a world is added beside one with the same ids.
     */
    public function test_added_world_keeps_its_hidden_task(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $world = fn() => $this->world(tasks: function (array $graph): array {
            $graph['hidden'][] = 'visit-counter';
            $graph['rules'][] = ['id' => 'reveals', 'on' => ['on' => 'start'],
                'actions' => [['do' => 'show', 'target' => 'visit-counter']]];
            return $graph;
        });
        foreach ([true, false] as $replace) {
            $result = world_importer::import($world(), $vrroom, $context, 2, $replace);
            $this->assertTrue($result['ok'], json_encode($result['errors']));
        }
        $graph = instance_manager::get_graph((int)$vrroom->id);
        $rules = array_column($graph['rules'], null, 'id');
        $this->assertContains('visit-counter-2', $graph['hidden']);
        $this->assertSame('visit-counter-2', $rules['reveals-2']['actions'][0]['target']);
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
                $this->assertIsArray($world);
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
        $file = get_file_storage()->get_file(
            $context->id,
            'mod_vrroom',
            $ref['area'],
            $ref['itemid'],
            $ref['filepath'],
            $ref['filename']
        );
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
        $this->assertSame([], get_file_storage()->get_area_files(
            $context->id,
            'mod_vrroom',
            \mod_vrroom\local\editor\editor_manager::ASSET_AREA,
            false,
            'id',
            false
        ));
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
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $packages = $DB->count_records('vrroom_packages');
        $scenes = instance_manager::get_scenes((int)$vrroom->id);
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
        // The rooms the import had kept are removed again, and the activity is as it was.
        $this->assertSame($packages, $DB->count_records('vrroom_packages'));
        $this->assertSame($scenes, instance_manager::get_scenes((int)$vrroom->id));
    }

    /**
     * Load the test fixtures written byte by byte.
     */
    private static function raw_zips(): void {
        global $CFG;
        require_once($CFG->dirroot . '/mod/vrroom/tests/fixtures/raw_zip.php');
    }

    /**
     * Why world_reader refuses a file: each error as "file [key]: message".
     *
     * @param string $zip The file.
     * @return string
     */
    private function refusal(string $zip): string {
        $read = world_reader::read($zip, make_request_directory());
        $this->assertFalse($read['ok']);
        return implode("\n", array_map(fn($e) => "{$e['file']} [{$e['key']}]: {$e['message']}", $read['errors']));
    }

    /**
     * A "press the plate" task on a floor plate (a prop) imports, exports and imports again; a task title with < and >
     * round-trips too.
     */
    public function test_plate_task_round_trips(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $title = 'Press the plate (x < 5 > 3)';
        $world = $this->world(null, function (array $scene): array {
            $scene['props'][] = ['id' => 'door-1', 'name' => 'Door', 'shape' => 'box', 'position' => [2, 1.1, 6],
                'size' => [1.2, 2.2, 0.15]];
            $scene['props'][] = ['id' => 'plate-1', 'name' => 'Plate', 'shape' => 'box', 'position' => [2, 0.025, 8.5],
                'size' => [1, 0.05, 1], 'physics' => ['body' => 'fixed', 'plate' => ['weight' => 70, 'opens' => ['door-1']]]];
            return $scene;
        }, function (array $graph) use ($title): array {
            $graph['objectives'][] = ['id' => 'press', 'type' => 'interact', 'title' => $title, 'target' => 'plate-1'];
            // A question task's title goes into world.json's notes on export.
            $graph['objectives'][] = ['id' => 'lt', 'type' => 'answer_question', 'title' => 'Is x < 5?', 'slot' => 2];
            return $graph;
        });
        [$first, $firstcontext] = $this->activity();
        $result = world_importer::import($world, $first, $firstcontext, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));

        $out = make_request_directory() . '/plate.vrpack';
        $export = world_exporter::export((int)$first->id, $out);
        $this->assertTrue($export['ok'], $export['message']);
        [$second, $secondcontext] = $this->activity();
        $result = world_importer::import($out, $second, $secondcontext, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $graph = instance_manager::get_graph((int)$second->id);
        $press = array_column($graph['objectives'], null, 'id')['press'];
        $this->assertSame('plate-1', $press['target']);
        $this->assertStringContainsString('Press the plate', $press['title']);
    }

    /**
     * The world with things added to the annex and files carried under files/.
     *
     * @param array $items Interactables added to the annex.
     * @param array $files [files/... path => bytes]
     * @param callable|null $tasks Gets the task graph and returns it changed.
     * @return string The .vrpack file.
     */
    private function world_with(array $items, array $files = [], ?callable $tasks = null): string {
        return $this->world(
            function (\ZipArchive $zip) use ($files): void {
                foreach ($files as $path => $bytes) {
                    $zip->addFromString($path, $bytes);
                }
            },
            function (array $scene) use ($items): array {
                $scene['interactables'] = array_merge($scene['interactables'], $items);
                return $scene;
            },
            $tasks
        );
    }

    /**
     * A file reference of the assets area.
     *
     * @param int $itemid The item id.
     * @param string $filename The file's name.
     * @return array
     */
    private static function ref(int $itemid, string $filename): array {
        return ['area' => 'assets', 'itemid' => $itemid, 'filepath' => '/', 'filename' => $filename];
    }

    /**
     * Copy the test pump's files into a world under a folder.
     *
     * @param \ZipArchive $zip The world.
     * @param string $prefix The folder, ending in /.
     */
    private function add_pump(\ZipArchive $zip, string $prefix): void {
        $pump = new \ZipArchive();
        $this->assertTrue($pump->open(__DIR__ . '/../../fixtures/test-pump-0.3.0.vrpack'));
        for ($i = 0; $i < $pump->numFiles; $i++) {
            $name = (string)$pump->getNameIndex($i);
            if (!str_ends_with($name, '/')) {
                $zip->addFromString($prefix . $name, $pump->getFromIndex($i));
            }
        }
        $pump->close();
    }

    /**
     * Put a file in a new draft area of the current user.
     *
     * @param string $file The file to put there.
     * @param string $filename Its name.
     * @return int The draft item id.
     */
    private static function draft(string $file, string $filename = 'world.vrpack'): int {
        global $CFG, $USER;
        require_once($CFG->libdir . '/filelib.php');
        $draftid = file_get_unused_draft_itemid();
        get_file_storage()->create_file_from_pathname(['contextid' => \context_user::instance($USER->id)->id,
            'component' => 'user', 'filearea' => 'draft', 'itemid' => $draftid, 'filepath' => '/',
            'filename' => $filename], $file);
        return $draftid;
    }

    /**
     * An exhibit placed in the annex (the scene's minimal exhibit item).
     *
     * @param string $package The package it names (pkg<n>).
     * @return array
     */
    private static function pump_item(string $package): array {
        return ['id' => 'pump', 'kind' => 'exhibit', 'name' => 'Pump', 'position' => self::start(), 'package' => $package];
    }

    /**
     * A person who gives a job at a machine of the room, and the machine with a goal that waits for the job.
     *
     * @param array $goal Changes to the goal.
     * @return callable Gets the annex's scene document and returns it with both.
     */
    private static function with_job(array $goal = []): callable {
        return function (array $scene) use ($goal): array {
            $scene['characters'] = [['id' => 'pia', 'name' => 'Pia', 'place' => ['position' => [2, 0, 6]],
                'dialogue' => ['start' => 'hello', 'lines' => ['hello' => ['text' => 'Hello!',
                    'replies' => [['text' => 'Yes?', 'end' => 'Job']]]]]]];
            $scene['interactables'][] = ['id' => 'machine', 'kind' => 'exhibit', 'name' => 'Orrery', 'position' => self::start(),
                'builtin' => 'orrery', 'goals' => [$goal + ['id' => 'g1', 'when' => [['of' => self::orrery_param()['id'],
                    'is' => self::orrery_param()['min']]], 'asked' => 'pia-Job', 'hint' => ['text' => 'Look!', 'by' => 'pia']]]];
            return $scene;
        };
    }

    /**
     * A parameter of the orrery.
     *
     * @return array
     */
    private static function orrery_param(): array {
        return exhibit_view::describe_builtin('orrery')['sim']['params'][0];
    }

    /**
     * Imported a second time beside the first, a machine's goal waits for the new person's job, and its hint is theirs.
     */
    public function test_goal_follows_renamed_people(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        foreach ([1, 2] as $time) {
            $result = world_importer::import($this->world(null, self::with_job()), $vrroom, $context, 2, false);
            $this->assertTrue($result['ok'], $time . ': ' . json_encode($result['errors']));
        }
        $goals = [];
        foreach (instance_manager::get_scenes((int)$vrroom->id) as $scene) {
            foreach ($scene['interactables'] ?? [] as $item) {
                foreach ($item['goals'] ?? [] as $goal) {
                    $goals[$scene['characters'][0]['id']] = [$goal['asked'], $goal['hint']['by']];
                }
            }
        }
        $this->assertCount(2, $goals);
        foreach ($goals as $person => $names) {
            $this->assertSame(["{$person}-Job", (string)$person], $names);
        }
    }

    /**
     * A goal for something the machine does not have, or set out of its range, is refused at the import as in the editor.
     */
    public function test_goal_names_are_checked(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $param = self::orrery_param();
        foreach ([['when' => [['of' => 'slices', 'is' => 3]]], ['set' => [$param['id'] => $param['max'] + 1]]] as $wrong) {
            [$vrroom, $context] = $this->activity();
            $result = world_importer::import($this->world(null, self::with_job($wrong)), $vrroom, $context, 2, true);
            $this->assertFalse($result['ok'], json_encode($wrong));
            $this->assertStringContainsString('has a goal for something it does not have', json_encode($result['errors']));
        }
    }

    /**
     * A zip bomb by overlap (I1): fifty names in the central directory, one stored entry. Each entry's ratio is 1, so
     * only the sum of the packed sizes (more than the file itself) shows it; nothing is unpacked.
     */
    public function test_overlapping_entries_refused(): void {
        $this->resetAfterTest();
        self::raw_zips();
        $zip = make_request_directory() . '/overlap.vrpack';
        raw_zip::overlapping($zip, array_map(fn($n) => "rooms/cafe/copy{$n}.json", range(1, 50)));
        $work = make_request_directory();
        $read = world_reader::read($zip, $work);
        $this->assertFalse($read['ok']);
        $this->assertStringContainsString('share their packed bytes', $read['errors'][0]['message']);
        $this->assertSame([], array_diff(scandir($work), ['.', '..']));
    }

    /**
     * Every zip check of a world (I3): a symbolic link, an encrypted entry, two entries of one name, names that differ
     * only in case, a backslash, an absolute path, an entry compressed more than 100 times, a forged size.
     */
    public function test_zip_checks(): void {
        $this->resetAfterTest();
        self::raw_zips();
        $this->assertStringContainsString('is a symbolic link', $this->refusal($this->world(function (\ZipArchive $zip): void {
            $zip->addFromString('rooms/cafe/link', 'room.glb');
            $zip->setExternalAttributesName('rooms/cafe/link', \ZipArchive::OPSYS_UNIX, 0120777 << 16);
        })));
        if (defined('ZipArchive::EM_AES_256')) {
            $this->assertStringContainsString('is encrypted', $this->refusal($this->world(function (\ZipArchive $zip): void {
                $zip->setPassword('secret');
                $zip->setEncryptionName('world.json', \ZipArchive::EM_AES_256);
            })));
        }
        $this->assertStringContainsString('compressed more than', $this->refusal($this->world(
            fn(\ZipArchive $zip) => $zip->addFromString('rooms/cafe/media/zeros.jpg', str_repeat("\0", 5 * 1024 * 1024))
        )));
        $raw = make_request_directory() . '/raw.vrpack';
        $cases = [
            'is in the world twice' => [['world.json', '{}'], ['world.json', '{}']],
            'names are compared without case' => [['rooms/cafe/LICENSE', 'x'], ['rooms/cafe/License', 'x']],
            'no backslashes' => [['rooms\\cafe\\room.glb', 'x']],
            'has a name a world may not use' => [['/rooms/cafe/room.glb', 'x']],
        ];
        foreach ($cases as $message => $entries) {
            raw_zip::write($raw, $entries);
            $this->assertStringContainsString($message, $this->refusal($raw), $message);
        }
        raw_zip::write($raw, [['world.json', '{"a":1}']], [['world.json', 0, 20]]);
        $this->assertStringContainsString('unpacks to a different size', $this->refusal($raw));
    }

    /**
     * A world's roles, with their costumes, are the new activity's (VR Assign, 2026-12-22: the import dropped
     * graph.roles, so an activity made from the airport story had no roles).
     */
    public function test_world_roles_imported(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $roles = [
            ['id' => 'guide', 'name' => 'Guide', 'prompt' => 'Show the visitors round.', 'max' => 1, 'spot' => 'desk#b',
                'costume' => 'security'],
            ['id' => 'visitor', 'name' => 'Visitor'],
        ];
        $result = world_importer::import($this->world(null, null, function (array $graph) use ($roles): array {
            $graph['roles'] = $roles;
            return $graph;
        }), $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertSame($roles, instance_manager::get_graph((int)$vrroom->id)['roles'] ?? null);
    }

    /**
     * A world's roles_alone (how roles go when one student is alone) is the new activity's; a world added to an activity
     * that sets it keeps the activity's. The import dropped it with graph.roles.
     */
    public function test_world_roles_alone_imported(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $alone = fn(string $value): callable => function (array $graph) use ($value): array {
            $graph['roles'] = [['id' => 'guide', 'name' => 'Guide']];
            $graph['roles_alone'] = $value;
            return $graph;
        };
        $result = world_importer::import($this->world(null, null, $alone('one')), $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertSame('one', instance_manager::get_graph((int)$vrroom->id)['roles_alone'] ?? null);
        $result = world_importer::import($this->world(null, null, $alone('all')), $vrroom, $context, 2, false);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertSame('one', instance_manager::get_graph((int)$vrroom->id)['roles_alone'] ?? null);
    }

    /**
     * A world that keeps locked tasks out of the list until they open (hide_locked) does so in the new activity; added to
     * an activity that says otherwise, the activity's own word stays.
     */
    public function test_world_hide_locked_imported(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $hides = fn(bool $value): callable => function (array $graph) use ($value): array {
            $graph['hide_locked'] = $value;
            return $graph;
        };
        $result = world_importer::import($this->world(null, null, $hides(true)), $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertTrue(instance_manager::get_graph((int)$vrroom->id)['hide_locked'] ?? null);
        $result = world_importer::import($this->world(null, null, $hides(false)), $vrroom, $context, 2, false);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertTrue(instance_manager::get_graph((int)$vrroom->id)['hide_locked'] ?? null);
    }

    /**
     * A world's movement limit (graph.movement: walk, fly or noclip, read by movement::allowed() and the runtime's
     * controls) is the new activity's; a world added to an activity that sets it keeps the activity's. The import
     * dropped it.
     */
    public function test_world_movement_imported(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $movement = fn(string $value): callable => function (array $graph) use ($value): array {
            $graph['movement'] = $value;
            return $graph;
        };
        $result = world_importer::import($this->world(null, null, $movement('walk')), $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertSame('walk', instance_manager::get_graph((int)$vrroom->id)['movement'] ?? null);
        $result = world_importer::import($this->world(null, null, $movement('noclip')), $vrroom, $context, 2, false);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertSame('walk', instance_manager::get_graph((int)$vrroom->id)['movement'] ?? null);
    }

    /**
     * A world added to an activity with roles: the world's roles follow the activity's; one with an id the activity has
     * already is that role, kept as the activity has it (a task or spot of the world naming it then means the
     * activity's role, as with its timelimit).
     */
    public function test_added_world_roles_follow_the_activitys(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $with = fn(array $roles): callable => function (array $graph) use ($roles): array {
            $graph['roles'] = $roles;
            return $graph;
        };
        $guide = ['id' => 'guide', 'name' => 'Guide', 'costume' => 'security'];
        $result = world_importer::import($this->world(null, null, $with([$guide])), $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $visitor = ['id' => 'visitor', 'name' => 'Visitor', 'costume' => 'pilot'];
        $result = world_importer::import(
            $this->world(null, null, $with([['id' => 'guide', 'name' => 'Tour guide'], $visitor])),
            $vrroom,
            $context,
            2,
            false
        );
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertSame([$guide, $visitor], instance_manager::get_graph((int)$vrroom->id)['roles'] ?? null);
    }

    /**
     * A world's graph with one meter and a rule that fills it.
     *
     * @param array $meter What the meter says beside its id and name.
     * @param array $action What the rule does with it, beside naming it.
     * @return callable For world().
     */
    private static function with_meter(array $meter, array $action = ['do' => 'meter_add', 'amount' => 5]): callable {
        return function (array $graph) use ($meter, $action): array {
            $graph['meters'] = [$meter + ['id' => 'xp', 'name' => 'XP', 'start' => 0]];
            $graph['rules'] = [['id' => 'earns', 'on' => ['on' => 'start'], 'actions' => [$action + ['meter' => 'xp']]]];
            return $graph;
        };
    }

    /**
     * Two worlds in one activity: the meters it has then, what fills them, and what the second import says.
     *
     * @param callable $first
     * @param callable $second
     * @return array [meters, the meter each rule fills, messages]
     */
    private function meters_of_two(callable $first, callable $second): array {
        [$vrroom, $context] = $this->activity();
        $result = world_importer::import($this->world(null, null, $first), $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $result = world_importer::import($this->world(null, null, $second), $vrroom, $context, 2, false);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $graph = instance_manager::get_graph((int)$vrroom->id);
        return [$graph['meters'], array_map(fn($rule) => $rule['actions'][0]['meter'], $graph['rules']),
            implode(' ', array_column($result['warnings'], 'message'))];
    }

    /**
     * A meter two worlds have in common is one meter, filled by both; without a word about it each has its own.
     */
    public function test_added_world_fills_a_common_meter(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $sum = fn(int $max): callable => self::with_meter(['max' => $max, 'common' => 'sum']);
        [$meters, $filled] = $this->meters_of_two($sum(350), $sum(130));
        $this->assertCount(1, $meters);
        $this->assertEquals(480, $meters[0]['max']);
        $this->assertSame(['xp', 'xp'], $filled);
        // A level: the thresholds of both.
        $level = fn(array ...$at): callable => self::with_meter(['common' => 'same', 'thresholds' => $at]);
        $low = ['id' => 'low', 'at' => 20, 'direction' => 'down'];
        $high = ['id' => 'high', 'at' => 80, 'direction' => 'up'];
        [$meters, $filled] = $this->meters_of_two($level($low), $level($low, $high));
        $this->assertCount(1, $meters);
        $this->assertSame(['low', 'high'], array_column($meters[0]['thresholds'], 'id'));
        $this->assertSame(['xp', 'xp'], $filled);
        // As today when one of them says nothing, and nothing is reported.
        [$meters, $filled, $said] = $this->meters_of_two(self::with_meter(['max' => 350]), $sum(130));
        $this->assertSame(['xp', 'xp-2'], array_column($meters, 'id'));
        $this->assertSame(['xp', 'xp-2'], $filled);
        $this->assertStringNotContainsString('XP', $said);
    }

    /**
     * Meters meant to be one that do not fit together stay two, and the import says so.
     */
    public function test_common_meters_that_do_not_fit(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $low = fn(int $at): array => [['id' => 'low', 'at' => $at, 'direction' => 'down']];
        $pairs = [
            'range' => [['common' => 'same'], ['common' => 'same', 'max' => 50]],
            'kind' => [['common' => 'same'], ['common' => 'sum']],
            'whose' => [['common' => 'sum'], ['common' => 'sum', 'scope' => 'room']],
            'threshold' => [['common' => 'same', 'thresholds' => $low(20)], ['common' => 'same', 'thresholds' => $low(30)]],
            'waited for' => [['common' => 'sum'], ['common' => 'sum', 'thresholds' => $low(20)]],
        ];
        $told = [];
        foreach ($pairs as $name => [$first, $second]) {
            $told[$name] = $this->meters_of_two(self::with_meter($first), self::with_meter($second));
        }
        $told['set'] = $this->meters_of_two(
            self::with_meter(['common' => 'sum']),
            self::with_meter(['common' => 'sum'], ['do' => 'meter_set', 'value' => 0])
        );
        foreach ($told as $name => [$meters, $filled, $said]) {
            $this->assertSame(['xp', 'xp-2'], array_column($meters, 'id'), $name);
            $this->assertSame(['xp', 'xp-2'], $filled, $name);
            $this->assertStringContainsString('"XP"', $said, $name);
        }
    }

    /**
     * A scene document or a graph that is not valid refuses the world, named by its file.
     */
    public function test_invalid_scene_or_graph_refused(): void {
        $this->resetAfterTest();
        $refusal = $this->refusal($this->world(null, function (array $scene): array {
            $scene['props'][0]['physics']['mass'] = 0;
            return $scene;
        }));
        $this->assertStringContainsString('scenes/annex.json', $refusal);
        $this->assertStringContainsString('mass must be a number greater than 0', $refusal);
        $refusal = $this->refusal($this->world(null, null, function (array $graph): array {
            $graph['objectives'][] = ['id' => 'fly', 'type' => 'fly_to_the_moon', 'title' => 'Fly'];
            return $graph;
        }));
        $this->assertStringContainsString('graph.json', $refusal);
    }

    /**
     * Two scene documents with one scene id, or an id used in two rooms, are refused naming both (M2): before, the
     * second was renamed and what the tasks named went silently to the first.
     */
    public function test_shared_ids_refused(): void {
        $this->resetAfterTest();
        $refusal = $this->refusal($this->world(function (\ZipArchive $zip): void {
            $zip->addFromString('scenes/cafe.json', json_encode(['id' => 'annex-scene', 'name' => 'Café',
                'spawn' => [['id' => 'cafe-door', 'position' => self::start(), 'yaw' => 0]], 'zones' => [], 'props' => [],
                'interactables' => []] + self::annex_scene()));
        }));
        $this->assertStringContainsString('has the scene id "annex-scene" of scenes/', $refusal);
        $refusal = $this->refusal($this->world(function (\ZipArchive $zip): void {
            $zip->addFromString('scenes/cafe.json', json_encode(['id' => 'cafe-scene', 'name' => 'Café',
                'spawn' => [['id' => 'cafe-door', 'position' => self::start(), 'yaw' => 0]], 'props' => [],
                'interactables' => []] + self::annex_scene()));
        }));
        $this->assertStringContainsString('uses the id "counter", which scenes/', $refusal);
    }

    /**
     * In add mode, a kept id that starts with a renamed one ("lamp-shade" beside "lamp", renamed "lamp-2") is still that
     * thing for the tasks (M1): before, it became "lamp-2-shade" and the import was refused.
     */
    /**
     * What a line points at and the scene's own word on its places follow a zone and a person whose ids an import renames.
     */
    public function test_points_and_places_follow_renamed_ids(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $annex = function (array $scene): array {
            $line = fn(string $point): array => ['text' => 'There.', 'gesture' => 'point', 'point' => $point];
            $scene['characters'] = [['id' => 'guide', 'name' => 'Guide', 'directions' => true,
                'place' => ['position' => self::start(), 'yaw' => 0],
                'dialogue' => ['start' => 'a', 'lines' => ['a' => $line('counter'), 'b' => $line('guide')]]]];
            $scene['places'] = [['id' => 'counter', 'name' => 'The till']];
            return $scene;
        };
        $this->assertTrue(world_importer::import($this->world(null, $annex), $vrroom, $context, 2, true)['ok']);
        $result = world_importer::import($this->world(null, $annex), $vrroom, $context, 2, false);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $scene = instance_manager::get_scenes((int)$vrroom->id)[3];
        $this->assertSame('counter-2', $scene['zones'][0]['id']);
        $guide = $scene['characters'][0];
        $this->assertNotSame('guide', $guide['id']);
        $this->assertTrue($guide['directions']);
        $this->assertSame('counter-2', $guide['dialogue']['lines']['a']['point']);
        $this->assertSame($guide['id'], $guide['dialogue']['lines']['b']['point']);
        $this->assertSame([['id' => 'counter-2', 'name' => 'The till']], $scene['places']);
    }

    /**
     * A place that draws lightning gets a new id when a world is added a second time; what it stands on, the rule that calls
     * the strike and the rule that waits for it follow.
     */
    public function test_places_that_draw_lightning_follow_renamed_ids(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $annex = function (array $scene): array {
            $scene['zones'][0]['center'][2] += 6;
            $scene['strikes'] = ['places' => [
                ['id' => 'till', 'name' => 'The till', 'thing' => 'counter'],
                ['id' => 'far', 'at' => [60, 0, 60]],
            ]];
            return $scene;
        };
        $tasks = function (array $graph): array {
            $graph['rules'][] = ['id' => 'r-struck', 'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object',
                'id' => 'till-Struck'], 'actions' => [['do' => 'strike', 'target' => 'far']]];
            return $graph;
        };
        $first = world_importer::import($this->world(null, $annex, $tasks), $vrroom, $context, 2, true);
        $this->assertTrue($first['ok'], json_encode($first['errors']));
        $result = world_importer::import($this->world(null, $annex, $tasks), $vrroom, $context, 2, false);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $places = instance_manager::get_scenes((int)$vrroom->id)[3]['strikes']['places'];
        $this->assertSame(['till-2', 'far-2'], array_column($places, 'id'));
        $this->assertSame('counter-2', $places[0]['thing']);
        $rules = array_values(array_filter(
            instance_manager::get_graph((int)$vrroom->id)['rules'],
            fn(array $rule): bool => str_starts_with($rule['id'], 'r-struck')
        ));
        $this->assertSame(['till-Struck', 'till-2-Struck'], array_map(fn(array $rule) => $rule['on']['id'], $rules));
        $this->assertSame(['far', 'far-2'], array_map(fn(array $rule) => $rule['actions'][0]['target'], $rules));
    }

    /**
     * A world from a newer version comes in without the actions this one does not know, named in a warning: the line keeps
     * its words, the cut scene its other cues.
     */
    public function test_unknown_actions_are_left_out(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $annex = function (array $scene): array {
            $scene['characters'] = [['id' => 'guide', 'name' => 'Guide', 'place' => ['position' => self::start(), 'yaw' => 0],
                'dialogue' => ['start' => 'a', 'lines' => [
                    'a' => ['text' => 'Follow me.', 'gesture' => 'leadway', 'point' => 'counter'],
                    'b' => ['text' => 'Hello.', 'gesture' => 'wave'],
                ]]]];
            $scene['cutscenes'] = [['id' => 'c-tour', 'title' => 'Tour', 'script' => [
                'title' => 'Tour', 'needs' => ['cameras' => [], 'doors' => 0],
                'marks' => ['till' => ['at' => [1, 0, 1]]], 'dirs' => ['away' => ['from' => 'start', 'to' => 'till']],
                'moves' => [['who' => 'visitor', 'from' => 0, 'to' => 2000, 'path' => ['start'], 'face' => ['towards' => 'guide']],
                    ['who' => 'guide', 'from' => 0, 'to' => 2000, 'path' => ['post'], 'face' => ['towards' => 'visitor']]],
                'cues' => [['at' => 100, 'who' => 'guide', 'dance' => 'moonjump'], ['at' => 500, 'who' => 'guide',
                    'gesture' => 'nod'], ['at' => 2000, 'end' => true]],
                'shots' => [['from' => 0, 'to' => 2000, 'view' => ['position' => [0, 1.6, 3], 'look' => [0, 1, 0]]]],
            ]]];
            return $scene;
        };
        $result = world_importer::import($this->world(null, $annex), $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertContains(
            ['file' => 'scenes/annex.json', 'key' => '',
                'message' => get_string('worldread_actionsunknown', 'mod_vrroom', 'leadway, moonjump')],
            $result['warnings']
        );
        $scene = instance_manager::get_scenes((int)$vrroom->id)[1];
        $this->assertSame(
            ['a' => ['text' => 'Follow me.'], 'b' => ['text' => 'Hello.', 'gesture' => 'wave']],
            $scene['characters'][0]['dialogue']['lines']
        );
        $cues = $scene['cutscenes'][0]['script']['cues'];
        $this->assertSame([500, 2000], array_column($cues, 'at'));
    }

    /**
     * A guide's tour comes in with the world, its waited-for question under the name the import gives it. One whose visitors
     * go along in a way of a newer version lets them walk; one that no longer matches the conversation (edited on an older
     * site) is left out with a warning, and the guide keeps the conversation.
     */
    public function test_a_guided_tour_comes_in(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $annex = fn(array $tour, ?array $on): \Closure => function (array $scene) use ($tour, $on): array {
            $scene['characters'] = [['id' => 'guide', 'name' => 'Anna', 'place' => ['position' => self::start(), 'yaw' => 0],
                'tour' => $tour, 'dialogue' => ['start' => 'a', 'lines' => [
                    'a' => ['text' => 'Welcome.', 'replies' => [['text' => 'Show me round', 'next' => 's1']]],
                    's1' => ['text' => 'The till.', 'gesture' => 'point', 'point' => 'counter', 'replies' => [
                        $on ?? ['text' => 'Next', 'next' => 's2']]],
                    's2' => ['text' => 'Goodbye.', 'replies' => [['text' => 'Thank you', 'end' => 'Tour_done']]],
                ]]]];
            return $scene;
        };
        $stops = [['line' => 's1'], ['line' => 's2', 'at' => [1, 0, 1]]];
        $guide = function (array $tour, ?array $on = null) use ($annex): array {
            [$vrroom, $context] = $this->activity();
            $result = world_importer::import($this->world(null, $annex($tour, $on)), $vrroom, $context, 2, true);
            $this->assertTrue($result['ok'], json_encode($result['errors']));
            $warnings = array_filter($result['warnings'], fn($warning) => $warning['file'] === 'scenes/annex.json');
            return [instance_manager::get_scenes((int)$vrroom->id)[1]['characters'][0], array_column($warnings, 'message')];
        };

        [$person, $warnings] = $guide(['along' => 'stay', 'stops' => $stops]);
        $this->assertSame(['along' => 'stay', 'stops' => $stops], $person['tour']);
        $this->assertSame([], $warnings);

        [$person, $warnings] = $guide(['along' => 'carried', 'stops' => $stops]);
        $this->assertSame(['along' => 'own', 'stops' => $stops], $person['tour']);
        $this->assertSame([get_string('worldread_actionsunknown', 'mod_vrroom', 'carried')], $warnings);

        // Two ways, the guide running, beginning on arrival and staying at the end.
        $ways = ['along' => 'stay', 'pace' => 'run', 'begins' => 'arrival', 'after' => 'stay', 'ways' => [
            ['stops' => [$stops[0]]], ['stops' => [$stops[1]]]]];
        [$person, $warnings] = $guide($ways, ['text' => 'Thank you', 'end' => 'Tour_done']);
        $this->assertSame($ways, $person['tour']);
        $this->assertSame([], $warnings);

        // A pace, a beginning and an end of a newer version: the ordinary ones.
        [$person, $warnings] = $guide(['along' => 'stay', 'pace' => 'gallop', 'begins' => 'noon',
            'after' => 'party', 'stops' => $stops]);
        $this->assertSame(['along' => 'stay', 'stops' => $stops], $person['tour']);
        $this->assertSame([get_string('worldread_actionsunknown', 'mod_vrroom', 'gallop, noon, party')], $warnings);

        [$person, $warnings] = $guide(['along' => 'taken', 'stops' => array_reverse($stops)]);
        $this->assertArrayNotHasKey('tour', $person);
        $this->assertCount(3, $person['dialogue']['lines']);
        $this->assertSame([get_string('worldread_toursleftout', 'mod_vrroom', 'Anna')], $warnings);
    }

    /**
     * A guide renamed on import keeps the tour, its stops pointing at the renamed things.
     */
    public function test_a_guided_tour_follows_renamed_ids(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $annex = function (array $scene): array {
            $scene['characters'] = [['id' => 'guide', 'name' => 'Anna', 'place' => ['position' => self::start(), 'yaw' => 0],
                'tour' => ['along' => 'taken', 'stops' => [['line' => 's1']]], 'dialogue' => ['start' => 'a', 'lines' => [
                    'a' => ['text' => 'Welcome.', 'replies' => [['text' => 'Show me round', 'next' => 's1']]],
                    's1' => ['text' => 'The till.', 'gesture' => 'point', 'point' => 'counter', 'replies' => [
                        ['text' => 'Thank you', 'end' => 'Tour_done']]],
                ]]]];
            return $scene;
        };
        $this->assertTrue(world_importer::import($this->world(null, $annex), $vrroom, $context, 2, true)['ok']);
        $result = world_importer::import($this->world(null, $annex), $vrroom, $context, 2, false);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $guide = instance_manager::get_scenes((int)$vrroom->id)[3]['characters'][0];
        $this->assertNotSame('guide', $guide['id']);
        $this->assertSame(['along' => 'taken', 'stops' => [['line' => 's1']]], $guide['tour']);
        $this->assertSame('counter-2', $guide['dialogue']['lines']['s1']['point']);
    }

    public function test_kept_id_beside_renamed_prefix(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $lamp = ['id' => 'lamp', 'kind' => 'hotspot', 'name' => 'Lamp', 'position' => self::start()];
        $this->assertTrue(world_importer::import($this->world_with([$lamp]), $vrroom, $context, 2, true)['ok']);
        $shade = ['id' => 'lamp-shade', 'kind' => 'hotspot', 'name' => 'Shade', 'position' => self::start()];
        $result = world_importer::import($this->world_with([$lamp, $shade], [], function (array $graph): array {
            $graph['objectives'][] = ['id' => 'touch-shade', 'type' => 'interact', 'title' => 'Touch the shade',
                'target' => 'lamp-shade'];
            return $graph;
        }), $vrroom, $context, 2, false);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $objectives = array_column(instance_manager::get_graph((int)$vrroom->id)['objectives'], null, 'id');
        $this->assertSame('lamp-shade', $objectives['touch-shade']['target']);
    }

    /**
     * Pictures, sounds and a 360° photo room carried under files/ (I3): each stored as one of the activity's editor files
     * and checked as the editor's upload checks it; the photo gets its smaller copies.
     */
    public function test_pictures_sounds_and_photo_room(): void {
        global $CFG;
        require_once($CFG->dirroot . '/mod/vrroom/tests/fixtures/panorama_test_image.php');
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        // Smaller copies are made only above the site's widths: set them below the photo's.
        set_config('panodesktopwidth', 1536, 'mod_vrroom');
        set_config('panomobilewidth', 1024, 'mod_vrroom');
        $png = \mod_vrroom\local\panorama_test_image::make(64, 64, 'png');
        $photo = \mod_vrroom\local\panorama_test_image::make(2048, 1024);
        $zip = $this->world_with(
            [
                ['id' => 'map', 'kind' => 'image', 'name' => 'Map', 'position' => self::start(), 'file' => self::ref(8, 'map.png')],
                ['id' => 'tape', 'kind' => 'media', 'name' => 'Tape', 'position' => self::start(), 'media' => 'audio',
                    'file' => self::ref(9, 'tape.mp3')],
            ],
            ['files/assets/8/map.png' => $png, 'files/assets/9/tape.mp3' => 'ID3 not checked', 'files/assets/10/yard.jpg' => $photo]
        );
        // A third room, the yard: a 360° photo carried under files/, with no room folder.
        $with = make_request_directory() . '/yard.vrpack';
        copy($zip, $with);
        $archive = new \ZipArchive();
        $this->assertTrue($archive->open($with));
        $world = json_decode($archive->getFromName('world.json'), true);
        $world['rooms'][] = ['id' => 'yard', 'title' => 'Yard'];
        $archive->addFromString('world.json', json_encode($world));
        $archive->addFromString('scenes/yard.json', json_encode(['schema' => 'vrroom-scene/1', 'id' => 'yard-scene',
            'name' => 'Yard', 'environment' => ['type' => 'panorama', 'file' => self::ref(10, 'yard.jpg')],
            'spawn' => [['id' => 'yard-centre', 'position' => [0, 0, 0], 'yaw' => 0]], 'zones' => [], 'props' => [],
            'interactables' => []]));
        $archive->close();
        $result = world_importer::import($with, $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $scenes = instance_manager::get_scenes((int)$vrroom->id);
        $this->assertCount(3, $scenes);
        $fs = get_file_storage();
        $items = array_column($scenes[1]['interactables'], null, 'id');
        foreach (['map' => $png, 'tape' => 'ID3 not checked'] as $id => $bytes) {
            $ref = $items[$id]['file'];
            $this->assertSame('assets', $ref['area']);
            $file = $fs->get_file($context->id, 'mod_vrroom', 'assets', $ref['itemid'], '/', $ref['filename']);
            $this->assertSame($bytes, $file->get_content());
        }
        $yard = $scenes[2]['environment']['file'];
        $file = $fs->get_file($context->id, 'mod_vrroom', 'assets', $yard['itemid'], '/', 'yard.jpg');
        $this->assertSame($photo, $file->get_content());
        $this->assertTrue(\mod_vrroom\local\panorama::has_variants($file));
    }

    /**
     * A file a scene names that neither the world nor the activity holds refuses the import, naming where it goes.
     */
    public function test_file_not_in_world_refused(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $zip = $this->world_with([['id' => 'map', 'kind' => 'image', 'name' => 'Map', 'position' => self::start(),
            'file' => self::ref(77, 'map.png')]]);
        $result = world_importer::import($zip, $vrroom, $context, 2, true);
        $this->assertFalse($result['ok']);
        $this->assertStringContainsString(
            'names a file the world does not hold (it goes at files/assets/77/map.png)',
            implode("\n", array_column($result['errors'], 'message'))
        );
    }

    /**
     * A world's editor files are held to the site's own limit for them (Maximum model file size, M3).
     */
    public function test_editor_files_within_site_limit(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        set_config('maxmodelsize', 1, 'mod_vrroom');
        [$vrroom, $context] = $this->activity();
        $zip = $this->world_with(
            [['id' => 'tape', 'kind' => 'media', 'name' => 'Tape', 'position' => self::start(), 'media' => 'audio',
                'file' => self::ref(9, 'tape.mp3')]],
            ['files/assets/9/tape.mp3' => random_bytes(1048577)]
        );
        $result = world_importer::import($zip, $vrroom, $context, 2, true);
        $this->assertFalse($result['ok']);
        $errors = array_column($result['errors'], 'message', 'file');
        $this->assertSame(get_string('worldfiletoolarge', 'mod_vrroom', display_size(1048576)), $errors['files/assets/9/tape.mp3']);
    }

    /**
     * What the room editor's save refuses, an import refuses too (I4): a text format the editor does not know, and a
     * model of the activity's own files that is not a model.
     */
    public function test_import_checked_as_editor_save(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $zip = $this->world_with([['id' => 'note', 'kind' => 'hotspot', 'name' => 'Note', 'position' => self::start(),
            'content' => ['title' => 'Note', 'text' => 'Hello', 'textformat' => '9']]]);
        $result = world_importer::import($zip, $vrroom, $context, 2, true);
        $this->assertFalse($result['ok']);
        $this->assertStringContainsString('textformat is not a known text format', $result['errors'][0]['message']);

        get_file_storage()->create_file_from_string(['contextid' => $context->id, 'component' => 'mod_vrroom',
            'filearea' => 'assets', 'itemid' => 1, 'filepath' => '/', 'filename' => 'fake.glb'], 'not a model');
        $zip = $this->world_with([['id' => 'statue', 'kind' => 'model', 'name' => 'Statue', 'position' => self::start(),
            'rotation' => [0, 0, 0], 'scale' => [1, 1, 1], 'fit' => 1, 'file' => self::ref(1, 'fake.glb')]]);
        $result = world_importer::import($zip, $vrroom, $context, 2, true);
        $this->assertFalse($result['ok']);
        $this->assertSame(get_string('erroreditorbadglb', 'mod_vrroom', 'fake.glb'), $result['errors'][0]['message']);
    }

    /**
     * An exhibit carried both ways: kept as the importing activity's own exhibit package and the item pointed at it,
     * written by the export at exhibits/pkg<n>/, and kept again by another activity.
     */
    public function test_exhibit_carried_both_ways(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $pumpof = function (\stdClass $vrroom): \stdClass {
            $annex = instance_manager::get_scenes((int)$vrroom->id)[1];
            $item = array_column($annex['interactables'], null, 'id')['pump'];
            $row = package_store::get((int)substr($item['package'], 3));
            $this->assertSame((int)$vrroom->id, (int)$row->vrroomid);
            $this->assertSame('exhibit', $row->kind);
            return $row;
        };
        [$first, $firstcontext] = $this->activity();
        $zip = $this->world(fn(\ZipArchive $zip) => $this->add_pump($zip, 'exhibits/pkg5/'), function (array $scene): array {
            $scene['interactables'][] = self::pump_item('pkg5');
            return $scene;
        });
        $result = world_importer::import($zip, $first, $firstcontext, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $row = $pumpof($first);

        $out = make_request_directory() . '/pump.vrpack';
        $export = world_exporter::export((int)$first->id, $out);
        $this->assertTrue($export['ok']);
        $archive = new \ZipArchive();
        $this->assertTrue($archive->open($out));
        $this->assertNotFalse($archive->locateName("exhibits/pkg{$row->id}/models/pump.glb"));
        $archive->close();
        [$second, $secondcontext] = $this->activity();
        $result = world_importer::import($out, $second, $secondcontext, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertNotEquals($row->id, $pumpof($second)->id);
        $this->assertSame(2, $DB->count_records('vrroom_packages', ['kind' => 'exhibit']));
    }

    /**
     * An exhibit neither carried nor the activity's is left out with a notice; a task that depends on it refuses the
     * import, naming it. One of the site library is copied into the activity, as the room editor does (M7).
     */
    public function test_exhibit_left_out_or_from_library(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $result = world_importer::import($this->world_with([self::pump_item('pkg999999')]), $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $notice = get_string('worldexhibitleftout', 'mod_vrroom', 'Pump');
        $this->assertContains($notice, array_column($result['warnings'], 'message'));

        $result = world_importer::import($this->world_with([self::pump_item('pkg999999')], [], function (array $graph): array {
            $graph['objectives'][] = ['id' => 'use-pump', 'type' => 'interact', 'title' => 'Use the pump', 'target' => 'pump'];
            return $graph;
        }), $vrroom, $context, 2, false);
        $this->assertFalse($result['ok']);
        $messages = implode("\n", array_column($result['errors'], 'message'));
        $this->assertStringContainsString('Use the pump', $messages);
        $this->assertStringContainsString(get_string('worldmissingexhibit', 'mod_vrroom', 'Pump'), $messages);

        $library = package_store::upload(__DIR__ . '/../../fixtures/test-pump-0.3.0.vrpack', 0, 2)['id'];
        [$other, $othercontext] = $this->activity();
        $zip = $this->world_with([self::pump_item('pkg' . $library)]);
        $result = world_importer::import($zip, $other, $othercontext, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $item = array_column(instance_manager::get_scenes((int)$other->id)[1]['interactables'], null, 'id')['pump'];
        $this->assertNotSame('pkg' . $library, $item['package']);
        $this->assertSame((int)$other->id, (int)package_store::get((int)substr($item['package'], 3))->vrroomid);
    }

    /**
     * Only answer-question tasks that named a question are listed as cleared (N6).
     */
    public function test_cleared_lists_only_tasks_with_a_question(): void {
        [, $cleared] = world_reader::clear_questions(['objectives' => [
            ['id' => 'a', 'type' => 'answer_question', 'title' => 'Named one', 'slot' => 1, 'questionbankentryid' => 5],
            ['id' => 'b', 'type' => 'answer_question', 'title' => 'Named none', 'slot' => 2],
        ]]);
        $this->assertSame(['Named one'], $cleared);
    }

    /**
     * An export holds nothing about people: no attempt, no user id, nobody's name or address.
     */
    public function test_export_holds_no_user_data(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $this->assertTrue(world_importer::import($this->world(), $vrroom, $context, 2, true)['ok']);
        $student = $this->getDataGenerator()->create_user(['username' => 'zxqstudent', 'email' => 'zxq.student@example.com',
            'firstname' => 'Zxqfirst', 'lastname' => 'Zxqlast']);
        $DB->insert_record('vrroom_attempts', (object)['vrroomid' => $vrroom->id, 'userid' => $student->id, 'attempt' => 1,
            'state' => 'inprogress', 'uniqueid' => 987655, 'timestart' => time(), 'timemodified' => time()]);
        $out = make_request_directory() . '/people.vrpack';
        $this->assertTrue(world_exporter::export((int)$vrroom->id, $out)['ok']);
        $archive = new \ZipArchive();
        $this->assertTrue($archive->open($out));
        for ($i = 0; $i < $archive->numFiles; $i++) {
            $name = (string)$archive->getNameIndex($i);
            $this->assertMatchesRegularExpression(
                '~^(rooms/|scenes/|files/|exhibits/|package\.json$|world\.json$|graph\.json$|settings\.json$|preview\.(jpg|png)$)~',
                $name
            );
            $bytes = (string)$archive->getFromIndex($i);
            foreach (['zxqstudent', 'zxq.student@example.com', 'Zxqfirst', 'Zxqlast', '"userid"'] as $person) {
                $this->assertStringNotContainsString($person, $bytes, "{$name} holds {$person}");
            }
        }
        $archive->close();
    }

    /**
     * The command-line scripts (M6): a world is added by default; replacing must be asked for; a refusal exits 1.
     */
    public function test_command_line(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom] = $this->activity();
        $cmid = (int)get_coursemodule_from_instance('vrroom', $vrroom->id, 0, false, MUST_EXIST)->id;
        $result = world_cli::import($cmid, $this->world(), false, 2);
        $this->assertSame(0, $result['code'], implode("\n", $result['lines']));
        $this->assertStringContainsString('Added 2 rooms', end($result['lines']));
        $this->assertCount(3, instance_manager::get_scenes((int)$vrroom->id));

        $out = make_request_directory() . '/cli.vrpack';
        $export = world_cli::export($cmid, $out);
        $this->assertSame(0, $export['code']);
        $this->assertTrue(world_reader::is_world($out));

        $result = world_cli::import($cmid, $this->world(), true, 2);
        $this->assertSame(0, $result['code'], implode("\n", $result['lines']));
        $this->assertCount(2, instance_manager::get_scenes((int)$vrroom->id));

        $result = world_cli::import($cmid, $this->world(fn(\ZipArchive $zip) => $zip->deleteName('rooms/annex/room.glb')), true, 2);
        $this->assertSame(1, $result['code']);
        $this->assertStringStartsWith('Refused: ', $result['lines'][0]);
    }

    /**
     * The command line replacing an activity with a world applies the world's settings (settings.json: its description,
     * completion by tasks), as "Use in a course" of the story library does; adding a world never does. Before, the
     * script never passed applysettings, so worlds installed with it kept the blank activity's description and had
     * completion by tasks off (VRRoom, 2026-12-22: cm 1652-1654, 1658, 1667, 1668 on next-release).
     */
    public function test_command_line_replace_applies_the_worlds_settings(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $settings = fn(\ZipArchive $zip) => $zip->addFromString('settings.json', json_encode([
            'intro' => '<p>Find the counter in the annex.</p>', 'introformat' => (int)FORMAT_HTML, 'completionobjectives' => 1]));

        [$vrroom] = $this->activity();
        $cmid = (int)get_coursemodule_from_instance('vrroom', $vrroom->id, 0, false, MUST_EXIST)->id;
        $result = world_cli::import($cmid, $this->world($settings), false, 2);
        $this->assertSame(0, $result['code'], implode("\n", $result['lines']));
        $row = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertSame((int)$vrroom->completionobjectives, (int)$row->completionobjectives, 'adding: settings kept');
        $this->assertSame($vrroom->intro, $row->intro, 'adding: description kept');

        $result = world_cli::import($cmid, $this->world($settings), true, 2);
        $this->assertSame(0, $result['code'], implode("\n", $result['lines']));
        $row = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertSame(1, (int)$row->completionobjectives, 'completion by tasks from settings.json');
        $this->assertSame('<p>Find the counter in the annex.</p>', $row->intro);
    }

    /**
     * A NEW activity made from a world on the activity form (the Empty room, a world file in the draft area), through
     * add_moduleinfo() and add_instance(): its rooms and tasks are the world's.
     */
    public function test_new_activity_from_world_on_the_form(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'blank',
            'blank_environment' => package_form::CHOICE, 'blank_package' => self::draft($this->world()),
            'blank_package_licence' => licences::FROM_PACKAGE]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $this->assert_world($vrroom, \context_module::instance($module->cmid));
    }

    /**
     * An activity's rooms replaced by a world on the activity form, through update_moduleinfo(); and the form says so,
     * in its validation, once students have attempts (M4), instead of failing as an error page.
     */
    public function test_activity_form_update_with_world(): void {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/course/modlib.php');
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'blank']);
        $cm = get_coursemodule_from_id('vrroom', $module->cmid, 0, false, MUST_EXIST);
        [$cm, , , $data] = get_moduleinfo_data($cm, $course);
        $data->blank_environment = package_form::CHOICE;
        $data->blank_package = self::draft($this->world());
        $data->blank_package_licence = licences::FROM_PACKAGE;
        update_moduleinfo($cm, $data, $course);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $this->assert_world($vrroom, \context_module::instance($module->cmid));

        $DB->insert_record('vrroom_attempts', (object)['vrroomid' => $vrroom->id, 'userid' => 2, 'attempt' => 1,
            'state' => 'inprogress', 'uniqueid' => 987656, 'timestart' => time(), 'timemodified' => time()]);
        $errors = [];
        package_form::validate(['instance' => $vrroom->id, 'blank_environment' => package_form::CHOICE,
            'blank_package' => self::draft($this->world())], 'blank_package', 'blank_environment', $errors, true);
        $this->assertSame(get_string('worldhasattempts', 'mod_vrroom'), $errors['blank_package']);
    }

    /**
     * The room editor's upload form takes a world as a room file and adds its rooms; it refuses one as an exhibit file,
     * and refuses a teacher who may not upload room files.
     */
    public function test_package_upload_form(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $course = $DB->get_record('course', ['id' => $vrroom->course], '*', MUST_EXIST);
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        // The world (two rooms with a 2.4 MB model) is over the command line's upload limit (PHP's 2 MB), which the
        // file picker would apply; a site's own limit is the admin's business, not this form's.
        assign_capability(
            'moodle/course:ignorefilesizelimits',
            CAP_ALLOW,
            $DB->get_field('role', 'id', ['shortname' => 'editingteacher']),
            $context->id
        );
        $this->setUser($teacher);
        $submit = function (string $kind) use ($context): array {
            $_POST['sesskey'] = sesskey();
            return \core_form\external\dynamic_form::execute(\mod_vrroom\form\package_upload::class, http_build_query([
                'cmid' => $context->instanceid, 'kind' => $kind, 'package' => self::draft($this->world()), 'licence' => '',
                'sesskey' => sesskey(), '_qf__mod_vrroom_form_package_upload' => 1], '', '&'));
        };
        $result = $submit('room');
        $this->assertTrue($result['submitted']);
        $world = json_decode($result['data'], true)['world'];
        $this->assertCount(2, $world['scenes']);
        $this->assertCount(3, instance_manager::get_scenes((int)$vrroom->id));

        $result = $submit('exhibit');
        $this->assertFalse($result['submitted']);
        $this->assertCount(3, instance_manager::get_scenes((int)$vrroom->id));

        $role = $DB->get_field('role', 'id', ['shortname' => 'editingteacher']);
        assign_capability('mod/vrroom:uploadpackage', CAP_PROHIBIT, $role, $context->id, true);
        accesslib_clear_all_caches_for_unit_testing();
        $this->assertFalse(has_capability('mod/vrroom:uploadpackage', $context));
        $this->expectException(\required_capability_exception::class);
        $submit('room');
    }
}
