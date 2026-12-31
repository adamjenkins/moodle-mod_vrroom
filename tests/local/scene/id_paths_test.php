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
 * The registry of places where ids live (id_paths) and the condition walker (scene_conditions), run over every scene and
 * graph fixture of the plugin: unchanged by an identity mapping, and with every id renamed, no old id left at a place
 * the registry covers.
 *
 * tests/fixtures/stories/every-id-scene.json and every-id-graph.json hold an id at every registered place (the test
 * checks that each place finds one): a feature that registers a new place adds it there too.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(id_paths::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(scene_conditions::class)]
final class id_paths_test extends \basic_testcase {
    /**
     * Every fixture document: the hand-made ones with an id at every place, the showcase rooms' scenes and graphs
     * (rooms-2026-12-13), and the graph fixtures of the evaluator and the validator.
     *
     * @return array name => [type, document]
     */
    public static function documents(): array {
        $fixtures = __DIR__ . '/../../fixtures';
        $read = fn(string $file) => json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
        $docs = [
            'every-id-scene' => [id_paths::SCENE, $read("{$fixtures}/stories/every-id-scene.json")],
            'every-id-graph' => [id_paths::GRAPH, $read("{$fixtures}/stories/every-id-graph.json")],
        ];
        foreach (glob("{$fixtures}/rooms-2026-12-13/*.json") as $file) {
            $room = $read($file);
            $name = basename($file, '.json');
            $docs["{$name} graph"] = [id_paths::GRAPH, $room['graph']];
            foreach ($room['scenes'] as $i => $scene) {
                $docs["{$name} scene {$i}"] = [id_paths::SCENE, $scene['scene']];
            }
        }
        foreach (array_merge(glob("{$fixtures}/graph/*.json"), glob("{$fixtures}/graphvalidate/*.json")) as $file) {
            $case = $read($file);
            if (is_array($case['graph'] ?? null)) {
                $docs[basename(dirname($file)) . '/' . basename($file, '.json')] = [id_paths::GRAPH, $case['graph']];
            }
        }
        return $docs;
    }

    /**
     * Every kind a mapping can be asked for: the places' and the condition atoms'.
     *
     * @param string $type id_paths::SCENE or id_paths::GRAPH
     * @return string[]
     */
    private static function all_kinds(string $type): array {
        return array_values(array_unique(array_merge(id_paths::kinds($type), array_values(id_paths::ATOM_KINDS))));
    }

    /**
     * A renamed id: a string gets a prefix, an activity's number a large offset.
     *
     * @param mixed $id
     * @return mixed
     */
    private static function renamed($id) {
        return is_int($id) ? $id + 1000000 : 'renamed-' . $id;
    }

    /**
     * Whether an id is one renamed().
     *
     * @param mixed $id
     * @return bool
     */
    private static function is_renamed($id): bool {
        return is_int($id) ? $id >= 1000000 : str_starts_with((string)$id, 'renamed-');
    }

