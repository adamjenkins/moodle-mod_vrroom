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

use mod_vrroom\local\decks\deck_manager;
use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\scene\environment_registry;
use mod_vrroom\local\unused_files;

/**
 * Files an activity uses and does not have: a backup made without "Include files" restores its rooms, its packages' rows and
 * its slide decks, but not their files.
 *
 * A package that came without its files keeps its row (vrroom_packages.missing = 1), so the rooms go on naming it. Nothing
 * reads such a row as a package (package_store) until the same package (the same id, kind and SHA-256) is on this site: then
 * the package file is read again and the row filled from it, and the rooms that name it are whole.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class lost_files {
    /**
     * Note that an activity's package has come without its files.
     *
     * @param int $id The package's row.
     * @param \context $context The activity's context.
     */
    public static function mark(int $id, \context $context): void {
        global $DB;
        get_file_storage()->delete_area_files($context->id, 'mod_vrroom', package_store::ACTIVITY_AREA, $id);
        $DB->set_field('vrroom_packages', 'missing', 1, ['id' => $id]);
        environment_registry::reset_caches();
    }

    /**
     * Fill a lost package from the same package elsewhere on this site, if there is one. Only the package file itself counts, and
     * only when it is the bytes the lost row names: what else the other row and its files say (a restored backup can hold
     * anything) is not looked at.
     *
     * @param int $id The lost package's row.
     * @param \context $context The activity's context.
     * @return bool Whether it is whole now.
     */
    public static function find(int $id, \context $context): bool {
        global $DB;
        $lost = $DB->get_record('vrroom_packages', ['id' => $id, 'missing' => 1], '*', MUST_EXIST);
        $same = $DB->get_records(
            'vrroom_packages',
            ['sha256' => $lost->sha256, 'packageid' => $lost->packageid, 'kind' => $lost->kind, 'missing' => 0],
            'vrroomid ASC, id ASC'
        );
        foreach ($same as $source) {
            try {
                $read = package_store::read_again($source);
            } catch (\dml_missing_record_exception $e) {
                // The other activity is being deleted.
                continue;
            }
            if ($read['ok']) {
                try {
                    package_store::replace($id, $read, $read['zip'], (int)$lost->userid, $context);
                } finally {
                    package_store::clear_work($read);
                }
                return true;
            }
        }
        return false;
    }

    /**
     * A package has come to this site: every activity that lost the same one gets it back.
     *
     * @param int $id The new package's row.
     * @param \context|null $context The context of its activity when known (while that is being made).
     */
    public static function found(int $id, ?\context $context = null): void {
        global $DB;
        $source = $DB->get_record('vrroom_packages', ['id' => $id, 'missing' => 0], '*', MUST_EXIST);
        $lost = $DB->get_records(
            'vrroom_packages',
            ['sha256' => $source->sha256, 'packageid' => $source->packageid, 'kind' => $source->kind, 'missing' => 1],
            'id ASC'
        );
        if (!$lost) {
            return;
        }
        try {
            $read = package_store::read_again($source, $context);
        } catch (\moodle_exception $e) {
            // No room on the disk: the package that came is kept, and the others stay marked as lost.
            debugging($e->getMessage(), DEBUG_DEVELOPER);
            return;
        }
        if (!$read['ok']) {
            return;
        }
        try {
            foreach ($lost as $row) {
                $cm = get_coursemodule_from_instance('vrroom', (int)$row->vrroomid);
                if ($cm) {
                    $module = \context_module::instance($cm->id);
                    package_store::replace((int)$row->id, $read, $read['zip'], (int)$row->userid, $module);
                }
            }
        } finally {
            package_store::clear_work($read);
        }
    }

    /**
     * The lost packages an activity's rooms use.
     *
     * @param int $vrroomid The activity.
     * @return string[] Titles by the package's row id.
     */
    public static function packages(int $vrroomid): array {
        global $DB;
        $lost = $DB->get_records_menu('vrroom_packages', ['vrroomid' => $vrroomid, 'missing' => 1], 'id ASC', 'id, title');
        if (!$lost) {
            return [];
        }
        $used = [];
        foreach ($DB->get_fieldset_select('vrroom_scenes', 'scenejson', 'vrroomid = ?', [$vrroomid]) as $json) {
            $used += array_flip(unused_files::packages_in((string)$json));
        }
        return array_intersect_key($lost, $used);
    }

    /**
     * The names of the pictures, models, sounds and slide decks an activity's rooms use whose files are not there.
     *
     * @param int $vrroomid The activity.
     * @param \context $context Its context.
     * @return string[]
     */
    public static function uploads(int $vrroomid, \context $context): array {
        global $DB;
        $scenes = array_map(
            fn($json) => json_decode((string)$json, true),
            $DB->get_fieldset_select('vrroom_scenes', 'scenejson', 'vrroomid = ?', [$vrroomid])
        );
        $names = [];
        foreach (editor_manager::file_refs($scenes) as $ref) {
            $hash = \file_storage::get_pathname_hash(
                $context->id,
                'mod_vrroom',
                (string)$ref['area'],
                (int)($ref['itemid'] ?? 0),
                (string)($ref['filepath'] ?? '/'),
                (string)$ref['filename']
            );
            $names[$hash] = (string)$ref['filename'];
        }
        if ($names) {
            [$in, $params] = $DB->get_in_or_equal(array_keys($names));
            $have = $DB->get_fieldset_select('files', 'pathnamehash', "pathnamehash {$in}", $params);
            $names = array_diff_key($names, array_flip($have));
        }
        $decks = $DB->get_records_select_menu(
            'vrroom_decks',
            "vrroomid = :vrroomid AND pages > 0 AND NOT EXISTS (
                SELECT 1 FROM {files} f
                 WHERE f.contextid = :contextid AND f.component = 'mod_vrroom' AND f.filearea = :area
                       AND f.itemid = {vrroom_decks}.id AND f.filename <> '.')",
            ['vrroomid' => $vrroomid, 'contextid' => $context->id, 'area' => deck_manager::PAGES_AREA],
            'id ASC',
            'id, title'
        );
        return array_values(array_unique(array_merge(array_values($names), array_values($decks))));
    }

    /**
     * What an activity's page says of its lost files, in one plain line.
     *
     * @param int $vrroomid The activity.
     * @param bool $canedit Whether the reader may edit the activity: they read what is missing and what helps. Anybody else
     *     reads only that the room is not ready, and only when a room or an exhibit of it is missing.
     * @return string Plain text (escape it); '' when nothing is missing.
     */
    public static function notice(int $vrroomid, bool $canedit): string {
        $packages = self::packages($vrroomid);
        if (!$canedit) {
            return $packages ? get_string('roomnotready', 'mod_vrroom') : '';
        }
        [$context] = package_store::place($vrroomid);
        $names = array_merge(array_values($packages), self::uploads($vrroomid, $context));
        return !$names ? '' : get_string('lostfiles', 'mod_vrroom', (object)[
            'names' => implode(', ', $names),
            'setting' => get_string('rootsettingfiles', 'backup'),
        ]);
    }
}
