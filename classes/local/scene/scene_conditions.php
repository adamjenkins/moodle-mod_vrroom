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
 * Every condition of a scene (conditions.php), wherever it stands: a house rule's until and from, a person's dialogue
 * starts, a screen's entries (the places of kind "condition" in id_paths::scene()), at any depth of not, all and any.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class scene_conditions {
    /**
     * A scene with each atom of each of its conditions replaced by what a function makes of it. The function gets the
     * atom ({"ending": ...}, {"activity": 12}, {"time": ..., "is": ...}) and returns the atom to keep; nothing else of
     * the scene changes.
     *
     * @param array $scene A scene document.
     * @param callable $atom function (array $atom): array
     * @return array The scene.
     */
    public static function map(array $scene, callable $atom): array {
        foreach (id_paths::scene() as $place) {
            if ($place[1] === id_paths::CONDITION) {
                $scene = id_paths::walk($scene, explode('.', $place[0]), fn($condition) => self::map_tree($condition, $atom));
            }
        }
        return $scene;
    }

    /**
     * Every atom of a scene's conditions, in the order map() visits them.
     *
     * @param array $scene A scene document.
     * @return array[] the atoms
     */
    public static function atoms(array $scene): array {
        $atoms = [];
        self::map($scene, function (array $atom) use (&$atoms): array {
            $atoms[] = $atom;
            return $atom;
        });
        return $atoms;
    }

    /**
     * A condition with each atom replaced by what a function makes of it: not, all and any are followed to any depth;
     * anything that is not a condition object is kept as it is.
     *
     * @param mixed $condition The condition.
     * @param callable $atom function (array $atom): array
     * @return mixed The condition.
     */
    public static function map_tree($condition, callable $atom) {
        if (!is_array($condition) || $condition === [] || array_is_list($condition)) {
            return $condition;
        }
        $logic = array_intersect(array_keys($condition), conditions::LOGIC);
        if (!$logic) {
            return $atom($condition);
        }
        foreach ($logic as $key) {
            if ($key === 'not') {
                $condition['not'] = self::map_tree($condition['not'], $atom);
            } else if (is_array($condition[$key]) && array_is_list($condition[$key])) {
                foreach ($condition[$key] as $i => $child) {
                    $condition[$key][$i] = self::map_tree($child, $atom);
                }
            }
        }
        return $condition;
    }
}
