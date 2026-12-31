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

namespace mod_vrroom\local\scene;

/**
 * Tests for the vrroom-scene/1 validator.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(scene_validator::class)]
final class scene_validator_test extends \advanced_testcase {
    /**
     * The example scene of the build contract (§4.1), with zone z-2 added because the example's
     * image refers to it.
     *
     * @return array
     */
    public static function valid_scene(): array {
        return json_decode(<<<'JSON'
{
  "schema": "vrroom-scene/1",
  "id": "5d1c2c6e-6c2f-4d0e-9a51-7b1d0e9c2a11",
  "name": "Gallery",
  "environment": {
    "type": "preset",
    "preset": "gallery-hall",
    "shape": {"kind": "hall", "width": 12, "length": 30, "height": 5,
              "wallcolor": "#e8e4dc", "floorcolor": "#8a7f72", "ceiling": true},
    "sky": "#20242a",
    "lights": [{"type": "ambient", "intensity": 0.7},
               {"type": "directional", "intensity": 0.9, "position": [4, 10, 6]}],
    "bounds": {"min": [-5.6, 0, -14.6], "max": [5.6, 0, 14.6]}
  },
  "spawn": [{"id": "spawn-main", "position": [0, 0, 13], "yaw": 0}],
  "zones": [
    {"id": "z-1", "name": "The Vase", "center": [-3, 1.5, 9], "size": [3, 3, 3]},
    {"id": "z-2", "name": "Portrait", "center": [3, 1.5, 9], "size": [3, 3, 3]}
  ],
  "props": [
    {"id": "p-1", "shape": "box", "position": [-4.5, 0.5, 9], "size": [0.9, 1.0, 0.9], "color": "#d9d4cc"}
  ],
  "interactables": [
    {"id": "h-1", "kind": "hotspot", "name": "The Vase", "zone": "z-1",
     "position": [-3.9, 1.4, 9], "rotation": [0, 90, 0],
     "content": {"title": "The Vase", "text": "<p>Made in 1720.</p>", "textformat": "1",
                 "media": [], "question": 1}},
    {"id": "m-1", "kind": "model", "name": "The Vase", "zone": "z-1",
     "position": [-4.5, 1.0, 9], "rotation": [0, 90, 0], "scale": [1, 1, 1], "fit": 1.0,
     "file": {"area": "models", "itemid": 1, "filepath": "/", "filename": "vase.glb"},
     "opens": "h-1"},
    {"id": "i-2", "kind": "image", "name": "Portrait", "zone": "z-2",
     "position": [4.5, 1.6, 9], "rotation": [0, -90, 0], "width": 1.6,
     "file": {"area": "media", "itemid": 2, "filepath": "/", "filename": "portrait.jpg"},
     "opens": "h-1"},
    {"id": "t-3", "kind": "text", "name": "Notice", "position": [0, 2.2, -13.5],
     "rotation": [0, 0, 0], "text": "Welcome", "width": 2.0}
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * A room may have any number of objects and stations (0.2.6: no limits beyond safety and format).
     *
     * @return void
     */
    public function test_any_number_of_objects_and_stations(): void {
        $scene = self::valid_scene();
        for ($i = 0; $i < 1200; $i++) {
            $scene['interactables'][] = ['id' => 'x-' . $i, 'kind' => 'text', 'position' => [0, 0, 0], 'text' => 'x'];
            $scene['zones'][] = ['id' => 'extra-' . $i, 'center' => [0, 0, 0], 'size' => [1, 1, 1]];
        }
        $this->assertSame([], scene_validator::validate($scene));

        // A door with a look of its own, in a room whose guides speak of it only.
        $scene['guides'] = 'room';
        $scene['interactables'][] = ['id' => 'pt-look', 'kind' => 'portal', 'position' => [0, 0, 0], 'frame' => false,
            'target' => ['scene' => 'room-2', 'spawn' => 's-1'], 'colour' => '#d8c27a',
            'file' => ['area' => 'assets', 'itemid' => 1, 'filepath' => '/', 'filename' => 'beyond.jpg']];
        $this->assertSame([], scene_validator::validate($scene));
    }

    /**
     * The contract's example is valid; so is a model environment.
     */
    public function test_valid(): void {
        $this->assertSame([], scene_validator::validate(self::valid_scene()));

        $scene = self::valid_scene();
        $scene['environment'] = [
            'type' => 'model',
            'file' => ['area' => 'environment', 'itemid' => 0, 'filepath' => '/', 'filename' => 'room.glb'],
            'sky' => '#9cc9ef',
            'lights' => [['type' => 'hemisphere', 'intensity' => 0.8]],
            'bounds' => ['min' => [-9, 0, -9], 'max' => [9, 0, 9]],
        ];
        $this->assertSame([], scene_validator::validate($scene));
    }

    /**
     * One broken scene per rule.
     *
     * @return array name => [mutator]
     */
    public static function invalid_provider(): array {
        return [
            'wrong schema' => [fn(array &$s) => $s['schema'] = 'vrroom-scene/2'],
            'missing id' => [function (array &$s) {
                unset($s['id']);
            }],
            'missing name' => [fn(array &$s) => $s['name'] = ''],
            'unknown environment type' => [fn(array &$s) => $s['environment']['type'] = 'skybox'],
            'unknown preset' => [fn(array &$s) => $s['environment']['preset'] = 'moon-base'],
            'unknown shape kind' => [fn(array &$s) => $s['environment']['shape']['kind'] = 'dome'],
            'model environment without file' => [function (array &$s) {
                $s['environment'] = ['type' => 'model'];
            }],
            'no spawn' => [fn(array &$s) => $s['spawn'] = []],
            'duplicate id across lists' => [fn(array &$s) => $s['props'][0]['id'] = 'z-1'],
            'bad id characters' => [fn(array &$s) => $s['zones'][0]['id'] = 'z 1'],
            'vector of two' => [fn(array &$s) => $s['spawn'][0]['position'] = [0, 0]],
            'vector with a string' => [fn(array &$s) => $s['zones'][0]['center'] = [0, '1', 0]],
            'vector with infinity' => [fn(array &$s) => $s['props'][0]['position'] = [0, INF, 0]],
            'zone size zero' => [fn(array &$s) => $s['zones'][0]['size'] = [3, 0, 3]],
            'prop shape' => [fn(array &$s) => $s['props'][0]['shape'] = 'pyramid'],
            'unknown kind' => [fn(array &$s) => $s['interactables'][0]['kind'] = 'teleporter'],
            'portal without target' => [fn(array &$s) => $s['interactables'][3]['kind'] = 'portal'],
            'portal target without spawn' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'pt-1', 'kind' => 'portal', 'position' => [0, 0, 0],
                    'target' => ['scene' => 'room-2']];
            }],
            'portal target scene id too long' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'pt-1', 'kind' => 'portal', 'position' => [0, 0, 0],
                    'target' => ['scene' => str_repeat('a', 37), 'spawn' => 's-1']];
            }],
            'portal height zero' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'pt-1', 'kind' => 'portal', 'position' => [0, 0, 0], 'height' => 0,
                    'target' => ['scene' => 'room-2', 'spawn' => 's-1']];
            }],
            'portal frame a word' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'pt-1', 'kind' => 'portal', 'position' => [0, 0, 0],
                    'target' => ['scene' => 'room-2', 'spawn' => 's-1'], 'frame' => 'arch'];
            }],
            'portal colour a word' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'pt-1', 'kind' => 'portal', 'position' => [0, 0, 0],
                    'target' => ['scene' => 'room-2', 'spawn' => 's-1'], 'colour' => 'gold'];
            }],
            'portal picture a name' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'pt-1', 'kind' => 'portal', 'position' => [0, 0, 0],
                    'target' => ['scene' => 'room-2', 'spawn' => 's-1'], 'file' => 'beyond.jpg'];
            }],
            'guides of nobody' => [fn(array &$s) => $s['guides'] = 'house'],
            'grabbable without shape or file' => [fn(array &$s) => $s['interactables'][3]['kind'] = 'grabbable'],
            'grabbable size zero' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'g-1', 'kind' => 'grabbable', 'position' => [0, 0, 0], 'shape' => 'box',
                    'size' => [0.2, 0, 0.2]];
            }],
            'grabbable colour' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'g-1', 'kind' => 'grabbable', 'position' => [0, 0, 0], 'shape' => 'box',
                    'color' => 'gold'];
            }],
            'grabbable prop not a word' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'g-1', 'kind' => 'grabbable', 'position' => [0, 0, 0], 'shape' => 'cylinder',
                    'prop' => '../log'];
            }],
            'grabbable file in media area' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'g-1', 'kind' => 'grabbable', 'position' => [0, 0, 0],
                    'file' => ['area' => 'media', 'itemid' => 1, 'filepath' => '/', 'filename' => 'a.glb']];
            }],
            'media without type' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'a-1', 'kind' => 'media', 'position' => [0, 0, 0],
                    'file' => ['area' => 'assets', 'itemid' => 2, 'filepath' => '/', 'filename' => 'tape.mp3']];
            }],
            'media without file' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'a-1', 'kind' => 'media', 'media' => 'audio', 'position' => [0, 0, 0]];
            }],
            'media loop not boolean' => [function (array &$s) {
                $s['interactables'][3] = ['id' => 'a-1', 'kind' => 'media', 'media' => 'audio', 'position' => [0, 0, 0],
                    'file' => ['area' => 'assets', 'itemid' => 2, 'filepath' => '/', 'filename' => 'tape.mp3'], 'loop' => 1];
            }],
            'scene id too long' => [fn(array &$s) => $s['id'] = str_repeat('a', 37)],
            'xr not an object' => [fn(array &$s) => $s['xr'] = [1, 2]],
            'xr arscale too big' => [fn(array &$s) => $s['xr'] = ['arscale' => 2]],
            'xr arscale too small' => [fn(array &$s) => $s['xr'] = ['arscale' => 0.001]],
            'spawn name not a string' => [fn(array &$s) => $s['spawn'][0]['name'] = 5],
            'environment file in models area' => [function (array &$s) {
                $s['environment'] = ['type' => 'model',
                    'file' => ['area' => 'models', 'itemid' => 0, 'filepath' => '/', 'filename' => 'a.glb']];
            }],
            'zone reference' => [fn(array &$s) => $s['interactables'][0]['zone'] = 'z-9'],
            'far neither true nor false' => [fn(array &$s) => $s['interactables'][1]['far'] = 'yes'],
            'opens reference' => [fn(array &$s) => $s['interactables'][1]['opens'] = 'h-9'],
            'model without file' => [function (array &$s) {
                unset($s['interactables'][1]['file']);
            }],
            'model file in media area' => [fn(array &$s) => $s['interactables'][1]['file']['area'] = 'media'],
            'model prop not a word' => [function (array &$s) {
                unset($s['interactables'][1]['file']);
                $s['interactables'][1]['prop'] = '../suitcase';
            }],
            'model with a prop and a file' => [fn(array &$s) => $s['interactables'][1]['prop'] = 'suitcase'],
            'image file in models area' => [fn(array &$s) => $s['interactables'][2]['file']['area'] = 'models'],
            'question zero' => [fn(array &$s) => $s['interactables'][0]['content']['question'] = 0],
            'question string' => [fn(array &$s) => $s['interactables'][0]['content']['question'] = '1'],
            'textformat not a string' => [fn(array &$s) => $s['interactables'][0]['content']['textformat'] = 1],
            'file path traversal' => [fn(array &$s) => $s['interactables'][1]['file']['filepath'] = '/../'],
        ];
    }

    /**
     * Each rule rejects its broken scene.
     *
     * @param callable $mutate Breaks the valid scene.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('invalid_provider')]
    public function test_invalid(callable $mutate): void {
        $scene = self::valid_scene();
        $mutate($scene);
        $this->assertNotEmpty(scene_validator::validate($scene));
    }

    /**
     * A model may stand as one of the room's props (the airport's unowned suitcase) instead of naming a file.
     */
    public function test_model_room_prop(): void {
        $scene = self::valid_scene();
        unset($scene['interactables'][1]['file']);
        $scene['interactables'][1]['prop'] = 'suitcase';
        $this->assertSame([], scene_validator::validate($scene));
    }

    /**
     * A thing reached from afar may hang as far off as the sky does.
     */
    public function test_far(): void {
        $scene = self::valid_scene();
        $scene['interactables'][1]['far'] = true;
        $scene['interactables'][1]['position'] = [-2155.6, 3546.1, -116.0];
        $this->assertSame([], scene_validator::validate($scene));
        $scene['interactables'][1]['far'] = 1;
        $this->assertSame(['interactables[1].far must be true or false'], scene_validator::validate($scene));
    }

    /**
     * A picture may name a room's slot and carry a description; both are checked.
     */
    public function test_image_slot_and_alt(): void {
        $scene = self::valid_scene();
        $scene['interactables'][2]['slot'] = 'north_wall_1';
        $scene['interactables'][2]['alt'] = 'A portrait of a woman in a blue dress.';
        $this->assertSame([], scene_validator::validate($scene));

        $bad = $scene;
        $bad['interactables'][2]['slot'] = 'North wall';
        $this->assertSame(['interactables[2].slot must be a slot name'], scene_validator::validate($bad));
        // A long description is allowed (the room editor advises against it); only something not text is refused.
        $long = $scene;
        $long['interactables'][2]['alt'] = str_repeat('x', scene_validator::MAX_ALT + 1);
        $this->assertSame([], scene_validator::validate($long));
        $bad = $scene;
        $bad['interactables'][2]['alt'] = ['x'];
        $this->assertSame(['interactables[2].alt must be text'], scene_validator::validate($bad));
    }

    /**
     * The cats a teacher chooses for a room: none, up to six, each with a coat or "surprise"; more, or an unknown coat
     * or a bad template name, are reported.
     */
    public function test_creatures(): void {
        $scene = self::valid_scene();
        // Absent: the room's default. Empty: no cats. Up to six, each with a coat or "surprise".
        $this->assertSame([], scene_validator::validate($scene));
        $scene['creatures'] = [];
        $this->assertSame([], scene_validator::validate($scene));
        $scene['creatures'] = array_fill(0, 6, ['template' => 'cat', 'coat' => 'surprise']);
        $scene['creatures'][0]['coat'] = 'ginger';
        unset($scene['creatures'][1]['coat']);
        $this->assertSame([], scene_validator::validate($scene));
        $scene['creatures'][] = ['template' => 'cat'];
        $this->assertSame(['creatures must be a list of at most 6 creatures'], scene_validator::validate($scene));
        $scene['creatures'] = [['template' => 'cat', 'coat' => 'purple'], ['template' => 'no spaces allowed']];
        $errors = scene_validator::validate($scene);
        $this->assertCount(2, $errors);
        $this->assertStringStartsWith('creatures[0].coat must be one of', $errors[0]);
        $this->assertStringStartsWith('creatures[1].template must be', $errors[1]);
    }

    /**
     * Animals a scene places itself, in any room: a kind and a place, a coat of that kind, and a parrot's words and further
     * perches; what is missing, too much or of another kind is reported.
     */
    public function test_own_creatures(): void {
        $scene = self::valid_scene();
        $scene['creatures'] = [
            ['kind' => 'dog', 'position' => [1, 0, 2.5], 'coat' => 'shiba'],
            ['kind' => 'parrot', 'position' => [0, 0, 0], 'perches' => [[2, 0, 1]], 'says' => ['Hello!', 'こんにちは']],
            ['kind' => 'songbird', 'position' => [0, 0, 1], 'coat' => 'surprise'],
            ['kind' => 'hen', 'position' => [0, 0, 1]],
            ['template' => 'cat', 'coat' => 'ginger'],
        ];
        $this->assertSame([], scene_validator::validate($scene));
        $scene['creatures'] = [
            ['kind' => 'cow', 'position' => [0, 0, 0]],
            ['kind' => 'dog'],
            ['kind' => 'dog', 'position' => [0, 0, 0], 'coat' => 'siamese'],
            ['kind' => 'parrot', 'position' => [0, 0, 0], 'perches' => array_fill(0, 5, [0, 0, 0])],
            ['kind' => 'parrot', 'position' => [0, 0, 0], 'says' => ['a', 'b', 'c', 'd']],
            ['kind' => 'parrot', 'position' => [0, 0, 0], 'says' => [str_repeat('a', 41)]],
        ];
        $errors = scene_validator::validate($scene);
        $this->assertCount(6, $errors);
        $this->assertStringStartsWith('creatures[0].kind must be one of', $errors[0]);
        $this->assertStringStartsWith('creatures[1] needs a position', $errors[1]);
        $this->assertStringStartsWith('creatures[2].coat must be one of', $errors[2]);
        $this->assertStringStartsWith('creatures[3] needs a position', $errors[3]);
        $this->assertStringStartsWith('creatures[4].says must be', $errors[4]);
        $this->assertStringStartsWith('creatures[5].says must be', $errors[5]);
    }

    /**
     * The kinds and coats are the same on the server, in the viewer and in the editor.
     */
    public function test_creature_kinds_and_coats_are_the_same_everywhere(): void {
        $ways = file_get_contents(__DIR__ . '/../../../runtime/builtin/amd/src/creatureways.js');
        $editor = file_get_contents(__DIR__ . '/../../../amd/src/editor_characters-lazy.js');
        $this->assertSame(environment_registry::CREATURE_KINDS, array_keys(environment_registry::CREATURE_COATS));
        foreach (environment_registry::CREATURE_COATS as $kind => $coats) {
            $line = "    {$kind}: ['" . implode("', '", $coats) . "'],";
            $this->assertStringContainsString($line, $ways);
            $this->assertStringContainsString($line, $editor);
            $this->assertTrue(get_string_manager()->string_exists('animal_' . $kind, 'mod_vrroom'));
            foreach ($coats as $coat) {
                $key = $kind === 'cat' ? 'catcoat_' . $coat : "animalcoat_{$kind}_{$coat}";
                $this->assertTrue(get_string_manager()->string_exists($key, 'mod_vrroom'), $key);
            }
        }
    }

    /**
     * A character with a dialogue: replies lead to another line or end; what breaks the rules is reported.
     */
    public function test_characters(): void {
        $scene = self::valid_scene();
        $character = [
            'id' => 'c-agent', 'name' => 'Check-in agent', 'look' => ['costume' => 'groundstaff'],
            'place' => ['position' => [0, 0, 5], 'yaw' => 180], 'routine' => ['kind' => 'stand'],
            'dialogue' => ['start' => 'hello', 'lines' => [
                'hello' => ['text' => 'Where are you flying today?', 'gesture' => 'wave', 'replies' => [
                    ['text' => 'To Paris.', 'next' => 'passport'],
                    ['text' => 'Nowhere, sorry.', 'end' => 'left'],
                ]],
                'passport' => ['text' => 'May I see your passport?', 'replies' => [['text' => 'Here it is.', 'end' => 'done']]],
            ]],
            'persona' => '', 'goal' => '',
        ];
        $scene['characters'] = [$character];
        $this->assertSame([], scene_validator::validate($scene));

        $broken = [
            'reply leading nowhere' => ['dialogue', 'lines', 'hello', 'replies', 0, 'next', 'nowhere'],
            'unknown gesture' => ['dialogue', 'lines', 'hello', 'gesture', 'dance'],
            'bad costume' => ['look', 'costume', 'Not A Costume'],
            'a figure at an address' => ['look', 'figure', 'https://example.org/fox.glb'],
            'a figure in a folder' => ['look', 'figure', '../other/fox'],
            'a figure that is no name' => ['look', 'figure', ['fox']],
            'a resting movement that is no name' => ['look', 'rest', '../hold'],
            'a person too small' => ['look', 'size', 0.4],
            'a person too large' => ['look', 'size', 2],
            'a size in words' => ['look', 'size', '0.7'],
            'bad routine' => ['routine', 'kind', 'fly'],
            'missing start' => ['dialogue', 'start', 'nope'],
        ];
        foreach ($broken as $case => $path) {
            $copy = $character;
            $value = array_pop($path);
            $ref = &$copy;
            foreach ($path as $key) {
                $ref = &$ref[$key];
            }
            $ref = $value;
            unset($ref);
            $scene['characters'] = [$copy];
            $this->assertNotEmpty(scene_validator::validate($scene), $case);
        }
        // Walking between points (G3): 2-6 points, a pause of 0-120 s, at most MAX_PATROLS such people in a room.
        $walker = $character;
        $walker['routine'] = ['kind' => 'patrol', 'points' => [[0, 0, 5], [3, 0, 8]], 'pause' => 4];
        $scene['characters'] = [$walker];
        $this->assertSame([], scene_validator::validate($scene));
        foreach (
            [
                'one point' => ['kind' => 'patrol', 'points' => [[0, 0, 5]]],
                'a point that is not one' => ['kind' => 'patrol', 'points' => [[0, 0, 5], [1, 'x', 2]]],
                'too long a pause' => ['kind' => 'patrol', 'points' => [[0, 0, 5], [3, 0, 8]], 'pause' => 500],
            ] as $case => $routine
        ) {
            $copy = $walker;
            $copy['routine'] = $routine;
            $scene['characters'] = [$copy];
            $this->assertNotEmpty(scene_validator::validate($scene), $case);
        }
        $many = [];
        for ($n = 0; $n <= scene_validator::MAX_PATROLS; $n++) {
            $many[] = array_merge($walker, ['id' => 'c-walker' . $n]);
        }
        $scene['characters'] = $many;
        $expected = 'at most ' . scene_validator::MAX_PATROLS . ' characters of a room may walk between points';
        $this->assertContains($expected, scene_validator::validate($scene));

        // A line that comes through wrong the first time, and a reply that counts while the talk goes on.
        $glitch = ['kind' => 'language', 'text' => 'Unde venis?', 'lang' => 'la'];
        $copy = $character;
        $copy['dialogue']['lines']['hello']['glitch'] = $glitch;
        $copy['dialogue']['lines']['hello']['replies'][0]['counts'] = 'ask-again';
        $scene['characters'] = [$copy];
        $this->assertSame([], scene_validator::validate($scene));
        $bad = [['kind' => 'loud'] + $glitch, ['text' => ' '] + $glitch, ['lang' => 'the old one'] + $glitch, $glitch + ['x' => 1],
            'static'];
        foreach ($bad as $n => $wrong) {
            $copy['dialogue']['lines']['hello']['glitch'] = $wrong;
            $scene['characters'] = [$copy];
            $this->assertCount(1, scene_validator::validate($scene), 'glitch ' . $n);
        }
        // Asking for the line again counts by a name of its own.
        $copy = $character;
        $copy['dialogue']['lines']['hello']['glitch'] = $glitch;
        $copy['dialogue']['lines']['hello']['replies'][1]['end'] = 'ask-again';
        $scene['characters'] = [$copy];
        $this->assertCount(1, scene_validator::validate($scene), 'an ending named so');
        $copy['dialogue']['lines']['hello']['replies'][1]['end'] = 'left';
        $copy['id'] = str_repeat('c', 60);
        $scene['characters'] = [$copy];
        $this->assertCount(1, scene_validator::validate($scene), 'too long an id');
        // Not on a reply that ends the talk, nor by the name of an ending.
        foreach ([[0, 'done'], [0, 'goal'], [0, 'two words'], [0, 7], [1, 'ask-again']] as [$n, $name]) {
            $copy = $character;
            $copy['dialogue']['lines']['hello']['replies'][$n]['counts'] = $name;
            $scene['characters'] = [$copy];
            $this->assertCount(1, scene_validator::validate($scene), "counts {$name}");
        }

        // A reply that both leads on and ends is not allowed either.
        $copy = $character;
        $copy['dialogue']['lines']['hello']['replies'][0]['end'] = 'both';
        $scene['characters'] = [$copy];
        $this->assertNotEmpty(scene_validator::validate($scene));

        // More people than the advised MAX_CHARACTERS are allowed (the room editor warns): owner's rule, 2026-12-05.
        $crowd = [];
        for ($n = 0; $n < scene_validator::MAX_CHARACTERS + 5; $n++) {
            $crowd[] = array_merge($character, ['id' => 'c-person' . $n, 'name' => 'Person ' . $n]);
        }
        $scene['characters'] = $crowd;
        $this->assertSame([], scene_validator::validate($scene), 'a crowd of ' . count($crowd) . ' people');
    }

    /**
     * A line that points says at what (characters.js pointOptions()): a zone or thing of the scene by id, or a room
     * position. Market Street's doorman pointed the wrong way with nothing to point at (2026-12-22).
     */
    public function test_a_line_points_at_a_zone_a_thing_or_a_position(): void {
        $scene = self::valid_scene();
        $line = ['text' => 'The vase is over there.', 'gesture' => 'point', 'replies' => [['text' => 'Thanks', 'end' => 'done']]];
        $character = ['id' => 'c-guide', 'name' => 'Guide', 'place' => ['position' => [0, 0, 5], 'yaw' => 180],
            'dialogue' => ['start' => 'hello', 'lines' => ['hello' => $line]]];
        $right = ['a zone' => 'z-1', 'a thing' => 'h-1', 'a person' => 'c-guide', 'a position' => [-3, 1.2, 9.5]];
        foreach ($right as $case => $point) {
            $character['dialogue']['lines']['hello']['point'] = $point;
            $scene['characters'] = [$character];
            $this->assertSame([], scene_validator::validate($scene), $case);
        }
        $wrong = ['an id the room lacks' => 'door-nowhere', 'two numbers' => [1, 2], 'not numbers' => [1, 'x', 2]];
        foreach ($wrong as $case => $point) {
            $character['dialogue']['lines']['hello']['point'] = $point;
            $scene['characters'] = [$character];
            $this->assertContains(
                get_string('scenecheck_line_point', 'mod_vrroom', 'characters[0].dialogue.lines.hello'),
                scene_validator::validate($scene),
                $case
            );
        }
    }

    /**
     * Whether a person leads people to places is true or false, and a line that does names a thing of the room by its id
     * and points at it, which is what a site without "Lead the way" does.
     */
    public function test_leading_the_way(): void {
        $scene = self::valid_scene();
        $line = ['text' => 'This way.', 'gesture' => 'point', 'point' => 'z-1', 'lead' => true];
        $person = fn(array $line, array $more = []): array => [['id' => 'c-guide', 'name' => 'Guide',
            'place' => ['position' => [0, 0, 5], 'yaw' => 180], 'dialogue' => ['start' => 'a', 'lines' => ['a' => $line]]] + $more];
        foreach ([true, false] as $on) {
            $scene['characters'] = $person($line, ['leads' => $on]);
            $this->assertSame([], scene_validator::validate($scene));
        }
        $scene['characters'] = $person($line, ['leads' => 1]);
        $this->assertSame([get_string('scenecheck_leads', 'mod_vrroom', 'characters[0]')], scene_validator::validate($scene));
        $scene['characters'] = $person($line, ['guide' => true]);
        $this->assertSame([], scene_validator::validate($scene));
        $scene['characters'] = $person($line, ['guide' => 'yes']);
        $this->assertSame([get_string('scenecheck_guide', 'mod_vrroom', 'characters[0]')], scene_validator::validate($scene));
        $wrong = [
            'to a spot' => ['point' => [1, 0, 1]] + $line,
            'to nothing' => array_diff_key($line, ['point' => 1]),
            'with a wave' => ['gesture' => 'wave'] + $line,
            'not yes' => ['lead' => 'yes'] + $line,
        ];
        foreach ($wrong as $case => $bad) {
            $scene['characters'] = $person($bad);
            $this->assertSame(
                [get_string('scenecheck_line_lead', 'mod_vrroom', 'characters[0].dialogue.lines.a')],
                scene_validator::validate($scene),
                $case
            );
        }
        // A place of another room is none of this one's.
        $scene['characters'] = $person(['point' => 'elsewhere'] + $line);
        $this->assertSame(
            [get_string('scenecheck_line_point', 'mod_vrroom', 'characters[0].dialogue.lines.a')],
            scene_validator::validate($scene)
        );
    }

    /**
     * Whether a person gives directions is true or false, and the scene's own word on its places names what it has
     * (DESIGN-directions).
     */
    public function test_directions_and_places(): void {
        $scene = self::valid_scene();
        $character = ['id' => 'c-guide', 'name' => 'Guide', 'place' => ['position' => [0, 0, 5], 'yaw' => 180],
            'dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'Hello.']]]];
        foreach ([true, false] as $on) {
            $scene['characters'] = [$character + ['directions' => $on]];
            $this->assertSame([], scene_validator::validate($scene));
        }
        // Whether their name stands over their head.
        foreach ([true, false] as $on) {
            $scene['characters'] = [$character + ['nametag' => $on]];
            $this->assertSame([], scene_validator::validate($scene));
        }
        $scene['characters'] = [$character + ['nametag' => 'no']];
        $this->assertSame([get_string('scenecheck_nametag', 'mod_vrroom', 'characters[0]')], scene_validator::validate($scene));
        $scene['characters'] = [$character + ['directions' => 'yes']];
        $this->assertSame(
            [get_string('scenecheck_directions', 'mod_vrroom', 'characters[0]')],
            scene_validator::validate($scene)
        );
        $scene['characters'] = [$character];
        $scene['places'] = [['id' => 'z-1', 'name' => 'The corner'], ['id' => 'c-guide', 'hide' => true]];
        $this->assertSame([], scene_validator::validate($scene));
        $wrong = [
            'not a list' => ['z-1' => ['name' => 'x']],
            'an id the room lacks' => [['id' => 'nowhere', 'name' => 'x']],
            'one twice' => [['id' => 'z-1', 'name' => 'x'], ['id' => 'z-1', 'hide' => true]],
            'too long' => [['id' => 'z-1', 'name' => str_repeat('x', room_places::MAX_NAME + 1)]],
            'another key' => [['id' => 'z-1', 'target' => [0, 0, 0]]],
        ];
        foreach ($wrong as $case => $places) {
            $scene['places'] = $places;
            $this->assertSame(
                [get_string('scenecheck_places', 'mod_vrroom', room_places::MAX_NAME)],
                scene_validator::validate($scene),
                $case
            );
        }
    }

    /**
     * House rules (2026-12-13): a zone of the room, what clears it, who enforces it, the strikes, warnings and reset.
     */
    public function test_houserules(): void {
        $scene = self::valid_scene();
        $scene['characters'] = [[
            'id' => 'c-guard', 'name' => 'Guard', 'look' => ['costume' => 'security', 'figure' => 'stone-folk_2', 'rest' => 'hold',
                'size' => 0.7],
            'place' => ['position' => [0, 0, 5], 'yaw' => 180], 'routine' => ['kind' => 'stand'],
            'dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'This way, please.']]],
        ]];
        $rule = [
            'id' => 'hr-security', 'name' => 'Go through security', 'zone' => 'z-1',
            'until' => [['ending' => 'c-guard-ok'], ['object' => 'h-1'], ['objective' => 'v-1'],
                ['cleared' => 'roleplay:checkin:a']],
            'enforcers' => ['c-guard'], 'roles' => ['roleplay:checkin:a'], 'strikes' => 3,
            'warnings' => ['Stop!', 'Last warning.'],
            'reset' => ['show' => 'cutscene', 'cutscene' => 'airport-thrown-out', 'landing' => 'spawn-main',
                'line' => 'Oh, maybe we should try that again.'],
        ];
        $scene['houserules'] = [$rule];
        $this->assertSame([], scene_validator::validate($scene));
        // The fade, no landing (the room's start) and an empty line are fine too.
        $scene['houserules'] = [array_merge($rule, ['reset' => ['show' => 'fade', 'line' => '']])];
        $this->assertSame([], scene_validator::validate($scene));
        // A "No entry until..." block may show a tape line to students.
        $scene['houserules'] = [array_merge($rule, ['tape' => true])];
        $this->assertSame([], scene_validator::validate($scene));
        // Let through once the student has completed a course activity (its course module id).
        $scene['houserules'] = [array_merge($rule, ['until' => [['activity' => 1201], ['objective' => 'hc-visit-info']]])];
        $this->assertSame([], scene_validator::validate($scene));

        $broken = [
            'a zone the room lacks' => ['zone' => 'z-9'],
            'an id of digits' => ['id' => '123'],
            'no name' => ['name' => ' '],
            'two conditions in one' => ['until' => [['ending' => 'a', 'object' => 'b']]],
            'an unknown condition' => ['until' => [['visited' => 'z-1']]],
            'a role place that is not one' => ['until' => [['cleared' => 'seat:chair']]],
            'an enforcer the room lacks' => ['enforcers' => ['c-nobody']],
            'a bad role' => ['roles' => ['roleplay:Check In:c']],
            'no strikes' => ['strikes' => 0],
            'too many strikes' => ['strikes' => 6],
            'strikes as text' => ['strikes' => '3'],
            'a warning not text' => ['warnings' => [3]],
            'too many warnings' => ['warnings' => ['a', 'b', 'c', 'd', 'e', 'f']],
            'an unknown show' => ['reset' => ['show' => 'explode']],
            'a cut scene without its name' => ['reset' => ['show' => 'cutscene']],
            'a bad cut scene name' => ['reset' => ['show' => 'cutscene', 'cutscene' => 'Airport Thrown Out']],
            'a landing the room lacks' => ['reset' => ['landing' => 'spawn-nowhere']],
            'a tape that is not true or false' => ['tape' => 'yes'],
            'an activity that is not a course module id' => ['until' => [['activity' => 'quiz1']]],
            'an activity id of 0' => ['until' => [['activity' => 0]]],
        ];
        foreach ($broken as $case => $change) {
            $scene['houserules'] = [array_merge($rule, $change)];
            $this->assertNotEmpty(scene_validator::validate($scene), $case);
        }
        $scene['houserules'] = [$rule, $rule];
        $this->assertNotEmpty(scene_validator::validate($scene), 'a repeated id');
        $many = [];
        for ($n = 0; $n <= scene_validator::MAX_HOUSERULES; $n++) {
            $many[] = array_merge($rule, ['id' => 'hr-' . $n]);
        }
        $scene['houserules'] = $many;
        $this->assertNotEmpty(scene_validator::validate($scene), 'too many rules');
    }

    /**
     * An unknown kind is reported as reserved or unknown.
     */
    public function test_unknown_kind_message(): void {
        $scene = self::valid_scene();
        $scene['interactables'][3]['kind'] = 'teleporter';
        $errors = scene_validator::validate($scene);
        $this->assertCount(1, $errors);
        $this->assertStringContainsString('kind reserved', $errors[0]);
    }

    /**
     * The Phase 2 kinds, the sphere prop, the assets area and the xr block are valid.
     */
    public function test_new_kinds_valid(): void {
        $scene = self::valid_scene();
        $scene['xr'] = ['arscale' => null];
        $scene['spawn'][0]['name'] = 'Start';
        $scene['props'][] = ['id' => 'p-ball', 'shape' => 'sphere', 'position' => [2, 0.3, 0], 'size' => [0.6, 0.6, 0.6],
            'color' => '#cc3333'];
        $assets = fn(int $itemid, string $name) => ['area' => 'assets', 'itemid' => $itemid, 'filepath' => '/',
            'filename' => $name];
        $scene['interactables'][] = ['id' => 'pt-cellar', 'kind' => 'portal', 'name' => 'Cellar door',
            'position' => [4.5, 0, -2], 'rotation' => [0, -90, 0], 'width' => 1.2, 'height' => 2.2,
            'target' => ['scene' => '1f5e7c2a-9b3d-4e8f-a1c6-5d2e0b7f3a99', 'spawn' => 's-cellar']];
        $scene['interactables'][] = ['id' => 'g-key', 'kind' => 'grabbable', 'name' => 'Brass key', 'zone' => 'z-1',
            'position' => [-2.6, 0.83, 3], 'shape' => 'box', 'size' => [0.24, 0.05, 0.08], 'color' => '#d4af37'];
        $scene['interactables'][] = ['id' => 'g-skull', 'kind' => 'grabbable', 'name' => 'Skull', 'position' => [1, 0.9, -1],
            'file' => $assets(4, 'skull.glb'), 'fit' => 0.3];
        $scene['interactables'][] = ['id' => 'a-tape', 'kind' => 'media', 'name' => 'Tape', 'media' => 'audio',
            'position' => [0, 1.2, -5.5], 'file' => $assets(2, 'tape.mp3'), 'loop' => false, 'autoplay' => false];
        $scene['interactables'][] = ['id' => 'a-film', 'kind' => 'media', 'name' => 'Film', 'media' => 'video',
            'position' => [0, 1.6, -5.7], 'width' => 1.6, 'file' => $assets(3, 'film.mp4')];
        $scene['interactables'][1]['file'] = $assets(5, 'vase.glb');
        $scene['interactables'][2]['file'] = $assets(6, 'portrait.jpg');
        $scene['interactables'][0]['content']['media'] = [$assets(7, 'detail.png')];
        $this->assertSame([], scene_validator::validate($scene));

        $scene['environment'] = ['type' => 'model', 'file' => $assets(8, 'room.glb')];
        $this->assertSame([], scene_validator::validate($scene));

        // Scene ids up to 36 characters.
        $scene['id'] = str_repeat('a', 36);
        $this->assertSame([], scene_validator::validate($scene));
    }

    /**
     * A group talk orb: kept with a label of 1 to 40 characters and a #rrggbb colour (or none); refused otherwise.
     */
    public function test_orb(): void {
        $scene = self::valid_scene();
        $scene['interactables'][] = ['id' => 'o-red', 'kind' => 'orb', 'name' => 'Red table', 'position' => [2, 1.2, 0],
            'label' => 'Group A', 'colour' => '#d9534f'];
        $scene['interactables'][] = ['id' => 'o-plain', 'kind' => 'orb', 'position' => [-2, 1.2, 0],
            'label' => str_repeat('あ', scene_validator::MAX_ORB_LABEL)];
        $this->assertSame([], scene_validator::validate($scene));

        $bad = function (array $changes) use ($scene): array {
            $scene['interactables'][count($scene['interactables']) - 2] = array_merge(
                $scene['interactables'][count($scene['interactables']) - 2],
                $changes
            );
            return scene_validator::validate($scene);
        };
        $this->assertStringContainsString('.label must be 1 to 40', implode("\n", $bad(['label' => '  '])));
        $this->assertStringContainsString('.label must be 1 to 40', implode("\n", $bad(['label' => str_repeat('x', 41)])));
        $this->assertStringContainsString('.label must be 1 to 40', implode("\n", $bad(['label' => ['Group A']])));
        $this->assertStringContainsString('.colour must be a #rrggbb', implode("\n", $bad(['colour' => 'red'])));
        $this->assertStringContainsString('.colour must be a #rrggbb', implode("\n", $bad(['colour' => '#d9534f;x'])));
    }

    /**
     * A room from a room pack: valid by shape alone, whether or not the pack is installed.
     */
    public function test_pack_environment(): void {
        $scene = self::valid_scene();
        $scene['environment'] = [
            'type' => 'pack',
            'pack' => 'rooms',
            'room' => 'atrium',
            'sky' => '#20242a',
            'lights' => [],
            'bounds' => ['min' => [-3.8, 0, -5.8], 'max' => [19.6, 0, 6.0]],
        ];
        // No pack named "rooms" is installed in the test site's registry (empty pack list).
        environment_registry::phpunit_set_packs([]);
        try {
            $this->assertSame([], scene_validator::validate($scene));
        } finally {
            environment_registry::phpunit_set_packs(null);
        }

        $cases = [
            'environment.bounds is required' => function (array $env): array {
                unset($env['bounds']);
                return $env;
            },
            'environment.pack must be a room pack name' => function (array $env): array {
                $env['pack'] = 'Rooms!';
                return $env;
            },
            'environment.room must be a room id' => function (array $env): array {
                $env['room'] = '../atrium';
                return $env;
            },
            'environment.file is not allowed' => function (array $env): array {
                $env['file'] = ['area' => 'environment', 'itemid' => 0, 'filepath' => '/', 'filename' => 'room.glb'];
                return $env;
            },
        ];
        foreach ($cases as $expected => $change) {
            $broken = $scene;
            $broken['environment'] = $change($scene['environment']);
            $errors = scene_validator::validate($broken);
            $this->assertNotEmpty($errors, $expected);
            $this->assertStringContainsString($expected, implode("\n", $errors));
        }

        $broken = $scene;
        $broken['environment']['type'] = 'hubs';
        $this->assertContains(
            'environment.type must be "preset", "model", "pack" or "panorama"',
            scene_validator::validate($broken)
        );
    }

    /**
     * A 360° photo room: one spawn at the centre and items placed by direction.
     *
     * @return array
     */
    public static function panorama_scene(): array {
        return [
            'schema' => 'vrroom-scene/1',
            'id' => 'b0c1d2e3-f4a5-4b6c-8d7e-9f0a1b2c3d4e',
            'name' => 'Courtyard photo',
            'environment' => [
                'type' => 'panorama',
                'file' => ['area' => 'environment', 'itemid' => 1, 'filepath' => '/', 'filename' => 'yard.jpg'],
                'northoffset' => -35.5,
                'sky' => '#101418',
            ],
            'spawn' => [['id' => 'sp-yard', 'position' => [0, 0, 0], 'yaw' => 0]],
            'interactables' => [
                ['id' => 'h-well', 'kind' => 'hotspot', 'name' => 'Well',
                    'placement' => ['yaw' => 30, 'pitch' => -10.5, 'distance' => 6],
                    'position' => [-2.9, 0.56, -5.1],
                    'content' => ['title' => 'Well', 'text' => 'Old', 'textformat' => '1', 'media' => []]],
                ['id' => 'i-sign', 'kind' => 'image', 'placement' => ['yaw' => -180, 'pitch' => 85],
                    'position' => [0, 5.58, 0.35], 'rotation' => [0, -180, 0],
                    'file' => ['area' => 'assets', 'itemid' => 3, 'filepath' => '/', 'filename' => 'sign.png']],
            ],
        ];
    }

    /**
     * The panorama environment: valid with a photo in environment or assets; bad keys and values refused.
     */
    public function test_panorama_environment(): void {
        $scene = self::panorama_scene();
        $this->assertSame([], scene_validator::validate($scene));
        $this->assertTrue(scene_validator::is_panorama($scene['environment']));
        $this->assertFalse(scene_validator::is_panorama(self::valid_scene()['environment']));

        // The photo may be an editor upload, and northoffset and sky are optional.
        $scene['environment']['file']['area'] = 'assets';
        unset($scene['environment']['northoffset'], $scene['environment']['sky']);
        $this->assertSame([], scene_validator::validate($scene));

        $cases = [
            'environment.file must be a file reference' => function (array $env): array {
                unset($env['file']);
                return $env;
            },
            'environment.file.area must be one of environment, assets' => function (array $env): array {
                $env['file']['area'] = 'media';
                return $env;
            },
            'environment.northoffset must be a number from -180 to 180' => function (array $env): array {
                $env['northoffset'] = 181;
                return $env;
            },
            'environment.northoffset must be a number' => function (array $env): array {
                $env['northoffset'] = '10';
                return $env;
            },
            'environment.bounds is not allowed for a 360° photo room' => function (array $env): array {
                $env['bounds'] = ['min' => [0, 0, 0], 'max' => [0, 0, 0]];
                return $env;
            },
            'environment.lights is not allowed for a 360° photo room' => function (array $env): array {
                $env['lights'] = [];
                return $env;
            },
            'environment.shape is not allowed for a 360° photo room' => function (array $env): array {
                $env['shape'] = ['kind' => 'hall'];
                return $env;
            },
            'environment.sky must be a #rrggbb colour' => function (array $env): array {
                $env['sky'] = 'blue';
                return $env;
            },
        ];
        foreach ($cases as $expected => $change) {
            $broken = $scene;
            $broken['environment'] = $change($scene['environment']);
            $errors = scene_validator::validate($broken);
            $this->assertNotEmpty($errors, $expected);
            $this->assertStringContainsString($expected, implode("\n", $errors));
        }

        // A panorama room set validates like any other (portals between photo rooms).
        $second = self::panorama_scene();
        $second['id'] = 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f';
        $second['spawn'][0]['id'] = 'sp-hall';
        $second['interactables'] = [];
        $scene['interactables'][] = ['id' => 'pn-yard', 'kind' => 'portal', 'name' => 'Hall',
            'placement' => ['yaw' => 0, 'pitch' => -10], 'position' => [0, 0.91, -3.94],
            'target' => ['scene' => $second['id'], 'spawn' => 'sp-hall']];
        $this->assertSame([], scene_validator::validate_set([$scene, $second]));
    }

    /**
     * Placement by direction: numbers in range, and only in a 360° photo room.
     */
    public function test_placement(): void {
        $scene = self::panorama_scene();
        $cases = [
            'interactables[0].placement must be an object' => [1, 2],
            'interactables[0].placement.yaw must be a number from -180 to 180' => ['yaw' => 180.5, 'pitch' => 0],
            'interactables[0].placement.pitch must be a number from -85 to 85' => ['yaw' => 0, 'pitch' => -86],
            'interactables[0].placement.distance must be a number from 0.5 to 40' => ['yaw' => 0, 'pitch' => 0, 'distance' => 0.4],
            'interactables[0].placement.yaw must be a number' => ['pitch' => 0],
        ];
        foreach ($cases as $expected => $placement) {
            $broken = $scene;
            $broken['interactables'][0]['placement'] = $placement;
            $this->assertStringContainsString($expected, implode("\n", scene_validator::validate($broken)), $expected);
        }
        $far = $scene;
        $far['interactables'][0]['placement'] = ['yaw' => 0, 'pitch' => 0, 'distance' => 40];
        $this->assertSame([], scene_validator::validate($far));

        // The position is still required next to the placement.
        $broken = $scene;
        unset($broken['interactables'][0]['position']);
        $this->assertContains('interactables[0].position must be 3 finite numbers', scene_validator::validate($broken));

        // Not in a 3D room.
        $room = self::valid_scene();
        $room['interactables'][0]['placement'] = ['yaw' => 0, 'pitch' => 0];
        $this->assertContains(
            'interactables[0].placement is only allowed in a 360° photo room',
            scene_validator::validate($room)
        );
    }

    /**
     * A room set: valid rooms, ids unique across rooms, portals lead to start points of the set.
     */
    public function test_validate_set(): void {
        $first = self::valid_scene();
        $second = [
            'schema' => 'vrroom-scene/1',
            'id' => '1f5e7c2a-9b3d-4e8f-a1c6-5d2e0b7f3a99',
            'name' => 'Cellar',
            'environment' => $first['environment'],
            'spawn' => [['id' => 's-cellar', 'position' => [0, 0, 0], 'yaw' => 0]],
            'zones' => [],
            'props' => [],
            'interactables' => [],
        ];
        $first['interactables'][] = ['id' => 'pt-cellar', 'kind' => 'portal', 'position' => [4.5, 0, -2],
            'target' => ['scene' => $second['id'], 'spawn' => 's-cellar']];
        $this->assertSame([], scene_validator::validate_set([$first, $second]));

        $this->assertSame(['an activity needs at least 1 room'], scene_validator::validate_set([]));
        // No most: 21 rooms (the old cap was 20) are only refused for what is wrong in them (here, repeated ids).
        $many = scene_validator::validate_set(array_fill(0, 21, $second));
        $this->assertNotContains('an activity needs at least 1 room', $many);
        $this->assertStringNotContainsString('between 1 and', implode("\n", $many));

        // The portal's room is missing.
        $errors = scene_validator::validate_set([$first]);
        $this->assertSame(
            ['scenes[0].interactables[4].target does not name a start point of a room of this activity'],
            $errors
        );

        // A room's own errors carry its index.
        $broken = $second;
        $broken['spawn'] = [];
        $errors = scene_validator::validate_set([$first, $broken]);
        $this->assertContains('scenes[1]: spawn must list at least one spawn point', $errors);

        // Duplicate room ids and ids used in two rooms.
        $copy = $second;
        $copy['spawn'][0]['id'] = 's-other';
        $errors = scene_validator::validate_set([$first, $second, $copy]);
        $this->assertContains('room id "' . $second['id'] . '" is used twice', $errors);

        $clash = $second;
        $clash['zones'] = [['id' => 'z-1', 'center' => [0, 1.5, 0], 'size' => [1, 1, 1]]];
        $errors = scene_validator::validate_set([$first, $clash]);
        $this->assertSame(['id "z-1" is used in more than one room'], $errors);
    }

    /**
     * The walkable area: stored bounds first, else a preset's shape (as the viewer computes it), else unknown.
     */
    public function test_walkable_bounds(): void {
        $scene = self::valid_scene();
        $this->assertSame(
            ['min' => [-5.6, 0.0, -14.6], 'max' => [5.6, 0.0, 14.6]],
            scene_validator::walkable_bounds($scene['environment'])
        );

        // A preset without stored bounds: the hall's width and length, or the courtyard's radius less 1 m.
        $environment = $scene['environment'];
        unset($environment['bounds']);
        $this->assertSame(['min' => [-6.0, 0.0, -15.0], 'max' => [6.0, 0.0, 15.0]], scene_validator::walkable_bounds($environment));
        $environment['shape'] = ['kind' => 'courtyard', 'radius' => 10];
        $this->assertSame(['min' => [-9.0, 0.0, -9.0], 'max' => [9.0, 0.0, 9.0]], scene_validator::walkable_bounds($environment));
        $environment['shape'] = ['kind' => 'courtyard'];
        $this->assertSame(
            ['min' => [-13.0, 0.0, -13.0], 'max' => [13.0, 0.0, 13.0]],
            scene_validator::walkable_bounds($environment)
        );

        // An uploaded room model is measured by the viewer only.
        $file = ['area' => 'environment', 'itemid' => 0, 'filepath' => '/', 'filename' => 'r.glb'];
        $model = ['type' => 'model', 'file' => $file];
        $this->assertNull(scene_validator::walkable_bounds($model));
        $model['bounds'] = ['min' => [-1, 0, -2], 'max' => [1, 0, 2]];
        $this->assertSame(['min' => [-1.0, 0.0, -2.0], 'max' => [1.0, 0.0, 2.0]], scene_validator::walkable_bounds($model));
        $model['bounds'] = ['min' => [-1, 0], 'max' => [1, 0, 2]];
        $this->assertNull(scene_validator::walkable_bounds($model));
        $this->assertNull(scene_validator::walkable_bounds(null));

        // A 360° photo room: nowhere to walk.
        $this->assertSame(
            ['min' => [0.0, 0.0, 0.0], 'max' => [0.0, 0.0, 0.0]],
            scene_validator::walkable_bounds(self::panorama_scene()['environment'])
        );
    }

    /**
     * Inside the walkable area means x and z within the bounds, edges included; height does not count.
     */
    public function test_inside_bounds(): void {
        $bounds = ['min' => [-5.6, 0.0, -14.6], 'max' => [5.6, 0.0, 14.6]];
        $this->assertTrue(scene_validator::inside_bounds([0, 0, 13], $bounds));
        $this->assertTrue(scene_validator::inside_bounds([5.6, 40, -14.6], $bounds));
        $this->assertFalse(scene_validator::inside_bounds([5.7, 0, 0], $bounds));
        $this->assertFalse(scene_validator::inside_bounds([0, 0, -14.7], $bounds));
        $this->assertFalse(scene_validator::inside_bounds([500, 0, -500], $bounds));
        $this->assertFalse(scene_validator::inside_bounds([0, 0], $bounds));
        $this->assertFalse(scene_validator::inside_bounds([0, 0, INF], $bounds));
    }

    /**
     * A physical thing's settings (I3, I2): what is refused, each by its own message, and the format's own bounds (a set
     * of at most 99,999 copies, its last copy within 1000 m, numbers within a 32-bit float). The prop p-1 stands at
     * [-4.5, 0.5, 9].
     *
     * @return array
     */
    public static function physics_provider(): array {
        $f32 = 'the largest 32-bit float the physics engine computes with';
        return [
            'mass 0' => [['mass' => 0], 'mass must be a number greater than 0'],
            'mass below the smallest 32-bit float' => [['mass' => 1e-320], 'mass must be a number greater than 0'],
            'bounce 2' => [['bounce' => 2], 'bounce must be a number from 0 to 1'],
            'set.count 0' => [['set' => ['count' => 0]], 'set.count must be a whole number of 1 or more'],
            'physics a list' => [[1, 2], 'physics must be an object'],
            'plate opens a missing id' => [['body' => 'fixed', 'plate' => ['weight' => 1, 'opens' => ['nowhere']]],
                'plate.opens names no interactable or prop of this scene'],
            'set.count above the copy-key bound' => [['set' => ['count' => 100000, 'spacing' => [0, 0, 0]]],
                'copy-key format\'s bound'],
            'last copy beyond 1000 m' => [['set' => ['count' => 2000, 'spacing' => [1, 0, 0]]], 'coordinate bound'],
            // Prop p-1 stands at x -4.5: copy 996 (the last of 997) at -1000.5.
            'last copy just beyond 1000 m' => [['set' => ['count' => 997, 'spacing' => [-1, 0, 0]]], 'coordinate bound'],
            'mass beyond a 32-bit float' => [['mass' => 1e39], 'mass is too large'],
            'friction beyond a 32-bit float' => [['friction' => 1e39], $f32],
            'fillmass beyond a 32-bit float' => [['container' => ['fillmass' => 1e39]], 'fillmass is too large'],
            'plate weight beyond a 32-bit float' => [['body' => 'fixed', 'plate' => ['weight' => 1e39, 'opens' => []]],
                'plate.weight is too large'],
            'respawn on a thing not carried' => [['carry' => false, 'respawn' => ['every' => 5]],
                'respawn needs a thing that can be carried'],
            'respawn on a fixed thing' => [['body' => 'fixed', 'respawn' => ['every' => 5]],
                'respawn needs a thing that can be carried'],
            'respawn every 0' => [['carry' => true, 'respawn' => ['every' => 0]], 'respawn.every must be a number of seconds'],
            'respawn every an hour and a second' => [['carry' => true, 'respawn' => ['every' => 3601]],
                'from 1 to 3600'],
            'respawn as a number' => [['carry' => true, 'respawn' => 5], 'respawn.every must be'],
            'every_grip not true or false' => [['every_grip' => 'yes'], 'physics.every_grip must be true or false'],
            'snap not true or false' => [['calm' => true, 'snap' => 'yes'], 'physics.snap must be true or false'],
        ];
    }

    /**
     * Each refused physical setting is refused with its message.
     *
     * @param array $physics The prop's physics.
     * @param string $message What the refusal says.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('physics_provider')]
    public function test_physics_refused(array $physics, string $message): void {
        $scene = self::valid_scene();
        $scene['props'][0]['physics'] = $physics;
        $errors = implode("\n", scene_validator::validate($scene));
        $this->assertStringContainsString($message, $errors);
    }

    /**
     * Settings within the bounds are valid: 99,999 copies whose last stands within 1000 m, a plate opening a prop, a
     * container, numbers up to a 32-bit float's largest, a carryable set that comes back an hour after it is used up.
     */
    public function test_physics_valid(): void {
        $scene = self::valid_scene();
        $scene['props'][0]['physics'] = ['body' => 'dynamic', 'mass' => 3.4e38, 'friction' => 0.5, 'bounce' => 1,
            'set' => ['count' => 99999, 'spacing' => [0.01, 0, 0]], 'container' => ['capacity' => 3, 'fillmass' => 2],
            'carry' => true, 'respawn' => ['every' => 3600]];
        $scene['props'][] = ['id' => 'p-2', 'shape' => 'box', 'position' => [0, 0, 0], 'size' => [1, 0.1, 1],
            'physics' => ['body' => 'fixed', 'plate' => ['weight' => 2, 'opens' => ['p-1']]]];
        $this->assertSame([], scene_validator::validate($scene));
    }

    /**
     * A set is measured to its last copy, at spacing x (count - 1): p-1 at x -4.5 with 996 copies 1 m apart ends at
     * -999.5, within the bound (spacing x count would have put it at -1000.5 and refused it).
     */
    public function test_physics_set_measured_to_its_last_copy(): void {
        $scene = self::valid_scene();
        $scene['props'][0]['physics'] = ['set' => ['count' => 996, 'spacing' => [-1, 0, 0]]];
        $this->assertSame([], scene_validator::validate($scene));
    }

    /**
     * A scene of the airport round (DESIGN-airport-round §2, §4, §5, §7): a room clock, a dialogue that starts by
     * condition, a house rule in force from another's clearing, and screens that change by condition.
     *
     * @return array the scene
     */
    private static function airport_round_scene(): array {
        $scene = self::valid_scene();
        $scene['clock'] = ['times' => ['boarding' => 8, 'departure' => 12], 'deadlines' => ['departure']];
        $scene['characters'] = [[
            'id' => 'c-gate', 'name' => 'Gate agent', 'look' => ['costume' => 'groundstaff'],
            'place' => ['position' => [0, 0, 5], 'yaw' => 180], 'routine' => ['kind' => 'stand'],
            'dialogue' => [
                'start' => [
                    ['when' => ['all' => [['objective' => 'ready'], ['time' => 'boarding', 'is' => 'before']]],
                        'line' => 'early'],
                    ['when' => ['time' => 'boarding', 'is' => 'after'], 'line' => 'hello'],
                    ['line' => 'closed'],
                ],
                'lines' => [
                    'early' => ['text' => 'Boarding starts at {time:boarding}.', 'replies' => [['text' => 'Thanks.',
                        'end' => 'Wait']]],
                    'hello' => ['text' => 'Boarding pass, please.', 'replies' => [['text' => 'Here.',
                        'end' => 'Ready_to_board']]],
                    'closed' => ['text' => 'The gate is not open yet.'],
                ],
            ],
        ]];
        $rule = ['id' => 'hr-security', 'name' => 'Go through security', 'zone' => 'z-1',
            'until' => [['object' => 'h-1']], 'enforcers' => [], 'roles' => []];
        $scene['houserules'] = [$rule, array_merge($rule, ['id' => 'hr-no-return', 'name' => 'No way back', 'zone' => 'z-2',
            'from' => [['rule' => 'hr-security'], ['time' => 'departure', 'is' => 'after']], 'until' => []])];
        $scene['screens'] = ['gate7' => [
            ['when' => ['time' => 'boarding', 'is' => 'after'], 'title' => 'VR 214', 'lines' => ['Boarding {time:boarding}'],
                'color' => '#ffffff'],
            ['text' => 'Departs {time:departure}', 'font' => 'mono', 'align' => 'center', 'textheight' => 0.6, 'top' => 0.2],
        ]];
        return $scene;
    }

    /**
     * The airport round's scene keys: valid as written; each broken in one way is refused; an old scene without them is
     * unchanged in meaning (valid_scene() stays valid, test_valid()).
     */
    public function test_airport_round_keys(): void {
        $this->assertSame([], scene_validator::validate(self::airport_round_scene()));
        $broken = [
            'a clock time of 0' => fn(array &$s) => $s['clock']['times']['boarding'] = 0,
            'a deadline that is not a time' => fn(array &$s) => $s['clock']['deadlines'] = ['gate_closes'],
            'a start naming a time the clock lacks' => fn(array &$s) =>
                $s['characters'][0]['dialogue']['start'][1]['when'] = ['time' => 'lunch', 'is' => 'after'],
            'a time named with no clock' => function (array &$s) {
                unset($s['clock']);
            },
            'a start list whose last entry has a when' => fn(array &$s) =>
                $s['characters'][0]['dialogue']['start'][2]['when'] = ['object' => 'h-1'],
            'a start entry without its when' => function (array &$s) {
                unset($s['characters'][0]['dialogue']['start'][0]['when']);
            },
            'a start naming a line the dialogue lacks' => fn(array &$s) =>
                $s['characters'][0]['dialogue']['start'][2]['line'] = 'nowhere',
            'a start entry with another key' => fn(array &$s) => $s['characters'][0]['dialogue']['start'][2]['say'] = 'Hi',
            'an empty start list' => fn(array &$s) => $s['characters'][0]['dialogue']['start'] = [],
            'a start with a rule condition' => fn(array &$s) =>
                $s['characters'][0]['dialogue']['start'][0]['when'] = ['rule' => 'hr-security'],
            'a from that is not a list' => fn(array &$s) => $s['houserules'][1]['from'] = ['rule' => 'hr-security'],
            'a from naming a rule the room lacks' => fn(array &$s) => $s['houserules'][1]['from'] = [['rule' => 'hr-gone']],
            'a from naming a rule that has a from' => fn(array &$s) => $s['houserules'][1]['from'] = [['rule' => 'hr-no-return']],
            'a from with a role-play clearing' => fn(array &$s) =>
                $s['houserules'][1]['from'] = [['cleared' => 'roleplay:security:b']],
            'an until with a rule condition' => fn(array &$s) => $s['houserules'][1]['until'] = [['rule' => 'hr-security']],
            'screens as a list' => fn(array &$s) => $s['screens'] = [['text' => 'Hi']],
            'a screen name that is not a name' => fn(array &$s) => $s['screens'] = ['Gate 7' => [['text' => 'Hi']]],
            'a screen colour' => fn(array &$s) => $s['screens']['gate7'][1]['color'] = 'gold',
            'a screen field it does not have' => fn(array &$s) => $s['screens']['gate7'][1]['blink'] = true,
            'a screen text of 81 characters' => fn(array &$s) => $s['screens']['gate7'][1]['text'] = str_repeat('a', 81),
            'a sheet of seven lines' => fn(array &$s) => $s['screens']['gate7'][0]['lines'] = array_fill(0, 7, 'Line'),
            'a screen whose last entry has a when' => fn(array &$s) =>
                $s['screens']['gate7'][1]['when'] = ['object' => 'h-1'],
            'a screen font' => fn(array &$s) => $s['screens']['gate7'][1]['font'] = 'serif',
            'a screen text height of 0' => fn(array &$s) => $s['screens']['gate7'][1]['textheight'] = 0,
        ];
        foreach ($broken as $case => $mutate) {
            $scene = self::airport_round_scene();
            $mutate($scene);
            $this->assertNotEmpty(scene_validator::validate($scene), $case);
        }
        // A string start is still a line id, as before.
        $scene = self::airport_round_scene();
        $scene['characters'][0]['dialogue']['start'] = 'hello';
        $this->assertSame([], scene_validator::validate($scene));
    }

    /**
     * A scene's screens in an installed pack room name the room's own screens (the airport's gate7 is one; gate99 is
     * not); in a room whose screens are not known here (a preset) only their shape is checked.
     */
    public function test_screens_name_the_rooms_screens(): void {
        $def = environment_registry::get_pack_room('vrroom', 'airport');
        $this->assertNotNull($def);
        $this->assertContains('gate7', array_column($def['screens'], 'name'));
        $scene = self::airport_round_scene();
        $scene['environment'] = ['type' => 'pack', 'pack' => 'vrroom', 'room' => 'airport', 'sky' => '#20242a',
            'lights' => [], 'bounds' => $def['bounds']];
        $this->assertSame([], scene_validator::validate($scene));
        $scene['screens']['gate99'] = [['text' => 'Closed']];
        $this->assertContains('screens.gate99: the room has no screen of that name', scene_validator::validate($scene));
        $preset = self::airport_round_scene();
        $preset['screens']['gate99'] = [['text' => 'Closed']];
        $this->assertSame([], scene_validator::validate($preset));
    }

    /**
     * A person who gives a tour of the scene: two stops, a line said between them, a question waited for.
     *
     * @return array the character
     */
    private static function guide(): array {
        return ['id' => 'c-guide', 'name' => 'Guide', 'place' => ['position' => [0, 0, 5], 'yaw' => 180],
            'tour' => ['along' => 'taken', 'stops' => [['line' => 's1'], ['line' => 's2', 'at' => [-3.2, 0, -4.5]]]],
            'dialogue' => ['start' => 'hello', 'lines' => [
                'hello' => ['text' => 'Welcome.', 'replies' => [['text' => 'Show me round', 'next' => 's1']]],
                's1' => ['text' => 'What do you see?', 'gesture' => 'point', 'point' => 'z-1', 'replies' => [
                    ['text' => 'A suitcase.', 'next' => 'yes', 'when' => ['objective' => 'q1']],
                    ['text' => 'A bed.', 'next' => 'no']]],
                'yes' => ['text' => 'Yes!', 'replies' => [['text' => 'Next', 'next' => 's2']]],
                'no' => ['text' => 'Look again.', 'replies' => [['text' => 'OK', 'next' => 's1']]],
                's2' => ['text' => 'That is all.', 'replies' => [['text' => 'Thank you', 'end' => 'Tour_done']]],
            ]]];
    }

    /**
     * A guided tour (tours) holds together on saving: a known way to go along, 1 to 12 stops, each a line of the guide's own
     * that no other stop uses, each leading to the next by its first replies and the last one to an ending.
     */
    public function test_a_guided_tour(): void {
        $scene = self::valid_scene();
        $scene['characters'] = [self::guide()];
        $this->assertSame([], scene_validator::validate($scene));

        $where = 'characters[0]';
        $error = fn(string $key, array $a): string => get_string(
            'scenecheck_tour_' . $key,
            'mod_vrroom',
            (object)(['where' => $where] + $a)
        );
        $along = $error('along', ['list' => 'own, taken, stay']);
        $stops = $error('stops', ['max' => 12]);
        $next = $error('stop_next', ['line' => 's1', 'next' => 's2', 'max' => 3]);
        $end = $error('stop_end', ['line' => 's2', 'max' => 3]);
        $second = $error('stop_line', ['stop' => 1]);
        $place = $error('stop_at', ['stop' => 1]);
        $cases = [
            'no way to go along' => [fn(&$c) => $c['tour']['along'] = null, [$along]],
            'an unknown way' => [fn(&$c) => $c['tour']['along'] = 'carried', [$along]],
            'no stops' => [fn(&$c) => $c['tour']['stops'] = [], [$stops]],
            'stops by name' => [fn(&$c) => $c['tour']['stops'] = ['a' => ['line' => 's1']], [$stops]],
            'too many stops' => [fn(&$c) => $c['tour']['stops'] = array_fill(0, 13, ['line' => 's1']), [$stops]],
            'a line that is not there' => [fn(&$c) => $c['tour']['stops'][1]['line'] = 'gone', [$second]],
            'a line used twice' => [fn(&$c) => $c['tour']['stops'][1]['line'] = 's1', null],
            'a bad place' => [fn(&$c) => $c['tour']['stops'][1]['at'] = [1, 'x', 2], [$place]],
            'a place far away' => [fn(&$c) => $c['tour']['stops'][1]['at'] = [1, 0, 2000], [$place]],
            'the first reply leads elsewhere' => [
                fn(&$c) => $c['dialogue']['lines']['s1']['replies'] = array_reverse($c['dialogue']['lines']['s1']['replies']),
                [$next],
            ],
            'a stop with no reply' => [function (&$c) {
                unset($c['dialogue']['lines']['s2']['replies']);
            }, [$end]],
            'the last stop leads on' => [
                fn(&$c) => $c['dialogue']['lines']['s2']['replies'][0] = ['text' => 'Again', 'next' => 's1'], [$end]],
        ];
        foreach ($cases as $case => [$change, $expected]) {
            $guide = self::guide();
            $change($guide);
            $scene['characters'] = [$guide];
            $errors = scene_validator::validate($scene);
            if ($expected === null) {
                $this->assertNotEmpty($errors, $case);
            } else {
                $this->assertSame($expected, $errors, $case);
            }
        }

        // At most 3 lines between two stops.
        foreach ([3 => [], 4 => [$next]] as $between => $expected) {
            $guide = self::guide();
            for ($n = 2; $n <= $between; $n++) {
                $guide['dialogue']['lines']['yes' . $n] = ['text' => 'And.', 'replies' => [
                    ['text' => 'Next', 'next' => $n === $between ? 's2' : 'yes' . ($n + 1)]]];
            }
            $guide['dialogue']['lines']['yes']['replies'][0]['next'] = 'yes2';
            $scene['characters'] = [$guide];
            $this->assertSame($expected, scene_validator::validate($scene), "{$between} lines between");
        }
    }

    /**
     * A tour with several ways (a choice of language), a guide who runs, one who begins on arrival, and one who stays at the end.
     */
    public function test_a_guided_tour_with_ways(): void {
        $scene = self::valid_scene();
        $ways = self::guide();
        $ways['tour'] = ['along' => 'stay', 'pace' => 'run', 'begins' => 'arrival', 'after' => 'stay',
            'ways' => [['stops' => $ways['tour']['stops']], ['stops' => [['line' => 'j1'], ['line' => 'j2']]]]];
        $ways['dialogue']['lines']['hello']['replies'][] = ['text' => '日本語', 'next' => 'j1'];
        $ways['dialogue']['lines'] += [
            'j1' => ['text' => 'これは？', 'replies' => [['text' => 'かばん', 'next' => 'jyes']]],
            'jyes' => ['text' => 'はい！', 'replies' => [['text' => 'つぎ', 'next' => 'j2']]],
            'j2' => ['text' => 'おわり。', 'replies' => [['text' => 'ありがとう', 'end' => 'Tour_done']]],
        ];
        $error = fn(string $key, array $a): string => get_string(
            'scenecheck_tour_' . $key,
            'mod_vrroom',
            (object)(['where' => 'characters[0]'] + $a)
        );
        $way = fn(string $text, int $n): string => str_replace('tour.stops', "tour.ways[{$n}].stops", $text);
        $shape = $error('ways', ['max' => 4]);
        $cases = [
            'as it is' => [fn(&$c) => null, []],
            'walking' => [fn(&$c) => $c['tour']['pace'] = 'walk', []],
            'an unknown pace' => [fn(&$c) => $c['tour']['pace'] = 'gallop', [$error('pace', ['list' => 'walk, run'])]],
            'an unknown beginning' => [fn(&$c) => $c['tour']['begins'] = true, [$error('begins', ['list' => 'arrival'])]],
            'an unknown end' => [fn(&$c) => $c['tour']['after'] = 'sleep', [$error('after', ['list' => 'stay'])]],
            'stops of its own too' => [fn(&$c) => $c['tour']['stops'] = [['line' => 's1']], [$shape]],
            'one way' => [fn(&$c) => array_pop($c['tour']['ways']), [$shape]],
            'five ways' => [fn(&$c) => $c['tour']['ways'] = array_fill(0, 5, ['stops' => [['line' => 's1']]]), [$shape]],
            'a way without stops' => [
                fn(&$c) => $c['tour']['ways'][1] = [],
                [$way($error('stops', ['max' => 12]), 1)],
            ],
            'a line that is not there' => [
                fn(&$c) => $c['tour']['ways'][1]['stops'][1]['line'] = 'gone',
                [$way($error('stop_line', ['stop' => 1]), 1)],
            ],
            'one way leads into the other' => [
                fn(&$c) => $c['dialogue']['lines']['jyes']['replies'][0]['next'] = 's2',
                [$error('stop_next', ['line' => 'j1', 'next' => 'j2', 'max' => 3])],
            ],
            'a line on both ways' => [function (&$c) {
                $c['tour']['ways'][0]['stops'] = [['line' => 's2']];
                $c['tour']['ways'][1]['stops'] = [['line' => 'j2']];
                foreach (['s2', 'j2'] as $line) {
                    $c['dialogue']['lines'][$line]['replies'] = [['text' => 'Next', 'next' => 'last']];
                }
                $c['dialogue']['lines']['last'] = ['text' => 'Bye.', 'replies' => [['text' => 'Bye', 'end' => 'Tour_done']]];
            }, [$error('ways_line', ['line' => 'last'])]],
        ];
        foreach ($cases as $case => [$change, $expected]) {
            $guide = $ways;
            $change($guide);
            $scene['characters'] = [$guide];
            $this->assertSame($expected, scene_validator::validate($scene), $case);
        }
    }

    /**
     * Another person's line is no stop: a tour runs through the guide's own conversation only.
     */
    public function test_a_tour_of_another_persons_line(): void {
        $scene = self::valid_scene();
        $guide = self::guide();
        $guide['tour']['stops'][1]['line'] = 'theirs';
        $guide['dialogue']['lines']['yes']['replies'][0]['next'] = 's2';
        $scene['characters'] = [$guide, ['id' => 'c-other', 'name' => 'Other', 'place' => ['position' => [2, 0, 5]],
            'dialogue' => ['start' => 'theirs', 'lines' => ['theirs' => ['text' => 'Hi.', 'replies' => [
                ['text' => 'Bye', 'end' => 'done']]]]]]];
        $this->assertContains(
            get_string('scenecheck_tour_stop_line', 'mod_vrroom', (object)['where' => 'characters[0]', 'stop' => 1]),
            scene_validator::validate($scene)
        );
    }

    /**
     * Somebody without a conversation is only there to be seen, with a line in passing or none. A conversation that is there
     * must still be one, and somebody who talks with the AI needs one to fall back on.
     */
    public function test_a_silent_person(): void {
        $scene = self::valid_scene();
        $jogger = ['id' => 'c-jogger', 'name' => 'Jogger', 'place' => ['position' => [0, 0, 5], 'yaw' => 0]];
        $most = str_repeat('é', scene_validator::MAX_PASSING);
        foreach ([[], ['passing' => 'I must go!'], ['passing' => $most]] as $more) {
            $scene['characters'] = [$jogger + $more];
            $this->assertSame([], scene_validator::validate($scene), json_encode($more));
        }
        $this->assertTrue(room_characters::is_silent($jogger + ['ai' => ['enabled' => false]]));
        $this->assertFalse(room_characters::is_silent($jogger + ['ai' => ['enabled' => true]]));
        $passing = get_string(
            'scenecheck_passing',
            'mod_vrroom',
            (object)['where' => 'characters[0]', 'max' => scene_validator::MAX_PASSING]
        );
        $talk = ['dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'Hello.']]]];
        $wrong = [
            'too long' => ['passing' => $most . 'x'],
            'empty' => ['passing' => ' '],
            'two lines' => ['passing' => "I must\ngo!"],
            'no text' => ['passing' => ['I must go!']],
            'nothing' => ['passing' => null],
            'with a conversation' => $talk + ['passing' => 'I must go!'],
        ];
        foreach ($wrong as $case => $more) {
            $scene['characters'] = [$jogger + $more];
            $this->assertSame([$passing], scene_validator::validate($scene), $case);
        }
        $dialogue = get_string(
            'scenecheck_dialogue_lines_most_start',
            'mod_vrroom',
            (object)['where' => 'characters[0]', 'max' => scene_validator::MAX_LINES]
        );
        foreach ([null, [], 'Hello.', ['start' => 'a', 'lines' => []]] as $broken) {
            $scene['characters'] = [$jogger + ['dialogue' => $broken]];
            $this->assertContains($dialogue, scene_validator::validate($scene), json_encode($broken));
        }
        $scene['characters'] = [$jogger + ['ai' => ['enabled' => true]]];
        $this->assertContains($dialogue, scene_validator::validate($scene));
        // No tour without lines to stop at.
        $scene['characters'] = [$jogger + ['tour' => ['along' => 'own', 'stops' => [['line' => 'a']]]]];
        $this->assertContains(
            get_string('scenecheck_tour_stop_line', 'mod_vrroom', (object)['where' => 'characters[0]', 'stop' => 0]),
            scene_validator::validate($scene)
        );
    }

    /**
     * What a walker does at the points of the round: an act or a gesture made at nobody, a look at something of the same room
     * or at a spot, and a pause.
     */
    public function test_what_a_walker_does_at_each_point(): void {
        $scene = self::valid_scene();
        $other = ['id' => 'c-other', 'name' => 'Other', 'place' => ['position' => [2, 0, 5]]];
        $walker = fn($stops): array => [['id' => 'c-lamps', 'name' => 'Theano', 'place' => ['position' => [0, 0, 5]],
            'routine' => ['kind' => 'patrol', 'points' => [[0, 0, 5], [3, 0, 8], [0, 0, 8]], 'pause' => 6,
                'stops' => $stops]], $other];
        $right = [
            'none' => [],
            'fewer than points' => [null, ['do' => 'reach', 'look' => 'h-1', 'pause' => 8]],
            'a person, a zone, a spot' => [['look' => 'c-other'], ['look' => 'z-1'], ['look' => [3, 1.5, -4]]],
            'the shortest and the longest pause' => [['pause' => 0], ['pause' => scene_validator::MAX_PAUSE]],
        ];
        foreach (array_merge(scene_validator::ROUND_ACTS, scene_validator::ROUND_GESTURES) as $act) {
            $right[$act] = [['do' => $act]];
        }
        foreach ($right as $case => $stops) {
            $scene['characters'] = $walker($stops);
            $this->assertSame([], scene_validator::validate($scene), $case);
        }
        $list = implode(', ', array_merge(scene_validator::ROUND_ACTS, scene_validator::ROUND_GESTURES));
        $where = ['where' => 'characters[0]', 'stop' => 1];
        $shape = get_string('scenecheck_routine_stops', 'mod_vrroom', 'characters[0]');
        $do = get_string('scenecheck_routine_stop_do', 'mod_vrroom', (object)($where + ['list' => $list]));
        $look = get_string('scenecheck_routine_stop_look', 'mod_vrroom', (object)$where);
        $pause = get_string(
            'scenecheck_routine_stop_pause',
            'mod_vrroom',
            (object)($where + ['max' => scene_validator::MAX_PAUSE])
        );
        $wrong = [
            'more than points' => [[null, null, null, null], $shape],
            'no list' => [['a' => ['do' => 'reach']], $shape],
            'a word' => ['reach', $shape],
            'an entry that is a word' => [[null, 'reach'], $shape],
            'an unknown key' => [[null, ['do' => 'reach', 'say' => 'Hi']], $shape],
            'an unknown act' => [[null, ['do' => 'dance']], $do],
            'a gesture made at something' => [[null, ['do' => 'point']], $do],
            'an act that is no word' => [[null, ['do' => ['reach']]], $do],
            'an id the room lacks' => [[null, ['look' => 'lamp-nowhere']], $look],
            'the walker' => [[null, ['look' => 'c-lamps']], $look],
            'two numbers' => [[null, ['look' => [1, 2]]], $look],
            'far away' => [[null, ['look' => [1, 2, 5000]]], $look],
            'too long a pause' => [[null, ['pause' => 121]], $pause],
            'a pause below nothing' => [[null, ['pause' => -1]], $pause],
            'a pause in words' => [[null, ['pause' => '5']], $pause],
        ];
        foreach ($wrong as $case => [$stops, $message]) {
            $scene['characters'] = $walker($stops);
            $this->assertSame([$message], scene_validator::validate($scene), $case);
        }
        // Somebody who stands has no points for them.
        $scene['characters'] = $walker([['do' => 'reach']]);
        $scene['characters'][0]['routine'] = ['kind' => 'stand', 'stops' => [['do' => 'reach']]];
        $this->assertSame([$shape], scene_validator::validate($scene));
    }

    /**
     * An act of a newer version is left out of a round that comes in; the rest of that point stays.
     */
    public function test_an_unknown_act_of_a_round_is_dropped(): void {
        $stops = [['do' => 'juggle', 'pause' => 3], ['do' => 'juggle'], null, ['do' => 'wipe', 'look' => 'h-1']];
        [$scene, $unknown] = actions::drop_unknown(['characters' => [['id' => 'c-a', 'routine' => ['kind' => 'patrol',
            'points' => [], 'stops' => $stops]], ['id' => 'c-b']]]);
        $this->assertSame(['juggle'], $unknown);
        $this->assertSame(
            [['pause' => 3], null, null, ['do' => 'wipe', 'look' => 'h-1']],
            $scene['characters'][0]['routine']['stops']
        );
    }
}
