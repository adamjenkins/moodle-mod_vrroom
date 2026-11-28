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
 * A room's role-play places as an activity edits them.
 *
 * A room (a pack room or a room package) may declare role-play pairs: two places where two people stand to talk,
 * each with a role ({name, a, b, roles}; environment_registry check_roleplay()). An activity may move, re-word, add
 * and remove them in the room editor without changing the room: the scene then holds its own list, `roleplaces`,
 * one entry per place:
 *
 *     {id, pair, side: 'a'|'b', position, yaw, staff?, name?, prompt?}
 *
 * `name` and `prompt` are the teacher's own text of that place's role. They are stored only when they differ from the
 * room's, so an untouched role keeps the room's translated text in every language. A scene without `roleplaces` uses
 * the room's own pairs, and a list that equals the room's is not stored (normalise()): "Reset to the room's own
 * places" is simply the room's list. Pairs keep the room's names, so a character standing at
 * "roleplay:<pair>:<side>" stays with its place.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class roleplaces {
    /** @var float How near two positions count as the same (m). */
    private const SAME_PLACE = 0.005;

    /** @var float How near two yaws count as the same (degrees). */
    private const SAME_YAW = 0.05;

    /**
     * The id of a place: rp-<pair>-<side>.
     *
     * @param string $pair The pair's name.
     * @param string $side a or b.
     * @return string
     */
    public static function id(string $pair, string $side): string {
        return 'rp-' . str_replace('_', '-', $pair) . '-' . $side;
    }

    /**
     * The room's own places, as the editor shows them: one per side of each pair, with the role's display text.
     *
     * @param array $roleplay The room's pairs (environment_registry: display text).
     * @return array list of places
     */
    public static function from_room(array $roleplay): array {
        $places = [];
        foreach ($roleplay as $pair) {
            foreach (['a' => 0, 'b' => 1] as $side => $r) {
                if (!isset($pair[$side]['position'])) {
                    continue;
                }
                $role = $pair['roles'][$r] ?? null;
                $places[] = [
                    'id' => self::id((string)$pair['name'], $side),
                    'pair' => (string)$pair['name'],
                    'side' => $side,
                    'position' => array_map(fn($v) => round((float)$v, 3), $pair[$side]['position']),
                    'yaw' => round((float)($pair[$side]['yaw'] ?? 0), 1),
                    'staff' => !empty($pair[$side]['staff']),
                    'name' => is_array($role) ? (string)($role['name'] ?? '') : '',
                    'prompt' => is_array($role) ? (string)($role['prompt'] ?? '') : '',
                ];
            }
        }
        return $places;
    }

    /**
     * What a scene stores of an edited list: nothing (null) when it is the room's own; else each place with its text
     * only where the teacher changed it.
     *
     * @param array $places The edited places (the editor's list).
     * @param array $roleplay The room's pairs.
     * @return array|null
     */
    public static function normalise(array $places, array $roleplay): ?array {
        $room = [];
        foreach (self::from_room($roleplay) as $place) {
            $room[$place['pair'] . ':' . $place['side']] = $place;
        }
        $same = count($places) === count($room);
        $stored = [];
        foreach ($places as $place) {
            if (!is_array($place)) {
                $stored[] = $place;
                $same = false;
                continue;
            }
            $own = $room[($place['pair'] ?? '') . ':' . ($place['side'] ?? '')] ?? null;
            $entry = $place;
            foreach (['name', 'prompt'] as $key) {
                if ($own !== null && (string)($place[$key] ?? '') === $own[$key]) {
                    unset($entry[$key]);
                } else if (!array_key_exists($key, $place)) {
                    $entry[$key] = '';
                }
            }
            if (
                $own === null || array_key_exists('name', $entry) || array_key_exists('prompt', $entry)
                    || !self::same_place($place, $own)
            ) {
                $same = false;
            }
            $stored[] = $entry;
        }
        return $same ? null : $stored;
    }

    /**
     * The pairs a room shows: from the scene's own places when it has them (the room's role text where the teacher
     * left it), else the room's own.
     *
     * @param array|null $places The scene's roleplaces, or null.
     * @param array $roleplay The room's pairs (display text).
     * @param \context $context Where the teacher's text is shown (for the filters).
     * @return array pairs as environment.roleplay: [{name, a, b, roles}]
     */
    public static function to_pairs(?array $places, array $roleplay, \context $context): array {
        if ($places === null) {
            return $roleplay;
        }
        $room = [];
        foreach ($roleplay as $pair) {
            $room[(string)$pair['name']] = $pair;
        }
        $pairs = [];
        foreach ($places as $place) {
            $name = (string)$place['pair'];
            $side = (string)$place['side'];
            $r = $side === 'a' ? 0 : 1;
            $ownrole = $room[$name]['roles'][$r] ?? ['name' => '', 'prompt' => ''];
            $text = fn($key) => array_key_exists($key, $place)
                ? format_string((string)$place[$key], true, ['context' => $context, 'escape' => false])
                : (string)($ownrole[$key] ?? '');
            $pairs[$name] ??= ['name' => $name, 'roles' => [['name' => '', 'prompt' => ''], ['name' => '', 'prompt' => '']]];
            $pairs[$name][$side] = ['position' => array_map('floatval', $place['position']), 'yaw' => (float)($place['yaw'] ?? 0),
                'staff' => !empty($place['staff'])];
            $pairs[$name]['roles'][$r] = ['name' => $text('name'), 'prompt' => $text('prompt')];
        }
        // A pair with no role text at all has none (the room's own pairs may have no roles).
        foreach ($pairs as $name => $pair) {
            if (implode('', array_merge(...array_map('array_values', $pair['roles']))) === '') {
                $pairs[$name]['roles'] = [];
            }
        }
        return array_values(array_filter($pairs, fn($p) => isset($p['a'], $p['b'])));
    }

    /**
     * Whether a place stands where the room's does, facing the same way.
     *
     * @param array $place The place.
     * @param array $own The room's place.
     * @return bool
     */
    private static function same_place(array $place, array $own): bool {
        $position = $place['position'] ?? null;
        if (!is_array($position) || count($position) !== 3) {
            return false;
        }
        foreach ([0, 1, 2] as $axis) {
            if (abs((float)$position[$axis] - $own['position'][$axis]) > self::SAME_PLACE) {
                return false;
            }
        }
        return abs((float)($place['yaw'] ?? 0) - $own['yaw']) <= self::SAME_YAW
            && !empty($place['staff']) === $own['staff'];
    }
}