    /**
     * With every kind mapped to itself, a document is unchanged, byte for byte once encoded; so is a scene whose
     * condition atoms are each returned as they are.
     *
     * @param string $type id_paths::SCENE or id_paths::GRAPH
     * @param array $doc the document
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('documents')]
    public function test_identity_leaves_document_unchanged(string $type, array $doc): void {
        $same = array_fill_keys(self::all_kinds($type), fn($id) => $id);
        $mapped = id_paths::map($doc, $type, $same);
        $this->assertSame($doc, $mapped);
        $this->assertSame(json_encode($doc), json_encode($mapped));
        if ($type === id_paths::SCENE) {
            $this->assertSame($doc, scene_conditions::map($doc, fn(array $atom): array => $atom));
        }
    }

    /**
     * With every kind renamed, every id the registry finds is a renamed one, as many as before; nothing outside its
     * places changes.
     *
     * @param string $type id_paths::SCENE or id_paths::GRAPH
     * @param array $doc the document
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('documents')]
    public function test_rename_leaves_no_old_id(string $type, array $doc): void {
        $before = id_paths::collect($doc, $type);
        $rename = array_fill_keys(self::all_kinds($type), fn($id) => self::renamed($id));
        $mapped = id_paths::map($doc, $type, $rename);
        $after = id_paths::collect($mapped, $type);
        foreach ($before as $kind => $ids) {
            $this->assertSame(array_map(fn($id) => self::renamed($id), $ids), $after[$kind] ?? [], "kind {$kind}");
        }
        foreach ($after as $kind => $ids) {
            foreach ($ids as $id) {
                $this->assertTrue(self::is_renamed($id), "an old {$kind} id \"{$id}\" is left");
            }
        }
        // Mapped back, the document is as it was: only the registry's places were touched.
        $back = array_fill_keys(self::all_kinds($type), fn($id) => is_int($id) ? $id - 1000000 : substr($id, strlen('renamed-')));
        $this->assertSame($doc, id_paths::map($mapped, $type, $back));
    }

    /**
     * The hand-made fixtures hold an id at every registered place and every kind of condition atom, so the two tests
     * above cover each of them; and they find what they should.
     */
    public function test_every_place_has_a_case(): void {
        foreach ([id_paths::SCENE => 'every-id-scene', id_paths::GRAPH => 'every-id-graph'] as $type => $name) {
            [, $doc] = self::documents()[$name];
            $places = $type === id_paths::SCENE ? id_paths::scene() : id_paths::graph();
            foreach ($places as $place) {
                $found = [];
                id_paths::walk($doc, explode('.', $place[0]), function ($value) use (&$found) {
                    $found[] = $value;
                    return $value;
                }, $place[2] ?? null);
                $found = array_filter($found, fn($v) => $v !== null);
                $this->assertNotEmpty($found, "{$name}: no case for {$place[0]} ({$place[1]})");
            }
        }
        [, $scene] = self::documents()['every-id-scene'];
        $atoms = array_map(fn(array $atom) => array_key_first($atom), scene_conditions::atoms($scene));
        foreach (array_keys(id_paths::ATOM_KINDS) as $key) {
            $this->assertContains($key, $atoms, "every-id-scene: no condition atom {$key}");
        }
        $found = id_paths::collect($scene, id_paths::SCENE);
        // Activities at any depth and in every place: until, from (under not/all), dialogue starts (under any), screens.
        $this->assertSame([42, 43, 41, 44], $found['activity']);
        // Enforcers (3), then a cut scene's people: moves (2), cues (3), a view (1), and one each where a person or a
        // mark may be named (towards, beside, target, a way's from and to); never the visitor, the guards as a role, start,
        // post or a mark, even one named like a person ("guard"). And who says an exhibit's hint.
        $people = array_merge(array_fill(0, 7, 'guard'), array_fill(0, 8, 'guard-2'));
        $this->assertEqualsCanonicalizing($people, $found['character']);
        $this->assertContains('box', $found['object'], 'a mark at a scene object');
        // A cut scene's id and the reset that shows it; a built-in shown by a reset is not an id.
        $this->assertSame(['cs-helmet', 'cs-helmet'], $found['cutscene']);
        [, $graph] = self::documents()['every-id-graph'];
        $found = id_paths::collect($graph, id_paths::GRAPH);
        // The word "carried" is not an object's id; a set's copy keeps its number.
        $this->assertSame(['box#2', 'gate', 'box', 'gate'], $found['piece']);
        $this->assertSame(['hall-scene', 'hall-scene', 'hall-scene'], $found['scene']);
        $this->assertSame(['r-zone'], $found['rule']);
        // What a rule's condition names, at any depth.
        $this->assertContains('o-when', $found['objective']);
        $this->assertSame([45], $found['activity']);
        $this->assertSame(['guard-Yes'], $found['ending']);
        // The other tasks a rule waits for.
        $this->assertContains('o-and', $found['objective']);
        // Whom a line is said to is a person; a weather's "to" is no id.
        $this->assertContains('guard-2', $found['character']);
        $weather = ['rules' => [['id' => 'r', 'actions' => [['do' => 'weather', 'to' => 'guard-2']]]]];
        $this->assertArrayNotHasKey('character', id_paths::collect($weather, id_paths::GRAPH));
    }

    /**
     * A cut scene's mark named like a person of the scene: where a beat may name a mark or a person (towards, beside, a
     * cue's target, a way's ends) the mark wins and keeps its name when the person is renamed; the person's id
     * everywhere else in the script, and another person's, is renamed. A filter sees the holding object's ancestors.
     */
    public function test_cutscene_mark_named_like_a_person(): void {
        [, $scene] = self::documents()['every-id-scene'];
        $names = ['guard' => 'officer', 'guard-2' => 'chief'];
        $mapped = id_paths::map($scene, id_paths::SCENE, ['character' => fn($id) => $names[$id] ?? $id]);
        $script = $mapped['cutscenes'][0]['script'];
        $this->assertSame(['pegs', 'guard'], array_keys($script['marks']), 'mark names are not ids');
        $this->assertSame('guard', $script['moves'][1]['face']['towards'], 'towards the mark');
        $this->assertSame('chief', $script['moves'][0]['face']['towards'], 'towards the other person');
        $this->assertSame(['from' => 'chief', 'to' => 'guard'], $script['dirs']['across']);
        $this->assertSame(['from' => 'guard', 'to' => 'chief'], $script['dirs']['back']);
        $this->assertSame('visitor', $script['dirs']['topegs']['from']);
        $this->assertSame('officer', $script['moves'][2]['who'], 'the person who moves');
        $this->assertSame('chief', $script['moves'][2]['path'][0]['beside']);
        $this->assertSame('visitor', $script['moves'][1]['path'][1]['beside']);
        $this->assertSame(['pegs', 'chief'], [$script['cues'][0]['target'], $script['cues'][1]['target']]);
        $this->assertSame('officer', $script['shots'][0]['view']['look']['who']);
        $this->assertSame('start', $script['moves'][2]['face']['towards']);
        // Only the people changed.
        $back = id_paths::map($mapped, id_paths::SCENE, ['character' => fn($id) => array_flip($names)[$id] ?? $id]);
        $this->assertSame($scene, $back);
    }

