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

namespace mod_vrroom\local\scene;

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/scene_validator_test.php');

/**
 * Tests of the server's check of an activity's own cut scenes (cutscene_script, DESIGN-cutscene-editor "The contract
 * (pinned 2026-12-14)"): a fire-station scene and the airport's THROWN_OUT pass; each rule refuses its broken script;
 * scene key cutscenes and a house rule's reset.cutscene are checked by scene_validator.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(cutscene_script::class)]
final class cutscene_script_test extends \advanced_testcase {
    /**
     * A v2 script in a fire station: the officer beckons the visitor to the kit pegs, says the line and points; filmed
     * from two placed views.
     *
     * @return array the script
     */
    private static function good_script(): array {
        return [
            'title' => 'Helmet on',
            'needs' => ['cameras' => [], 'doors' => 0],
            'marks' => [
                'yard' => ['place' => 'spawn:yard'],
                'pegs' => ['place' => 'anchor:kit_pegs', 'offset' => [0.5, 0]],
                'desk' => ['place' => 'roleplay:watch_desk:b'],
                'here' => ['at' => [1, 0, 2]],
            ],
            'dirs' => ['to_pegs' => ['from' => 'yard', 'to' => 'pegs']],
            'moves' => [
                ['who' => 'visitor', 'from' => 0, 'to' => 2000, 'path' => ['start'], 'face' => ['towards' => 'c-officer']],
                ['who' => 'c-officer', 'from' => 0, 'to' => 3000, 'over' => 2000, 'path' => ['post', 'pegs'],
                    'face' => ['going' => 'to_pegs']],
                ['who' => 'visitor', 'from' => 2000, 'to' => 6000,
                    'path' => ['yard', ['beside' => 'c-officer', 'dir' => 'to_pegs', 'side' => -1]], 'face' => 'to_pegs'],
            ],
            'cues' => [
                ['at' => 500, 'who' => 'c-officer', 'gesture' => 'beckon', 'target' => 'visitor'],
                ['at' => 1000, 'who' => 'c-officer', 'say' => ['text' => 'Helmet first, please.']],
                ['at' => 3000, 'who' => 'c-officer', 'gesture' => 'point', 'target' => 'pegs'],
                ['at' => 6000, 'end' => true, 'when' => 'after'],
            ],
            'shots' => [
                ['from' => 0, 'to' => 3000, 'view' => ['position' => [0, 1.6, 4], 'look' => ['who' => 'c-officer']]],
                ['from' => 3000, 'to' => 6000, 'view' => ['position' => [2, 1.6, 0], 'look' => [0, 1, 0]]],
            ],
        ];
    }

    /**
     * The airport's scene, as runtime/builtin/amd/src/cutscene.js THROWN_OUT has it.
     *
     * @return array the script
     */
    private static function thrown_out(): array {
        return [
            'name' => 'airport-thrown-out',
            'needs' => ['cameras' => ['hall_security', 'doors_outside'], 'doors' => 1],
            'marks' => ['hallend' => ['walk' => 2.0], 'outstart' => ['along' => -2.4], 'outend' => ['along' => 0.4],
                'inside' => ['along' => -1.4]],
            'guardsout' => 6300,
            'moves' => [
                ['who' => 'visitor', 'from' => 0, 'to' => 1500, 'path' => ['start'], 'face' => ['turn' => 'hall']],
                ['who' => 'guards', 'from' => 0, 'to' => 3300, 'over' => 1500,
                    'path' => ['post', ['beside' => 'visitor', 'dir' => 'hall']], 'face' => ['going' => 'hall']],
                ['who' => 'visitor', 'from' => 1500, 'to' => 3300, 'path' => ['start', 'hallend'], 'face' => 'hall'],
                ['who' => 'visitor', 'from' => 3300, 'to' => 5600, 'over' => 1700, 'path' => ['outstart', 'outend'],
                    'face' => 'out'],
                ['who' => 'visitor', 'from' => 5600, 'to' => 11200, 'path' => [['stumble' => 'outend', 'dir' => 'out']],
                    'face' => 'out'],
                ['who' => 'guards', 'from' => 3300, 'to' => 5300, 'path' => [['beside' => 'visitor', 'dir' => 'out']],
                    'face' => 'out'],
                ['who' => 'guards', 'from' => 5300, 'to' => 6300, 'path' => [['beside' => 'outend', 'dir' => 'out']],
                    'face' => 'out'],
                ['who' => 'guards', 'from' => 6300, 'to' => 11200, 'over' => 1200,
                    'path' => [['beside' => 'outend', 'dir' => 'out'], ['beside' => 'inside', 'dir' => 'out']],
                    'face' => ['back' => 'out']],
            ],
            'cues' => [
                ['at' => 1500, 'who' => 'visitor', 'act' => 'heldwalk', 'when' => 'after'],
                ['at' => 3300, 'door' => 'close', 'instant' => true],
                ['at' => 3300, 'door' => 'open'],
                ['at' => 5300, 'who' => 'guards', 'act' => 'shove'],
                ['at' => 5600, 'who' => 'visitor', 'act' => 'stumble'],
                ['at' => 7600, 'door' => 'shut', 'when' => 'after'],
                ['at' => 9000, 'who' => 'visitor', 'act' => 'standup', 'when' => 'after'],
                ['at' => 9800, 'say' => 'line', 'when' => 'after'],
                ['at' => 11200, 'end' => true, 'when' => 'after'],
            ],
            'shots' => [
                ['from' => 0, 'to' => 1500, 'shot' => 'grab'],
                ['from' => 1500, 'to' => 3300, 'shot' => 'walk'],
                ['from' => 3300, 'to' => 5000, 'shot' => 'outside'],
                ['from' => 5000, 'to' => 6300, 'shot' => 'shove'],
                ['from' => 6300, 'to' => 11200, 'shot' => 'outside'],
            ],
        ];
    }

    /**
     * What the fire station's scripts may name, its room known (as context() builds it from the room's definition).
     *
     * @return array the context
     */
    private static function context(): array {
        $set = fn(array $names) => array_fill_keys($names, true);
        return [
            'characters' => $set(['c-officer']),
            'objects' => $set(['fs-helmet']),
            'places' => [
                'spawn' => $set(['yard']),
                'spot' => $set(['helmet']),
                'anchor' => $set(['workshop', 'hose_racks', 'kit_pegs', 'safety_wall', 'kit_lockers', 'watch_room',
                    'forecourt']),
                'roleplay' => $set(['watch_desk', 'kit_lockers', 'crew_table', 'station_door']),
                'zone' => $set(['engine_bay']),
            ],
            'cameras' => [],
            'known' => true,
        ];
    }

    /**
     * A person of the fire station for a scene.
     *
     * @return array the character
     */
    private static function officer(): array {
        return [
            'id' => 'c-officer', 'name' => 'Officer', 'look' => ['costume' => 'firefighter'],
            'place' => ['position' => [0, 0, 5], 'yaw' => 180], 'routine' => ['kind' => 'stand'],
            'dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'Helmet first, please.']]],
        ];
    }

    /**
     * The fire-station script passes, and so does a mark on a scene object.
     */
    public function test_good_script(): void {
        $this->assertSame([], cutscene_script::errors(self::good_script(), self::context()));
        $script = self::good_script();
        $script['marks']['helmet'] = ['object' => 'fs-helmet', 'offset' => [0.5, 0]];
        $script['marks']['bay'] = ['place' => 'zone:engine_bay', 'offset' => [-1.5, 2]];
        $script['marks']['crew'] = ['place' => 'roleplay:crew_table'];
        $script['cues'][] = ['at' => 4000, 'who' => 'c-officer', 'dance' => 'wave'];
        $script['cues'][] = ['at' => 4500, 'who' => 'visitor', 'act' => 'push', 'target' => 'c-officer'];
        $this->assertSame([], cutscene_script::errors($script, self::context()));
    }

    /**
     * THROWN_OUT passes: with the room unknown (names by shape), and in a room that has its cameras.
     */
    public function test_thrown_out(): void {
        $unknown = ['characters' => [], 'objects' => [], 'places' => [], 'cameras' => [], 'known' => false];
        $this->assertSame([], cutscene_script::errors(self::thrown_out(), $unknown));
        $known = self::context();
        $known['cameras'] = ['hall_security' => true, 'doors_outside' => true];
        $this->assertSame([], cutscene_script::errors(self::thrown_out(), $known));
        $known['cameras'] = [];
        $this->assertSame(
            ['needs.cameras[0] names no camera of the room', 'needs.cameras[1] names no camera of the room'],
            cutscene_script::errors(self::thrown_out(), $known)
        );
    }

    /**
     * Broken scripts, each with the message it must give.
     *
     * @return array name => [mutator of the good script, expected message]
     */
    public static function bad_provider(): array {
        $doorsneeded = " uses the room's doors: needs.doors must be at least 1";
        return [
            'an unknown key' => [fn(array &$s) => $s['foo'] = 1, 'foo is not a key of a script'],
            'a long title' => [fn(array &$s) => $s['title'] = str_repeat('a', 101),
                'title must be text of at most 100 characters'],
            'no needs' => [function (array &$s): void {
                unset($s['needs']);
            }, 'needs must be {cameras: [names], doors}'],
            'doors below 0' => [fn(array &$s) => $s['needs']['doors'] = -1, 'needs.doors must be a whole number from 0'],
            'a camera the room lacks' => [fn(array &$s) => $s['needs']['cameras'] = ['nope'],
                'needs.cameras[0] names no camera of the room'],
            'a mark name with capitals' => [fn(array &$s) => $s['marks']['Yard'] = ['at' => [0, 0, 0]],
                "marks.Yard: a mark's name is a-z, 0-9 and _, from a letter, at most 32 characters, and not start, post, "
                . 'visitor, guards'],
            'a mark named start' => [fn(array &$s) => $s['marks']['start'] = ['at' => [0, 0, 0]],
                "marks.start: a mark's name is a-z, 0-9 and _, from a letter, at most 32 characters, and not start, post, "
                . 'visitor, guards'],
            'a mark of no shape' => [fn(array &$s) => $s['marks']['here'] = ['near' => 'yard'],
                'marks.here must be {along}, {walk}, {place} or {object} (each may have an offset) or {at}'],
            'a place of an unknown kind' => [fn(array &$s) => $s['marks']['yard']['place'] = 'door:front',
                "marks.yard.place must be '<kind>:<name>', kind one of spawn, spot, anchor, roleplay, zone "
                . '(roleplay:<name> may end in :a or :b)'],
            'a side on a spawn' => [fn(array &$s) => $s['marks']['yard']['place'] = 'spawn:yard:a',
                "marks.yard.place must be '<kind>:<name>', kind one of spawn, spot, anchor, roleplay, zone "
                . '(roleplay:<name> may end in :a or :b)'],
            'a role-play side c' => [fn(array &$s) => $s['marks']['desk']['place'] = 'roleplay:watch_desk:c',
                "marks.desk.place must be '<kind>:<name>', kind one of spawn, spot, anchor, roleplay, zone "
                . '(roleplay:<name> may end in :a or :b)'],
            'a spawn the room lacks' => [fn(array &$s) => $s['marks']['yard']['place'] = 'spawn:nowhere',
                'marks.yard.place names no spawn of the room'],
            'an anchor the room lacks' => [fn(array &$s) => $s['marks']['pegs']['place'] = 'anchor:kit_hooks',
                'marks.pegs.place names no anchor of the room'],
            'a role-play place the room lacks' => [fn(array &$s) => $s['marks']['desk']['place'] = 'roleplay:nowhere:a',
                'marks.desk.place names no roleplay of the room'],
            'a place name of the wrong shape' => [fn(array &$s) => $s['marks']['yard']['place'] = 'spawn:The Yard',
                'marks.yard.place is not a spawn name'],
            'an object the scene lacks' => [fn(array &$s) => $s['marks']['yard'] = ['object' => 'nothing'],
                'marks.yard.object names no object of the scene'],
            // A scene object's mark is {object: id} (its id alone, for id_paths), never a place "object:<id>".
            'an object as a place' => [fn(array &$s) => $s['marks']['yard']['place'] = 'object:fs-helmet',
                "marks.yard.place must be '<kind>:<name>', kind one of spawn, spot, anchor, roleplay, zone "
                . '(roleplay:<name> may end in :a or :b)'],
            'an object mark with a place too' => [
                fn(array &$s) => $s['marks']['yard'] = ['object' => 'fs-helmet', 'place' => 'spawn:yard'],
                'marks.yard must be {along}, {walk}, {place} or {object} (each may have an offset) or {at}',
            ],
            'an offset of one number' => [fn(array &$s) => $s['marks']['pegs']['offset'] = [1],
                'marks.pegs.offset must be [x, z]'],
            'a point of two numbers' => [fn(array &$s) => $s['marks']['here']['at'] = [1, 2],
                'marks.here.at must be [x, y, z]'],
            'a doorway mark without doors' => [fn(array &$s) => $s['marks']['x'] = ['along' => -1],
                'marks.x' . $doorsneeded],
            'a way named hall' => [fn(array &$s) => $s['dirs']['hall'] = ['from' => 'yard', 'to' => 'pegs'],
                "dirs.hall: a way's name is a-z, 0-9 and _, from a letter, at most 32 characters, and not hall or out"],
            'a way from the guards' => [fn(array &$s) => $s['dirs']['to_pegs']['from'] = 'guards',
                'dirs.to_pegs.from names no mark or person of the scene (not the guards)'],
            'a way to nowhere' => [fn(array &$s) => $s['dirs']['to_pegs']['to'] = 'nowhere',
                'dirs.to_pegs.to names no mark or person of the scene (not the guards)'],
            'a move by nobody' => [fn(array &$s) => $s['moves'][1]['who'] = 'c-nobody',
                'moves[1].who is not a person of the scene'],
            'a move that ends before it starts' => [fn(array &$s) => $s['moves'][0]['to'] = 0,
                'moves[0] needs from and to, times from 0 to 60000 ms, from before to'],
            'a move past a minute' => [fn(array &$s) => $s['moves'][2]['to'] = 60001,
                'moves[2] needs from and to, times from 0 to 60000 ms, from before to'],
            'a move over no time' => [fn(array &$s) => $s['moves'][1]['over'] = 0,
                'moves[1].over must be a time above 0, at most 60000 ms'],
            'a move with an unknown key' => [fn(array &$s) => $s['moves'][0]['speed'] = 2,
                'moves[0].speed is not a key of a move'],
            'a path of three points' => [fn(array &$s) => $s['moves'][0]['path'] = ['start', 'yard', 'pegs'],
                'moves[0].path must have one or two points'],
            'a path to no mark' => [fn(array &$s) => $s['moves'][0]['path'] = ['nowhere'],
                'moves[0].path[0] names no mark "nowhere"'],
            'beside the guards' => [fn(array &$s) => $s['moves'][2]['path'][1]['beside'] = 'guards',
                'moves[2].path[1].beside names no mark or person of the scene (not the guards)'],
            'beside on side 2' => [fn(array &$s) => $s['moves'][2]['path'][1]['side'] = 2,
                'moves[2].path[1].side must be 1 or -1'],
            'a stumble from no mark' => [fn(array &$s) => $s['moves'][2]['path'][1] = ['stumble' => 'nowhere',
                'dir' => 'to_pegs'], 'moves[2].path[1].stumble names no mark'],
            'a path point of no shape' => [fn(array &$s) => $s['moves'][2]['path'][1] = ['near' => 'yard'],
                'moves[2].path[1] must be a mark, post, {beside, dir} or {stumble, dir}'],
            'facing a way not defined' => [fn(array &$s) => $s['moves'][2]['face'] = 'sideways',
                'moves[2].face names no way (hall, out or one of dirs)'],
            'facing the hall without doors' => [fn(array &$s) => $s['moves'][2]['face'] = 'hall',
                'moves[2].face' . $doorsneeded],
            'beside the visitor along out without doors' => [fn(array &$s) => $s['moves'][1]['path'] = [['beside' => 'visitor',
                'dir' => 'out']], 'moves[1].path[0].dir' . $doorsneeded],
            'facing towards the guards' => [fn(array &$s) => $s['moves'][0]['face'] = ['towards' => 'guards'],
                'moves[0].face.towards names no mark or person of the scene (not the guards)'],
            'a face of no shape' => [fn(array &$s) => $s['moves'][0]['face'] = ['spin' => 'to_pegs'],
                'moves[0].face must be a way, {turn}, {going}, {back} or {towards}'],
            'the visitor without a move from 0' => [fn(array &$s) => $s['moves'][0]['from'] = 100,
                'moves: the visitor needs a move from 0'],
            'a person without a move from 0' => [fn(array &$s) => $s['moves'][1]['from'] = 100,
                'moves: c-officer moves, so needs a move from 0'],
            'too many moves' => [fn(array &$s) => $s['moves'] = array_fill(0, 61, $s['moves'][0]),
                'moves must be a list of at most 60 moves'],
            'a cue of two kinds' => [fn(array &$s) => $s['cues'][0]['dance'] = 'wave',
                'cues[0] must have exactly one of act, gesture, dance, say, door, end'],
            'a cue at no time' => [fn(array &$s) => $s['cues'][0]['at'] = -1, 'cues[0].at must be a time from 0 to 60000 ms'],
            'a cue neither before nor after' => [fn(array &$s) => $s['cues'][0]['when'] = 'during',
                'cues[0].when must be before or after'],
            'a cue with a key of another kind' => [fn(array &$s) => $s['cues'][0]['instant'] = true,
                'cues[0].instant is not a key of a gesture cue'],
            'a pose the avatar lacks' => [fn(array &$s) => $s['cues'][0] = ['at' => 500, 'who' => 'c-officer', 'act' => 'fly'],
                'cues[0].act must be one of armhold, push, fall, standup, heldwalk, shove, stumble'],
            'an act on nobody' => [fn(array &$s) => $s['cues'][0] = ['at' => 500, 'who' => 'c-officer', 'act' => 'push',
                'target' => 'pegs'], 'cues[0].target is not a person of the scene'],
            'a gesture the avatar lacks' => [fn(array &$s) => $s['cues'][0]['gesture'] = 'salute',
                'cues[0].gesture must be one of wave, point, nod, shake, shrug, beckon, handover'],
            'a gesture by nobody' => [function (array &$s): void {
                unset($s['cues'][0]['who']);
            }, 'cues[0].who is not a person of the scene'],
            'a gesture at nothing' => [fn(array &$s) => $s['cues'][2]['target'] = 'nowhere',
                'cues[2].target names no mark or person of the scene'],
            'a dance the avatar lacks' => [fn(array &$s) => $s['cues'][0] = ['at' => 500, 'who' => 'c-officer', 'dance' => 'waltz'],
                'cues[0].dance must be one of ' . implode(', ', cutscene_script::MOVES)],
            'a line too long' => [fn(array &$s) => $s['cues'][1]['say'] = ['text' => str_repeat('a', 301)],
                "cues[1].say must be 'line' (the rule's line) or {text} of at most 300 characters"],
            'a say of no shape' => [fn(array &$s) => $s['cues'][1]['say'] = 'Hello',
                "cues[1].say must be 'line' (the rule's line) or {text} of at most 300 characters"],
            'a door without doors' => [fn(array &$s) => $s['cues'][] = ['at' => 100, 'door' => 'open'],
                'cues[4].door' . $doorsneeded],
            'a door slammed' => [function (array &$s): void {
                $s['needs']['doors'] = 1;
                $s['cues'][] = ['at' => 100, 'door' => 'slam'];
            }, 'cues[4].door must be open, close, shut'],
            'no end' => [fn(array &$s) => array_pop($s['cues']),
                'cues: the script must have exactly one end cue ({end: true})'],
            'two ends' => [fn(array &$s) => $s['cues'][] = ['at' => 5000, 'end' => true],
                'cues: the script must have exactly one end cue ({end: true})'],
            'an end that is not true' => [fn(array &$s) => $s['cues'][3]['end'] = 1, 'cues[3].end must be true'],
            'too many cues' => [fn(array &$s) => $s['cues'] = array_fill(0, 81, $s['cues'][3]),
                'cues must be a list of at most 80 cues'],
            'a camera not in needs' => [fn(array &$s) => $s['shots'][0] = ['from' => 0, 'to' => 3000, 'camera' => 'tower'],
                'shots[0].camera must be one of the cameras in needs.cameras'],
            'a doorway shot without doors' => [fn(array &$s) => $s['shots'][0] = ['from' => 0, 'to' => 3000, 'shot' => 'grab'],
                'shots[0].shot' . $doorsneeded],
            'a shot of an unknown kind' => [fn(array &$s) => $s['shots'][0] = ['from' => 0, 'to' => 3000, 'shot' => 'drone'],
                'shots[0].shot must be one of grab, walk, outside, shove'],
            'a shot of two kinds' => [fn(array &$s) => $s['shots'][0]['shot'] = 'grab',
                'shots[0] must be {from, to} and one of shot, camera or view'],
            'a view looking at nobody' => [fn(array &$s) => $s['shots'][0]['view']['look'] = ['who' => 'c-nobody'],
                'shots[0].view must be {position: [x, y, z], look: [x, y, z] or {who: a person of the scene}}'],
            'a shot that ends before it starts' => [fn(array &$s) => $s['shots'][1]['to'] = 3000,
                'shots[1] needs from and to, times from 0 to 60000 ms, from before to'],
            'too many shots' => [fn(array &$s) => $s['shots'] = array_fill(0, 31, $s['shots'][0]),
                'shots must be a list of at most 30 shots'],
            'guards out at no time' => [fn(array &$s) => $s['guardsout'] = 70000,
                'guardsout must be a time from 0 to 60000 ms'],
        ];
    }

    /**
     * Each rule refuses its broken script with its message.
     *
     * @param callable $mutate breaks the good script
     * @param string $expected the message
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('bad_provider')]
    public function test_bad_script(callable $mutate, string $expected): void {
        $script = self::good_script();
        $mutate($script);
        $this->assertContains($expected, cutscene_script::errors($script, self::context()));
    }

    /**
     * A script is an object.
     */
    public function test_not_an_object(): void {
        $this->assertSame(['the script must be an object'], cutscene_script::errors('airport-thrown-out', self::context()));
        $this->assertSame(['the script must be an object'], cutscene_script::errors([1, 2], self::context()));
        $this->assertSame(['the script must be an object'], cutscene_script::errors(null, self::context()));
    }

    /**
     * The visitor without a move from 0 is reported once, and that is the only problem (it was reported twice: once as the
     * visitor, once as one of the figures).
     */
    public function test_visitor_without_a_move_from_zero_reported_once(): void {
        $script = self::good_script();
        $script['moves'][0]['from'] = 100;
        $this->assertSame(['moves: the visitor needs a move from 0'], cutscene_script::errors($script, self::context()));
    }

    /**
     * At most MAX_FIGURES figures: the visitor, the officer and eleven more people of the scene are one too many.
     */
    public function test_too_many_figures(): void {
        $context = self::context();
        $script = self::good_script();
        for ($i = 1; $i <= 11; $i++) {
            $context['characters']["c-extra-{$i}"] = true;
            $script['cues'][] = ['at' => 100 * $i, 'who' => "c-extra-{$i}", 'dance' => 'wave'];
        }
        $this->assertSame(['the script has 13 figures; at most 12'], cutscene_script::errors($script, $context));
        array_pop($script['cues']);
        $this->assertSame([], cutscene_script::errors($script, $context));
    }

    /**
     * With the room unknown, place and camera names are checked by shape only; the scene's people and objects still
     * by id.
     */
    public function test_room_unknown(): void {
        $context = self::context();
        $context['known'] = false;
        $script = self::good_script();
        $script['marks']['yard']['place'] = 'spawn:nowhere';
        $script['marks']['desk']['place'] = 'roleplay:nowhere:a';
        $script['needs']['cameras'] = ['tower'];
        $script['shots'][0] = ['from' => 0, 'to' => 3000, 'camera' => 'tower'];
        $this->assertSame([], cutscene_script::errors($script, $context));
        $script['marks']['pegs'] = ['object' => 'nothing'];
        $script['moves'][1]['who'] = 'c-nobody';
        $this->assertSame(
            ['marks.pegs.object names no object of the scene', 'moves[1].who is not a person of the scene'],
            cutscene_script::errors($script, $context)
        );
    }

    /**
     * The scene key cutscenes: a list of at most 20, ids unique, of the pattern and not a built-in's, titles of at most
     * 100 characters, each script's errors prefixed with where it is.
     */
    public function test_check_scene(): void {
        $scene = scene_validator_test::valid_scene();
        $scene['characters'] = [self::officer()];
        $entry = ['id' => 'helmet-on', 'title' => 'Helmet on', 'script' => self::good_script()];
        // The gallery is a preset, not a pack room: its places are unknown, so only their shape is checked.
        $this->assertSame([], cutscene_script::check_scene([$entry], $scene, null));
        $this->assertSame([], cutscene_script::check_scene([], $scene, null));

        $many = array_map(fn($i) => array_merge($entry, ['id' => "scene-{$i}"]), range(1, 21));
        $this->assertSame(
            ['cutscenes must be a list of at most 20 cut scenes'],
            cutscene_script::check_scene($many, $scene, null)
        );
        $this->assertSame(
            ['cutscenes must be a list of at most 20 cut scenes'],
            cutscene_script::check_scene(['id' => 'helmet-on'], $scene, null)
        );
        $this->assertSame(
            ['cutscenes[0].id must be a name of a-z, 0-9 and -, at most 64 characters'],
            cutscene_script::check_scene([array_merge($entry, ['id' => 'Helmet On'])], $scene, null)
        );
        $this->assertSame(
            ['cutscenes[0].id must be a name of a-z, 0-9 and -, at most 64 characters'],
            cutscene_script::check_scene([array_merge($entry, ['id' => str_repeat('a', 65)])], $scene, null)
        );
        $this->assertSame(
            ['cutscenes[0].id "airport-thrown-out" is the name of a built-in cut scene'],
            cutscene_script::check_scene([array_merge($entry, ['id' => 'airport-thrown-out'])], $scene, null)
        );
        $this->assertSame(
            ['cutscenes[1].id "helmet-on" is not unique'],
            cutscene_script::check_scene([$entry, $entry], $scene, null)
        );
        $this->assertSame(
            ['cutscenes[0].title must be text of at most 100 characters'],
            cutscene_script::check_scene([array_merge($entry, ['title' => str_repeat('a', 101)])], $scene, null)
        );
        $this->assertSame(
            ['cutscenes[0].colour is not a key of a cut scene'],
            cutscene_script::check_scene([array_merge($entry, ['colour' => '#ff0000'])], $scene, null)
        );
        $this->assertSame(
            ['cutscenes[0].script.the script must be an object'],
            cutscene_script::check_scene([array_merge($entry, ['script' => null])], $scene, null)
        );

        // The scene's people and objects: a person the scene lacks.
        $scene['characters'] = [];
        $this->assertContains(
            'cutscenes[0].script.moves[1].who is not a person of the scene',
            cutscene_script::check_scene([$entry], $scene, null)
        );
    }

    /**
     * In the fire station (an installed pack room) the room's places are known: the script passes scene_validator, and
     * a spawn the room lacks is refused.
     */
    public function test_fire_station_room(): void {
        $def = environment_registry::get_pack_room('vrroom', 'fire-station');
        $this->assertNotNull($def);
        $scene = scene_validator_test::valid_scene();
        $scene['environment'] = ['type' => 'pack', 'pack' => 'vrroom', 'room' => 'fire-station',
            'sky' => '#20242a', 'lights' => [], 'bounds' => $def['bounds']];
        $scene['characters'] = [self::officer()];
        $scene['cutscenes'] = [['id' => 'helmet-on', 'title' => 'Helmet on', 'script' => self::good_script()]];
        $this->assertSame([], scene_validator::validate($scene));

        $context = cutscene_script::context($scene, cutscene_script::room_of($scene['environment']));
        $this->assertTrue($context['known']);
        $this->assertArrayHasKey('yard', $context['places']['spawn']);
        $this->assertArrayHasKey('kit_pegs', $context['places']['anchor']);
        $this->assertArrayHasKey('watch_desk', $context['places']['roleplay']);

        $scene['cutscenes'][0]['script']['marks']['yard']['place'] = 'spawn:nowhere';
        $this->assertSame(
            ['cutscenes[0].script.marks.yard.place names no spawn of the room'],
            scene_validator::validate($scene)
        );
    }

    /**
     * A house rule's reset.cutscene names a built-in or one of the activity's own cut scenes.
     */
    public function test_reset_names_a_cut_scene(): void {
        $scene = scene_validator_test::valid_scene();
        $scene['characters'] = [self::officer()];
        $rule = [
            'id' => 'hr-helmet', 'name' => 'Helmet first', 'zone' => 'z-1', 'until' => [['object' => 'h-1']],
            'enforcers' => ['c-officer'], 'warnings' => ['Helmet first, please.'],
            'reset' => ['show' => 'cutscene', 'cutscene' => 'helmet-on', 'landing' => 'spawn-main'],
        ];
        $scene['houserules'] = [$rule];
        $this->assertSame(
            ['houserules[0].reset.cutscene names no cut scene of the activity'],
            scene_validator::validate($scene)
        );

        $scene['cutscenes'] = [['id' => 'helmet-on', 'title' => 'Helmet on', 'script' => self::good_script()]];
        $this->assertSame([], scene_validator::validate($scene));

        $scene['houserules'][0]['reset']['cutscene'] = 'airport-thrown-out';
        $this->assertSame([], scene_validator::validate($scene));
    }

    /**
     * A scene without cutscenes is checked exactly as before: no new errors, with or without a built-in reset scene.
     */
    public function test_scene_without_cutscenes(): void {
        $scene = scene_validator_test::valid_scene();
        $this->assertArrayNotHasKey('cutscenes', $scene);
        $this->assertSame([], scene_validator::validate($scene));
        $scene['characters'] = [self::officer()];
        $scene['houserules'] = [[
            'id' => 'hr-security', 'name' => 'Go through security', 'zone' => 'z-1', 'enforcers' => ['c-officer'],
            'reset' => ['show' => 'cutscene', 'cutscene' => 'airport-thrown-out', 'landing' => 'spawn-main'],
        ]];
        $this->assertSame([], scene_validator::validate($scene));
    }
}
