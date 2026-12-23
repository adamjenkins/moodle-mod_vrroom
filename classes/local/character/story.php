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

namespace mod_vrroom\local\character;

use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\attempt\event_store;
use mod_vrroom\local\graph\evaluator;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\scene\counted;
use mod_vrroom\local\scene\room_characters;
use mod_vrroom\local\scene\room_items;

/**
 * Where a student is in the story of an attempt, for a character that talks with them: what is done, what they carry, whom
 * they have talked to, and for a guide (a character with `guide`) what comes next. All from the server's own record.
 *
 * The owner, 2026-12-23: "The characters in the story need to guide the user through. So the user doesn't have to do a massive
 * amount of detective work". With the drawing in his bag he had told a character "I have it", and it knew of nothing.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class story {
    /**
     * The story so far, as a character of the activity may use it. The texts are as the author wrote them (unformatted).
     *
     * @param int $vrroomid the activity
     * @param string $characterid the character
     * @param \stdClass $attempt the attempt (vrroom_attempts row), of this activity
     * @return array|null null when the character is not in the activity, else
     *     - guide: bool, whether the character is a guide;
     *     - done: string[], titles of the tasks done, the newest first;
     *     - carries: [['id' => , 'name' => , 'text' => ]], the items the student has;
     *     - met: [['name' => , 'ending' => ]], the other people talked with to an ending, the newest first, one entry each;
     *     - ending: string, the ending of the student's last talk with this character ('' for none);
     *     - next: the next open main task, for a guide only: ['title' => , 'target' => id or '', 'name' => its person, thing or
     *       place ('' when it has none), 'room' => its room's name, 'here' => in the character's own room, 'self' => with this
     *       very character]; null when there is none, or for others;
     *     - guides: string[], names of the guides in the character's room, itself left out;
     *     - waits: bool, whether the character's own goal belongs to a task that is still locked: reached now, it would not count.
     */
    public static function for_character(int $vrroomid, string $characterid, \stdClass $attempt): ?array {
        $scenes = instance_manager::get_scenes($vrroomid);
        $people = [];
        foreach ($scenes as $scene) {
            foreach (room_characters::of($scene) as $character) {
                $people[(string)($character['id'] ?? '')] = $character + ['sceneid' => (string)($scene['id'] ?? '')];
            }
        }
        $me = $people[$characterid] ?? null;
        if ($me === null || (int)$attempt->vrroomid !== $vrroomid) {
            return null;
        }
        $graph = instance_manager::get_graph($vrroomid, (int)$attempt->graphversion);
        $listed = is_array($graph['objectives'] ?? null) ? $graph['objectives'] : [];
        $objectives = array_column(array_filter($listed, 'is_array'), null, 'id');
        $result = attempt_manager::evaluate($attempt);
        $status = fn(string $id): string => (string)($result->objectives[$id]['status'] ?? '');
        $events = event_store::get_events((int)$attempt->id);

        $guide = ($me['guide'] ?? false) === true;
        $guides = array_filter($people, fn($p, $id) => ($p['guide'] ?? false) === true && $p['sceneid'] === $me['sceneid']
            && (string)$id !== $characterid, ARRAY_FILTER_USE_BOTH);
        $goals = array_filter($objectives, fn($o) => ($o['target'] ?? null) === $characterid . '-goal');
        $states = array_map(fn($o) => $status((string)$o['id']), $goals);
        [$met, $ending] = self::met($events, $people, $characterid);
        return [
            'guide' => $guide,
            'done' => self::done((int)$attempt->id, $objectives, $result->completed_ids()),
            'carries' => self::carries($scenes, $result->items),
            'met' => $met,
            'ending' => $ending,
            'next' => $guide ? self::next($scenes, $people, $objectives, $status, $result->hidden, $me) : null,
            'guides' => array_values(array_map(fn($p) => (string)($p['name'] ?? ''), $guides)),
            'waits' => in_array(evaluator::OBJECTIVE_LOCKED, $states, true)
                && !in_array(evaluator::OBJECTIVE_AVAILABLE, $states, true),
        ];
    }

    /**
     * The titles of the tasks done, the newest first.
     *
     * @param int $attemptid
     * @param array $objectives id => objective of the graph
     * @param string[] $completed ids, in graph order
     * @return string[]
     */
    private static function done(int $attemptid, array $objectives, array $completed): array {
        global $DB;
        // The server's own record of each task as it was completed.
        $order = [];
        $conditions = ['attemptid' => $attemptid, 'verb' => 'completed', 'objecttype' => 'objective'];
        foreach ($DB->get_records('vrroom_events', $conditions, 'id ASC', 'id, objectid') as $row) {
            $order[(string)$row->objectid] = (int)$row->id;
        }
        // A number that was reached is no deed anybody would speak of.
        $ids = array_values(array_filter($completed, fn($id) => trim((string)($objectives[$id]['title'] ?? '')) !== ''
            && ($objectives[$id]['type'] ?? '') !== 'meter_reached'));
        // One without a record of its own (completed only now) is the newest; a stable sort keeps the graph's order else.
        usort($ids, fn($a, $b) => ($order[$a] ?? PHP_INT_MAX) <=> ($order[$b] ?? PHP_INT_MAX));
        return array_map(fn($id) => (string)$objectives[$id]['title'], array_reverse($ids));
    }

    /**
     * The items the student has.
     *
     * @param array $scenes
     * @param string[] $held ids
     * @return array[] {id, name, text}
     */
    private static function carries(array $scenes, array $held): array {
        $items = array_column(room_items::of_scenes($scenes), null, 'id');
        $out = [];
        foreach ($held as $id) {
            if (isset($items[$id])) {
                $out[] = ['id' => $id, 'name' => (string)($items[$id]['name'] ?? ''),
                    'text' => (string)($items[$id]['text'] ?? '')];
            }
        }
        return $out;
    }

    /**
     * Whom the student has talked with to an ending.
     *
     * @param array $events the attempt's events, oldest first
     * @param array $people id => character
     * @param string $characterid the character that asks
     * @return array{0: array[], 1: string} [[{name, ending}, newest first], the ending of the last talk with the character]
     */
    private static function met(array $events, array $people, string $characterid): array {
        $met = [];
        $own = '';
        foreach ($events as $event) {
            if (($event['verb'] ?? '') !== 'interacted' || ($event['type'] ?? '') !== 'object') {
                continue;
            }
            // An ending is "<character id>-<ending>", and an ending has no hyphen; a counted strategy has the same form.
            $at = strrpos((string)($event['id'] ?? ''), '-');
            $id = substr((string)$event['id'], 0, (int)$at);
            $ending = substr((string)$event['id'], (int)$at + 1);
            if (
                $at === false || !isset($people[$id]) || ($event['related'] ?? '') !== ''
                    || in_array($ending, counted::STRATEGIES, true)
            ) {
                continue;
            }
            if ($id === $characterid) {
                $own = $ending;
                continue;
            }
            if (($people[$id]['name'] ?? '') === ($people[$characterid]['name'] ?? '')) {
                // The same person in another room.
                continue;
            }
            unset($met[$id]);
            $met[$id] = ['name' => (string)($people[$id]['name'] ?? ''), 'ending' => $ending];
        }
        return [array_reverse(array_values($met)), $own];
    }

    /**
     * The next open main task: the first required one, in the author's order, that can be done now and is not hidden.
     *
     * @param array $scenes
     * @param array $people id => character with its sceneid
     * @param array $objectives id => objective
     * @param callable $status objective id => its status
     * @param string[] $hidden ids hidden now
     * @param array $me the character that asks
     * @return array|null {title, target, name, room, here, self}
     */
    private static function next(
        array $scenes,
        array $people,
        array $objectives,
        callable $status,
        array $hidden,
        array $me
    ): ?array {
        foreach ($objectives as $id => $objective) {
            if (
                ($objective['required'] ?? false) !== true || trim((string)($objective['title'] ?? '')) === ''
                    || in_array((string)$id, $hidden, true) || $status((string)$id) !== evaluator::OBJECTIVE_AVAILABLE
            ) {
                continue;
            }
            [$target, $name, $sceneid] = self::where($scenes, $people, $objective);
            $rooms = array_column($scenes, 'name', 'id');
            return ['title' => (string)$objective['title'], 'target' => $target, 'name' => $name,
                'room' => (string)($rooms[$sceneid] ?? ''), 'here' => $sceneid !== '' && $sceneid === $me['sceneid'],
                'self' => $target !== '' && $target === (string)$me['id']];
        }
        return null;
    }

    /**
     * The person, thing or place a task is done with.
     *
     * @param array $scenes
     * @param array $people id => character with its sceneid
     * @param array $objective
     * @return string[] [id, name, scene id], each '' when the task names none
     */
    private static function where(array $scenes, array $people, array $objective): array {
        $ids = array_merge([$objective['target'] ?? null, $objective['zone'] ?? null], (array)($objective['targets'] ?? []));
        foreach (array_filter($ids, fn($id) => is_string($id) && $id !== '') as $id) {
            $person = isset($people[$id]) ? $id : substr($id, 0, (int)strrpos($id, '-'));
            if (isset($people[$person])) {
                return [$person, (string)($people[$person]['name'] ?? ''), $people[$person]['sceneid']];
            }
            foreach ($scenes as $scene) {
                foreach (['interactables', 'zones'] as $list) {
                    foreach (is_array($scene[$list] ?? null) ? $scene[$list] : [] as $entry) {
                        if (is_array($entry) && ($entry['id'] ?? null) === $id) {
                            return [$id, (string)($entry['name'] ?? ''), (string)($scene['id'] ?? '')];
                        }
                    }
                }
            }
            // Nothing has that id: a machine's goal ("pizza-machine-goal-g3") is reached at the machine.
            foreach ($scenes as $scene) {
                foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $entry) {
                    if (is_array($entry) && ($entry['kind'] ?? '') === 'exhibit' && str_starts_with($id, $entry['id'] . '-goal-')) {
                        return [(string)$entry['id'], (string)($entry['name'] ?? ''), (string)($scene['id'] ?? '')];
                    }
                }
            }
        }
        return ['', '', ''];
    }
}
