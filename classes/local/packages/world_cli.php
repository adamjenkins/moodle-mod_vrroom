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

namespace mod_vrroom\local\packages;

use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\instance_manager;

/**
 * What the world package command-line scripts do (cli/import_world_package.php, cli/export_room_package.php --world),
 * here so that it can be tested: each returns the lines to print and the exit code.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class world_cli {
    /**
     * Import a world into an activity. By default its rooms and tasks are added after the activity's; replacing them
     * (the activity's rooms, tasks and question links are discarded) must be asked for, and then the world's settings
     * (settings.json: its description, live rooms, clock, time pressure, failing, completion by tasks) become the
     * activity's too, as "Use in a course" of the story library makes them (story_library::use_in_course()). Adding
     * never changes the activity's settings.
     *
     * @param int $cmid The activity's course module id.
     * @param string $file The world package.
     * @param bool $replace Whether the world's rooms, tasks and settings replace the activity's (--replace).
     * @param int $userid The user recorded as the rooms' uploader.
     * @return array {code: int, lines: string[]}
     */
    public static function import(int $cmid, string $file, bool $replace, int $userid): array {
        global $DB;
        $cm = get_coursemodule_from_id('vrroom', $cmid, 0, false, MUST_EXIST);
        $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
        $context = \context_module::instance($cm->id);
        $result = world_importer::import($file, $vrroom, $context, $userid, $replace, applysettings: $replace);
        $lines = [];
        foreach ($result['errors'] as $error) {
            $lines[] = 'Refused: ' . self::where($error) . ': ' . $error['message'];
        }
        foreach ($result['warnings'] as $warning) {
            $lines[] = 'Note: ' . self::where($warning) . ': ' . $warning['message'];
        }
        if (!$result['ok']) {
            return ['code' => 1, 'lines' => $lines];
        }
        if ($replace) {
            // The rooms and editor files the world replaced: only what the activity uses is kept (and backed up).
            package_store::remove_unused((int)$vrroom->id);
            editor_manager::prune_assets($context, instance_manager::get_scenes((int)$vrroom->id));
        }
        $lines[] = ($replace ? 'Replaced the activity\'s rooms with ' : 'Added ') . count($result['scenes']) . ' rooms: '
            . implode(', ', array_keys($result['scenes']));
        return ['code' => 0, 'lines' => $lines];
    }

    /**
     * Export an activity as a world package.
     *
     * @param int $cmid The activity's course module id.
     * @param string $out The .vrpack file to write.
     * @param string $version The world's version.
     * @param bool $builtinref Whether scenes in built-in rooms name them only, with no room folder (--builtinref).
     * @return array {code: int, lines: string[]}
     */
    public static function export(int $cmid, string $out, string $version = '1.0.0', bool $builtinref = false): array {
        $cm = get_coursemodule_from_id('vrroom', $cmid, 0, false, MUST_EXIST);
        $result = world_exporter::export((int)$cm->instance, $out, $version, $builtinref);
        $lines = [$result['message']];
        foreach ($result['notes'] as $note) {
            $lines[] = 'Note: ' . $note;
        }
        return ['code' => $result['ok'] ? 0 : 1, 'lines' => $lines];
    }

    /**
     * Where an error or notice is: its file and key.
     *
     * @param array $entry {file, key, message}
     * @return string
     */
    private static function where(array $entry): string {
        return ($entry['file'] !== '' ? $entry['file'] : 'the package') . ($entry['key'] !== '' ? " [{$entry['key']}]" : '');
    }
}
