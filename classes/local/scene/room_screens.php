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
 * A room's live text screens (dev-docs mavr/moodle-mod_vrroom DESIGN-airport-round.md §7, agreed with VR EnvRooms on
 * 2026-12-14): the manifest key screens, and a scene's screens that change what they say.
 *
 * - Room manifest: screens [{name, position, yaw, size [w, h], bg, today}], at most MAX_SCREENS. today is what the screen
 *   says when no scene changes it: {layout: cell, text, color, font mono|bold, align left|center|right, textheight,
 *   top} (textheight and top as fractions of the height) or {layout: sheet, title, lines (at most MAX_LINES),
 *   title_color, color}; every text at most MAX_TEXT characters.
 * - Scene key screens: {name: [{when: C, ...fields of today to change}, ..., {...fields}]}, chosen like a dialogue's
 *   start (conditions::check_choices()); the last entry has no when. Texts may hold {time:name}.
 *
 * The browser draws each screen on a plane (runtime/builtin/amd/src/textscreens.js). A room without screens is drawn exactly
 * as before.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_screens {
    /** @var int Most screens in a room. */
    public const MAX_SCREENS = 16;
    /** @var float Widest and tallest screen, in metres. */
    public const MAX_SIZE = 4.0;
    /** @var int Most lines on a sheet. */
    public const MAX_LINES = 6;
    /** @var int Longest text, in characters. */
    public const MAX_TEXT = 80;
    /** @var string[] How a screen lays out its text. */
    public const LAYOUTS = ['cell', 'sheet'];
    /** @var string[] The fonts of a cell. */
    public const FONTS = ['mono', 'bold'];
    /** @var string[] How a cell's text is aligned. */
    public const ALIGNS = ['left', 'center', 'right'];
    /** @var string[] The fields of what a screen says (today, and a scene's entries). */
    public const FIELDS = ['layout', 'text', 'color', 'font', 'align', 'textheight', 'top', 'title', 'lines',
        'title_color'];

    /**
     * Check a room's screens.
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    public static function check(array $room, array &$errors): void {
        if (!array_key_exists('screens', $room)) {
            return;
        }
        $screens = $room['screens'];
        if (!is_array($screens) || !array_is_list($screens) || count($screens) > self::MAX_SCREENS) {
            $errors[] = get_string('screencheck_screens_list_most_screens', 'mod_vrroom', self::MAX_SCREENS);
            return;
        }
        $bounds = $room['bounds'] ?? null;
        $box = is_array($bounds) && self::is_vector($bounds['min'] ?? null) && self::is_vector($bounds['max'] ?? null);
        $seen = [];
        foreach ($screens as $i => $screen) {
            $where = "screens[{$i}]";
            if (!is_array($screen) || $screen === [] || array_is_list($screen)) {
                $errors[] = get_string('screencheck_object', 'mod_vrroom', $where);
                continue;
            }
            $name = $screen['name'] ?? null;
            if (!is_string($name) || preg_match(room_looks::WORD_PATTERN, $name) !== 1 || isset($seen[$name])) {
                $errors[] = get_string('screencheck_name_pattern', 'mod_vrroom', $where);
            } else {
                $seen[$name] = true;
            }
            $position = $screen['position'] ?? null;
            if (!self::is_vector($position)) {
                $errors[] = get_string('screencheck_position_x_y_z', 'mod_vrroom', $where);
            } else if ($box && !self::inside($position, $bounds)) {
                $errors[] = get_string('screencheck_position_outside_bounds', 'mod_vrroom', $where);
            }
            if (!self::is_number($screen['yaw'] ?? 0)) {
                $errors[] = get_string('screencheck_yaw_degrees', 'mod_vrroom', $where);
            }
            $size = $screen['size'] ?? null;
            $oksize = is_array($size) && array_is_list($size) && count($size) === 2
                && count(array_filter($size, fn($v) => self::is_number($v) && $v > 0 && $v <= self::MAX_SIZE)) === 2;
            if (!$oksize) {
                $errors[] = get_string(
                    'screencheck_size_width_height_each',
                    'mod_vrroom',
                    (object)['where' => $where, 'max' => self::MAX_SIZE]
                );
            }
            if (!self::is_colour($screen['bg'] ?? null)) {
                $errors[] = get_string('screencheck_bg_rrggbb_colour', 'mod_vrroom', $where);
            }
            $today = $screen['today'] ?? null;
            if (!is_array($today) || $today === [] || array_is_list($today)) {
                $errors[] = get_string('screencheck_today_object', 'mod_vrroom', $where);
                continue;
            }
            if (!in_array($today['layout'] ?? null, self::LAYOUTS, true)) {
                $errors[] = get_string(
                    'screencheck_today_layout_one',
                    'mod_vrroom',
                    (object)['where' => $where, 'list' => implode(', ', self::LAYOUTS)]
                );
            }
            self::check_fields($today, "{$where}.today", $errors);
        }
    }

    /**
     * Check the fields of what a screen says (a room's today, or an entry of a scene's screens). Every field is optional
     * here; a key that is not one of FIELDS (or when, in a scene's entry) is refused.
     *
     * @param array $fields the fields
     * @param string $where path for messages
     * @param string[] $errors errors, appended to
     * @param string[] $extra other keys allowed (when)
     */
    public static function check_fields(array $fields, string $where, array &$errors, array $extra = []): void {
        $text = fn($v) => is_string($v) && \core_text::strlen($v) <= self::MAX_TEXT;
        $fraction = fn($v) => self::is_number($v) && $v >= 0 && $v <= 1;
        foreach ($fields as $key => $value) {
            switch ($key) {
                case 'layout':
                    $ok = in_array($value, self::LAYOUTS, true);
                    break;
                case 'text':
                case 'title':
                    $ok = $text($value);
                    break;
                case 'color':
                case 'title_color':
                    $ok = self::is_colour($value);
                    break;
                case 'font':
                    $ok = in_array($value, self::FONTS, true);
                    break;
                case 'align':
                    $ok = in_array($value, self::ALIGNS, true);
                    break;
                case 'textheight':
                    $ok = $fraction($value) && $value > 0;
                    break;
                case 'top':
                    $ok = $fraction($value);
                    break;
                case 'lines':
                    $ok = is_array($value) && array_is_list($value) && count($value) <= self::MAX_LINES
                        && count(array_filter($value, $text)) === count($value);
                    break;
                default:
                    $ok = in_array($key, $extra, true);
                    if (!$ok) {
                        $errors[] = get_string(
                            'screencheck_field_screen',
                            'mod_vrroom',
                            (object)['where' => $where, 'key' => $key]
                        );
                        continue 2;
                    }
            }
            if (!$ok) {
                $errors[] = self::invalid($where, (string)$key);
            }
        }
    }

    /**
     * Check a scene's screens: names of the room's screens (when the room's screens are known), each a list chosen by
     * condition whose entries hold fields of what a screen says.
     *
     * @param mixed $screens the scene's screens
     * @param string[]|null $names the room's screen names, or null when the room is not known here (names unchecked)
     * @param array $context the conditions' context (conditions::check())
     * @param string[] $errors errors, appended to
     */
    public static function check_scene($screens, ?array $names, array $context, array &$errors): void {
        if (!is_array($screens) || ($screens !== [] && array_is_list($screens))) {
            $errors[] = get_string('screencheck_screens_object_screen_names', 'mod_vrroom');
            return;
        }
        foreach ($screens as $name => $list) {
            $where = "screens.{$name}";
            if (preg_match(room_looks::WORD_PATTERN, (string)$name) !== 1) {
                $errors[] = get_string('screencheck_screen_name', 'mod_vrroom', $where);
                continue;
            }
            if ($names !== null && !in_array((string)$name, $names, true)) {
                $errors[] = get_string('screencheck_room_screen_that_name', 'mod_vrroom', $where);
            }
            foreach (conditions::check_choices($list, $where, $errors, $context) as $i => $entry) {
                self::check_fields($entry, "{$where}[{$i}]", $errors, ['when']);
            }
        }
    }

    /**
     * A room's screens for the room page, as checked, with numbers as numbers.
     *
     * @param array $raw manifest room (already checked)
     * @return array list of screens
     */
    public static function def_screens(array $raw): array {
        $screens = [];
        foreach (is_array($raw['screens'] ?? null) ? $raw['screens'] : [] as $screen) {
            $today = [];
            foreach (self::FIELDS as $key) {
                if (!array_key_exists($key, $screen['today'])) {
                    continue;
                }
                $value = $screen['today'][$key];
                $today[$key] = in_array($key, ['textheight', 'top'], true) ? (float)$value
                    : ($key === 'lines' ? array_map('strval', $value) : (string)$value);
            }
            $screens[] = [
                'name' => (string)$screen['name'],
                'position' => array_map('floatval', $screen['position']),
                'yaw' => (float)($screen['yaw'] ?? 0),
                'size' => array_map('floatval', $screen['size']),
                'bg' => (string)$screen['bg'],
                'today' => $today,
            ];
        }
        return $screens;
    }

    /**
     * The names of a pack room's screens, or null when the room is not an installed pack room (then unknown here).
     *
     * @param mixed $environment a scene's environment block
     * @return string[]|null
     */
    public static function names_of($environment): ?array {
        if (!is_array($environment) || ($environment['type'] ?? null) !== 'pack') {
            return null;
        }
        if (!is_string($environment['pack'] ?? null) || !is_string($environment['room'] ?? null)) {
            return null;
        }
        $def = environment_registry::get_pack_room($environment['pack'], $environment['room']);
        if ($def === null) {
            return null;
        }
        return array_map(fn($screen) => (string)$screen['name'], $def['screens'] ?? []);
    }

    /**
     * The message for a field whose value is not valid, saying what the field must be.
     *
     * @param string $where where the field is
     * @param string $key the field
     * @return string
     */
    private static function invalid(string $where, string $key): string {
        $a = (object)['where' => $where, 'key' => $key];
        switch ($key) {
            case 'layout':
                $a->list = implode(' or ', self::LAYOUTS);
                return get_string('screencheck_invalid_list', 'mod_vrroom', $a);
            case 'color':
            case 'title_color':
                return get_string('screencheck_invalid_colour', 'mod_vrroom', $a);
            case 'font':
                $a->list = implode(' or ', self::FONTS);
                return get_string('screencheck_invalid_list', 'mod_vrroom', $a);
            case 'align':
                $a->list = implode(', ', self::ALIGNS);
                return get_string('screencheck_invalid_list', 'mod_vrroom', $a);
            case 'textheight':
                return get_string('screencheck_invalid_textheight', 'mod_vrroom', $a);
            case 'top':
                return get_string('screencheck_invalid_top', 'mod_vrroom', $a);
            case 'lines':
                $a->max = self::MAX_LINES;
                $a->maxtext = self::MAX_TEXT;
                return get_string('screencheck_invalid_lines', 'mod_vrroom', $a);
        }
        $a->max = self::MAX_TEXT;
        return get_string('screencheck_invalid_text', 'mod_vrroom', $a);
    }

    /**
     * Whether a position lies inside a room's bounds: x and z inside, y within the height tolerance of its range.
     *
     * @param array $position [x, y, z]
     * @param array $bounds checked bounds
     * @return bool
     */
    private static function inside(array $position, array $bounds): bool {
        $tolerance = environment_registry::HEIGHT_TOLERANCE;
        return $position[0] >= $bounds['min'][0] && $position[0] <= $bounds['max'][0]
            && $position[2] >= $bounds['min'][2] && $position[2] <= $bounds['max'][2]
            && $position[1] >= $bounds['min'][1] - $tolerance && $position[1] <= $bounds['max'][1] + $tolerance;
    }

    /**
     * Whether a value is a finite number.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_number($value): bool {
        return (is_int($value) || is_float($value)) && is_finite((float)$value);
    }

    /**
     * Whether a value is 3 finite numbers.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_vector($value): bool {
        return is_array($value) && array_is_list($value) && count($value) === 3
            && count(array_filter($value, [self::class, 'is_number'])) === 3;
    }

    /**
     * Whether a value is a #rrggbb colour.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_colour($value): bool {
        return is_string($value) && preg_match('/^#[0-9a-fA-F]{6}$/D', $value) === 1;
    }
}
