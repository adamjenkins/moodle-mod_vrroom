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
 * Every place in a scene document or a task graph that names an id: the registry the world import (renamed ids) and
 * restore (course module ids) follow, so that nothing that names a thing is left naming the old one.
 *
 * Each place is one line: [path, kind] or [path, kind, filter].
 * - path: keys from the document's top, separated by dots. "name[]" is each entry of the list at name; "*" is each value
 *   of an object (a scene's screens, by name); "*[]" each entry of each list of such an object.
 * - kind: what the id names. Scene things share one id space but are kept apart here, so a caller can follow each:
 *   zone, spawn (a start point), object (an interactable or prop), piece (an object, or one copy of a set: "id#n"),
 *   character, farspawn (a start point of the scene the same portal leads to), scene (a scene id), objective, rule (a
 *   task graph rule), houserule, meter, activity (a course module id), item (a thing a student carries,
 *   DESIGN-carry-and-show), cutscene (one of the activity's own cut scenes, DESIGN-cutscene-editor), label (a name
 *   the room shows, DESIGN-room-labels), place (a zone, thing or person that can be pointed at,
 *   DESIGN-directions), role (one of the graph's roles, DESIGN-shared-state), any (an id of any of these kinds, or a
 *   number: a random order's cards). "condition" is a condition tree
 *   (conditions.php): its atoms carry the kinds of ATOM_KINDS (an ending: ending).
 * - filter (optional): a function given the object holding the last key and its ancestors (root first, a list's entry
 *   after the list); the place counts only when it returns true (a trigger's id is a scene's only when its type is
 *   scene; a cut scene's "towards" is a person's id only when it is none of the script's marks).
 * A place a document does not have is skipped; nothing is ever added.
 *
 * To register a new place where an id lives (owner's contract, dev-docs mavr PARALLEL-BUILD-2026-12-14.md): add one line
 * to scene() or graph(), for example
 *     ['interactables[].carry.into', 'zone'],
 * and a new condition atom to ATOM_KINDS (['has' => 'object']); then add a case to tests/local/scene/id_paths_test.php.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class id_paths {
    /** @var string A scene document (vrroom-scene/1). */
    public const SCENE = 'scene';

    /** @var string A task graph (vrroom-graph/1). */
    public const GRAPH = 'graph';

    /** @var string The kind of a place that holds a condition tree. */
    public const CONDITION = 'condition';

    /** @var array The kind of id each condition atom names (atoms not listed, such as time, round and shuffle, name none). */
    public const ATOM_KINDS = [
        'ending' => 'ending',
        'object' => 'object',
        'objective' => 'objective',
        'activity' => 'activity',
        'rule' => 'houserule',
        'has' => 'item',
    ];

    /**
     * The places of a scene document.
     *
     * @return array[] [path, kind, ?filter]
     */
    public static function scene(): array {
        // What a cut scene's key names is a person's id unless it is the visitor or the guards (roles), or, where a mark
        // may be named too, one of the script's marks (start and post, and its own: a mark wins over a person).
        $roles = ['visitor', 'guards'];
        $person = fn(string $key): callable => fn(array $holder): bool => !in_array($holder[$key] ?? null, $roles, true);
        $notbuiltin = fn(array $reset): bool => !in_array($reset['cutscene'] ?? null, cutscene_script::BUILTINS, true);
        $personormark = fn(string $key): callable => function (array $holder, array $ancestors) use ($key): bool {
            $value = $holder[$key] ?? null;
            if (in_array($value, ['visitor', 'guards', 'start', 'post'], true)) {
                return false;
            }
            foreach (array_reverse($ancestors) as $ancestor) {
                if (is_array($ancestor['script'] ?? null)) {
                    $marks = $ancestor['script']['marks'] ?? [];
                    return !(is_array($marks) && is_string($value) && array_key_exists($value, $marks));
                }
            }
            return true;
        };
        return [
            // House rules.
            ['houserules[].zone', 'zone'],
            ['houserules[].enforcers[]', 'character'],
            ['houserules[].until[]', self::CONDITION],
            ['houserules[].from[]', self::CONDITION],
            ['houserules[].reset.landing', 'spawn'],
            // People's dialogue starts by condition, and the room's screens.
            ['characters[].dialogue.start[].when', self::CONDITION],
            ['screens.*[].when', self::CONDITION],
            // Things students carry and show (DESIGN-carry-and-show): the room's items, a reply that shows one, a reply
            // offered by condition.
            ['items[].id', 'item'],
            ['characters[].dialogue.lines.*.replies[].show', 'item'],
            ['characters[].dialogue.lines.*.replies[].when', self::CONDITION],
            // Cut scenes (DESIGN-cutscene-editor): the activity's own, a house rule's reset that shows one (not a built-in),
            // the people a script moves, cues, films, faces, stands beside and runs ways between, and the scene objects
            // its marks stand at. A mark at a room place ("spawn:yard") names the installed room's place, not the scene's.
            ['cutscenes[].id', 'cutscene'],
            ['houserules[].reset.cutscene', 'cutscene', $notbuiltin],
            ['cutscenes[].script.moves[].who', 'character', $person('who')],
            ['cutscenes[].script.cues[].who', 'character', $person('who')],
            ['cutscenes[].script.shots[].view.look.who', 'character', $person('who')],
            ['cutscenes[].script.moves[].face.towards', 'character', $personormark('towards')],
            ['cutscenes[].script.moves[].path[].beside', 'character', $personormark('beside')],
            ['cutscenes[].script.cues[].target', 'character', $personormark('target')],
            ['cutscenes[].script.dirs.*.from', 'character', $personormark('from')],
            ['cutscenes[].script.dirs.*.to', 'character', $personormark('to')],
            ['cutscenes[].script.marks.*.object', 'object'],
            // Room labels (DESIGN-room-labels): nothing names a label yet; registered so an import renames them.
            ['labels[].id', 'label'],
            // What things name.
            // What a line points at, and the scene's own word on its places (DESIGN-directions): a zone, thing or person.
            ['characters[].dialogue.lines.*.point', 'place'],
            // What a walker looks at on the round.
            ['characters[].routine.stops[].look', 'place'],
            ['places[].id', 'place'],
            // The thing or station that draws lightning.
            ['strikes.places[].thing', 'place'],
            ['interactables[].zone', 'zone'],
            ['interactables[].opens', 'object'],
            // An exhibit's goals: what must have happened first (the ending of a person's talk), and who says the hint.
            ['interactables[].goals[].asked', 'object'],
            ['interactables[].goals[].hint.by', 'character'],
            // What stands at a stop of a ride along a line while the ride is away.
            ['interactables[].line.stops[].gate', 'object'],
            // What changes with a handle.
            ['interactables[].handle.moves[].object', 'object'],
            // What a thing lies on, and where in the room something is done with the body.
            ['interactables[].with', 'object'],
            ['gestures[].zone', 'zone'],
            // What a hand is held out to, and the things whose shadows count.
            ['gestures[].at', 'place'],
            ['shadow.things[].object', 'object'],
            // What a tool works on and the sounds it makes, and what comes along a lane.
            ['interactables[].tool.on[]', 'object'],
            ['interactables[].tool.sound', 'object'],
            ['interactables[].tool.wrong', 'object'],
            ['lanes[].things[].object', 'object'],
            ['lanes[].sound', 'object'],
            // (A part of the room's own model stays as it is: only a thing's id is another one afterwards.)
            ['dark.glows[]', 'object'],
            ['lanes[].wrong', 'object'],
            // What an exhibit sets going.
            ['interactables[].drives[].object', 'object'],
            ['interactables[].physics.plate.opens[]', 'object'],
            ['props[].physics.plate.opens[]', 'object'],
            ['interactables[].target.scene', 'scene'],
            ['interactables[].target.spawn', 'farspawn'],
        ];
    }

    /**
     * The places of a task graph.
     *
     * @return array[] [path, kind, ?filter]
     */
    public static function graph(): array {
        $eventof = fn(string ...$types): callable => fn(array $on): bool => ($on['on'] ?? null) === 'event'
            && in_array($on['type'] ?? null, $types, true);
        // An event's id that names a thing of the rooms: any type but those that name something else (or none).
        $thing = fn(array $on): bool => ($on['on'] ?? null) === 'event'
            && !in_array(
                $on['type'] ?? null,
                ['scene', 'objective', 'rule', 'hint', 'question', 'activity', 'item', 'role'],
                true
            );
        return [
            ['hidden[]', 'object'],
            ['objectives[].zone', 'zone'],
            ['objectives[].scene', 'scene'],
            ['objectives[].target', 'object'],
            ['objectives[].targets[]', 'object'],
            ['objectives[].into', 'zone'],
            ['objectives[].steps[]', 'objective'],
            ['objectives[].unlock.after[]', 'objective'],
            ['objectives[].meter', 'meter'],
            ['rules[].on.objective', 'objective'],
            ['rules[].on.and[]', 'objective'],
            ['rules[].on.id', 'scene', $eventof('scene')],
            ['rules[].on.id', 'objective', $eventof('objective')],
            ['rules[].on.id', 'rule', $eventof('rule')],
            ['rules[].on.id', 'object', $thing],
            ['rules[].on.id', 'item', $eventof('item')],
            // A role taken (took_role): one of the graph's roles, whose ids an import keeps as they are.
            ['rules[].on.id', 'role', $eventof('role')],
            ['rules[].on.meter', 'meter'],
            ['rules[].on.object', 'piece'],
            ['rules[].on.zone', 'zone'],
            // What must hold for the rule to run at its trigger.
            ['rules[].when', self::CONDITION],
            ['rules[].actions[].target', 'object'],
            ['rules[].actions[].scene', 'scene'],
            ['rules[].actions[].objective', 'objective'],
            ['rules[].actions[].object', 'piece', fn(array $action): bool => ($action['object'] ?? null) !== 'carried'],
            ['rules[].actions[].meter', 'meter'],
            ['rules[].actions[].character', 'character'],
            // Whom a line is said to (a weather's "to" is a weather).
            ['rules[].actions[].to', 'character', fn(array $action): bool => ($action['do'] ?? null) === 'say'],
            // Somebody who comes or goes on foot: a start point, a zone or a person; and whose walk an action waits for.
            ['rules[].actions[].by', 'object'],
            ['rules[].actions[].after', 'character'],
            ['rules[].actions[].media', 'object'],
            ['rules[].actions[].item', 'item'],
            // What a start_again keeps, where it lists it one by one.
            ['rules[].actions[].keep.items[]', 'item'],
            ['rules[].actions[].keep.tasks[]', 'objective'],
            // What comes in a random order: a card's task, what is there while it is its turn, and what it names (a zone, a
            // thing, a person, an item, a meter or a task: which of them is not written).
            ['shuffles[].cards[].task', 'objective'],
            ['shuffles[].cards[].shows[]', 'any'],
            ['shuffles[].cards[].things.*', 'any'],
        ];
    }

    /**
     * A document with the ids of the kinds asked for replaced: each id (a string, or an activity's number) at a place of
     * that kind, and each atom of that kind in every condition, by what its function returns. Kinds not asked for, and
     * places the document lacks, are left exactly as they are.
     *
     * @param array $doc A scene document or task graph.
     * @param string $type self::SCENE or self::GRAPH.
     * @param callable[] $kinds kind => function (mixed $id): mixed
     * @return array The document.
     */
    public static function map(array $doc, string $type, array $kinds): array {
        $atom = function (array $atom) use ($kinds): array {
            $key = array_key_first($atom);
            $kind = self::ATOM_KINDS[$key] ?? null;
            if (count($atom) === 1 && $kind !== null && isset($kinds[$kind]) && self::is_id($atom[$key])) {
                $atom[$key] = $kinds[$kind]($atom[$key]);
            }
            return $atom;
        };
        foreach (self::places($type) as $place) {
            [$path, $kind] = $place;
            $filter = $place[2] ?? null;
            if ($kind === self::CONDITION) {
                $leaf = fn($condition) => scene_conditions::map_tree($condition, $atom);
            } else if (isset($kinds[$kind])) {
                $leaf = fn($id) => self::is_id($id) ? $kinds[$kind]($id) : $id;
            } else {
                continue;
            }
            $doc = self::walk($doc, explode('.', $path), $leaf, $filter);
        }
        return $doc;
    }

    /**
     * Every id of a document at a place of each kind (and in its conditions' atoms), as found: kind => [id...].
     *
     * @param array $doc A scene document or task graph.
     * @param string $type self::SCENE or self::GRAPH.
     * @return array kind => list of ids (an id twice when named twice)
     */
    public static function collect(array $doc, string $type): array {
        $found = [];
        $kinds = [];
        foreach (array_merge(self::kinds($type), array_values(self::ATOM_KINDS)) as $kind) {
            $kinds[$kind] = function ($id) use (&$found, $kind) {
                $found[$kind][] = $id;
                return $id;
            };
        }
        self::map($doc, $type, $kinds);
        return $found;
    }

    /**
     * The kinds of the places of a document (conditions aside).
     *
     * @param string $type self::SCENE or self::GRAPH.
     * @return string[]
     */
    public static function kinds(string $type): array {
        $kinds = array_column(self::places($type), 1);
        return array_values(array_unique(array_diff($kinds, [self::CONDITION])));
    }

    /**
     * The places of a document type.
     *
     * @param string $type self::SCENE or self::GRAPH.
     * @return array[]
     */
    private static function places(string $type): array {
        if ($type === self::SCENE) {
            return self::scene();
        }
        if ($type === self::GRAPH) {
            return self::graph();
        }
        throw new \coding_exception('Unknown document type ' . $type);
    }

    /**
     * Follow a path (as the registry writes it) down a value and replace what is at its end.
     *
     * @param mixed $node The value.
     * @param string[] $segments The path left.
     * @param callable $leaf Gives the new value of what is at the end.
     * @param callable|null $filter Given the object holding the last key and its ancestors: whether the place counts.
     * @param array $ancestors The arrays from the document's root down to $node's parent, root first (a list's entry
     *     comes after the list).
     * @return mixed The value.
     */
    public static function walk($node, array $segments, callable $leaf, ?callable $filter = null, array $ancestors = []) {
        if (!$segments) {
            return $leaf($node);
        }
        if (!is_array($node)) {
            return $node;
        }
        $segment = array_shift($segments);
        $islist = str_ends_with($segment, '[]');
        $key = $islist ? substr($segment, 0, -2) : $segment;
        if ($key === '*') {
            // Each value of an object (never of a list).
            $keys = $node !== [] && !array_is_list($node) ? array_keys($node) : [];
        } else {
            $keys = !array_is_list($node) && array_key_exists($key, $node) ? [$key] : [];
        }
        if (!$segments && $filter !== null && $keys && !$filter($node, $ancestors)) {
            return $node;
        }
        $down = [...$ancestors, $node];
        foreach ($keys as $k) {
            $child = $node[$k];
            if ($islist) {
                if (!is_array($child) || !array_is_list($child)) {
                    continue;
                }
                $list = $child;
                foreach ($list as $j => $entry) {
                    $child[$j] = self::walk($entry, $segments, $leaf, $filter, [...$down, $list]);
                }
            } else {
                $child = self::walk($child, $segments, $leaf, $filter, $down);
            }
            $node[$k] = $child;
        }
        return $node;
    }

    /**
     * Whether a value can be an id here: a string, or a whole number (an activity's course module id).
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_id($value): bool {
        return is_string($value) || is_int($value);
    }
}
