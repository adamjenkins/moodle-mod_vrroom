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

use mod_vrroom\local\scene\environment_registry;

/**
 * Where checked room packages are kept: the site library (vrroomid 0, system context, file area 'library') and each
 * activity's own copies (module context, file area 'packages'), one vrroom_packages row each, item id = the row's id.
 *
 * An activity always uses its own copy: choosing a library package copies it in (the file pool keeps one copy of the
 * bytes), so backup and restore of the activity carry it, and an update in the library reaches the activity only
 * when its teacher asks (amendment c). The package's files are kept as they were in the package (models/x.glb at
 * filepath /models/), with the uploaded file itself at /_package/.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class package_store {
    /** @var string File area of the site library (system context). */
    public const LIBRARY_AREA = 'library';

    /** @var string File area of an activity's packages (module context). */
    public const ACTIVITY_AREA = 'packages';

    /** @var int How a manifest is written. */
    public const JSON_FLAGS = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE;

    /** @var string A row's columns without its manifest. */
    private const COLUMNS = 'id, vrroomid, packageid, version, kind, title, sha256, userid, timecreated';

    /**
     * What is stored of a checked package, beside its files.
     *
     * @param array $read package_reader::read()'s result, ok.
     * @param string $held The site licence it is held under.
     * @return array The manifest.
     */
    private static function manifest(array $read, string $held): array {
        return ['package' => $read['package'], 'room' => $read['room'], 'exhibit' => $read['exhibit'] ?? null,
            'texts' => $read['texts'], 'stats' => self::stored_stats($read['stats']), 'moodlelicence' => $held,
            'preview' => package_reader::preview_name($read['files'])];
    }

    /**
     * The models' numbers as they are stored: the counts, without the names of nodes and clips and the list of pictures,
     * which only the checks need.
     *
     * @param array $stats [path => glb_inspector stats]
     * @return array
     */
    public static function stored_stats(array $stats): array {
        $inner = array_flip(['nodenames', 'clipnames', 'farapart', 'images']);
        return array_map(fn($model) => array_diff_key($model, $inner), $stats);
    }

    /**
     * The most a stored manifest may hold and still be read, in bytes.
     *
     * @param string $kind The package's kind.
     * @return int
     */
    private static function limit(string $kind): int {
        return $kind === world_reader::KIND ? package_limits::STORY : package_limits::STORED;
    }

    /**
     * A stored manifest, decoded, without the names of nodes and clips that version 0.2.8 kept in it.
     *
     * @param string|null $manifest The JSON.
     * @param string $kind The package's kind.
     * @return array|null Null when it is too large (stored before there was a limit) or not a manifest.
     */
    public static function decode(?string $manifest, string $kind = 'room'): ?array {
        if ($manifest === null || strlen($manifest) > self::limit($kind)) {
            return null;
        }
        if (
            $kind !== world_reader::KIND && strlen($manifest) > package_limits::DESCRIPTION
                && substr_count($manifest, '{') + substr_count($manifest, '[') > package_limits::STORED_LISTS
        ) {
            return null;
        }
        $data = json_decode($manifest, true);
        if (!is_array($data)) {
            return null;
        }
        if (is_array($data['stats'] ?? null)) {
            $data['stats'] = self::stored_stats(array_filter($data['stats'], 'is_array'));
        }
        return $data;
    }

    /**
     * Package rows with their manifests decoded one by one. A manifest that is too large is not even fetched.
     *
     * @param string $select The condition.
     * @param array $params Its named parameters.
     * @param string $sort The order.
     * @return \stdClass[] Rows with data (the decoded manifest, [] when it cannot be read) and readable, by id.
     */
    private static function read_rows(string $select, array $params, string $sort = 'id ASC'): array {
        global $DB;
        $rows = [];
        $found = $DB->get_recordset_select('vrroom_packages', $select, $params, $sort, self::COLUMNS . ', CASE WHEN '
            . self::fits_sql() . ' THEN manifest ELSE NULL END AS manifest');
        foreach ($found as $row) {
            $data = self::decode($row->manifest, $row->kind);
            unset($row->manifest);
            $row->data = $data ?? [];
            $row->readable = $data !== null;
            $rows[(int)$row->id] = $row;
        }
        $found->close();
        return $rows;
    }

    /**
     * SQL for "the manifest is within the limit of its kind".
     *
     * @return string
     */
    private static function fits_sql(): string {
        global $DB;
        return $DB->sql_length('manifest') . " <= CASE WHEN kind = '" . world_reader::KIND . "' THEN " . package_limits::STORY
            . ' ELSE ' . package_limits::STORED . ' END';
    }

    /**
     * A line under the name of a package that cannot be read, for the lists of packages.
     *
     * @param \stdClass $row The package, as list() has it.
     * @return string HTML; '' for one that can be read.
     */
    public static function unreadable_mark(\stdClass $row): string {
        return !empty($row->readable) ? '' : \html_writer::span(
            s(get_string('packageunreadablemark', 'mod_vrroom')),
            'd-block small text-danger'
        );
    }

    /**
     * Refuse a package whose manifest cannot be read.
     *
     * @param \stdClass $row The whole row.
     * @return array Its decoded manifest.
     * @throws \moodle_exception packageunreadable
     */
    private static function require_readable(\stdClass $row): array {
        $data = self::decode($row->manifest, $row->kind);
        if ($data === null) {
            throw new \moodle_exception('packageunreadable', 'mod_vrroom', '', s($row->title));
        }
        return $data;
    }

    /**
     * Read, check and keep an uploaded package. A world package (world.json at its root) is kept only in the site
     * library, as a story (kind 'world', keep_world()); uploaded to an activity it is refused here as before.
     *
     * @param string $zip The uploaded file.
     * @param int $vrroomid The activity, or 0 for the site library.
     * @param int $userid Who uploads it.
     * @param \context|null $context The activity's context (needed while the activity is being created), or null.
     * @param string $licence The site licence chosen for it (licences::FROM_PACKAGE: as the package states).
     * @return array {ok, errors: [{file, key, message}], id: the row's id when kept}
     */
    public static function upload(
        string $zip,
        int $vrroomid,
        int $userid,
        ?\context $context = null,
        string $licence = licences::FROM_PACKAGE
    ): array {
        global $DB;
        $work = make_request_directory();
        if ($vrroomid === 0 && world_reader::is_world($zip)) {
            // A story (a whole activity as a world package) for the site library's story library.
            $world = world_reader::read($zip, $work);
            if (!$world['ok']) {
                return ['ok' => false, 'errors' => $world['errors'], 'id' => 0];
            }
            return ['ok' => true, 'errors' => [], 'id' => self::keep_world($world, $zip, $userid, $licence)];
        }
        $read = package_reader::read($zip, $work);
        if (!$read['ok']) {
            return ['ok' => false, 'errors' => $read['errors'], 'id' => 0];
        }
        $lost = $vrroomid > 0 ? $DB->get_fieldset('vrroom_packages', 'id', ['vrroomid' => $vrroomid, 'missing' => 1]) : [];
        $id = self::keep($read, $zip, $vrroomid, $userid, $context, $licence);
        if ($vrroomid > 0) {
            // The activity had this package and lost its files (a backup without them): its rooms name the row it had.
            $own = $DB->get_records_select_menu(
                'vrroom_packages',
                'vrroomid = :vrroomid AND sha256 = :sha256 AND id < :id AND missing = 0',
                ['vrroomid' => $vrroomid, 'sha256' => hash_file('sha256', $zip), 'id' => $id],
                'id ASC',
                'id, vrroomid'
            );
            $back = array_values(array_intersect(array_keys($own), $lost));
            if ($back) {
                self::delete($id);
                $id = (int)$back[0];
            }
        }
        return ['ok' => true, 'errors' => [], 'id' => $id];
    }

    /**
     * Keep a package already read and checked (a room of a world package, world_reader): its row and its files.
     *
     * @param array $read package_reader::read()'s result, ok.
     * @param string $zip The package file that was read.
     * @param int $vrroomid The activity, or 0 for the site library.
     * @param int $userid Who uploads it.
     * @param \context|null $context The activity's context (needed while the activity is being created), or null.
     * @param string $licence The site licence chosen for it (licences::FROM_PACKAGE: as the package states).
     * @return int The row's id.
     */
    public static function keep_checked(
        array $read,
        string $zip,
        int $vrroomid,
        int $userid,
        ?\context $context = null,
        string $licence = licences::FROM_PACKAGE
    ): int {
        if (empty($read['ok'])) {
            throw new \coding_exception('Only a package that passed its checks can be kept');
        }
        return self::keep($read, $zip, $vrroomid, $userid, $context, $licence);
    }

    /**
     * Keep a checked world package in the site library as a story (kind 'world'): its row, with what the story library
     * shows of it in the manifest (story_library::describe()), and the package itself under /_package/. None of its
     * files is kept on its own (packagefile.php serves nothing of it); it is read again when it is used.
     *
     * @param array $world world_reader::read()'s result, ok.
     * @param string $zip The uploaded file.
     * @param int $userid Who uploads it.
     * @param string $licence The site licence chosen (licences::FROM_PACKAGE: as the package states).
     * @return int The row's id.
     */
    private static function keep_world(array $world, string $zip, int $userid, string $licence): int {
        global $DB;
        $package = $world['package'];
        $held = licences::resolve($licence, is_string($package['licence'] ?? null) ? $package['licence'] : '');
        $story = \mod_vrroom\local\stories\story_library::describe($zip);
        $title = is_string($package['title'] ?? null) && trim($package['title']) !== '' ? trim($package['title'])
            : (string)$package['id'];
        $row = (object)[
            'vrroomid' => 0,
            'packageid' => $package['id'],
            'version' => $package['version'],
            'kind' => world_reader::KIND,
            'title' => \core_text::substr($title, 0, 255),
            'sha256' => hash_file('sha256', $zip),
            'manifest' => json_encode(
                ['package' => $package, 'world' => $world['world'], 'story' => $story, 'moodlelicence' => $held],
                self::JSON_FLAGS
            ),
            'userid' => $userid,
            'timecreated' => time(),
        ];
        $row->id = $DB->insert_record('vrroom_packages', $row);
        [$place, $area] = self::place(0);
        get_file_storage()->create_file_from_pathname(['contextid' => $place->id, 'component' => 'mod_vrroom',
            'filearea' => $area, 'itemid' => $row->id, 'filepath' => '/_package/',
            'filename' => "{$package['id']}-{$package['version']}.vrpack", 'userid' => $userid, 'license' => $held], $zip);
        return (int)$row->id;
    }

    /**
     * Keep a checked package: its row and its files.
     *
     * @param array $read package_reader::read()'s result (ok).
     * @param string $zip The uploaded file.
     * @param int $vrroomid The activity, or 0.
     * @param int $userid Who uploads it.
     * @param \context|null $context The activity's context, or null to look it up.
     * @param string $licence The site licence chosen (licences::FROM_PACKAGE: as the package states).
     * @return int The row's id.
     */
    private static function keep(
        array $read,
        string $zip,
        int $vrroomid,
        int $userid,
        ?\context $context,
        string $licence
    ): int {
        global $DB;
        $package = $read['package'];
        // The site licence it is held under; package.json's own statement stays as it is in 'package'.
        $held = licences::resolve($licence, is_string($package['licence'] ?? null) ? $package['licence'] : '');
        $title = package_reader::text($read['texts'], (string)($package['title'] ?? ''), 'en');
        $row = (object)[
            'vrroomid' => $vrroomid,
            'packageid' => $package['id'],
            'version' => $package['version'],
            'kind' => ($package['kind'] ?? 'room') === 'exhibit' ? 'exhibit' : 'room',
            'title' => \core_text::substr(trim($title ?? $package['id']), 0, 255),
            'sha256' => hash_file('sha256', $zip),
            'manifest' => json_encode(self::manifest($read, $held), self::JSON_FLAGS),
            'userid' => $userid,
            'timecreated' => time(),
        ];
        $row->id = $DB->insert_record('vrroom_packages', $row);
        [$place, $area] = self::place($vrroomid, $context);
        $fs = get_file_storage();
        foreach ($read['files'] as $path => $file) {
            $dir = dirname($path);
            $fs->create_file_from_pathname(['contextid' => $place->id, 'component' => 'mod_vrroom', 'filearea' => $area,
                'itemid' => $row->id, 'filepath' => $dir === '.' ? '/' : '/' . $dir . '/', 'filename' => basename($path),
                'userid' => $userid, 'license' => $held], $file);
        }
        $fs->create_file_from_pathname(['contextid' => $place->id, 'component' => 'mod_vrroom', 'filearea' => $area,
            'itemid' => $row->id, 'filepath' => '/_package/', 'filename' => "{$package['id']}-{$package['version']}.vrpack",
            'userid' => $userid, 'license' => $held], $zip);
        environment_registry::reset_caches();
        lost_files::found((int)$row->id, $context);
        return (int)$row->id;
    }

    /**
     * Read a kept package again from its own file, which must be the bytes its row names. A restored backup can hold any row
     * and any files: what is read here is what a package with this SHA-256 holds.
     *
     * It is unpacked into a folder of its own. After a package that is ok, call clear_work() when its files have been used: a
     * course can hold hundreds of packages, and Moodle itself empties its request folder only at the end of the process.
     *
     * @param \stdClass $row The package's row (id, vrroomid, packageid, kind, title, sha256).
     * @param \context|null $context The activity's context, or null to look it up.
     * @return array package_reader::read()'s result, zip: the file's path, and work: the folder to clear; not ok when it is
     *     not that package
     * @throws \moodle_exception When the server's disk has no room to read it: that says nothing about the package.
     */
    public static function read_again(\stdClass $row, ?\context $context = null): array {
        [$place, $area] = self::place((int)$row->vrroomid, $context);
        $files = get_file_storage()->get_area_files($place->id, 'mod_vrroom', $area, $row->id, 'id', false);
        $kept = array_filter($files, fn($file) => $file->get_filepath() === '/_package/');
        $work = make_request_directory();
        $result = ['ok' => false];
        try {
            $result = self::read_kept($row, count($kept) === 1 ? reset($kept) : null, $work);
        } finally {
            if (!$result['ok']) {
                remove_dir($work);
            }
        }
        return $result;
    }

    /**
     * Read a package's own file in a work folder (read_again()).
     *
     * @param \stdClass $row The package's row.
     * @param \stored_file|null $file Its own file, or null when it has none.
     * @param string $work An empty folder.
     * @return array See read_again().
     */
    private static function read_kept(\stdClass $row, ?\stored_file $file, string $work): array {
        $zip = $work . '/kept.vrpack';
        $no = fn(string $why) => ['ok' => false, 'errors' => [['file' => '', 'key' => '', 'message' => $why]], 'zip' => $zip,
            'work' => $work];
        $nospace = fn() => new \moodle_exception('packagenospace', 'mod_vrroom', '', s($row->title));
        if ($file && !package_limits::fits((int)$file->get_filesize(), $work)) {
            throw $nospace();
        }
        if (!$file || !$file->copy_content_to($zip) || hash_file('sha256', $zip) !== $row->sha256) {
            return $no('its original file is missing or not the package recorded');
        }
        mkdir($work . '/files');
        $read = package_reader::read($zip, $work . '/files', true);
        if ($read['diskfull']) {
            throw $nospace();
        }
        $kind = ($read['package']['kind'] ?? 'room') === 'exhibit' ? 'exhibit' : 'room';
        if ($read['ok'] && ($read['package']['id'] !== $row->packageid || $kind !== $row->kind)) {
            return $no('its original file is another package');
        }
        return $read + ['zip' => $zip, 'work' => $work];
    }

    /**
     * Delete the folder read_again() unpacked a package into.
     *
     * @param array $read read_again()'s result.
     */
    public static function clear_work(array $read): void {
        if (!empty($read['work'])) {
            remove_dir($read['work']);
        }
    }

    /**
     * Copy a library package into an activity (or return the activity's copy of the same bytes, when it has one).
     *
     * @param int $libraryid The library row.
     * @param int $vrroomid The activity.
     * @param \context|null $context The activity's context, or null to look it up.
     * @return int The activity's row id.
     */
    public static function copy_to_activity(int $libraryid, int $vrroomid, ?\context $context = null): int {
        global $DB;
        $source = $DB->get_record('vrroom_packages', ['id' => $libraryid, 'vrroomid' => 0], '*', MUST_EXIST);
        $existing = $DB->get_record(
            'vrroom_packages',
            ['vrroomid' => $vrroomid, 'sha256' => $source->sha256, 'missing' => 0],
            'id',
            IGNORE_MULTIPLE
        );
        if ($existing) {
            return (int)$existing->id;
        }
        self::require_readable($source);
        $row = clone $source;
        unset($row->id);
        $row->vrroomid = $vrroomid;
        $row->timecreated = time();
        $row->id = $DB->insert_record('vrroom_packages', $row);
        [$from, $fromarea] = self::place(0);
        [$to, $toarea] = self::place($vrroomid, $context);
        $fs = get_file_storage();
        foreach ($fs->get_area_files($from->id, 'mod_vrroom', $fromarea, $libraryid, 'id', false) as $file) {
            $fs->create_file_from_storedfile(['contextid' => $to->id, 'filearea' => $toarea, 'itemid' => $row->id], $file);
        }
        environment_registry::reset_caches();
        return (int)$row->id;
    }

    /**
     * Copy an activity's package into the site library (the reverse of copy_to_activity()): a new library row with the
     * same manifest ('composer' => true kept, so a room composer room copied back into any activity reopens in the
     * composer) and every file of it (composer.json and the package itself included). A copy, not a link: a later resave
     * in the activity leaves the library's copy as it was. When the library already holds a copy of the same bytes, that
     * one is returned.
     *
     * The library row is the copier's (userid), held under the activity package's own site licence, which its maker
     * chose, unless another is given; it is changed on the library page as any other.
     *
     * @param int $id The activity's package row.
     * @param int $userid Who copies it.
     * @param string|null $licence null to keep the package's site licence, or a choice as set_licence() takes it.
     * @return int The library row's id.
     * @throws \dml_missing_record_exception When the row is not an activity's package.
     * @throws \invalid_parameter_exception When the licence is not a choice of this site.
     */
    public static function copy_to_library(int $id, int $userid, ?string $licence = null): int {
        global $DB;
        if ($licence !== null && !array_key_exists($licence, licences::choices())) {
            throw new \invalid_parameter_exception('not a licence of this site: ' . $licence);
        }
        $source = $DB->get_record_select(
            'vrroom_packages',
            'id = :id AND vrroomid > 0 AND missing = 0',
            ['id' => $id],
            '*',
            MUST_EXIST
        );
        $existing = $DB->get_record(
            'vrroom_packages',
            ['vrroomid' => 0, 'sha256' => $source->sha256, 'kind' => $source->kind],
            'id',
            IGNORE_MULTIPLE
        );
        if ($existing) {
            return (int)$existing->id;
        }
        self::require_readable($source);
        [$from, $fromarea] = self::place((int)$source->vrroomid);
        [$to, $toarea] = self::place(0);
        $transaction = $DB->start_delegated_transaction();
        $row = clone $source;
        unset($row->id);
        $row->vrroomid = 0;
        $row->userid = $userid;
        $row->timecreated = time();
        $row->id = $DB->insert_record('vrroom_packages', $row);
        $fs = get_file_storage();
        foreach ($fs->get_area_files($from->id, 'mod_vrroom', $fromarea, $id, 'id', false) as $file) {
            $fs->create_file_from_storedfile(
                ['contextid' => $to->id, 'filearea' => $toarea, 'itemid' => $row->id, 'userid' => $userid],
                $file
            );
        }
        $transaction->allow_commit();
        if ($licence !== null) {
            self::set_licence((int)$row->id, $licence);
        }
        environment_registry::reset_caches();
        return (int)$row->id;
    }

    /**
     * Where a package's files are kept.
     *
     * @param int $vrroomid The activity, or 0 for the library.
     * @param \context|null $context The activity's context when known (while it is being created).
     * @return array [context, file area]
     */
    public static function place(int $vrroomid, ?\context $context = null): array {
        if ($vrroomid === 0) {
            return [\context_system::instance(), self::LIBRARY_AREA];
        }
        if ($context instanceof \context_module) {
            return [$context, self::ACTIVITY_AREA];
        }
        $cm = get_coursemodule_from_instance('vrroom', $vrroomid, 0, false, MUST_EXIST);
        return [\context_module::instance($cm->id), self::ACTIVITY_AREA];
    }

    /**
     * A package's row with its manifest decoded; one that has lost its files is not there (get_lost()).
     *
     * @param int $id The row's id.
     * @return \stdClass|null With data (the decoded manifest, [] when it cannot be read) and readable.
     */
    public static function get(int $id): ?\stdClass {
        return self::read_rows('id = :id AND missing = 0', ['id' => $id])[$id] ?? null;
    }

    /**
     * The row of a package that came to this site without its files (lost_files), with its manifest decoded: what the rooms
     * that name it may still say of it. Nothing of it can be shown.
     *
     * @param int $id The row's id.
     * @return \stdClass|null As get() has it.
     */
    public static function get_lost(int $id): ?\stdClass {
        return self::read_rows('id = :id AND missing = 1', ['id' => $id])[$id] ?? null;
    }

    /**
     * The packages of the library (vrroomid 0) or of an activity, newest first: rooms, exhibits and, in the library,
     * stories (kind 'world').
     *
     * @param int $vrroomid The activity, or 0.
     * @return \stdClass[] Without their manifests; readable (0 or 1) says whether the manifest is within the limit.
     */
    public static function list(int $vrroomid): array {
        global $DB;
        return array_values($DB->get_records(
            'vrroom_packages',
            ['vrroomid' => $vrroomid, 'missing' => 0],
            'timecreated DESC, id DESC',
            self::COLUMNS . ', CASE WHEN ' . self::fits_sql() . ' THEN 1 ELSE 0 END AS readable'
        ));
    }

    /**
     * A package's decoded manifest (a row from list() has none: it is read).
     *
     * @param \stdClass $row The package.
     * @return array
     */
    private static function data(\stdClass $row): array {
        return $row->data ?? self::get((int)$row->id)->data ?? [];
    }

    /**
     * What a package's package.json states as its licence, unchanged.
     *
     * @param \stdClass $row The package.
     * @return string The statement; '' when its maker stated none.
     */
    public static function licence(\stdClass $row): string {
        return licences::stated(self::data($row));
    }

    /**
     * The site licence a package is held under (Site administration > Licence).
     *
     * @param \stdClass $row The package.
     * @return string The licence's short name.
     */
    public static function site_licence(\stdClass $row): string {
        return licences::held(self::data($row));
    }

    /**
     * A package's licence for people to read: Moodle's name for its site licence, with the maker's statement beside it
     * when that says something else.
     *
     * @param \stdClass $row The package.
     * @return string plain text (escape it)
     */
    public static function licence_label(\stdClass $row): string {
        $data = self::data($row);
        return licences::label(licences::held($data), licences::stated($data));
    }

    /**
     * A package's licence as HTML: its label, linked to the licence's page.
     *
     * @param \stdClass $row The package.
     * @return string HTML
     */
    public static function licence_html(\stdClass $row): string {
        $data = self::data($row);
        return licences::html(licences::held($data), licences::stated($data));
    }

    /**
     * Change the site licence a stored package is held under, for it and every file of it (the package itself is not
     * changed: its package.json keeps what its maker stated).
     *
     * @param int $id The package row.
     * @param string $choice licences::FROM_PACKAGE (as the package states) or an active site licence's short name.
     * @return string The licence it is held under now.
     * @throws \invalid_parameter_exception When the choice is neither.
     */
    public static function set_licence(int $id, string $choice): string {
        global $DB;
        if (!array_key_exists($choice, licences::choices())) {
            throw new \invalid_parameter_exception('not a licence of this site: ' . $choice);
        }
        $row = $DB->get_record('vrroom_packages', ['id' => $id], '*', MUST_EXIST);
        $data = self::require_readable($row);
        $held = licences::resolve($choice, licences::stated($data));
        $data['moodlelicence'] = $held;
        $DB->set_field(
            'vrroom_packages',
            'manifest',
            json_encode($data, self::JSON_FLAGS),
            ['id' => $id]
        );
        [$place, $area] = self::place((int)$row->vrroomid);
        foreach (get_file_storage()->get_area_files($place->id, 'mod_vrroom', $area, $id, 'id', false) as $file) {
            if ($file->get_license() !== $held) {
                $file->set_license($held);
            }
        }
        return $held;
    }

    /**
     * The exhibit packages an activity may place: its own, and the site library's.
     *
     * @param int $vrroomid The activity.
     * @return \stdClass[] rows with data (the decoded manifest), the activity's own first
     */
    public static function exhibits(int $vrroomid): array {
        global $DB;
        [$in, $params] = $DB->get_in_or_equal([$vrroomid, 0], SQL_PARAMS_NAMED);
        $rows = self::read_rows(
            "kind = :kind AND missing = 0 AND vrroomid {$in}",
            ['kind' => 'exhibit'] + $params,
            'vrroomid DESC, title ASC, id DESC'
        );
        return array_values(array_filter($rows, fn($row) => $row->readable));
    }

    /**
     * The room packages an activity may use (the registry's packs 'pkg<id>'): its own, and the site library's.
     *
     * @param int $vrroomid The activity, or 0 for the library's only.
     * @return \stdClass[] rows with data (the decoded manifest)
     */
    public static function rooms(int $vrroomid): array {
        global $DB;
        [$in, $params] = $DB->get_in_or_equal(array_unique([$vrroomid, 0]), SQL_PARAMS_NAMED);
        return array_values(self::read_rows("kind = :kind AND missing = 0 AND vrroomid {$in}", ['kind' => 'room'] + $params));
    }

    /**
     * An activity's own packages, rooms and exhibits.
     *
     * @param int $vrroomid The activity.
     * @return \stdClass[] rows with data (the decoded manifest) and readable
     */
    public static function own(int $vrroomid): array {
        return array_values(self::read_rows('vrroomid = :vrroomid AND missing = 0', ['vrroomid' => $vrroomid]));
    }

    /**
     * Whether a package was made with the room composer ('composer' => true in its stored manifest).
     *
     * @param \stdClass $row The package (its manifest, or data decoded).
     * @return bool
     */
    public static function composed(\stdClass $row): bool {
        if (isset($row->data) && is_array($row->data)) {
            $data = $row->data;
        } else if (isset($row->manifest)) {
            $data = self::decode((string)$row->manifest, $row->kind ?? 'room');
        } else {
            $data = self::data($row);
        }
        return is_array($data) && !empty($data['composer']);
    }

    /**
     * Replace a kept package in place with a new, checked version of it (a room composer resave): the same row and key
     * (pkg<id>), so the scenes that use it keep it; its manifest, version, title, SHA-256 and files are the new ones.
     * Its site licence and room composer flag carry over.
     *
     * @param int $id The row's id.
     * @param array $read package_reader::read()'s result, ok.
     * @param string $zip The package file that was read.
     * @param int $userid Who saves it.
     * @param \context $context The context the package's files are kept in (the activity's, for an activity package).
     */
    public static function replace(int $id, array $read, string $zip, int $userid, \context $context): void {
        global $DB;
        if (empty($read['ok'])) {
            throw new \coding_exception('Only a package that passed its checks can be kept');
        }
        $row = $DB->get_record('vrroom_packages', ['id' => $id], '*', MUST_EXIST);
        [$place, $area] = self::place((int)$row->vrroomid, $context);
        if ((int)$place->id !== (int)$context->id) {
            throw new \coding_exception('A package is replaced only in the context it is kept in');
        }
        $old = self::decode($row->manifest, $row->kind) ?? [];
        $package = $read['package'];
        $held = is_string($old['moodlelicence'] ?? null) && $old['moodlelicence'] !== ''
            ? $old['moodlelicence']
            : licences::resolve(licences::FROM_PACKAGE, is_string($package['licence'] ?? null) ? $package['licence'] : '');
        $title = package_reader::text($read['texts'], (string)($package['title'] ?? ''), 'en');
        $manifest = self::manifest($read, $held);
        if (!empty($old['composer'])) {
            $manifest['composer'] = true;
        }
        $transaction = $DB->start_delegated_transaction();
        $DB->update_record('vrroom_packages', (object)[
            'id' => $id,
            'packageid' => $package['id'],
            'version' => $package['version'],
            'title' => \core_text::substr(trim($title ?? $package['id']), 0, 255),
            'sha256' => hash_file('sha256', $zip),
            'manifest' => json_encode($manifest, self::JSON_FLAGS),
            'userid' => $userid,
            'missing' => 0,
        ]);
        $fs = get_file_storage();
        $fs->delete_area_files($place->id, 'mod_vrroom', $area, $id);
        foreach ($read['files'] as $path => $file) {
            $dir = dirname($path);
            $fs->create_file_from_pathname(['contextid' => $place->id, 'component' => 'mod_vrroom', 'filearea' => $area,
                'itemid' => $id, 'filepath' => $dir === '.' ? '/' : '/' . $dir . '/', 'filename' => basename($path),
                'userid' => $userid, 'license' => $held], $file);
        }
        $fs->create_file_from_pathname(['contextid' => $place->id, 'component' => 'mod_vrroom', 'filearea' => $area,
            'itemid' => $id, 'filepath' => '/_package/', 'filename' => "{$package['id']}-{$package['version']}.vrpack",
            'userid' => $userid, 'license' => $held], $zip);
        $transaction->allow_commit();
        environment_registry::reset_caches();
    }

    /**
     * Delete a package: its files and its row.
     *
     * @param int $id The row's id.
     */
    public static function delete(int $id): void {
        global $DB;
        $row = $DB->get_record('vrroom_packages', ['id' => $id]);
        if (!$row) {
            return;
        }
        [$context, $area] = self::place((int)$row->vrroomid);
        get_file_storage()->delete_area_files($context->id, 'mod_vrroom', $area, $id);
        $DB->delete_records('vrroom_packages', ['id' => $id]);
        environment_registry::reset_caches();
    }

    /**
     * Delete an activity's packages (the activity is being deleted).
     *
     * @param int $vrroomid The activity.
     * @param \context $context Its context.
     */
    public static function delete_activity(int $vrroomid, \context $context): void {
        global $DB;
        get_file_storage()->delete_area_files($context->id, 'mod_vrroom', self::ACTIVITY_AREA);
        $DB->delete_records('vrroom_packages', ['vrroomid' => $vrroomid]);
        environment_registry::reset_caches();
    }

    /**
     * The package file as it was uploaded (.vrpack, kept under /_package/).
     *
     * @param \stdClass $row The package.
     * @return \stored_file|null
     */
    public static function original(\stdClass $row): ?\stored_file {
        [$context, $area] = self::place((int)$row->vrroomid);
        $files = get_file_storage()->get_directory_files(
            $context->id,
            'mod_vrroom',
            $area,
            (int)$row->id,
            '/_package/',
            false,
            false
        );
        return $files ? reset($files) : null;
    }

    /**
     * The address that downloads a package as it was uploaded (packagedownload.php).
     *
     * @param \stdClass $row The package.
     * @return \moodle_url
     */
    public static function download_url(\stdClass $row): \moodle_url {
        return new \moodle_url('/mod/vrroom/packagedownload.php', ['id' => (int)$row->id]);
    }

    /**
     * One file of a package.
     *
     * @param \stdClass $row The package.
     * @param string $path Its path in the package (models/x.glb).
     * @return \stored_file|null
     */
    public static function file(\stdClass $row, string $path): ?\stored_file {
        if (str_contains($path, '..') || str_starts_with($path, '_package')) {
            return null;
        }
        [$context, $area] = self::place((int)$row->vrroomid);
        $dir = dirname($path);
        $file = get_file_storage()->get_file(
            $context->id,
            'mod_vrroom',
            $area,
            (int)$row->id,
            $dir === '.' ? '/' : '/' . $dir . '/',
            basename($path)
        );
        return $file ?: null;
    }
}
