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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace mod_vrroom\local\scene;

use mod_vrroom\local\editor\editor_manager;

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/scene_validator_test.php');

/**
 * Tests of a scene's items and the keys that name them (DESIGN-carry-and-show §2): the items list, has in a start, a
 * house rule's from and until, and a reply's when and show; give and take cross-checked against the rooms.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_items::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(scene_validator::class)]
final class room_items_test extends \advanced_testcase {
    /**
     * A room with a boarding pass, a security officer who opens on having it, a gate agent with a show reply and a reply
     * by condition, and a house rule cleared by holding the pass.
     *
     * @return array the scene
     */
    private static function scene(): array {
        $scene = scene_validator_test::valid_scene();
        $scene['items'] = [
            ['id' => 'boarding_pass', 'name' => 'Boarding pass', 'text' => 'Flight VR 214, gate 7.', 'icon' => 'ticket'],
            ['id' => 'passport', 'name' => 'Passport', 'note' => true],
        ];
        $person = fn(string $id, array $dialogue) => ['id' => $id, 'name' => $id, 'look' => ['costume' => 'groundstaff'],
            'place' => ['position' => [0, 0, 5], 'yaw' => 180], 'routine' => ['kind' => 'stand'], 'dialogue' => $dialogue];
        $scene['characters'] = [
            $person('c-security', [
                'start' => [['when' => ['has' => 'boarding_pass'], 'line' => 'hello'], ['line' => 'no_pass']],
                'lines' => [
                    'hello' => ['text' => 'Trays here.', 'replies' => [['text' => 'Done.', 'end' => 'Through_security']]],
                    'no_pass' => ['text' => 'Boarding pass?', 'replies' => [['text' => 'Not yet.', 'end' => 'Check_in_first']]],
                ],
            ]),
            $person('c-gate', [
                'start' => 'hello',
                'lines' => ['hello' => ['text' => 'Boarding pass, please.', 'replies' => [
                    ['text' => 'Here it is.', 'show' => 'boarding_pass', 'end' => 'Ready_to_board'],
                    ['text' => 'Can I sit with my friend?', 'when' => ['ending' => 'c-security-Through_security'],
                        'end' => 'Seat_changed'],
                ]]],
            ]),
        ];
        $scene['houserules'] = [['id' => 'hr-security', 'name' => 'Go through security', 'zone' => 'z-1',
            'from' => [['has' => 'boarding_pass']], 'until' => [['has' => 'passport']], 'enforcers' => [], 'roles' => []]];
        return $scene;
    }

    /**
     * Valid as written; each item or key broken in one way is refused with its own message; a room without items is
     * unchanged in meaning (valid_scene() stays valid).
     */
    public function test_items_and_the_keys_that_name_them(): void {
        $this->resetAfterTest();
        $this->assertSame([], scene_validator::validate(scene_validator_test::valid_scene()));
        $this->assertSame([], scene_validator::validate(self::scene()));
        $broken = [
            'items is not a list' => [fn(array &$s) => $s['items'] = ['id' => 'x'],
                'items must be a list of at most 32 items'],
            'an id with capitals' => [fn(array &$s) => $s['items'][1]['id'] = 'Passport',
                'items[1].id must be a-z, 0-9 and _, from a letter, at most 32 characters'],
            'an id twice' => [fn(array &$s) => $s['items'][1]['id'] = 'boarding_pass',
                'items[1].id "boarding_pass" is used by another item of the room'],
            'no name' => [fn(array &$s) => $s['items'][1]['name'] = ' ', 'items[1].name must be 1 to 60 characters'],
            'an unknown icon' => [fn(array &$s) => $s['items'][1]['icon'] = 'rocket',
                'items[1].icon must be one of ' . implode(', ', room_items::ICONS)],
            'a note that is not yes or no' => [fn(array &$s) => $s['items'][1]['note'] = 'yes',
                get_string('itemcheck_note', 'mod_vrroom', 'items[1]')],
            'an unknown key' => [fn(array &$s) => $s['items'][1]['count'] = 2, 'items[1]: unknown keys count'],
            'a start naming an item the room lacks' => [
                fn(array &$s) => $s['characters'][0]['dialogue']['start'][0]['when'] = ['has' => 'room_key'],
                'characters[0].dialogue.start[0].when.has "room_key" is not an item of the room'],
            'a reply showing an item the room lacks' => [
                fn(array &$s) => $s['characters'][1]['dialogue']['lines']['hello']['replies'][0]['show'] = 'room_key',
                'characters[1].dialogue.lines.hello.replies[0].show must name an item of the room'],
            'a reply whose when is not a condition' => [
                fn(array &$s) => $s['characters'][1]['dialogue']['lines']['hello']['replies'][1]['when'] = ['soon' => true],
                'characters[1].dialogue.lines.hello.replies[1].when: "soon" is not a condition allowed here'],
            'a from naming an item the room lacks' => [
                fn(array &$s) => $s['houserules'][0]['from'] = [['has' => 'room_key']],
                'houserules[0].from[0].has "room_key" is not an item of the room'],
            'an until naming an item the room lacks' => [
                fn(array &$s) => $s['houserules'][0]['until'] = [['has' => 'room_key']],
                'houserules[0].until[0] must be {ending}, {object}, {objective}, {activity}, {cleared} or {has} an item '
                    . 'of the room'],
        ];
        foreach ($broken as $name => [$break, $message]) {
            $scene = self::scene();
            $break($scene);
            $this->assertContains($message, scene_validator::validate($scene), $name);
        }
        // Without items, a has names nothing.
        $scene = self::scene();
        unset($scene['items']);
        $this->assertContains(
            'characters[0].dialogue.start[0].when.has "boarding_pass" is not an item of the room',
            scene_validator::validate($scene)
        );
    }

    /**
     * A dialogue with more ways to one ending than the server keeps apart is refused.
     */
    public function test_too_many_ways_refused(): void {
        $this->resetAfterTest();
        $scene = self::scene();
        $lines = [];
        for ($i = 0; $i < 6; $i++) {
            $next = $i === 5 ? ['end' => 'Out'] : ['next' => 'l' . ($i + 1)];
            $lines['l' . $i] = ['text' => 'Line ' . $i, 'replies' => [
                ['text' => 'A', 'when' => ['objective' => 'a' . $i]] + $next,
                ['text' => 'B', 'when' => ['objective' => 'b' . $i]] + $next,
            ]];
        }
        $scene['characters'][1]['dialogue'] = ['start' => 'l0', 'lines' => $lines];
        $this->assertContains(
            'characters[1].dialogue has more than 32 different ways (by their conditions) to one line or ending',
            scene_validator::validate($scene)
        );
    }

    /**
     * room_items::of() fills the icon in and leaves malformed entries out; of_scenes() keeps the first room's item for
     * an id two rooms declare.
     */
    public function test_of_and_of_scenes(): void {
        $this->assertSame([
            ['id' => 'boarding_pass', 'name' => 'Boarding pass', 'text' => 'Flight VR 214, gate 7.', 'icon' => 'ticket'],
            ['id' => 'passport', 'name' => 'Passport', 'text' => '', 'icon' => 'other', 'note' => true],
        ], room_items::of(self::scene()));
        $this->assertSame([], room_items::of(['items' => [['id' => 'Bad'], 'x', ['name' => 'No id']]]));
        $this->assertSame([], room_items::of([]));
        $second = ['items' => [['id' => 'passport', 'name' => 'Another passport'], ['id' => 'map', 'name' => 'Map']]];
        $items = room_items::of_scenes([self::scene(), $second]);
        $this->assertSame(['boarding_pass', 'passport', 'map'], array_keys($items));
        $this->assertSame('Passport', $items['passport']['name']);
    }

    /**
     * Give and take must name an item one of the rooms has.
     */
    public function test_give_and_take_cross_checked(): void {
        $this->resetAfterTest();
        $graph = ['schema' => 'vrroom-graph/1', 'objectives' => [], 'rules' => [
            ['id' => 'r1', 'on' => ['on' => 'start'], 'actions' => [['do' => 'give', 'item' => 'boarding_pass'],
                ['do' => 'take', 'item' => 'passport']]],
        ]];
        // Only the item messages: the sample room's hotspot also names a question slot this graph does not answer.
        $items = fn(array $problems) => array_values(array_filter($problems, fn($p) => str_contains($p, '.item ')));
        $this->assertSame([], $items(editor_manager::cross_check([self::scene()], $graph, [])));
        $graph['rules'][0]['actions'][] = ['do' => 'give', 'item' => 'room_key'];
        $this->assertSame(
            ['rules[0].actions[2].item "room_key" is not an item of any room'],
            $items(editor_manager::cross_check([self::scene()], $graph, []))
        );
        $graph['rules'][0]['actions'][2] = ['do' => 'show_item', 'item' => 'room_key'];
        $this->assertSame(
            ['rules[0].actions[2].item "room_key" is not an item of any room'],
            $items(editor_manager::cross_check([self::scene()], $graph, []))
        );
    }

    /**
     * What a rule keeps when it starts the room again are items of the rooms, and it begins at a start point.
     */
    public function test_start_again_cross_checked(): void {
        $this->resetAfterTest();
        $scene = self::scene();
        $again = fn(string $target, $items): array => ['schema' => 'vrroom-graph/1', 'objectives' => [], 'rules' => [
            ['id' => 'r1', 'on' => ['on' => 'event', 'id' => 'bell'],
                'actions' => [['do' => 'start_again', 'target' => $target, 'keep' => ['items' => $items]]]],
        ]];
        $found = fn(array $graph) => array_values(array_filter(
            editor_manager::cross_check([$scene], $graph, []),
            fn($p) => str_contains($p, 'rules[0].actions[0]')
        ));
        $spawn = $scene['spawn'][0]['id'];
        $this->assertSame([], $found($again($spawn, ['passport', 'boarding_pass'])));
        $this->assertSame([], $found($again($spawn, 'all')));
        $this->assertSame(
            ['rules[0].actions[0].keep.items "room_key" is not an item of any room'],
            $found($again($spawn, ['passport', 'room_key']))
        );
        $this->assertCount(1, $found($again('nowhere', 'all')));
    }
}
