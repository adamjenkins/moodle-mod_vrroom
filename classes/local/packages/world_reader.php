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

use mod_vrroom\local\attempt\mechanics;
use mod_vrroom\local\daylight;
use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\graph\graph_validator;
use mod_vrroom\local\live_settings;
use mod_vrroom\local\runtime\registry as runtime_registry;
use mod_vrroom\local\scene\environment_registry;
use mod_vrroom\local\scene\room_looks;
use mod_vrroom\local\scene\scene_validator;

/**
 * Read and check an uploaded world package (.vrpack of kind 'world'): several rooms, the links
 * between them, each room's scene document, the files and exhibits those scenes use, and the activity's task graph,
 * much as a Moodle course is backed up to an MBZ.
 *
 * The format (vrroom-package/1, kind 'world'):
 * - package.json: {schema: vrroom-package/1, kind: 'world', id, version, title?, summary?, licence?, source?};
 * - world.json: {start: room id, rooms: [{id, title}], links: [{from: room id, at: [x, y, z], to: room id,
 *   arrive: start point id, "start" or [x, y, z], label?, id?, yaw?}], notes?: [text], summary?: plain text of at most
 *   MAX_SUMMARY characters (what the story is, for a library's card), preview?: the path in the world of a JPEG or PNG
 *   of at most MAX_PREVIEW bytes (its picture: a room's rooms/<room id>/preview.jpg, or preview.jpg at the root)}. A
 *   link with an id that names a portal of its room's scene document is that portal (not added twice);
 * - settings.json (optional): the activity's settings ({key: value}, SETTINGS' keys; checked as the activity form
 *   allows them; a key it does not know is left out with a notice). Never grades, course or module ids, nor people;
 * - rooms/<room id>/...: each room laid out exactly as a room package (package.json, room.glb, lang/, models/, ...).
 *   A room may leave it out only when its scene document stands it in a built-in hall, an installed room (a built-in
 *   room by reference: the importing site's own copy is used), or a model or 360° photo carried under files/;
 * - scenes/<room id>.json (optional): that room's whole scene document (vrroom-scene/1: props, physical things,
 *   plates, doors, characters, zones, portals);
 * - files/<area>/<item id><file path><file name> (as the scene documents' file references {area, itemid, filepath,
 *   filename} name them): the activity's own editor files the scenes use (models, pictures, sounds, videos, 360°
 *   photos). Imported, each gets the room editor's own upload checks and becomes one of the activity's editor files;
 * - exhibits/pkg<n>/...: each exhibit the scenes place (as {kind: 'exhibit', package: 'pkg<n>'}), laid out exactly as
 *   an exhibit package;
 * - graph.json (optional): the activity's task graph (vrroom-graph/1).
 *
 * What a world never carries:
 * - nothing about people, ever: no attempts, statements, grades, question answers, live sessions, nor who made or
 *   uploaded anything (the importing site records its own uploader);
 * - no questions: an answer-question task keeps its slot with its question link cleared, and nothing is ever created
 *   in a question bank.
 * Licence fields travel as they are, including none: each room's and exhibit's package.json and LICENSE are carried
 * unchanged, and the world's own licence is never added to or mapped.
 *
 * Nothing is trusted and nothing is stored here. As for a room package (package_reader), there is no limit on how many
 * rooms or files or how large: only safety and format are checked. The world's entries are checked from the central
 * directory (names, links, encryption, compression ratios), extracted one at a time, streamed and counted; each room's
 * and exhibit's files are then packed again on their own (stored, not compressed) and read by package_reader, so they
 * get every check a package gets. Models the scenes use are checked as glTF here (the importer gives every file the
 * editor's own checks on the stored copy). Scene documents and the graph are checked with scene_validator and
 * graph_validator.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class world_reader {
    /** @var string package.json's kind for a world. */
    public const KIND = 'world';

    /** @var string[] Files at the root a world may have. */
    public const ROOT_FILES = ['package.json', 'world.json', 'graph.json', 'settings.json', 'LICENSE', 'CREDITS.md', 'FACTS.md',
        'preview.jpg', 'preview.png'];

    /** @var int Longest summary in world.json, in characters. */
    public const MAX_SUMMARY = 1000;

    /** @var int Largest preview picture, in bytes. */
    public const MAX_PREVIEW = 1048576;

    /** @var string[] The settings settings.json may hold (columns of the activity). */
    public const SETTINGS = ['intro', 'introformat', 'livemode', 'liverooms', 'livemaxusers', 'livevideo', 'livedance',
        'stagevoice', 'startmood', 'daycycle', 'weather', 'timepressure', 'failgrade', 'failretry', 'completionobjectives',
        'characterai', 'characterhint'];

    /** @var string[] Settings whose value is a name from a list that grows (room_looks' moods and weathers): a name this
     * site does not have is left out with a notice, not a refused world. */
    public const LISTS = ['startmood', 'weather'];

    /** @var string[] Keys an answer-question objective may carry that name a question: never carried. */
    public const QUESTION_KEYS = ['question', 'questionid', 'questionbankentryid', 'qbeid', 'questionversion'];

    /** @var array Errors so far: [{file, key, message}]. */
    private array $errors = [];

    /** @var array Advice so far: [{file, key, message}]. */
    private array $warnings = [];

    /**
     * Whether a zip is a world package: it has world.json at its root (a room package never has).
     *
     * Only the central directory is looked at; the world's checks are read()'s.
     *
     * @param string $zip The file.
     * @return bool
     */
    public static function is_world(string $zip): bool {
        if (!is_file($zip) || filesize($zip) === 0) {
            return false;
        }
        $archive = new \ZipArchive();
        if ($archive->open($zip, \ZipArchive::RDONLY) !== true) {
            return false;
        }
        $found = $archive->locateName('world.json') !== false;
        $archive->close();
        return $found;
    }

    /**
     * Read and check a world package.
     *
     * @param string $zip The uploaded file.
     * @param string $workdir An empty directory to extract into (make_request_directory()).
     * @return array {ok: bool, errors: [{file, key, message}], warnings: [{file, key, message}], package: array,
     *     world: array (world.json, checked), rooms: [room id => {read: package_reader::read() result, zip: the room
     *     packed on its own} or null for a room carried only by its scene document], scenes: [room id => scene document],
     *     graph: array|null, cleared: string[] (titles of the objectives whose question link was cleared),
     *     files: [files/... path => extracted file] (those the scenes use), exhibits: [pkg<n> => {read, zip}] (those the
     *     scenes place), settings: [key => value] (settings.json, checked; [] when the world has none)}
     */
    public static function read(string $zip, string $workdir): array {
        $reader = new self();
        return $reader->run($zip, $workdir);
    }

    /**
     * The checks, in order.
     *
     * @param string $zip The uploaded file.
     * @param string $workdir Where to extract.
     * @return array See read().
     */
    private function run(string $zip, string $workdir): array {
        $result = ['ok' => false, 'errors' => [], 'warnings' => [], 'package' => [], 'world' => [], 'rooms' => [],
            'scenes' => [], 'graph' => null, 'cleared' => [], 'files' => [], 'exhibits' => [], 'settings' => []];
        // No limit on a world's size, so a large one must not run out of time or memory part-way.
        \core_php_time_limit::raise();
        raise_memory_limit(MEMORY_HUGE);
        $entries = $this->entries($zip);
        if ($this->errors) {
            return ['errors' => $this->errors] + $result;
        }
        // Its rooms are unpacked, packed again each as a package of its own, and read from that.
        if (!package_limits::fits(3 * array_sum($entries), $workdir)) {
            $this->fail('', '', get_string('pkgread_nospace', 'mod_vrroom', display_size(3 * array_sum($entries))));
            return ['errors' => $this->errors] + $result;
        }
        $files = $this->extract($zip, $entries, $workdir);
        if ($this->errors) {
            return ['errors' => $this->errors] + $result;
        }
        $package = $this->package($files);
        $world = $this->world($files);
        if ($this->errors) {
            return ['errors' => $this->errors, 'warnings' => $this->warnings] + $result;
        }
        $roomids = array_column($world['rooms'], 'id');
        // Every folder and scene document belongs to a room of world.json.
        $roomfiles = [];
        $scenefiles = [];
        $editorfiles = [];
        $exhibitfiles = [];
        foreach ($files as $name => $file) {
            $segments = explode('/', $name);
            if ($segments[0] === 'files') {
                $editorfiles[$name] = $file;
            } else if ($segments[0] === 'exhibits') {
                $exhibitfiles[$segments[1]][implode('/', array_slice($segments, 2))] = $file;
            } else if ($segments[0] === 'rooms') {
                if (!in_array($segments[1], $roomids, true)) {
                    $this->fail($name, '', get_string('worldread_roomnotlisted', 'mod_vrroom'));
                    continue;
                }
                $roomfiles[$segments[1]][implode('/', array_slice($segments, 2))] = $file;
            } else if ($segments[0] === 'scenes') {
                $roomid = substr($segments[1], 0, -strlen('.json'));
                if (!in_array($roomid, $roomids, true)) {
                    $this->fail($name, '', get_string('worldread_scenenotlisted', 'mod_vrroom'));
                    continue;
                }
                $scenefiles[$roomid] = $file;
            }
        }
        $scenes = [];
        foreach ($scenefiles as $roomid => $file) {
            $scene = $this->scene($roomid, $file);
            if ($scene !== null) {
                $scenes[$roomid] = $scene;
            }
        }
        $this->unique_ids($scenes);
        $rooms = [];
        foreach ($roomids as $n => $roomid) {
            $rooms[$roomid] = $this->room($roomid, $roomfiles[$roomid] ?? [], $scenes[$roomid] ?? null, $workdir, $n);
        }
        $this->figures($scenes, $rooms);
        $used = $this->editor_files($scenes, $editorfiles);
        $exhibits = [];
        $placed = self::placed_exhibits($scenes);
        $n = 0;
        foreach ($exhibitfiles as $key => $contents) {
            if (!isset($placed[$key])) {
                $this->warnings[] = ['file' => "exhibits/{$key}/", 'key' => '',
                    'message' => get_string('worldread_exhibitnotplaced', 'mod_vrroom')];
                continue;
            }
            $exhibit = $this->package_folder("exhibits/{$key}/", $contents, $workdir, 'exhibit-' . $n++, 'exhibit');
            if ($exhibit !== null) {
                $exhibits[$key] = $exhibit;
            }
        }
        $graph = null;
        $cleared = [];
        if (isset($files['graph.json'])) {
            [$graph, $cleared] = $this->graph($files['graph.json']);
        }
        $this->links($world, $scenes);
        $settings = isset($files['settings.json']) ? $this->settings($files['settings.json']) : [];
        return ['ok' => !$this->errors, 'errors' => $this->errors, 'warnings' => $this->warnings, 'package' => $package,
            'world' => $world, 'rooms' => $rooms, 'scenes' => $scenes, 'graph' => $graph, 'cleared' => $cleared,
            'files' => $used, 'exhibits' => $exhibits, 'settings' => $settings];
    }

    /**
     * Warn of a person whose figure the world's own room does not have: an ordinary avatar would stand there.
     *
     * @param array $scenes [room id => scene document]
     * @param array $rooms [room id => room(), or null for a room without files]
     */
    private function figures(array $scenes, array $rooms): void {
        foreach ($scenes as $roomid => $scene) {
            if (!isset($rooms[$roomid]['read'])) {
                continue;
            }
            $known = array_column($rooms[$roomid]['read']['room']['figures'] ?? [], 'name');
            foreach (is_array($scene['characters'] ?? null) ? $scene['characters'] : [] as $i => $person) {
                $figure = $person['look']['figure'] ?? null;
                if (is_string($figure) && !in_array($figure, $known, true)) {
                    $this->warnings[] = ['file' => "scenes/{$roomid}.json", 'key' => "characters[{$i}].look.figure",
                        'message' => get_string('worldread_figureunknown', 'mod_vrroom', $figure)];
                }
            }
        }
    }

    /**
     * Note a failure.
     *
     * @param string $file The file in the world ('' for the world itself).
     * @param string $key The key or entry concerned ('' when none).
     * @param string $message What is wrong.
     */
    private function fail(string $file, string $key, string $message): void {
        $this->errors[] = ['file' => $file, 'key' => $key, 'message' => $message];
    }

    /**
     * The world's entries, from the central directory: names, links, encryption, compression.
     *
     * @param string $zip The file.
     * @return array [path => declared size]
     */
    private function entries(string $zip): array {
        $size = is_file($zip) ? (int)filesize($zip) : 0;
        $archive = new \ZipArchive();
        if ($size === 0 || $archive->open($zip, \ZipArchive::RDONLY) !== true) {
            $this->fail('', '', get_string('worldread_notzip', 'mod_vrroom'));
            return [];
        }
        if (package_limits::overlapping($archive, $size)) {
            $archive->close();
            $this->fail('', '', get_string('worldread_overlapping', 'mod_vrroom'));
            return [];
        }
        $entries = [];
        $seen = [];
        for ($i = 0; $i < $archive->numFiles; $i++) {
            $stat = $archive->statIndex($i, \ZipArchive::FL_UNCHANGED);
            $name = (string)($stat['name'] ?? '');
            if ($name === '' || str_ends_with($name, '/')) {
                if (!$this->good_folder(rtrim($name, '/'))) {
                    $this->fail($name, '', get_string('worldread_badfolder', 'mod_vrroom'));
                }
                continue;
            }
            if (!$this->good_name($name)) {
                continue;
            }
            $lower = \core_text::strtolower($name);
            if (isset($seen[$lower])) {
                $this->fail($name, '', get_string('worldread_twice', 'mod_vrroom'));
                continue;
            }
            $seen[$lower] = true;
            if (
                $archive->getExternalAttributesIndex($i, $opsys, $attr) && $opsys === \ZipArchive::OPSYS_UNIX
                    && (($attr >> 16) & 0170000) === 0120000
            ) {
                $this->fail($name, '', get_string('worldread_symlink', 'mod_vrroom'));
                continue;
            }
            if (($stat['encryption_method'] ?? 0) !== 0) {
                $this->fail($name, '', get_string('worldread_encrypted', 'mod_vrroom'));
                continue;
            }
            $declared = (int)($stat['size'] ?? 0);
            $packed = (int)($stat['comp_size'] ?? 0);
            if ($declared > 0 && ($packed === 0 || $declared / $packed > package_limits::RATIO)) {
                $this->fail($name, '', get_string('worldread_ratio', 'mod_vrroom', package_limits::RATIO));
                continue;
            }
            if (str_ends_with($name, '.json') && $declared > editor_manager::MAX_DOCUMENT_BYTES) {
                $this->fail($name, '', get_string(
                    'pkgread_jsonlarge',
                    'mod_vrroom',
                    display_size(editor_manager::MAX_DOCUMENT_BYTES)
                ));
                continue;
            }
            $entries[$name] = $declared;
        }
        $archive->close();
        return $entries;
    }

    /**
     * Whether a folder entry is one a world may have: rooms/, rooms/<room id>/ and the folders under it, scenes/,
     * files/ and its folders, exhibits/pkg<n>/ and the folders under it.
     *
     * @param string $name The folder's name, without its last slash.
     * @return bool
     */
    private function good_folder(string $name): bool {
        if (in_array($name, ['rooms', 'scenes', 'files', 'exhibits'], true)) {
            return true;
        }
        if (str_starts_with($name, 'files/')) {
            return self::good_file_path($name . '/x', true);
        }
        if (preg_match('~^exhibits/pkg[1-9][0-9]{0,9}(/[a-z0-9][a-z0-9._-]*)?\z~', $name) === 1) {
            return !str_contains($name, '..');
        }
        return preg_match('~^rooms/[a-z0-9][a-z0-9-]{0,39}(/[a-z0-9][a-z0-9._-]*)?\z~', $name) === 1
            && !str_contains($name, '..');
    }

    /**
     * Whether an entry's name is one a world may have: a root file of ROOT_FILES, scenes/<room id>.json, a file of
     * rooms/<room id>/ or exhibits/pkg<n>/ named as in a package (package_reader checks their own names once each is
     * packed alone), or an editor file files/<area>/<item id>/...
     *
     * @param string $name The entry's name.
     * @return bool
     */
    private function good_name(string $name): bool {
        $segments = explode('/', $name);
        if (str_contains($name, '..') || str_contains($name, '\\')) {
            $this->fail($name, '', get_string('worldread_dotsbackslash', 'mod_vrroom'));
            return false;
        }
        if (count($segments) === 1) {
            if (!in_array($name, self::ROOT_FILES, true)) {
                $this->fail($name, '', get_string('worldread_badrootfile', 'mod_vrroom', implode(', ', self::ROOT_FILES)));
                return false;
            }
            return true;
        }
        if ($segments[0] === 'files') {
            if (!self::good_file_path($name, false)) {
                $this->fail($name, '', get_string('worldread_badfilepath', 'mod_vrroom', implode(', ', editor_manager::AREAS)));
                return false;
            }
            return true;
        }
        if ($segments[0] === 'exhibits') {
            $exhibit = '~^exhibits/pkg[1-9][0-9]{0,9}/[A-Za-z0-9][A-Za-z0-9._-]*(/[a-z0-9][a-z0-9._-]*)?\z~';
            if (preg_match($exhibit, $name) !== 1) {
                $this->fail($name, '', get_string('worldread_badexhibitpath', 'mod_vrroom'));
                return false;
            }
            return true;
        }
        if ($segments[0] === 'scenes') {
            if (count($segments) !== 2 || preg_match('/^[a-z0-9][a-z0-9-]{0,39}\.json\z/', $segments[1]) !== 1) {
                $this->fail($name, '', get_string('worldread_badscenepath', 'mod_vrroom'));
                return false;
            }
            return true;
        }
        $room = '~^rooms/[a-z0-9][a-z0-9-]{0,39}/[A-Za-z0-9][A-Za-z0-9._-]*(/[a-z0-9][a-z0-9._-]*)?\z~';
        if ($segments[0] !== 'rooms' || preg_match($room, $name) !== 1) {
            $this->fail($name, '', get_string('worldread_badname', 'mod_vrroom'));
            return false;
        }
        return true;
    }

    /**
     * Extract each entry, streamed, counting the real bytes; stop at the declared size.
     *
     * @param string $zip The file.
     * @param array $entries [path => declared size]
     * @param string $workdir Where to put them.
     * @return array [path => extracted file]
     */
    private function extract(string $zip, array $entries, string $workdir): array {
        $archive = new \ZipArchive();
        if ($archive->open($zip, \ZipArchive::RDONLY) !== true) {
            $this->fail('', '', get_string('worldread_reopen', 'mod_vrroom'));
            return [];
        }
        $files = [];
        $n = 0;
        foreach ($entries as $name => $declared) {
            // Never written by its zip name: a numbered name of our own.
            $target = $workdir . '/entry-' . $n++;
            $in = $archive->getStream($name);
            $out = fopen($target, 'wb');
            if ($out === false) {
                if ($in) {
                    fclose($in);
                }
                $this->fail($name, '', get_string('worldread_cannotwrite', 'mod_vrroom'));
                continue;
            }
            $count = 0;
            $toolong = false;
            $short = false;
            while ($in && !feof($in)) {
                // A forged entry (its declared size not its real one) makes libzip warn while reading: it is refused
                // below for its size, so the warning says nothing more.
                $chunk = @fread($in, 65536);
                if ($chunk === false) {
                    break;
                }
                $count += strlen($chunk);
                if ($count > $declared) {
                    $toolong = true;
                    break;
                }
                if (fwrite($out, $chunk) !== strlen($chunk)) {
                    $short = true;
                    break;
                }
            }
            if ($in) {
                fclose($in);
            }
            fclose($out);
            if ($short) {
                $this->fail($name, '', get_string('worldread_cannotwriteall', 'mod_vrroom'));
                continue;
            }
            if ($toolong || $count !== $declared) {
                $this->fail($name, '', get_string('worldread_sizemismatch', 'mod_vrroom'));
                continue;
            }
            $files[$name] = $target;
        }
        $archive->close();
        return $files;
    }

    /**
     * A JSON file of the world, decoded.
     *
     * @param string $name Its name in the world.
     * @param string $file The extracted file.
     * @return array|null The object, or null (failed).
     */
    private function json(string $name, string $file): ?array {
        $data = json_decode((string)file_get_contents($file), true, 64);
        if (!is_array($data) || ($data !== [] && array_is_list($data))) {
            $this->fail($name, '', get_string('worldread_notjson', 'mod_vrroom'));
            return null;
        }
        return $data;
    }

    /**
     * package.json: the world's own keys.
     *
     * @param array $files [path => extracted file]
     * @return array package.json
     */
    private function package(array $files): array {
        if (!isset($files['package.json'])) {
            $this->fail('package.json', '', get_string('worldread_packagemissing', 'mod_vrroom'));
            return [];
        }
        $package = $this->json('package.json', $files['package.json']);
        if ($package === null) {
            return [];
        }
        if (($package['schema'] ?? null) !== package_reader::SCHEMA) {
            $this->fail('package.json', 'schema', get_string('worldread_schema', 'mod_vrroom', package_reader::SCHEMA));
        }
        if (($package['kind'] ?? null) !== self::KIND) {
            $this->fail('package.json', 'kind', get_string('worldread_kind', 'mod_vrroom'));
        }
        $id = $package['id'] ?? null;
        if (!is_string($id) || preg_match(environment_registry::ROOM_PATTERN, $id) !== 1) {
            $this->fail('package.json', 'id', get_string('worldread_badid', 'mod_vrroom'));
        }
        if (!is_string($package['version'] ?? null) || preg_match('/^\d{1,4}\.\d{1,4}\.\d{1,4}$/', $package['version']) !== 1) {
            $this->fail('package.json', 'version', get_string('worldread_badversion', 'mod_vrroom'));
        }
        foreach (['title', 'summary', 'source'] as $key) {
            if (array_key_exists($key, $package) && !self::plain($package[$key])) {
                $this->fail('package.json', $key, get_string('worldread_plain', 'mod_vrroom'));
            }
        }
        if (array_key_exists('licence', $package) && !environment_registry::valid_package_licence($package['licence'])) {
            $this->fail(
                'package.json',
                'licence',
                get_string('worldread_badlicence', 'mod_vrroom', environment_registry::MAX_LICENCE_LENGTH)
            );
        }
        return $package;
    }

    /**
     * world.json: the rooms, the start room and the links' shapes (which rooms they join is checked here; where they
     * arrive, once the scene documents are read: links()).
     *
     * @param array $files [path => extracted file]
     * @return array world.json, checked: {start, rooms: [{id, title}], links: [...], notes: [text], summary?, preview?}
     */
    private function world(array $files): array {
        $world = ['start' => '', 'rooms' => [], 'links' => [], 'notes' => []];
        if (!isset($files['world.json'])) {
            $this->fail('world.json', '', get_string('worldread_worldmissing', 'mod_vrroom'));
            return $world;
        }
        $data = $this->json('world.json', $files['world.json']);
        if ($data === null) {
            return $world;
        }
        $rooms = $data['rooms'] ?? null;
        if (!is_array($rooms) || !array_is_list($rooms) || !$rooms) {
            $this->fail('world.json', 'rooms', get_string('worldread_norooms', 'mod_vrroom'));
            return $world;
        }
        $ids = [];
        foreach ($rooms as $i => $room) {
            $id = is_array($room) ? ($room['id'] ?? null) : null;
            if (!is_string($id) || preg_match(environment_registry::ROOM_PATTERN, $id) !== 1 || isset($ids[$id])) {
                $this->fail('world.json', "rooms[{$i}].id", get_string('worldread_badroomid', 'mod_vrroom'));
                continue;
            }
            $title = $room['title'] ?? $id;
            if (!self::plain($title) || trim($title) === '') {
                $this->fail('world.json', "rooms[{$i}].title", get_string('worldread_badroomtitle', 'mod_vrroom'));
                $title = $id;
            }
            $ids[$id] = true;
            $world['rooms'][] = ['id' => $id, 'title' => trim($title)];
        }
        $start = $data['start'] ?? ($world['rooms'][0]['id'] ?? '');
        if (!is_string($start) || !isset($ids[$start])) {
            $this->fail('world.json', 'start', get_string('worldread_badstart', 'mod_vrroom'));
        } else {
            $world['start'] = $start;
        }
        $links = $data['links'] ?? [];
        if (!is_array($links) || !array_is_list($links)) {
            $this->fail('world.json', 'links', get_string('worldread_badlinks', 'mod_vrroom'));
            $links = [];
        }
        $linkids = [];
        foreach ($links as $i => $link) {
            $where = "links[{$i}]";
            if (!is_array($link) || array_is_list($link)) {
                $this->fail('world.json', $where, get_string('worldread_badlink', 'mod_vrroom'));
                continue;
            }
            $ok = true;
            foreach (['from', 'to'] as $key) {
                if (!is_string($link[$key] ?? null) || !isset($ids[$link[$key]])) {
                    $this->fail('world.json', "{$where}.{$key}", get_string('worldread_badlinkroom', 'mod_vrroom'));
                    $ok = false;
                }
            }
            if (!self::point($link['at'] ?? null)) {
                $this->fail('world.json', "{$where}.at", get_string('worldread_badlinkat', 'mod_vrroom'));
                $ok = false;
            }
            $arrive = $link['arrive'] ?? 'start';
            if (!self::point($arrive) && (!is_string($arrive) || preg_match(scene_validator::ID_PATTERN, $arrive) !== 1)) {
                $this->fail('world.json', "{$where}.arrive", get_string('worldread_badlinkarrive', 'mod_vrroom'));
                $ok = false;
            }
            $label = $link['label'] ?? '';
            if (!self::plain($label)) {
                $this->fail('world.json', "{$where}.label", get_string('worldread_plain', 'mod_vrroom'));
                $ok = false;
            }
            $id = $link['id'] ?? null;
            if ($id !== null && (!is_string($id) || preg_match(scene_validator::ID_PATTERN, $id) !== 1 || isset($linkids[$id]))) {
                $this->fail('world.json', "{$where}.id", get_string('worldread_badlinkid', 'mod_vrroom'));
                $ok = false;
            }
            if (!$ok) {
                continue;
            }
            if ($id !== null) {
                $linkids[$id] = true;
            }
            $kept = ['from' => $link['from'], 'at' => array_map('floatval', $link['at']), 'to' => $link['to'],
                'arrive' => is_string($arrive) ? $arrive : array_map('floatval', $arrive), 'label' => trim((string)$label)];
            if ($id !== null) {
                $kept['id'] = $id;
            }
            if (array_key_exists('yaw', $link)) {
                $yaw = $link['yaw'];
                if ((!is_int($yaw) && !is_float($yaw)) || !is_finite((float)$yaw)) {
                    $this->fail('world.json', "{$where}.yaw", get_string('worldread_badlinkyaw', 'mod_vrroom'));
                    continue;
                }
                $kept['yaw'] = (float)$yaw;
            }
            $world['links'][] = $kept;
        }
        $notes = $data['notes'] ?? [];
        if (!is_array($notes) || !array_is_list($notes) || array_filter($notes, fn($n) => !self::plain($n))) {
            $this->fail('world.json', 'notes', get_string('worldread_badnotes', 'mod_vrroom'));
        } else {
            $world['notes'] = $notes;
        }
        if (array_key_exists('summary', $data)) {
            $summary = $data['summary'];
            if (!self::plain($summary) || \core_text::strlen($summary) > self::MAX_SUMMARY) {
                $this->fail('world.json', 'summary', get_string('worldread_badsummary', 'mod_vrroom', self::MAX_SUMMARY));
            } else {
                $world['summary'] = trim($summary);
            }
        }
        if (array_key_exists('preview', $data)) {
            $problem = self::preview_problem($data['preview'], $files);
            if ($problem !== null) {
                $this->fail('world.json', 'preview', $problem);
            } else {
                $world['preview'] = $data['preview'];
            }
        }
        return $world;
    }

    /**
     * What is wrong with world.json's preview, or null: it must name a JPEG or PNG the world holds, of at most
     * MAX_PREVIEW bytes.
     *
     * @param mixed $path The preview's path in the world.
     * @param array $files [path => extracted file]
     * @return string|null
     */
    private static function preview_problem($path, array $files): ?string {
        $wanted = get_string('worldread_badpreview', 'mod_vrroom', display_size(self::MAX_PREVIEW));
        if (!is_string($path) || preg_match('~\.(jpe?g|png)\z~i', $path) !== 1 || !isset($files[$path])) {
            return $wanted;
        }
        $size = (int)filesize($files[$path]);
        if ($size === 0 || $size > self::MAX_PREVIEW) {
            return $wanted;
        }
        $handle = fopen($files[$path], 'rb');
        $head = $handle ? (string)fread($handle, 65536) : '';
        if ($handle) {
            fclose($handle);
        }
        $image = image_header::size($head);
        if ($image === null || !in_array($image['mime'], ['image/jpeg', 'image/png'], true)) {
            return $wanted;
        }
        return null;
    }

    /**
     * settings.json: the activity's settings a world carries, each checked as the activity form allows it (its choices
     * and ranges); a key that is not one of SETTINGS is left out with a notice (a newer plugin's setting), a value the
     * form would not take refuses the world, except a mood or weather this site does not have (LISTS: lists that grow,
     * so a newer site's "fog" is not a broken world): left out with a notice, since the room is whole without it.
     *
     * @param string $file The extracted settings.json.
     * @return array [key => value], checked
     */
    private function settings(string $file): array {
        $data = $this->json('settings.json', $file);
        if ($data === null) {
            return [];
        }
        $flag = fn($v) => $v === 0 || $v === 1;
        $livemax = 2;
        foreach (runtime_registry::get_all() as $runtime) {
            $livemax = max($livemax, (int)$runtime->capabilities()->maxusers);
        }
        $checks = [
            'intro' => fn($v) => is_string($v) && mb_check_encoding($v, 'UTF-8'),
            // FORMAT_* are strings.
            'introformat' => fn($v) => is_int($v)
                && in_array((string)$v, [FORMAT_MOODLE, FORMAT_HTML, FORMAT_PLAIN, FORMAT_MARKDOWN], true),
            'livemode' => fn($v) => in_array($v, [live_settings::MODE_OFF, live_settings::MODE_FIXED,
                live_settings::MODE_DYNAMIC], true),
            'liverooms' => fn($v) => is_int($v) && $v >= 0 && $v <= live_settings::MAX_ROOMS,
            'livemaxusers' => fn($v) => is_int($v) && $v >= 2 && $v <= $livemax,
            'livevideo' => $flag,
            'livedance' => $flag,
            'stagevoice' => $flag,
            'startmood' => fn($v) => $v === '' || in_array($v, room_looks::MOODS, true),
            'daycycle' => fn($v) => in_array($v, daylight::CYCLES, true),
            'weather' => fn($v) => $v === '' || in_array($v, room_looks::WEATHERS, true),
            'timepressure' => fn($v) => in_array($v, mechanics::TIMEPRESSURES, true),
            'failgrade' => fn($v) => in_array($v, [mechanics::FAILGRADE_ZERO, mechanics::FAILGRADE_EARNED], true),
            'failretry' => fn($v) => in_array($v, [mechanics::FAILRETRY_NOW, mechanics::FAILRETRY_TEACHER], true),
            'completionobjectives' => $flag,
            'characterai' => $flag,
            'characterhint' => $flag,
        ];
        $settings = [];
        foreach ($data as $key => $value) {
            $key = (string)$key;
            if (!isset($checks[$key])) {
                $this->warnings[] = ['file' => 'settings.json', 'key' => $key,
                    'message' => get_string('worldread_unknownsetting', 'mod_vrroom')];
                continue;
            }
            if (in_array($key, self::LISTS, true) && is_string($value) && !$checks[$key]($value)) {
                $this->warnings[] = ['file' => 'settings.json', 'key' => $key,
                    'message' => get_string('worldread_unknownlistvalue', 'mod_vrroom')];
                continue;
            }
            if (!$checks[$key]($value)) {
                $this->fail('settings.json', $key, get_string('worldread_badsetting', 'mod_vrroom'));
                continue;
            }
            $settings[$key] = $value;
        }
        if (isset($settings['intro'])) {
            // The description is shown as the activity's own, and Moodle shows activity descriptions unclean
            // (format_module_intro(): noclean): cleaned here as any text from outside the site is. Markdown is cleaned
            // as what it becomes, HTML (its source has no tags for the cleaner to see: a [link](javascript:...) went
            // through), and kept as that HTML.
            // Without a format it is HTML, and says so: the activity it is put into may have had another.
            $settings['introformat'] = (int)($settings['introformat'] ?? FORMAT_HTML);
            $format = (string)$settings['introformat'];
            if ($format === FORMAT_MARKDOWN) {
                $settings['intro'] = markdown_to_html($settings['intro']);
                $settings['introformat'] = (int)FORMAT_HTML;
                $format = FORMAT_HTML;
            }
            $settings['intro'] = $format === FORMAT_PLAIN ? $settings['intro'] : clean_text($settings['intro'], $format);
        } else {
            // A format alone would change how the activity's own description is shown.
            unset($settings['introformat']);
        }
        return $settings;
    }

    /**
     * A room's scene document: a vrroom-scene/1 document valid on its own (scene_validator::validate()). How it sits
     * with the other rooms (unique ids, where its portals lead) is settled when the world is imported.
     *
     * @param string $roomid The room.
     * @param string $file The extracted scenes/<room id>.json.
     * @return array|null The scene, or null (failed).
     */
    private function scene(string $roomid, string $file): ?array {
        $name = "scenes/{$roomid}.json";
        $scene = $this->json($name, $file);
        if ($scene === null) {
            return null;
        }
        // Actions of a newer version are left out, not a reason to refuse the world.
        [$scene, $unknown] = \mod_vrroom\local\scene\actions::drop_unknown($scene);
        if ($unknown) {
            $this->warnings[] = ['file' => $name, 'key' => '',
                'message' => get_string('worldread_actionsunknown', 'mod_vrroom', implode(', ', $unknown))];
        }
        // So is a tour that does not hold together: its guide keeps the conversation.
        [$scene, $tourless] = \mod_vrroom\local\scene\tours::drop_broken($scene);
        if ($tourless) {
            $this->warnings[] = ['file' => $name, 'key' => '',
                'message' => get_string('worldread_toursleftout', 'mod_vrroom', implode(', ', $tourless))];
        }
        $errors = scene_validator::validate($scene);
        foreach ($errors as $error) {
            $this->fail($name, '', $error);
        }
        return $errors ? null : $scene;
    }

    /**
     * Refuse two scene documents with the same scene id, or an id (start point, zone, prop, object or person) used in two
     * rooms: what the tasks, portals, plates and house rules name would go to one of them without a word. An activity's
     * rooms never share them (scene_validator::validate_set()), so a world made from one never does.
     *
     * @param array $scenes [room id => scene document]
     */
    private function unique_ids(array $scenes): void {
        $sceneof = [];
        $owner = [];
        foreach ($scenes as $roomid => $scene) {
            $name = "scenes/{$roomid}.json";
            $sceneid = $scene['id'] ?? null;
            if (is_string($sceneid)) {
                if (isset($sceneof[$sceneid])) {
                    $this->fail(
                        $name,
                        'id',
                        get_string('worldread_samesceneid', 'mod_vrroom', (object)['id' => $sceneid, 'room' => $sceneof[$sceneid]])
                    );
                } else {
                    $sceneof[$sceneid] = $roomid;
                }
            }
            foreach (['spawn', 'zones', 'props', 'interactables', 'characters'] as $list) {
                $seen = [];
                foreach (is_array($scene[$list] ?? null) ? $scene[$list] : [] as $object) {
                    $id = is_array($object) ? ($object['id'] ?? null) : null;
                    if (!is_string($id) || isset($seen[$id])) {
                        continue;
                    }
                    $seen[$id] = true;
                    if (isset($owner[$id]) && $owner[$id] !== $roomid) {
                        $this->fail(
                            $name,
                            $list,
                            get_string('worldread_sameobjectid', 'mod_vrroom', (object)['id' => $id, 'room' => $owner[$id]])
                        );
                    } else {
                        $owner[$id] = $roomid;
                    }
                }
            }
        }
    }

    /**
     * A room: its files packed on their own as a room package and read by package_reader (every check a room package
     * gets). A room may have no files only when its scene document gives it surroundings of its own (a preset, an
     * installed pack's room, or a model or 360° photo under files/).
     *
     * @param string $roomid The room.
     * @param array $files [path in the room => extracted file]
     * @param array|null $scene Its scene document, if the world has one.
     * @param string $workdir The world's work directory.
     * @param int $n The room's number (for the names of its work files).
     * @return array|null {read, zip}, or null for a room without files
     */
    private function room(string $roomid, array $files, ?array $scene, string $workdir, int $n): ?array {
        $prefix = "rooms/{$roomid}/";
        if (!$files) {
            $environment = $scene['environment'] ?? null;
            $type = is_array($environment) ? ($environment['type'] ?? null) : null;
            $pack = is_array($environment) ? (string)($environment['pack'] ?? '') : '';
            // A built-in hall, an installed room, or a model or 360° photo carried under files/.
            $own = in_array($type, ['preset', 'model', 'panorama'], true)
                || ($type === 'pack' && !str_starts_with($pack, environment_registry::PACKAGE_PREFIX));
            if (!$own) {
                $this->fail($prefix, '', get_string('worldread_roommissing', 'mod_vrroom'));
            }
            return null;
        }
        return $this->package_folder($prefix, $files, $workdir, 'room-' . $n, 'room');
    }

    /**
     * A folder of the world laid out as a package (a room or an exhibit), packed again on its own and read by
     * package_reader: every check a package of that kind gets, its errors named by their place in the world.
     *
     * @param string $prefix The folder, ending in /.
     * @param array $files [path in the folder => extracted file]
     * @param string $workdir The world's work directory.
     * @param string $name A name for its work files.
     * @param string $kind 'room' or 'exhibit': what it must be.
     * @return array|null {read, zip}, or null (failed)
     */
    private function package_folder(string $prefix, array $files, string $workdir, string $name, string $kind): ?array {
        $packed = "{$workdir}/{$name}.vrpack";
        $archive = new \ZipArchive();
        if ($archive->open($packed, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
            $this->fail($prefix, '', get_string('worldread_cannotpack', 'mod_vrroom'));
            return null;
        }
        foreach ($files as $path => $file) {
            $archive->addFile($file, $path);
            // Stored, not compressed: the bytes were checked as they came out of the world, and this is quicker.
            $archive->setCompressionName($path, \ZipArchive::CM_STORE);
        }
        $archive->close();
        $work = "{$workdir}/{$name}";
        check_dir_exists($work);
        $read = package_reader::read($packed, $work);
        foreach ($read['errors'] as $error) {
            $this->fail($prefix . $error['file'], $error['key'], $error['message']);
        }
        foreach ($read['warnings'] ?? [] as $warning) {
            $this->warnings[] = ['file' => $prefix . $warning['file'], 'key' => $warning['key'],
                'message' => $warning['message']];
        }
        $isexhibit = !empty($read['exhibit']);
        if ($read['ok'] && $isexhibit !== ($kind === 'exhibit')) {
            $this->fail($prefix . 'package.json', 'kind', $kind === 'room'
                ? get_string('worldread_mustberoom', 'mod_vrroom')
                : get_string('worldread_mustbeexhibit', 'mod_vrroom'));
            return null;
        }
        return $read['ok'] ? ['read' => $read, 'zip' => $packed] : null;
    }

    /**
     * The task graph: questions are never carried, so each answer-question objective loses whatever names its question
     * (its slot stays, for the teacher to choose a question for); then graph_validator::validate().
     *
     * @param string $file The extracted graph.json.
     * @return array [graph or null (failed), titles of the objectives whose question link was cleared]
     */
    private function graph(string $file): array {
        $graph = $this->json('graph.json', $file);
        if ($graph === null) {
            return [null, []];
        }
        [$graph, $cleared] = self::clear_questions($graph);
        // An empty "unlock" means no condition (as the room editor stores it).
        foreach (is_array($graph['objectives'] ?? null) ? $graph['objectives'] : [] as $i => $objective) {
            if (is_array($objective) && array_key_exists('unlock', $objective) && $objective['unlock'] === []) {
                unset($graph['objectives'][$i]['unlock']);
            }
        }
        $errors = graph_validator::validate($graph);
        foreach ($errors as $error) {
            $this->fail('graph.json', '', $error);
        }
        return [$errors ? null : $graph, $cleared];
    }

    /**
     * The world path of a scene's file reference: files/<area>/<item id><file path><file name>.
     *
     * @param array $ref {area, itemid, filepath, filename}
     * @return string
     */
    public static function file_path(array $ref): string {
        return 'files/' . $ref['area'] . '/' . (int)$ref['itemid'] . $ref['filepath'] . $ref['filename'];
    }

    /**
     * Whether a name is a safe editor file path: files/<area>/<item id>/ then plain file names (no "..", no control
     * characters, no slashes inside a part).
     *
     * @param string $name The entry's name.
     * @param bool $folder Whether it is a folder (then it may stop after the area or the item id).
     * @return bool
     */
    private static function good_file_path(string $name, bool $folder): bool {
        $segments = explode('/', $name);
        if ($folder) {
            array_pop($segments);
        }
        if (($segments[0] ?? '') !== 'files' || !in_array($segments[1] ?? '', editor_manager::AREAS, true)) {
            return false;
        }
        if (isset($segments[2]) && preg_match('/^(0|[1-9][0-9]{0,9})\z/', $segments[2]) !== 1) {
            return false;
        }
        if (!$folder && count($segments) < 4) {
            return false;
        }
        foreach (array_slice($segments, 3) as $part) {
            if (
                $part === '' || $part === '.' || $part === '..' || clean_param($part, PARAM_FILE) !== $part
                    || preg_match('~[^\P{Cc}]~u', $part) === 1
            ) {
                return false;
            }
        }
        return true;
    }

    /**
     * The editor files the scene documents use: each must be in the world (or it is named, for the importer to find
     * in the activity itself); a model is checked as glTF here. Files no scene uses are left out, and said.
     *
     * @param array $scenes [room id => scene document]
     * @param array $files [files/... path => extracted file]
     * @return array [files/... path => extracted file] the scenes use
     */
    private function editor_files(array $scenes, array $files): array {
        $used = [];
        foreach ($scenes as $roomid => $scene) {
            $models = [];
            foreach (editor_manager::model_refs([$scene]) as $ref) {
                $models[self::file_path($ref)] = true;
            }
            foreach (editor_manager::file_refs([$scene]) as $ref) {
                $path = self::file_path($ref);
                if (!isset($files[$path])) {
                    // Perhaps the activity's own (a world added to the activity it came from): the importer looks.
                    continue;
                }
                if (isset($models[$path]) && !isset($used[$path])) {
                    foreach (self::glb_errors($files[$path]) as $error) {
                        $this->fail($path, '', $error);
                    }
                }
                $used[$path] = $files[$path];
            }
        }
        foreach (array_keys(array_diff_key($files, $used)) as $path) {
            $this->warnings[] = ['file' => $path, 'key' => '', 'message' => get_string('worldread_fileunused', 'mod_vrroom')];
        }
        return $used;
    }

    /**
     * What makes a model unusable, as the room editor's upload sees it (editor_manager::is_glb(): a binary glTF 2.0
     * file, then glb_inspector's checks).
     *
     * @param string $file The extracted file.
     * @return string[] errors
     */
    private static function glb_errors(string $file): array {
        $size = (int)filesize($file);
        $header = $size >= 12 ? (string)file_get_contents($file, false, null, 0, 12) : '';
        $values = strlen($header) === 12 ? unpack('a4magic/Vversion/Vlength', $header) : null;
        $glb = $values && $values['magic'] === 'glTF' && $values['version'] === 2 && $values['length'] >= 12
            && $values['length'] <= $size;
        if (!$glb) {
            return [get_string('worldread_notglb', 'mod_vrroom')];
        }
        return glb_inspector::inspect($file)['errors'];
    }

    /**
     * The exhibits the scene documents place: their package names (pkg<n>).
     *
     * @param array $scenes [room id => scene document]
     * @return array [pkg<n> => true]
     */
    public static function placed_exhibits(array $scenes): array {
        $placed = [];
        foreach ($scenes as $scene) {
            foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $item) {
                if (is_array($item) && ($item['kind'] ?? null) === 'exhibit' && is_string($item['package'] ?? null)) {
                    $placed[$item['package']] = true;
                }
            }
        }
        return $placed;
    }

    /**
     * Clear the question links of a graph's answer-question objectives (QUESTION_KEYS): questions are never carried
     * (a question belongs to a course's question bank, not to the world).
     *
     * @param array $graph The graph.
     * @return array [the graph, titles of the objectives cleared]
     */
    public static function clear_questions(array $graph): array {
        $cleared = [];
        foreach (is_array($graph['objectives'] ?? null) ? $graph['objectives'] : [] as $i => $objective) {
            if (!is_array($objective) || ($objective['type'] ?? null) !== 'answer_question') {
                continue;
            }
            $carried = false;
            foreach (self::QUESTION_KEYS as $key) {
                $carried = $carried || array_key_exists($key, $objective);
                unset($graph['objectives'][$i][$key]);
            }
            if (!$carried) {
                // It named no question: nothing was cleared (it needs a question chosen all the same, as any new task).
                continue;
            }
            $cleared[] = is_string($objective['title'] ?? null) && $objective['title'] !== '' ? $objective['title']
                : (string)($objective['id'] ?? '');
        }
        return [$graph, $cleared];
    }

    /**
     * Where each link arrives: a start point of the room it leads to (when that room has a scene document; "start"
     * means its first), or a point.
     *
     * @param array $world world.json, checked.
     * @param array $scenes [room id => scene document]
     */
    private function links(array $world, array $scenes): void {
        foreach ($world['links'] as $i => $link) {
            if (!is_string($link['arrive']) || $link['arrive'] === 'start') {
                continue;
            }
            $scene = $scenes[$link['to']] ?? null;
            $spawns = $scene ? array_column(array_filter($scene['spawn'] ?? [], 'is_array'), 'id') : [];
            if (!in_array($link['arrive'], $spawns, true)) {
                $this->fail('world.json', "links[{$i}].arrive", get_string('worldread_badarrive', 'mod_vrroom', $link['to']));
            }
        }
    }

    /**
     * Whether a value is a point [x, y, z] of finite numbers.
     *
     * @param mixed $value The value.
     * @return bool
     */
    public static function point($value): bool {
        if (!is_array($value) || !array_is_list($value) || count($value) !== 3) {
            return false;
        }
        foreach ($value as $v) {
            if ((!is_int($v) && !is_float($v)) || !is_finite((float)$v)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Whether a value is plain text: a UTF-8 string with no markup and no control characters (tabs and line breaks
     * aside). Any length.
     *
     * @param mixed $value The value.
     * @return bool
     */
    private static function plain($value): bool {
        return is_string($value) && mb_check_encoding($value, 'UTF-8')
            && preg_match('~[<>]|[^\P{Cc}\t\r\n]~u', $value) !== 1;
    }
}
