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

/**
 * Conditions and the room clock (dev-docs mavr/moodle-mod_vrroom DESIGN-airport-round.md §1 and §2).
 *
 * A condition is one of these objects, each with exactly one key (time has the two keys time and is):
 *
 * - {"ending": "<charid>-<Ending>"}: the student reached that conversation ending (since the last house-rule reset);
 * - {"object": id}: the student used (interacted with) that thing;
 * - {"objective": id}: that objective is completed;
 * - {"activity": cmid}: that course activity was complete when the room loaded;
 * - {"cleared": "roleplay:<spot>:<b>"}: only in a house rule's until (someone at that role-play place let them through);
 * - {"rule": "<house rule id>"}: that house rule is cleared now; only in a house rule's from;
 * - {"has": "<item id>"}: the student holds that item now (DESIGN-carry-and-show §2: given and taken by rules);
 * - {"time": name, "is": "before"|"after"}: the room clock's time has not come yet / has come (a time that never comes
 *   is always "before");
 * - {"not": C}, {"all": [C...]}, {"any": [C...]}: logic, all and any with 1 to MAX_LIST entries.
 *
 * Depth counts the logic objects (not, all, any) on the way from the outside down to an atom ({"ending"} is 0 deep,
 * {"not": {"ending"}} 1, {"not": {"all": [{"any": [{"not": {"ending"}}]}]}} 4): at most MAX_DEPTH. At most MAX_ATOMS
 * atoms in one condition.
 *
 * The facts a condition is held against: used (ids the student interacted with: endings and things), objectives
 * (completed ids), activities (course module ids), rules (cleared house-rule ids), cleared (role-play places that let
 * the student through; optional), items (ids of the items the student holds; optional), shown (ids of the items shown
 * since the last reset; server only, for a show reply's ending), times (name => seconds into the attempt when it comes,
 * or null = never) and now (seconds into the attempt). The browser's runtime/builtin/amd/src/conditions.js holds them
 * the same way; both are run against tests/fixtures/conditions/cases.json.
 *
 * The room clock (scene key clock): {"times": {name: minutes after the start}, "deadlines": [names]}. Its times are
 * scaled by the student's time pressure: 100 as written, 50 each doubled, 0 (off) as written except the deadlines,
 * which then never come (clock_seconds()).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class conditions {
    /** @var int Deepest condition: logic objects (not, all, any) from the outside down to an atom. */
    public const MAX_DEPTH = 4;
    /** @var int Most atoms in one condition. */
    public const MAX_ATOMS = 16;
    /** @var int Most entries of an all or any list (and fewest: 1). */
    public const MAX_LIST = 8;
    /** @var string Pattern of a room clock time's name. */
    public const TIME_PATTERN = '/^[a-z][a-z0-9_]{0,23}$/';
    /** @var int Most times on a room clock. */
    public const MAX_TIMES = 8;
    /** @var float Latest time on a room clock, in minutes after the start. */
    public const MAX_MINUTES = 600.0;
    /** @var string[] The atoms every place a condition may stand allows. */
    public const ATOMS = ['ending', 'object', 'objective', 'activity', 'time', 'has'];

    /** @var string Pattern of an item's id (a scene's items, the has condition, give and take). */
    public const ITEM_PATTERN = '/^[a-z][a-z0-9_]{0,31}$/';
    /** @var string[] The logic keys. */
    public const LOGIC = ['not', 'all', 'any'];
    /** @var int Most entries of a list chosen by condition (a dialogue's starts, a screen's entries). */
    public const MAX_CHOICES = 8;

    /**
     * Check a condition.
     *
     * @param mixed $condition The condition.
     * @param string $where Where it is, for the messages.
     * @param string[] $errors Errors, appended to.
     * @param array $context What this place allows and what the room has: 'atoms' => extra atoms allowed here ('rule'
     *     in a house rule's from, 'cleared' in its until); 'rules' => house rule id => whether it has a from (a rule
     *     atom must name one without, so there are no cycles; absent: not checked); 'times' => clock name => true
     *     (absent or null: not checked).
     * @return bool Whether it is valid.
     */
    public static function check($condition, string $where, array &$errors, array $context = []): bool {
        $before = count($errors);
        $atoms = 0;
        self::check_node($condition, $where, $errors, $context, 0, $atoms);
        if ($atoms > self::MAX_ATOMS) {
            $errors[] = "{$where} has more than " . self::MAX_ATOMS . ' conditions in it';
        }
        return count($errors) === $before;
    }

    /**
     * Check one condition object, and what it holds.
     *
     * @param mixed $node The condition object.
     * @param string $where Where it is, for the messages.
     * @param string[] $errors Errors, appended to.
     * @param array $context See check().
     * @param int $depth How many logic objects hold this one (0 for the outside one).
     * @param int $atoms Atoms counted so far, added to.
     */
    private static function check_node($node, string $where, array &$errors, array $context, int $depth, int &$atoms): void {
        if (!is_array($node) || $node === [] || array_is_list($node)) {
            $errors[] = "{$where} must be a condition object";
            return;
        }
        $allowed = array_merge(self::ATOMS, $context['atoms'] ?? []);
        $keys = array_keys($node);
        if (array_key_exists('time', $node)) {
            $atoms++;
            $times = $context['times'] ?? null;
            if (count($keys) !== 2 || !array_key_exists('is', $node)) {
                $errors[] = "{$where} must be {time, is} and nothing else";
            } else if (!is_string($node['time']) || preg_match(self::TIME_PATTERN, $node['time']) !== 1) {
                $errors[] = "{$where}.time must be the name of a time of the room clock";
            } else if (is_array($times) && !isset($times[$node['time']])) {
                $errors[] = "{$where}.time \"{$node['time']}\" is not a time of the room clock";
            }
            if (!in_array($node['is'] ?? null, ['before', 'after'], true)) {
                $errors[] = "{$where}.is must be before or after";
            }
            return;
        }
        if (count($keys) !== 1) {
            $errors[] = "{$where} must have exactly one key";
            return;
        }
        $key = (string)$keys[0];
        $value = $node[$key];
        if (in_array($key, self::LOGIC, true)) {
            if ($depth >= self::MAX_DEPTH) {
                $errors[] = "{$where} is nested more than " . self::MAX_DEPTH . ' deep';
                return;
            }
            if ($key === 'not') {
                self::check_node($value, "{$where}.not", $errors, $context, $depth + 1, $atoms);
                return;
            }
            if (!is_array($value) || !array_is_list($value) || count($value) < 1 || count($value) > self::MAX_LIST) {
                $errors[] = "{$where}.{$key} must be a list of 1 to " . self::MAX_LIST . ' conditions';
                return;
            }
            foreach ($value as $i => $child) {
                self::check_node($child, "{$where}.{$key}[{$i}]", $errors, $context, $depth + 1, $atoms);
            }
            return;
        }
        if (!in_array($key, $allowed, true)) {
            $errors[] = "{$where}: \"{$key}\" is not a condition allowed here";
            return;
        }
        $atoms++;
        switch ($key) {
            case 'activity':
                if (!is_int($value) || $value <= 0) {
                    $errors[] = "{$where}.activity must be a course activity's id";
                }
                return;
            case 'cleared':
                if (!is_string($value) || preg_match(scene_validator::ROLE_SPOT_PATTERN, $value) !== 1) {
                    $errors[] = "{$where}.cleared must be a role-play place (roleplay:<spot>:<a|b>)";
                }
                return;
            case 'has':
                $items = $context['items'] ?? null;
                if (!is_string($value) || preg_match(self::ITEM_PATTERN, $value) !== 1) {
                    $errors[] = "{$where}.has must be an item's id";
                } else if (is_array($items) && !array_key_exists($value, $items)) {
                    $errors[] = "{$where}.has \"{$value}\" is not an item of the room";
                }
                return;
            case 'rule':
                $rules = $context['rules'] ?? null;
                if (!self::is_id($value)) {
                    $errors[] = "{$where}.rule must be a house rule's id";
                } else if (is_array($rules) && !array_key_exists($value, $rules)) {
                    $errors[] = "{$where}.rule \"{$value}\" is not a house rule of the room";
                } else if (is_array($rules) && $rules[$value]) {
                    $errors[] = "{$where}.rule \"{$value}\" names a house rule that has a from of its own";
                }
                return;
            default:
                if (!self::is_id($value)) {
                    $errors[] = "{$where}.{$key} must be an id";
                }
        }
    }

    /**
     * Whether a condition holds for some facts. A malformed condition never holds.
     *
     * @param mixed $condition The condition (checked by check()).
     * @param array $facts ['used' => string[], 'objectives' => string[], 'activities' => int[], 'rules' => string[],
     *     'cleared' => string[] (optional), 'times' => [name => float|null], 'now' => float]; a missing list is empty.
     * @return bool
     */
    public static function holds($condition, array $facts): bool {
        if (!is_array($condition) || $condition === [] || array_is_list($condition)) {
            return false;
        }
        if (array_key_exists('time', $condition)) {
            $times = is_array($facts['times'] ?? null) ? $facts['times'] : [];
            $at = $times[(string)$condition['time']] ?? null;
            $now = (float)($facts['now'] ?? 0);
            // A time that never comes (null) or that the clock lacks has not come.
            $come = (is_int($at) || is_float($at)) && $now >= (float)$at;
            if (($condition['is'] ?? null) === 'after') {
                return $come;
            }
            return ($condition['is'] ?? null) === 'before' && !$come;
        }
        if (count($condition) !== 1) {
            return false;
        }
        $key = (string)array_key_first($condition);
        $value = $condition[$key];
        $in = fn(string $list) => in_array($value, is_array($facts[$list] ?? null) ? $facts[$list] : [], true);
        switch ($key) {
            case 'not':
                return is_array($value) && $value !== [] && !array_is_list($value) && !self::holds($value, $facts);
            case 'all':
            case 'any':
                if (!is_array($value) || !$value || !array_is_list($value)) {
                    return false;
                }
                foreach ($value as $child) {
                    $holds = self::holds($child, $facts);
                    if ($key === 'any' && $holds) {
                        return true;
                    }
                    if ($key === 'all' && !$holds) {
                        return false;
                    }
                }
                return $key === 'all';
            case 'ending':
            case 'object':
                return is_string($value) && $in('used');
            case 'objective':
                return is_string($value) && $in('objectives');
            case 'activity':
                return is_int($value) && $in('activities');
            case 'rule':
                return is_string($value) && $in('rules');
            case 'cleared':
                return is_string($value) && $in('cleared');
            case 'has':
                return is_string($value) && $in('items');
            case 'shown':
                // Server only, never authored (not in ATOMS): the way through a show reply (evaluator::dialogue_paths()).
                return is_string($value) && $in('shown');
        }
        return false;
    }

    /**
     * Whether any condition of a list holds (an empty list: none does).
     *
     * @param mixed $list The conditions.
     * @param array $facts See holds().
     * @return bool
     */
    public static function any_holds($list, array $facts): bool {
        foreach (is_array($list) ? $list : [] as $condition) {
            if (self::holds($condition, $facts)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Check a list chosen by condition (a dialogue's start, a screen's entries): 1 to MAX_CHOICES objects, each but
     * the last with a when (a condition), the last without one.
     *
     * @param mixed $list The list.
     * @param string $where Where it is, for the messages.
     * @param string[] $errors Errors, appended to.
     * @param array $context See check().
     * @return array The entries that are objects (to check their other keys), by index; [] when the list is not one.
     */
    public static function check_choices($list, string $where, array &$errors, array $context = []): array {
        if (!is_array($list) || !array_is_list($list) || count($list) < 1 || count($list) > self::MAX_CHOICES) {
            $errors[] = "{$where} must be a list of 1 to " . self::MAX_CHOICES . ' entries';
            return [];
        }
        $entries = [];
        $last = count($list) - 1;
        foreach ($list as $i => $entry) {
            if (!is_array($entry) || ($entry !== [] && array_is_list($entry))) {
                $errors[] = "{$where}[{$i}] must be an object";
                continue;
            }
            if ($i < $last && !array_key_exists('when', $entry)) {
                $errors[] = "{$where}[{$i}] needs a when (only the last entry has none)";
            } else if ($i === $last && array_key_exists('when', $entry)) {
                $errors[] = "{$where}[{$i}] is the last entry and must not have a when";
            } else if ($i < $last) {
                self::check($entry['when'], "{$where}[{$i}].when", $errors, $context);
            }
            $entries[$i] = $entry;
        }
        return $entries;
    }

    /**
     * Check a scene's room clock.
     *
     * @param mixed $clock The scene's clock.
     * @param string[] $errors Errors, appended to.
     */
    public static function check_clock($clock, array &$errors): void {
        if (!is_array($clock) || ($clock !== [] && array_is_list($clock))) {
            $errors[] = 'clock must be an object';
            return;
        }
        foreach (array_keys($clock) as $key) {
            if (!in_array($key, ['times', 'deadlines'], true)) {
                $errors[] = "clock.{$key} is not a key of the room clock";
            }
        }
        $times = $clock['times'] ?? null;
        if (!is_array($times) || !$times || array_is_list($times) || count($times) > self::MAX_TIMES) {
            $errors[] = 'clock.times must name 1 to ' . self::MAX_TIMES . ' times';
            $times = [];
        }
        foreach ($times as $name => $minutes) {
            if (preg_match(self::TIME_PATTERN, (string)$name) !== 1) {
                $errors[] = "clock.times: \"{$name}\" is not a time name (a-z, 0-9 and _, from a letter, at most 24)";
            }
            $number = (is_int($minutes) || is_float($minutes)) && is_finite((float)$minutes);
            if (!$number || $minutes <= 0 || $minutes > self::MAX_MINUTES) {
                $errors[] = "clock.times.{$name} must be minutes after the start, above 0 and at most " . self::MAX_MINUTES;
            }
        }
        if (array_key_exists('deadlines', $clock)) {
            $deadlines = $clock['deadlines'];
            if (!is_array($deadlines) || !array_is_list($deadlines)) {
                $errors[] = 'clock.deadlines must be a list of time names';
                return;
            }
            $seen = [];
            foreach ($deadlines as $i => $name) {
                if (!is_string($name) || !array_key_exists($name, $times) || isset($seen[$name])) {
                    $errors[] = "clock.deadlines[{$i}] must name a time of clock.times, once";
                    continue;
                }
                $seen[$name] = true;
            }
        }
    }

    /**
     * A scene's room clock as checked, or null when it has none (or it is not valid).
     *
     * @param mixed $clock The scene's clock.
     * @return array|null ['times' => [name => float minutes], 'deadlines' => string[]]
     */
    public static function clean_clock($clock): ?array {
        $errors = [];
        if ($clock === null) {
            return null;
        }
        self::check_clock($clock, $errors);
        if ($errors) {
            return null;
        }
        $times = [];
        foreach ($clock['times'] as $name => $minutes) {
            $times[(string)$name] = (float)$minutes;
        }
        return ['times' => $times, 'deadlines' => array_values(array_map('strval', $clock['deadlines'] ?? []))];
    }

    /**
     * When each time of a room clock comes, in seconds into the attempt, for a time pressure: 100 as written, 50 each
     * doubled (any other above 0 scales the same way: minutes x 100 / pressure), 0 (off) as written except the
     * deadlines, which never come (null).
     *
     * @param array|null $clock A clean clock (clean_clock()), or null for none.
     * @param int $pressure The student's time pressure in per cent (overrides::effective_timepressure()).
     * @return array name => float seconds, or null for a time that never comes
     */
    public static function clock_seconds(?array $clock, int $pressure): array {
        $seconds = [];
        if ($clock === null) {
            return $seconds;
        }
        $deadlines = array_flip($clock['deadlines'] ?? []);
        foreach ($clock['times'] ?? [] as $name => $minutes) {
            if ($pressure <= 0) {
                $seconds[(string)$name] = isset($deadlines[$name]) ? null : (float)$minutes * 60;
            } else {
                $seconds[(string)$name] = (float)$minutes * 60 * 100 / $pressure;
            }
        }
        return $seconds;
    }

    /**
     * Whether a value is an id (scene_validator::ID_PATTERN).
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_id($value): bool {
        return is_string($value) && preg_match(scene_validator::ID_PATTERN, $value) === 1;
    }
}
