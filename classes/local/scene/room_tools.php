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

/**
 * Tools that stay in the hand, what they work on, and lanes along which things come towards the visitor.
 *
 *     "tool": {"hand": "left", "stays": true, "grip": [0, 0, 0], "turn": [0, 0, 0],
 *         "part": {"kind": "line", "from": [0, 0, 0], "to": [0, 0.9, 0], "radius": 0.03},
 *         "does": "strike", "marks": ["verb"], "speed": 1.5, "sound": "ping", "buzz": 0.6}
 *     "struck": {"mark": "verb", "side": "left", "gone": true} (on the thing worked on)
 *     "lanes": [{"id": "words", "at": [0, 0, 0], "turn": 0, "things": [{"text": "run", "side": "left"}, {"object": "ball"}],
 *         "rounds": [{"take": 8, "every": 2.4, "speed": 1.1}], "pass": 0.7}] (of the room)
 *     "dark": {"level": 0.95, "glows": ["exit", "Lamp_glass"]} (of the room)
 *
 * The runtime is vrroomruntime_builtin/handtools-lazy, wordlanes-lazy and toolrules, whose tables are these.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_tools {
    /** @var string[] What can be a tool. */
    public const TOOL_ITEMS = ['model', 'grabbable'];
    /** @var string[] What a tool can work on. */
    public const STRUCK_ITEMS = ['model', 'grabbable', 'image', 'text', 'hotspot'];
    /** @var string[] What a thing cannot be besides a tool: each moves it, or the hand, in its own way. */
    public const NOT_WITH = ['physics', 'line', 'handle', 'held', 'with', 'struck', 'opens'];
    /** @var string[] Which hand holds a tool. */
    public const HANDS = ['left', 'right', 'either'];
    /** @var string[] The hand a thing is for. */
    public const SIDES = ['left', 'right'];
    /** @var string[] The working parts. */
    public const PARTS = ['point', 'line', 'beam'];
    /** @var string[] What tools do. */
    public const DOES = ['strike', 'touch', 'wipe', 'light', 'find'];
    /** @var array The numbers of a tool: least and most. Metres a second, metres, seconds, and a share of the strongest. */
    public const NUMBERS = ['speed' => [0, 10], 'rub' => [0.05, 20], 'for' => [0, 30], 'buzz' => [0, 1]];
    /** @var array The numbers of a working part: metres, degrees, metres. */
    public const PART_NUMBERS = ['radius' => [0.002, 1], 'angle' => [2, 60], 'far' => [0.1, 30]];
    /** @var int[] How many beams at once a thing may ask for: least and most. */
    public const BEAMS = [1, 6];
    /** @var int Most things, parts and paints that glow on in the dark, and the longest name of one. */
    public const MAX_GLOWS = 60;
    /** @var int How far from its middle a tool is held, or its part reaches, along each axis, in metres. */
    public const REACH = 3;
    /** @var int Most things a tool names, and most marks. */
    public const MAX_ON = 60;
    /** @var string A mark: a word. */
    public const MARK_PATTERN = '/^[a-z0-9][a-z0-9_-]{0,31}$/D';
    /** @var int The longest ending of what is done to a thing: -hit-right. */
    public const STRUCK_ENDING = 10;
    /** @var int The longest ending of what is done with a tool: -taken. */
    public const TOOL_ENDING = 6;
    /** @var int The longest ending of what happens in a lane: -round-10. */
    public const LANE_ENDING = 9;
    /** @var int Most lanes in a room. */
    public const MAX_LANES = 4;
    /** @var int Most things a lane chooses from. */
    public const MAX_LANE_THINGS = 200;
    /** @var int Most rounds. */
    public const MAX_ROUNDS = 10;
    /** @var array The numbers of a lane: how far they come from, how far apart, metres a second, seconds, share, degrees. */
    public const LANE_NUMBERS = ['from' => [3, 20], 'apart' => [0.3, 2], 'speed' => [0.3, 4], 'every' => [0.8, 20],
        'pass' => [0, 1], 'turn' => [-360, 360]];
    /** @var array The numbers of a round. */
    public const ROUND_NUMBERS = ['take' => [1, 100], 'every' => [0.8, 20], 'speed' => [0.3, 4]];
    /** @var int Longest text that comes along a lane, in characters. */
    public const MAX_WORD = 60;

    /**
     * Check a thing that is a tool, or that tools work on.
     *
     * @param array $item The thing.
     * @param string $where Where it is, for the messages.
     * @param bool $panorama Whether the room is a 360° picture.
     * @param string[] $errors Errors, appended to.
     */
    public static function validate_item(array $item, string $where, bool $panorama, array &$errors): void {
        $kind = $item['kind'] ?? null;
        // A painted thing says there with what it is painted: room_paint::TOOLS.
        if (array_key_exists('tool', $item) && $kind !== 'paint') {
            $tool = $item['tool'];
            if ($panorama || !in_array($kind, self::TOOL_ITEMS, true) || !room_checks::is_map($tool)) {
                $errors[] = get_string('scenecheck_tool', 'mod_vrroom', "{$where}.tool");
            } else {
                $other = array_filter(self::NOT_WITH, fn($key) => array_key_exists($key, $item));
                if ($other) {
                    $errors[] = get_string(
                        'scenecheck_tool_alone',
                        'mod_vrroom',
                        (object)['where' => $where, 'list' => implode(', ', $other)]
                    );
                }
                room_checks::id_length($item['id'] ?? null, self::TOOL_ENDING, $where, $errors);
                self::validate_tool($tool, "{$where}.tool", $errors);
            }
        }
        if (array_key_exists('struck', $item)) {
            $struck = $item['struck'];
            if ($panorama || !in_array($kind, self::STRUCK_ITEMS, true) || !room_checks::is_map($struck)) {
                $errors[] = get_string(
                    'scenecheck_struck',
                    'mod_vrroom',
                    (object)['where' => "{$where}.struck", 'list' => implode(', ', self::STRUCK_ITEMS)]
                );
                return;
            }
            room_checks::id_length($item['id'] ?? null, self::STRUCK_ENDING, $where, $errors);
            room_checks::word($struck, 'side', self::SIDES, "{$where}.struck", $errors);
            room_checks::switches($struck, ['gone', 'unseen'], "{$where}.struck", $errors);
            room_checks::numbers($struck, ['beams' => self::BEAMS], "{$where}.struck", $errors);
            self::validate_marks($struck, 'mark', "{$where}.struck", $errors);
        }
    }

    /**
     * Check a tool.
     *
     * @param array $tool The tool.
     * @param string $where Where it is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_tool(array $tool, string $where, array &$errors): void {
        room_checks::word($tool, 'hand', self::HANDS, $where, $errors);
        room_checks::word($tool, 'does', self::DOES, $where, $errors);
        room_checks::switches($tool, ['stays', 'begins', 'shadows'], $where, $errors);
        room_checks::places($tool, ['grip' => self::REACH, 'turn' => 360], $where, $errors);
        room_checks::numbers($tool, self::NUMBERS, $where, $errors);
        self::validate_marks($tool, 'marks', $where, $errors);
        if (array_key_exists('on', $tool)) {
            $on = $tool['on'];
            $ok = is_array($on) && array_is_list($on) && count($on) <= self::MAX_ON
                && count(array_filter($on, 'is_string')) === count($on);
            if (!$ok) {
                $a = (object)['where' => "{$where}.on", 'max' => self::MAX_ON];
                $errors[] = get_string('scenecheck_tool_on', 'mod_vrroom', $a);
            }
        }
        if (array_key_exists('part', $tool)) {
            $part = $tool['part'];
            if (!room_checks::is_map($part)) {
                $errors[] = get_string(
                    'scenecheck_word',
                    'mod_vrroom',
                    (object)['where' => "{$where}.part.kind", 'list' => implode(', ', self::PARTS)]
                );
                return;
            }
            room_checks::word($part, 'kind', self::PARTS, "{$where}.part", $errors, true);
            room_checks::places($part, ['from' => self::REACH, 'to' => self::REACH], "{$where}.part", $errors);
            room_checks::numbers($part, self::PART_NUMBERS, "{$where}.part", $errors);
        }
    }

    /**
     * Check a mark, or a list of them.
     *
     * @param array $map What holds it.
     * @param string $key Its key: mark (one) or marks (a list).
     * @param string $where Where the map is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_marks(array $map, string $key, string $where, array &$errors): void {
        if (!array_key_exists($key, $map)) {
            return;
        }
        $marks = $key === 'mark' ? [$map[$key]] : $map[$key];
        $ok = is_array($marks) && array_is_list($marks) && count($marks) <= self::MAX_ON
            && !array_filter($marks, fn($mark) => !is_string($mark) || preg_match(self::MARK_PATTERN, $mark) !== 1);
        if (!$ok) {
            $errors[] = get_string('scenecheck_mark', 'mod_vrroom', "{$where}.{$key}");
        }
    }

    /**
     * Check what a room's tools name, its sounds, and its lanes.
     *
     * @param array $scene The room.
     * @param bool $panorama Whether it is a 360° picture.
     * @param callable $checkid function($id, $where): reports an id that is missing, malformed or taken.
     * @param string[] $errors Errors, appended to.
     */
    public static function validate_room(array $scene, bool $panorama, callable $checkid, array &$errors): void {
        $items = self::things($scene);
        foreach (self::listed($scene, 'interactables') as $i => $item) {
            $tool = is_array($item) ? ($item['tool'] ?? null) : null;
            if (!is_array($tool)) {
                continue;
            }
            foreach (is_array($tool['on'] ?? null) ? $tool['on'] : [] as $id) {
                if (is_string($id) && !is_array($items[$id]['struck'] ?? null)) {
                    $errors[] = get_string(
                        'scenecheck_tool_object',
                        'mod_vrroom',
                        (object)['where' => "interactables[{$i}].tool.on", 'id' => $id]
                    );
                }
            }
            foreach (['sound', 'wrong'] as $key) {
                if (array_key_exists($key, $tool)) {
                    self::validate_sound($tool[$key], $items, "interactables[{$i}].tool.{$key}", $errors);
                }
            }
        }
        self::validate_dark($scene, $errors);
        if (!array_key_exists('lanes', $scene)) {
            return;
        }
        $lanes = $scene['lanes'];
        if ($panorama || !is_array($lanes) || !array_is_list($lanes) || count($lanes) > self::MAX_LANES) {
            $errors[] = get_string('scenecheck_lanes', 'mod_vrroom', self::MAX_LANES);
            return;
        }
        foreach ($lanes as $i => $lane) {
            if (!is_array($lane)) {
                $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', "lanes[{$i}]");
                continue;
            }
            $checkid($lane['id'] ?? null, "lanes[{$i}]");
            self::validate_lane($lane, $items, "lanes[{$i}]", $errors);
        }
    }

    /**
     * Check how dark a room is, and what glows on in it.
     *
     * @param array $scene The room.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_dark(array $scene, array &$errors): void {
        if (!array_key_exists('dark', $scene)) {
            return;
        }
        $dark = $scene['dark'];
        if (!room_checks::is_map($dark)) {
            $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', 'dark');
            return;
        }
        room_checks::numbers($dark, ['level' => [0, 1]], 'dark', $errors);
        $glows = $dark['glows'] ?? [];
        $ok = is_array($glows) && array_is_list($glows) && count($glows) <= self::MAX_GLOWS
            && !array_filter($glows, fn($name) => !is_string($name) || $name === '' || strlen($name) > self::MAX_GLOWS);
        if (!$ok) {
            $errors[] = get_string('scenecheck_dark_glows', 'mod_vrroom', self::MAX_GLOWS);
        }
    }

    /**
     * Check that a sound is one of the room's.
     *
     * @param mixed $id What names it.
     * @param array $items The room's things by id.
     * @param string $where Where it is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_sound($id, array $items, string $where, array &$errors): void {
        $sound = is_string($id) ? ($items[$id] ?? null) : null;
        if (($sound['kind'] ?? null) !== 'media' || ($sound['media'] ?? null) !== 'audio') {
            $errors[] = get_string('scenecheck_tool_sound', 'mod_vrroom', $where);
        }
    }

    /**
     * Check a lane.
     *
     * @param array $lane The lane.
     * @param array $items The room's things by id.
     * @param string $where Where it is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_lane(array $lane, array $items, string $where, array &$errors): void {
        room_checks::id_length($lane['id'] ?? null, self::LANE_ENDING, $where, $errors);
        room_checks::name($lane, 'name', $where, $errors, true);
        room_checks::places($lane + ['at' => null], ['at' => 1000], $where, $errors);
        room_checks::numbers($lane, self::LANE_NUMBERS, $where, $errors);
        room_checks::switches($lane, ['begins'], $where, $errors);
        foreach (['sound', 'wrong'] as $key) {
            if (array_key_exists($key, $lane)) {
                self::validate_sound($lane[$key], $items, "{$where}.{$key}", $errors);
            }
        }
        $things = $lane['things'] ?? null;
        if (!is_array($things) || !array_is_list($things) || !$things || count($things) > self::MAX_LANE_THINGS) {
            $errors[] = get_string(
                'scenecheck_lane_things',
                'mod_vrroom',
                (object)['where' => "{$where}.things", 'max' => self::MAX_LANE_THINGS]
            );
            $things = [];
        }
        foreach ($things as $k => $thing) {
            $at = "{$where}.things[{$k}]";
            $text = is_array($thing) ? ($thing['text'] ?? null) : null;
            $object = is_array($thing) ? ($thing['object'] ?? null) : null;
            $istext = is_string($text) && trim($text) !== '' && \core_text::strlen($text) <= self::MAX_WORD;
            $isobject = is_string($object) && in_array($items[$object]['kind'] ?? null, self::TOOL_ITEMS, true)
                && !isset($items[$object]['tool']);
            if (($text === null) === ($object === null) || ($text !== null ? !$istext : !$isobject)) {
                $errors[] = get_string('scenecheck_lane_thing', 'mod_vrroom', (object)['where' => $at, 'max' => self::MAX_WORD]);
                continue;
            }
            room_checks::word($thing, 'side', self::SIDES, $at, $errors);
            self::validate_marks($thing, 'mark', $at, $errors);
        }
        if (array_key_exists('rounds', $lane)) {
            $rounds = $lane['rounds'];
            if (!is_array($rounds) || !array_is_list($rounds) || !$rounds || count($rounds) > self::MAX_ROUNDS) {
                $errors[] = get_string(
                    'scenecheck_lane_rounds',
                    'mod_vrroom',
                    (object)['where' => "{$where}.rounds", 'max' => self::MAX_ROUNDS]
                );
                return;
            }
            foreach ($rounds as $k => $round) {
                if (!room_checks::is_map($round)) {
                    $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', "{$where}.rounds[{$k}]");
                    continue;
                }
                room_checks::numbers($round, self::ROUND_NUMBERS, "{$where}.rounds[{$k}]", $errors);
            }
        }
    }

    /**
     * A list of a room, whatever it holds.
     *
     * @param mixed $scene The room.
     * @param string $key Which list.
     * @return array
     */
    private static function listed($scene, string $key): array {
        return is_array($scene) && is_array($scene[$key] ?? null) ? $scene[$key] : [];
    }

    /**
     * The things of a room by their ids.
     *
     * @param mixed $scene The room.
     * @return array[]
     */
    private static function things($scene): array {
        $things = [];
        foreach (self::listed($scene, 'interactables') as $item) {
            if (is_array($item) && is_string($item['id'] ?? null)) {
                $things[$item['id']] = $item;
            }
        }
        return $things;
    }

    /**
     * The lanes of a room that have an id.
     *
     * @param mixed $scene The room.
     * @return array[]
     */
    public static function lanes_of($scene): array {
        return array_values(array_filter(
            self::listed($scene, 'lanes'),
            fn($lane) => is_array($lane) && is_string($lane['id'] ?? null) && $lane['id'] !== ''
        ));
    }

    /**
     * What tools do with a thing, and what is done with a tool, in tasks and rules (as itemEvents() of
     * vrroomruntime_builtin/toolrules).
     *
     * @param mixed $item The thing.
     * @return string[] id => what it is called
     */
    public static function item_events($item): array {
        if (!is_array($item) || !is_string($item['id'] ?? null) || $item['id'] === '') {
            return [];
        }
        $endings = [];
        if (is_array($item['tool'] ?? null) && in_array($item['kind'] ?? null, self::TOOL_ITEMS, true)) {
            $endings = ['hit' => 'toolhit', 'wrong' => 'toolwrong', 'taken' => 'tooltaken', 'put' => 'toolput'];
        } else if (is_array($item['struck'] ?? null) && in_array($item['kind'] ?? null, self::STRUCK_ITEMS, true)) {
            $endings = ['hit' => 'struckhit', 'hit-left' => 'struckhitleft', 'hit-right' => 'struckhitright',
                'wrong' => 'struckwrong', 'lit' => 'strucklit'];
        }
        $events = self::events($item, $endings);
        $beams = $item['struck']['beams'] ?? null;
        $beams = isset($endings['lit']) && is_numeric($beams) ? (int)round((float)$beams) : 1;
        if ($beams > 1) {
            $beams = min($beams, self::BEAMS[1]);
            $events["{$item['id']}-lit-by-{$beams}"] = get_string(
                'strucklitby',
                'mod_vrroom',
                (object)['name' => room_checks::called($item), 'n' => $beams]
            );
        }
        return $events;
    }

    /**
     * What happens in a lane, in tasks and rules (as laneEvents() of vrroomruntime_builtin/toolrules).
     *
     * @param array $lane The lane, one of lanes_of().
     * @return string[] id => what it is called
     */
    public static function lane_events(array $lane): array {
        $events = self::events($lane, ['started' => 'lanestarted', 'done' => 'lanedone', 'hit' => 'lanehit',
            'wrong' => 'lanewrong', 'missed' => 'lanemissed']);
        $rounds = is_array($lane['rounds'] ?? null) ? min(count($lane['rounds']), self::MAX_ROUNDS) : 1;
        for ($n = 1; $n <= $rounds; $n++) {
            $events["{$lane['id']}-round-{$n}"] = get_string(
                'laneround',
                'mod_vrroom',
                (object)['name' => room_checks::called($lane), 'n' => $n]
            );
        }
        return $events;
    }

    /**
     * Events by their endings.
     *
     * @param array $one What they belong to.
     * @param string[] $endings ending => the string that says it, with the name for its {$a}
     * @return string[] id => what it is called
     */
    private static function events(array $one, array $endings): array {
        $events = [];
        foreach ($endings as $ending => $string) {
            $events["{$one['id']}-{$ending}"] = get_string($string, 'mod_vrroom', room_checks::called($one));
        }
        return $events;
    }

    /**
     * The longest ending of what is done with a thing, for its id.
     *
     * @param array $item The thing, or a lane.
     * @return int
     */
    public static function longest_ending(array $item): int {
        if (isset($item['things'])) {
            return self::LANE_ENDING;
        }
        return is_array($item['tool'] ?? null) ? self::TOOL_ENDING : (is_array($item['struck'] ?? null) ? self::STRUCK_ENDING : 0);
    }
}
