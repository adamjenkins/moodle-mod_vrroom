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
 * The places of a room a character can direct someone to (DESIGN-directions): what may be pointed at by id, what a scene
 * says of them, and the targets of find-it tasks, which nobody points out. The browser works out the list itself
 * (vrroomruntime_builtin/places); this is the server's side of the same rules.
 *
 * A scene's own word on its places is optional: "places": [{id, name} or {id, hide: true}].
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_places {
    /** @var int Longest name of a place, in characters. */
    public const MAX_NAME = 60;

    /**
     * The ids of a scene that can be pointed at: its zones, things and people.
     *
     * @param array $scene The scene document.
     * @return array id => true
     */
    public static function pointable(array $scene): array {
        $ids = [];
        foreach (['zones', 'interactables', 'characters'] as $list) {
            foreach (is_array($scene[$list] ?? null) ? $scene[$list] : [] as $entry) {
                if (is_array($entry) && is_string($entry['id'] ?? null)) {
                    $ids[$entry['id']] = true;
                }
            }
        }
        return $ids;
    }

    /**
     * Check a scene's own places.
     *
     * @param mixed $places The scene's places.
     * @param array $pointable The ids a place may have (pointable()).
     * @param array $errors Errors, appended to.
     */
    public static function check($places, array $pointable, array &$errors): void {
        $ok = is_array($places) && array_is_list($places);
        $seen = [];
        foreach ($ok ? $places : [] as $place) {
            $id = is_array($place) ? ($place['id'] ?? null) : null;
            $ok = $ok && is_string($id) && isset($pointable[$id]) && !isset($seen[$id])
                && !array_diff(array_keys($place), ['id', 'name', 'hide'])
                && is_bool($place['hide'] ?? false)
                && is_string($place['name'] ?? '') && \core_text::strlen($place['name'] ?? '') <= self::MAX_NAME;
            if (!$ok) {
                break;
            }
            $seen[$id] = true;
        }
        if (!$ok) {
            $errors[] = get_string('scenecheck_places', 'mod_vrroom', self::MAX_NAME);
        }
    }

    /**
     * The things of the find-it tasks not done yet: the target of a task to interact with one, the targets of one to
     * collect some. A character that pointed at one would give the answer away.
     *
     * @param array $graph The task graph.
     * @param string[] $completed The ids of the tasks done.
     * @return array id => true
     */
    public static function find_targets(array $graph, array $completed): array {
        $targets = [];
        foreach (is_array($graph['objectives'] ?? null) ? $graph['objectives'] : [] as $objective) {
            if (!is_array($objective) || in_array((string)($objective['id'] ?? ''), array_map('strval', $completed), true)) {
                continue;
            }
            $named = match ($objective['type'] ?? null) {
                'interact' => [$objective['target'] ?? null],
                'collect' => is_array($objective['targets'] ?? null) ? $objective['targets'] : [],
                default => [],
            };
            foreach (array_filter($named, 'is_string') as $id) {
                $targets[$id] = true;
            }
        }
        return $targets;
    }

    /**
     * What a character may point at in its scene: not itself, nothing the scene leaves out, hides or has in a find-it task
     * not done yet (a person may be pointed at even then), nor somebody who does not talk, nor a house rule's zone the scene
     * gives no name as a place.
     *
     * @param array $scene The scene document.
     * @param array $graph The task graph.
     * @param string $characterid The character.
     * @param string[] $completed The ids of the tasks done.
     * @param string[] $hidden The ids hidden now.
     * @return string[] Ids.
     */
    public static function ids_for(array $scene, array $graph, string $characterid, array $completed, array $hidden): array {
        $people = array_fill_keys(array_column(room_characters::of($scene), 'id'), true);
        $out = array_diff_key(self::find_targets($graph, $completed), $people);
        $out += array_fill_keys(array_map('strval', $hidden), true);
        $out[$characterid] = true;
        $silent = array_filter(room_characters::of($scene), [room_characters::class, 'is_silent']);
        $out += array_fill_keys(array_filter(array_column($silent, 'id'), 'is_string'), true);
        $named = [];
        foreach (is_array($scene['places'] ?? null) ? $scene['places'] : [] as $place) {
            if (!is_array($place) || !is_string($place['id'] ?? null)) {
                continue;
            }
            if (($place['hide'] ?? false) === true) {
                $out[$place['id']] = true;
            } else if (($place['name'] ?? '') !== '') {
                $named[$place['id']] = true;
            }
        }
        foreach (is_array($scene['houserules'] ?? null) ? $scene['houserules'] : [] as $rule) {
            if (is_array($rule) && is_string($rule['zone'] ?? null) && !isset($named[$rule['zone']])) {
                $out[$rule['zone']] = true;
            }
        }
        return array_map('strval', array_keys(array_diff_key(self::pointable($scene), $out)));
    }
}