    /**
     * Room labels: their ids are their own kind, renamed by an import and by nothing else.
     */
    public function test_labels(): void {
        [, $scene] = self::documents()['every-id-scene'];
        $found = id_paths::collect($scene, id_paths::SCENE);
        $this->assertSame(['checkin-sign', 'gate_7'], $found['label'] ?? null);
        $this->assertNotContains('gate_7', $found['object'] ?? []);
        $renamed = id_paths::map($scene, id_paths::SCENE, ['label' => fn($id) => 'new-' . $id]);
        $this->assertSame(['new-checkin-sign', 'new-gate_7'], array_column($renamed['labels'], 'id'));
        $this->assertSame(['Check-in', 'Gate 7'], array_column($renamed['labels'], 'text'));
        $untouched = id_paths::map($scene, id_paths::SCENE, ['object' => fn($id) => 'new-' . $id]);
        $this->assertSame(['checkin-sign', 'gate_7'], array_column($untouched['labels'], 'id'));
    }

    /**
     * Things students carry and show (DESIGN-carry-and-show): a room's items, a reply's show and its when (with a has
     * atom and an ending), and the graph's give, take and showed trigger name items; a showed item's id is not an
     * object's (bug, 2026-12-14: the registry took every event id not of a listed type for a thing of the rooms, so
     * renaming an object of the same name renamed the trigger's item too).
     */
    public function test_items(): void {
        [, $graph] = self::documents()['every-id-graph'];
        $found = id_paths::collect($graph, id_paths::GRAPH);
        $this->assertNotContains('boarding_pass', $found['object'] ?? [], 'a showed item taken for an object');
        // Shown, given and taken by the rule on it, held in another rule's condition, and kept when the room starts again.
        $this->assertSame(array_fill(0, 5, 'boarding_pass'), $found['item'] ?? null);
        [, $scene] = self::documents()['every-id-scene'];
        $found = id_paths::collect($scene, id_paths::SCENE);
        $this->assertSame(['boarding_pass', 'boarding_pass', 'boarding_pass'], $found['item'] ?? null);
        $this->assertContains('guard-Through', $found['ending']);
        $renamed = id_paths::map($graph, id_paths::GRAPH, ['item' => fn($id) => 'new_' . $id]);
        $rule = array_values(array_filter($renamed['rules'], fn($r) => $r['id'] === 'r-item'))[0];
        $this->assertSame('new_boarding_pass', $rule['on']['id']);
        $this->assertSame(['new_boarding_pass', 'new_boarding_pass'], array_column($rule['actions'], 'item'));
        $renamed = id_paths::map($graph, id_paths::GRAPH, ['object' => fn($id) => 'new_' . $id]);
        $rule = array_values(array_filter($renamed['rules'], fn($r) => $r['id'] === 'r-item'))[0];
        $this->assertSame('boarding_pass', $rule['on']['id']);
    }
    /**
     * A rule on a role taken (an event of type role) names a role of the graph, never a room thing, even when a thing
     * has the same id: a world added to an activity renames its things that clash, and the role's id went with them.
     */
    public function test_roles(): void {
        [, $graph] = self::documents()['every-id-graph'];
        $rule = fn(array $doc): array => array_values(array_filter($doc['rules'], fn($r) => $r['id'] === 'r-role'))[0];
        $renamed = id_paths::map($graph, id_paths::GRAPH, ['object' => fn($id) => 'new_' . $id]);
        $this->assertSame('box', $rule($renamed)['on']['id'], 'a role renamed as a room thing');
        $this->assertSame('new_box', $rule($renamed)['actions'][0]['media'], 'the thing itself is renamed');
        $found = id_paths::collect($graph, id_paths::GRAPH);
        $this->assertSame(['box'], $found['role'] ?? null);
        $renamed = id_paths::map($graph, id_paths::GRAPH, ['role' => fn($id) => 'new_' . $id]);
        $this->assertSame('new_box', $rule($renamed)['on']['id']);
    }

    /**
     * A person's goal lists and last lines name lines of their own conversation, whose ids an import never changes: with
     * every id renamed they stay as they are.
     */
    public function test_goal_lists_stay(): void {
        $ai = [
            'enabled' => true,
            'goals' => [['id' => 'g1', 'text' => 'Asks where the box is'], ['id' => 'g2', 'text' => 'Waves', 'opening' => 'l2']],
            'closing' => [['text' => 'In the yard.', 'opening' => 'l2']],
        ];
        $scene = ['characters' => [['id' => 'l2', 'ai' => $ai,
            'dialogue' => ['start' => 'l2', 'lines' => ['l2' => ['text' => 'Hello.', 'point' => 'box']]]]]];
        $kinds = array_fill_keys(self::all_kinds(id_paths::SCENE), fn($id) => self::renamed($id));
        $renamed = id_paths::map($scene, id_paths::SCENE, $kinds);
        $this->assertSame('renamed-box', $renamed['characters'][0]['dialogue']['lines']['l2']['point']);
        $this->assertArrayHasKey('l2', $renamed['characters'][0]['dialogue']['lines']);
        $this->assertSame($ai, $renamed['characters'][0]['ai']);
    }
}
