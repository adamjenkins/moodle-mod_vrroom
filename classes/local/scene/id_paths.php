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
 *   DESIGN-carry-and-show). "condition" is a condition tree
 *   (conditions.php): its atoms carry the kinds of ATOM_KINDS (an ending: ending).
 * - filter (optional): a function given the object holding the last key; the place counts only when it returns true
 *   (a trigger's id is a scene's only when its type is scene).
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

    /** @var array The kind of id each condition atom names (atoms not listed, such as time and cleared, name none). */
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
            // What things name.
            ['interactables[].zone', 'zone'],
            ['interactables[].opens', 'object'],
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
            && !in_array($on['type'] ?? null, ['scene', 'objective', 'rule', 'hint', 'question', 'activity', 'item'], true);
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
            ['rules[].on.id', 'scene', $eventof('scene')],
            ['rules[].on.id', 'objective', $eventof('objective')],
            ['rules[].on.id', 'rule', $eventof('rule')],
            ['rules[].on.id', 'object', $thing],
            ['rules[].on.id', 'item', $eventof('item')],
            ['rules[].on.meter', 'meter'],
            ['rules[].on.object', 'piece'],
            ['rules[].on.zone', 'zone'],
            ['rules[].actions[].target', 'object'],
            ['rules[].actions[].objective', 'objective'],
            ['rules[].actions[].object', 'piece', fn(array $action): bool => ($action['object'] ?? null) !== 'carried'],
            ['rules[].actions[].meter', 'meter'],
            ['rules[].actions[].character', 'character'],
            ['rules[].actions[].media', 'object'],
            ['rules[].actions[].item', 'item'],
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
     * @param callable|null $filter Given the object holding the last key: whether the place counts.
     * @return mixed The value.
     */
    public static function walk($node, array $segments, callable $leaf, ?callable $filter = null) {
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
        if (!$segments && $filter !== null && $keys && !$filter($node)) {
            return $node;
        }
        foreach ($keys as $k) {
            $child = $node[$k];
            if ($islist) {
                if (!is_array($child) || !array_is_list($child)) {
                    continue;
                }
                foreach ($child as $j => $entry) {
                    $child[$j] = self::walk($entry, $segments, $leaf, $filter);
                }
            } else {
                $child = self::walk($child, $segments, $leaf, $filter);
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
