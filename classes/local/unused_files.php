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

namespace mod_vrroom\local;

use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\scene\environment_registry;

/**
 * The room files (.vrpack) and editor uploads of an activity that nothing names any more.
 *
 * A save deletes none of them: Undo in the room editor, a second tab or a document put back may still name them. A save
 * only notes since when a file is unused (table vrroom_unused, mark()); the daily task clear_unused_files deletes what has
 * been unused for KEEP seconds, and never a file that a room, a story, the tasks, the template's settings or another
 * activity names. What was unused before this table existed starts counting when it is first found.
 *
 * A room made with the room composer is a teacher's work and is kept until they delete it (DESIGN-room-composer).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class unused_files {
    /** @var int How long an unused file is kept, in seconds. */
    public const KEEP = 30 * DAYSECS;

    /** @var int The most an activity's rooms, or the versions of its tasks, may hold together to be looked at, in bytes. */
    private const MAX_TOGETHER = 67108864;

    /** @var string A package's name anywhere in a text (pkg<id>, not a part of a longer word or number). */
    private const PACKAGE = '/(?<![A-Za-z0-9])' . environment_registry::PACKAGE_PREFIX . '(\d+)(?!\d)/';

    /**
     * Note which of an activity's files are unused now, and forget the note of those that are used (again) or gone.
     *
     * @param int $vrroomid The activity.
     * @param \context $context Its context.
     * @return \stdClass[] The notes: id, area, itemid, timeunused
     */
    public static function mark(int $vrroomid, \context $context): array {
        global $DB;
        $notes = [];
        foreach ($DB->get_records('vrroom_unused', ['vrroomid' => $vrroomid], 'timeunused DESC, id DESC') as $row) {
            // Two saves at once may each have noted a file: the later note counts.
            $key = $row->area . '/' . $row->itemid;
            if (isset($notes[$key])) {
                $DB->delete_records('vrroom_unused', ['id' => $row->id]);
                continue;
            }
            $notes[$key] = $row;
        }
        $unused = self::find($vrroomid, $context);
        foreach (array_diff_key($notes, $unused) as $row) {
            $DB->delete_records('vrroom_unused', ['id' => $row->id]);
        }
        $now = \core\di::get(\core\clock::class)->time();
        foreach ($unused as $key => [$area, $itemid]) {
            if (!isset($notes[$key])) {
                $row = (object)['vrroomid' => $vrroomid, 'area' => $area, 'itemid' => $itemid, 'timeunused' => $now];
                $row->id = $DB->insert_record('vrroom_unused', $row);
                $notes[$key] = $row;
            }
        }
        return array_intersect_key($notes, $unused);
    }

    /**
     * Delete what an activity has not used for KEEP seconds.
     *
     * @param int $vrroomid The activity.
     * @param \context $context Its context.
     * @return int How many files (room files and uploads) went.
     */
    public static function clear(int $vrroomid, \context $context): int {
        global $DB;
        // A save going on now decides anew what is used: the next run comes back to this activity.
        $lock = editor_manager::lock($vrroomid, 0);
        if (!$lock) {
            return 0;
        }
        // The settings page does not take the editor's lock, but this one.
        $settingslock = self::lock($vrroomid, 0);
        if (!$settingslock) {
            $lock->release();
            return 0;
        }
        $removed = 0;
        try {
            $before = \core\di::get(\core\clock::class)->time() - self::KEEP;
            foreach (self::mark($vrroomid, $context) as $row) {
                if ((int)$row->timeunused > $before) {
                    continue;
                }
                if ($row->area === package_store::ACTIVITY_AREA) {
                    if (self::package_users((int)$row->itemid)) {
                        continue;
                    }
                    package_store::delete((int)$row->itemid);
                } else {
                    get_file_storage()->delete_area_files($context->id, 'mod_vrroom', $row->area, (int)$row->itemid);
                }
                $DB->delete_records('vrroom_unused', ['id' => $row->id]);
                $removed++;
            }
        } finally {
            $settingslock->release();
            $lock->release();
        }
        return $removed;
    }

    /**
     * The lock an activity's settings are saved under: they may choose an old unused file again. Not the editor's, which a
     * world import inside the settings save takes itself.
     *
     * @param int $vrroomid The activity.
     * @param int $timeout How long to wait for it, in seconds.
     * @return \core\lock\lock|false
     */
    public static function lock(int $vrroomid, int $timeout) {
        return \core\lock\lock_config::get_lock_factory('mod_vrroom')->get_lock('files_' . $vrroomid, $timeout);
    }

    /**
     * The activities whose rooms, tasks or settings name a package.
     *
     * @param int $packageid The package's row.
     * @return int[] Their ids (vrroom).
     */
    public static function package_users(int $packageid): array {
        global $DB;
        $name = environment_registry::PACKAGE_PREFIX . $packageid;
        $users = [];
        $fields = ['vrroom_scenes' => 'scenejson', 'vrroom_graphs' => 'graphjson', 'vrroom' => 'templateconfig'];
        foreach ($fields as $table => $field) {
            $owner = $table === 'vrroom' ? 'id' : 'vrroomid';
            $rows = $DB->get_recordset_select(
                $table,
                $DB->sql_like($field, ':name'),
                ['name' => '%' . $DB->sql_like_escape($name) . '%'],
                '',
                "id, {$owner} AS owner, {$field} AS json"
            );
            foreach ($rows as $row) {
                // The database finds pkg12 for pkg1 too.
                if (in_array($packageid, self::packages_in((string)$row->json), true)) {
                    $users[(int)$row->owner] = true;
                }
            }
            $rows->close();
        }
        return array_keys($users);
    }

    /**
     * An activity's files that nothing of the activity names.
     *
     * @param int $vrroomid The activity.
     * @param \context $context Its context.
     * @return array[] [area/item id => [area, item id]]; none when there is no room, or a room or the tasks cannot be read
     */
    private static function find(int $vrroomid, \context $context): array {
        global $DB;
        // What is over the limits of its size is not read: what the activity uses cannot be known then.
        foreach (['vrroom_scenes' => 'scenejson', 'vrroom_graphs' => 'graphjson'] as $table => $field) {
            $length = $DB->sql_length($field);
            $sizes = $DB->get_record_sql(
                "SELECT MAX({$length}) AS largest, SUM({$length}) AS together FROM {{$table}} WHERE vrroomid = :vrroomid",
                ['vrroomid' => $vrroomid]
            );
            if ($sizes->largest > editor_manager::MAX_DOCUMENT_BYTES || $sizes->together > self::MAX_TOGETHER) {
                return [];
            }
        }
        $rooms = array_values($DB->get_records_menu('vrroom_scenes', ['vrroomid' => $vrroomid], '', 'id, scenejson'));
        foreach ($rooms ?: [''] as $room) {
            if (!is_array(json_decode((string)$room, true))) {
                // No room, or one that cannot be read: what the activity uses cannot be known.
                return [];
            }
        }
        $texts = array_merge(
            $rooms,
            array_values($DB->get_records_menu('vrroom_graphs', ['vrroomid' => $vrroomid], '', 'id, graphjson')),
            [(string)$DB->get_field('vrroom', 'templateconfig', ['id' => $vrroomid])]
        );
        $packages = [];
        $uploads = [];
        foreach ($texts as $text) {
            $text = (string)$text;
            if (trim($text) === '') {
                continue;
            }
            $document = json_decode($text, true);
            if ($document === null && trim($text) !== 'null') {
                // What it names cannot be known.
                return [];
            }
            $packages += array_flip(self::packages_in($text));
            self::note_uploads($document, $uploads);
        }
        $unused = [];
        $area = package_store::ACTIVITY_AREA;
        foreach (package_store::own($vrroomid) as $row) {
            // One whose manifest cannot be read may be a composer's room.
            if (!isset($packages[(int)$row->id]) && $row->readable && !package_store::composed($row)) {
                $unused[$area . '/' . $row->id] = [$area, (int)$row->id];
            }
        }
        $area = editor_manager::ASSET_AREA;
        $itemids = $DB->get_fieldset_sql(
            "SELECT DISTINCT itemid FROM {files}
              WHERE contextid = :contextid AND component = :component AND filearea = :filearea AND filename <> :folder",
            ['contextid' => $context->id, 'component' => 'mod_vrroom', 'filearea' => $area, 'folder' => '.']
        );
        foreach ($itemids as $itemid) {
            if (!isset($uploads[(int)$itemid])) {
                $unused[$area . '/' . $itemid] = [$area, (int)$itemid];
            }
        }
        return $unused;
    }

    /**
     * The packages a text names.
     *
     * @param string $text A stored document.
     * @return int[] Row ids.
     */
    private static function packages_in(string $text): array {
        preg_match_all(self::PACKAGE, $text, $found);
        return array_values(array_unique(array_map('intval', $found[1])));
    }

    /**
     * Note every editor upload a document names, wherever it stands in it.
     *
     * @param mixed $value The document or a part of it.
     * @param array $uploads [item id => true], added to.
     */
    private static function note_uploads($value, array &$uploads): void {
        if (!is_array($value)) {
            return;
        }
        if (($value['area'] ?? null) === editor_manager::ASSET_AREA && is_numeric($value['itemid'] ?? null)) {
            $uploads[(int)$value['itemid']] = true;
        }
        foreach ($value as $part) {
            self::note_uploads($part, $uploads);
        }
    }
}
