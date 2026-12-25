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

use mod_vrroom\local\graph\graph_validator;

/**
 * House rules that let a student through once they have completed a course activity ({activity: cmid} in a rule's until).
 *
 * Only activities of the room's own course count, and only the student's own completion: an id from another course is
 * never met (the rule keeps stopping them), whatever the student did there.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class activity_gates {
    /**
     * The activities of the room's course a rule may wait on: those with completion tracking, the room itself left out.
     *
     * @param \cm_info $cm The room.
     * @return array[] [{cmid, name, modname}] in course order
     */
    public static function choices(\cm_info $cm): array {
        global $CFG;
        require_once($CFG->libdir . '/completionlib.php');
        $course = $cm->get_course();
        $completion = new \completion_info($course);
        if (!$completion->is_enabled()) {
            return [];
        }
        $list = [];
        foreach (get_fast_modinfo($course)->get_cms() as $other) {
            if ((int)$other->id === (int)$cm->id || $other->deletioninprogress || !$completion->is_enabled($other)) {
                continue;
            }
            $list[] = ['cmid' => (int)$other->id, 'name' => $other->get_formatted_name(), 'modname' => $other->modname];
        }
        return $list;
    }

    /**
     * The activity ids the conditions of some rooms name: their house rules' until and from, their people's dialogue
     * starts and their screens' entries (conditions, any depth).
     *
     * @param array $scenes Scene documents.
     * @param array|null $graph The task graph, for its rules' conditions (when).
     * @return int[]
     */
    public static function named(array $scenes, ?array $graph = null): array {
        $ids = [];
        $walk = function ($condition) use (&$walk, &$ids): void {
            if (!is_array($condition)) {
                return;
            }
            if (is_int($condition['activity'] ?? null) && $condition['activity'] > 0) {
                $ids[$condition['activity']] = true;
            }
            $walk($condition['not'] ?? null);
            foreach (['all', 'any'] as $key) {
                foreach (is_array($condition[$key] ?? null) ? $condition[$key] : [] as $child) {
                    $walk($child);
                }
            }
        };
        $choices = function ($list) use ($walk): void {
            foreach (is_array($list) ? $list : [] as $entry) {
                $walk(is_array($entry) ? ($entry['when'] ?? null) : null);
            }
        };
        foreach (graph_validator::rule_conditions($graph ?? []) as $condition) {
            $walk($condition);
        }
        foreach ($scenes as $scene) {
            foreach (is_array($scene['houserules'] ?? null) ? $scene['houserules'] : [] as $rule) {
                foreach (['until', 'from'] as $key) {
                    foreach (is_array($rule[$key] ?? null) ? $rule[$key] : [] as $condition) {
                        $walk($condition);
                    }
                }
            }
            foreach (is_array($scene['characters'] ?? null) ? $scene['characters'] : [] as $character) {
                $choices(is_array($character) ? ($character['dialogue']['start'] ?? null) : null);
                // A reply offered by condition (DESIGN-carry-and-show §2).
                $lines = is_array($character) ? ($character['dialogue']['lines'] ?? null) : null;
                foreach (is_array($lines) ? $lines : [] as $line) {
                    $choices(is_array($line) ? ($line['replies'] ?? null) : null);
                }
            }
            foreach (is_array($scene['screens'] ?? null) ? $scene['screens'] : [] as $list) {
                $choices($list);
            }
        }
        return array_keys($ids);
    }

    /**
     * The names of the activities the room's rules wait on, for the teacher preview's panel: only this course's own
     * activities the viewer can see; any other id is left out (the panel then shows the id).
     *
     * @param \cm_info $cm The room.
     * @param array $scenes Its scene documents.
     * @param array|null $graph Its task graph, for its rules' conditions.
     * @return array course module id => formatted name
     */
    public static function names(\cm_info $cm, array $scenes, ?array $graph = null): array {
        $named = self::named($scenes, $graph);
        if (!$named) {
            return [];
        }
        $cms = get_fast_modinfo($cm->get_course())->get_cms();
        $names = [];
        foreach ($named as $id) {
            $other = $cms[$id] ?? null;
            if ($other && (int)$other->course === (int)$cm->course && $other->uservisible) {
                $names[(int)$id] = $other->get_formatted_name();
            }
        }
        return $names;
    }

    /**
     * Which of the activities the room's rules wait on this student has completed (complete, or complete and passed).
     *
     * @param \cm_info $cm The room.
     * @param array $scenes Its scene documents.
     * @param int $userid The student (their own completion only).
     * @param array|null $graph Its task graph, for its rules' conditions.
     * @return int[] course module ids
     */
    public static function completed(\cm_info $cm, array $scenes, int $userid, ?array $graph = null): array {
        global $CFG;
        require_once($CFG->libdir . '/completionlib.php');
        $named = self::named($scenes, $graph);
        if (!$named) {
            return [];
        }
        $course = $cm->get_course();
        $completion = new \completion_info($course);
        // Bound to the room's own course: an id not among its course modules is never met.
        $cms = get_fast_modinfo($course)->get_cms();
        $done = [];
        foreach ($named as $id) {
            $other = $cms[$id] ?? null;
            if (!$other || (int)$other->course !== (int)$cm->course || !$completion->is_enabled($other)) {
                continue;
            }
            $state = (int)$completion->get_data($other, false, $userid)->completionstate;
            if ($state === COMPLETION_COMPLETE || $state === COMPLETION_COMPLETE_PASS) {
                $done[] = (int)$id;
            }
        }
        return $done;
    }

    /**
     * The room's scene documents, as stored.
     *
     * @param int $vrroomid The activity instance.
     * @return array[]
     */
    public static function scenes(int $vrroomid): array {
        global $DB;
        $scenes = [];
        foreach ($DB->get_records('vrroom_scenes', ['vrroomid' => $vrroomid], 'sortorder, id', 'id, scenejson') as $row) {
            $scene = json_decode((string)$row->scenejson, true);
            if (is_array($scene)) {
                $scenes[] = $scene;
            }
        }
        return $scenes;
    }
}
