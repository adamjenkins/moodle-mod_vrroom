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
 * Things a student carries and shows (dev-docs mavr/moodle-mod_vrroom DESIGN-carry-and-show.md): a scene's items.
 *
 * A scene may declare the items a student can hold in it (scene key items):
 * [{"id": "boarding_pass", "name": "Boarding pass", "text": "Flight VR 214, gate 7.", "icon": "ticket"}]. Rule actions
 * give and take them; the condition {"has": id} holds while one is held; a conversation reply may show one. Who holds
 * what is never stored: the evaluator derives it from the attempt's events, so the browser can never grant an item.
 * The same id in two rooms of an activity is the same item (the first room's name, text and icon are shown).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_items {
    /** @var int Most items a room declares. */
    public const MAX_ITEMS = 32;

    /** @var int Longest name of an item, in characters. */
    public const MAX_NAME = 60;

    /** @var int Longest text of an item, in characters. */
    public const MAX_TEXT = 400;

    /** @var string[] The pictures an item may be shown with (inventory.js draws each). */
    public const ICONS = ['ticket', 'card', 'key', 'document', 'badge', 'coin', 'map', 'bag', 'phone', 'other'];

    /** @var string The picture of an item that names none. */
    public const DEFAULT_ICON = 'other';

    /**
     * Check a scene's items: a list of at most MAX_ITEMS objects {id, name, text?, icon?, note?}, each id once.
     *
     * @param mixed $items The scene's items.
     * @param array $errors Errors, appended to.
     */
    public static function check($items, array &$errors): void {
        if (!is_array($items) || !array_is_list($items) || count($items) > self::MAX_ITEMS) {
            $errors[] = get_string('itemcheck_items_list_most_items', 'mod_vrroom', self::MAX_ITEMS);
            return;
        }
        $seen = [];
        foreach ($items as $i => $item) {
            $where = "items[{$i}]";
            if (!is_array($item) || array_is_list($item)) {
                $errors[] = get_string('itemcheck_object', 'mod_vrroom', $where);
                continue;
            }
            $unknown = array_diff(array_keys($item), ['id', 'name', 'text', 'icon', 'note']);
            if ($unknown) {
                $errors[] = get_string(
                    'itemcheck_unknown_keys',
                    'mod_vrroom',
                    (object)['where' => $where, 'list' => implode(', ', $unknown)]
                );
            }
            $id = $item['id'] ?? null;
            if (!is_string($id) || preg_match(conditions::ITEM_PATTERN, $id) !== 1) {
                $errors[] = get_string('itemcheck_id_pattern', 'mod_vrroom', $where);
            } else if (isset($seen[$id])) {
                $errors[] = get_string('itemcheck_id_used_another_item', 'mod_vrroom', (object)['where' => $where, 'id' => $id]);
            } else {
                $seen[$id] = true;
            }
            $name = $item['name'] ?? null;
            if (!is_string($name) || trim($name) === '' || \core_text::strlen($name) > self::MAX_NAME) {
                $errors[] = get_string(
                    'itemcheck_name_1_characters',
                    'mod_vrroom',
                    (object)['where' => $where, 'max' => self::MAX_NAME]
                );
            }
            if (
                array_key_exists('text', $item)
                    && (!is_string($item['text']) || \core_text::strlen($item['text']) > self::MAX_TEXT)
            ) {
                $errors[] = get_string(
                    'itemcheck_text_most_characters',
                    'mod_vrroom',
                    (object)['where' => $where, 'max' => self::MAX_TEXT]
                );
            }
            if (array_key_exists('icon', $item) && !in_array($item['icon'], self::ICONS, true)) {
                $errors[] = get_string(
                    'itemcheck_icon_one',
                    'mod_vrroom',
                    (object)['where' => $where, 'list' => implode(', ', self::ICONS)]
                );
            }
            if (array_key_exists('note', $item) && !is_bool($item['note'])) {
                $errors[] = get_string('itemcheck_note', 'mod_vrroom', $where);
            }
        }
    }

    /**
     * A scene's items (none when it has no list), each with its icon filled in; malformed entries left out.
     *
     * @param array $scene The scene document.
     * @return array[] [{id, name, text, icon, note (true, only on one the bag shows among the notes)}]
     */
    public static function of(array $scene): array {
        $out = [];
        foreach (is_array($scene['items'] ?? null) ? $scene['items'] : [] as $item) {
            if (
                !is_array($item) || !is_string($item['id'] ?? null)
                    || preg_match(conditions::ITEM_PATTERN, $item['id']) !== 1 || !is_string($item['name'] ?? null)
            ) {
                continue;
            }
            $out[] = [
                'id' => $item['id'],
                'name' => $item['name'],
                'text' => is_string($item['text'] ?? null) ? $item['text'] : '',
                'icon' => in_array($item['icon'] ?? null, self::ICONS, true) ? $item['icon'] : self::DEFAULT_ICON,
            ] + (($item['note'] ?? null) === true ? ['note' => true] : []);
        }
        return $out;
    }

    /**
     * The items of an activity's rooms by id, the first room's for an id two rooms declare.
     *
     * @param array $scenes The activity's scene documents.
     * @return array id => {id, name, text, icon}
     */
    public static function of_scenes(array $scenes): array {
        $items = [];
        foreach ($scenes as $scene) {
            foreach (is_array($scene) ? self::of($scene) : [] as $item) {
                $items[$item['id']] = $items[$item['id']] ?? $item;
            }
        }
        return $items;
    }
}
