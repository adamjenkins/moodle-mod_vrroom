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
use mod_vrroom\local\scene\environment_registry;

/**
 * Write an activity as a world package (world_reader's format): one room per scene, its scene document, the task graph
 * and a link for each portal.
 *
 * A scene in an uploaded room (pkg<id>) carries that package's files under rooms/<room id>/; a scene in an installed
 * pack's room (a built-in room, a room pack's) carries the room exported as a package (room_exporter), so the world
 * opens on a site without the pack; a scene in a built-in hall carries no folder (its scene document says which hall).
 * The activity's own editor files the scenes use (models, pictures, sounds, videos, a room's model or 360° photo) are
 * written at files/<area>/<item id><file path><file name>, and the exhibits they place at exhibits/pkg<n>/ as exhibit
 * packages. A room, file or exhibit the activity no longer has is named in the notes (the CLI prints them): a room is
 * then written in a built-in hall, an exhibit is left out.
 *
 * With built-in rooms by reference ($builtinref), a scene in one of mod_vrroom's own rooms (environments/builtin) carries
 * no folder: its scene document names the room as it does in the activity, and the importing site uses its own copy, so
 * the world stays small.
 *
 * The activity's settings go in settings.json (world_reader::SETTINGS: its description, live rooms, clock and time
 * pressure, failing, completion by tasks), its description as plain text in world.json's summary, and a picture of its
 * first room (that room's preview) as world.json's preview.
 *
 * Nothing about people is written: no attempts, statements, grades or answers, nor who uploaded anything; no grade
 * settings and no course or module ids.
 *
 * Questions are never carried: graph.json keeps each answer-question objective with its question link cleared, and
 * world.json's notes say which objectives need a question chosen again.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class world_exporter {
    /** @var string The built-in hall a room that cannot be carried is written in (the empty room's default). */
    public const HALL = 'gallery-hall';

    /**
     * Write an activity as a world package.
     *
     * @param int $vrroomid The activity.
     * @param string $out The .vrpack file to write.
     * @param string $version The world's version.
     * @param bool $builtinref Whether a scene in a built-in room names it only (no rooms/<room id>/ folder).
     * @return array {ok: bool, message: string, notes: string[]}
     */
    public static function export(int $vrroomid, string $out, string $version = '1.0.0', bool $builtinref = false): array {
        global $DB;
        $vrroom = $DB->get_record('vrroom', ['id' => $vrroomid]);
        if (!$vrroom) {
            return ['ok' => false, 'message' => "no activity {$vrroomid}", 'notes' => []];
        }
        $cm = get_coursemodule_from_instance('vrroom', $vrroomid, 0, false, MUST_EXIST);
        $context = \context_module::instance($cm->id);
        $scenes = instance_manager::get_scenes($vrroomid);
        if (!$scenes) {
            return ['ok' => false, 'message' => 'the activity has no rooms', 'notes' => []];
        }
        $work = make_request_directory();
        $zip = new \ZipArchive();
        if ($zip->open($out, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
            return ['ok' => false, 'message' => "cannot write {$out}", 'notes' => []];
        }
        $notes = [];
        $preview = null;
        $exhibits = [];
        $roomof = [];
        $rooms = [];
        $used = [];
        foreach ($scenes as $n => $scene) {
            $scene = editor_manager::strip_runtime_keys($scene);
            $roomid = self::room_id($scene, $n, $used);
            $used[$roomid] = true;
            $roomof[(string)$scene['id']] = $roomid;
            $rooms[] = ['id' => $roomid, 'title' => (string)$scene['name']];
            $byref = $builtinref && self::builtin_room($scene) !== null;
            $note = $byref ? null : self::add_surroundings($zip, "rooms/{$roomid}/", $scene, $work, $version, $vrroomid);
            if ($n === 0) {
                $preview = self::add_preview($zip, "rooms/{$roomid}/", $scene, $byref);
            }
            if ($note !== null) {
                $notes[] = $note;
                $scene = self::in_hall($scene);
            }
            // The editor files it uses (files/), and the exhibits it places (exhibits/pkg<n>/).
            foreach (self::add_files($zip, $scene, $context, $work) as $missing) {
                $notes[] = "Room {$roomid} ({$scene['name']}) names a file the activity no longer has: {$missing}";
            }
            foreach (self::add_exhibits($zip, $scene, $work, $exhibits, $vrroomid) as $id => $name) {
                $notes[] = "Exhibit \"{$name}\" ({$id}) in room {$roomid} is not in the world: its exhibit file is missing "
                    . 'from the activity, so it is left out where the world is imported.';
            }
            $zip->addFromString("scenes/{$roomid}.json", json_encode($scene, instance_manager::JSON_FLAGS | JSON_PRETTY_PRINT));
            $scenes[$n] = $scene;
        }
        // A link for each portal, named by its id (the importer then keeps the scene document's portal).
        $links = [];
        foreach ($scenes as $scene) {
            foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $item) {
                if (($item['kind'] ?? null) !== 'portal' || !isset($roomof[$item['target']['scene'] ?? ''])) {
                    continue;
                }
                $link = ['id' => (string)$item['id'], 'from' => $roomof[$scene['id']],
                    'at' => array_map('floatval', $item['position']), 'to' => $roomof[$item['target']['scene']],
                    'arrive' => (string)$item['target']['spawn'], 'label' => (string)($item['name'] ?? '')];
                if (isset($item['rotation'][1]) && (float)$item['rotation'][1] !== 0.0) {
                    $link['yaw'] = (float)$item['rotation'][1];
                }
                $links[] = $link;
            }
        }
        $graph = json_decode((string)$vrroom->graphjson, true);
        if (is_array($graph) && $graph !== []) {
            // The activity's questions are its bindings (vrroom_slots), never in the graph; every answer-question task
            // needs its question chosen again where the world is imported.
            [$graph] = world_reader::clear_questions($graph);
            foreach (is_array($graph['objectives'] ?? null) ? $graph['objectives'] : [] as $objective) {
                if (!is_array($objective) || ($objective['type'] ?? null) !== 'answer_question') {
                    continue;
                }
                $title = is_string($objective['title'] ?? null) && $objective['title'] !== '' ? $objective['title']
                    : (string)($objective['id'] ?? '');
                $notes[] = "The task \"{$title}\" answers a question: questions are not carried, so choose its question "
                    . 'again in the room editor after importing.';
            }
            $zip->addFromString('graph.json', json_encode($graph, instance_manager::JSON_FLAGS | JSON_PRETTY_PRINT));
        }
        // Names and notes are plain text, as world_reader wants them (a task titled "x < 5" would refuse the import).
        foreach ($rooms as $i => $room) {
            $rooms[$i]['title'] = self::plain_text($room['title']) !== '' ? self::plain_text($room['title']) : $room['id'];
        }
        foreach ($links as $i => $link) {
            $links[$i]['label'] = self::plain_text($link['label']);
        }
        $notes = array_map([self::class, 'plain_text'], $notes);
        $world = ['start' => $rooms[0]['id'], 'rooms' => $rooms, 'links' => $links, 'notes' => $notes];
        $summary = self::summary((string)$vrroom->intro, (int)$vrroom->introformat);
        if ($summary !== '') {
            $world['summary'] = $summary;
        }
        if ($preview !== null) {
            $world['preview'] = $preview;
        }
        $zip->addFromString('settings.json', json_encode(self::settings($vrroom), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES
            | JSON_UNESCAPED_UNICODE));
        $zip->addFromString('world.json', json_encode($world, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        // Plain text, as world_reader wants it: no markup, no control characters.
        $title = format_string($vrroom->name, true, ['context' => $context, 'escape' => false]);
        $title = self::plain_text($title);
        $package = ['schema' => package_reader::SCHEMA, 'kind' => world_reader::KIND, 'id' => self::slug($title, 'world'),
            'version' => $version, 'title' => $title !== '' ? $title : 'World',
            'requires' => ['vrroom' => (string)get_config('mod_vrroom', 'version')]];
        $zip->addFromString('package.json', json_encode($package, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES
            | JSON_UNESCAPED_UNICODE));
        if (!$zip->close()) {
            return ['ok' => false, 'message' => "cannot write {$out}", 'notes' => $notes];
        }
        return ['ok' => true, 'message' => "wrote {$out}", 'notes' => $notes];
    }

    /**
     * The activity's settings a world carries (world_reader::SETTINGS), as numbers and text the reader checks.
     *
     * @param \stdClass $vrroom The activity's row.
     * @return array
     */
    private static function settings(\stdClass $vrroom): array {
        $settings = [];
        foreach (world_reader::SETTINGS as $key) {
            if (!property_exists($vrroom, $key)) {
                continue;
            }
            $value = $vrroom->$key;
            $settings[$key] = in_array($key, ['intro', 'startmood', 'weather'], true) ? (string)$value : (int)$value;
        }
        return $settings;
    }

    /**
     * An activity's description as world.json's summary: plain text, on one line, at most world_reader::MAX_SUMMARY
     * characters ('' when it has none).
     *
     * @param string $intro The description.
     * @param int $format Its format.
     * @return string
     */
    private static function summary(string $intro, int $format): string {
        $text = self::plain_text((string)preg_replace('/\s+/u', ' ', content_to_text($intro, $format)));
        if (\core_text::strlen($text) > world_reader::MAX_SUMMARY) {
            $text = rtrim(\core_text::substr($text, 0, world_reader::MAX_SUMMARY - 1)) . '…';
        }
        return $text;
    }

    /**
     * The built-in room (mod_vrroom's environments/builtin) a scene stands in, or null when it is in another room.
     *
     * @param array $scene The scene.
     * @return array|null environment_registry::raw_pack_room()'s result
     */
    private static function builtin_room(array $scene): ?array {
        $environment = is_array($scene['environment'] ?? null) ? $scene['environment'] : [];
        if (($environment['type'] ?? null) !== 'pack' || ($environment['pack'] ?? null) !== environment_registry::BUILTIN_PACK) {
            return null;
        }
        return environment_registry::raw_pack_room(environment_registry::BUILTIN_PACK, (string)($environment['room'] ?? ''));
    }

    /**
     * The world's picture: the first room's preview, as its folder carries it, or (a built-in room by reference, which
     * has no folder) the installed room's preview written at the world's root. At most world_reader::MAX_PREVIEW bytes.
     *
     * @param \ZipArchive $zip The world being written (the first room's folder already added).
     * @param string $prefix The first room's folder, rooms/<room id>/.
     * @param array $scene The first room's scene.
     * @param bool $byref Whether its room is a built-in room by reference.
     * @return string|null The picture's path in the world, or null when there is none.
     */
    private static function add_preview(\ZipArchive $zip, string $prefix, array $scene, bool $byref): ?string {
        if ($byref) {
            $found = self::builtin_room($scene);
            $file = $found ? $found['dir'] . '/' . ($found['raw']['preview'] ?? '') : '';
            foreach (['.jpg', '.png'] as $type) {
                if (str_ends_with($file, $type) && is_readable($file) && filesize($file) <= world_reader::MAX_PREVIEW) {
                    $zip->addFile($file, 'preview' . $type);
                    return 'preview' . $type;
                }
            }
            return null;
        }
        $environment = is_array($scene['environment'] ?? null) ? $scene['environment'] : [];
        if (($environment['type'] ?? null) !== 'pack') {
            return null;
        }
        $pack = (string)($environment['pack'] ?? '');
        // The size of each picture the room's folder may carry, read from where it was copied from.
        $sizes = [];
        if (str_starts_with($pack, environment_registry::PACKAGE_PREFIX)) {
            $row = package_store::get((int)substr($pack, strlen(environment_registry::PACKAGE_PREFIX)));
            if ($row) {
                [$place, $area] = package_store::place((int)$row->vrroomid);
                foreach (['preview.jpg', 'preview.png'] as $name) {
                    $file = get_file_storage()->get_file($place->id, 'mod_vrroom', $area, (int)$row->id, '/', $name);
                    if ($file) {
                        $sizes[$name] = (int)$file->get_filesize();
                    }
                }
            }
        } else {
            $found = environment_registry::raw_pack_room($pack, (string)($environment['room'] ?? ''));
            $file = $found ? $found['dir'] . '/' . ($found['raw']['preview'] ?? '') : '';
            foreach (['.jpg', '.png'] as $type) {
                if (str_ends_with($file, $type) && is_readable($file)) {
                    $sizes['preview' . $type] = (int)filesize($file);
                }
            }
        }
        foreach ($sizes as $name => $size) {
            // Only a picture the folder really holds (a room that could not be carried has none).
            if ($size > 0 && $size <= world_reader::MAX_PREVIEW && $zip->locateName($prefix . $name) !== false) {
                return $prefix . $name;
            }
        }
        return null;
    }

    /**
     * A name or note as plain text, as world_reader wants it: no markup brackets, no control characters.
     *
     * @param string $text The text.
     * @return string
     */
    private static function plain_text(string $text): string {
        return trim((string)preg_replace('~[<>]|[^\P{Cc}\t\r\n]~u', '', $text));
    }

    /**
     * A room id for a scene, unique in the world: its room's id when it is in a room, else its name, else room-<n>.
     *
     * @param array $scene The scene.
     * @param int $n Its place.
     * @param array $used Room ids taken: [id => true].
     * @return string
     */
    private static function room_id(array $scene, int $n, array $used): string {
        $environment = is_array($scene['environment'] ?? null) ? $scene['environment'] : [];
        $base = ($environment['type'] ?? null) === 'pack' && is_string($environment['room'] ?? null)
            ? self::slug($environment['room'], '') : '';
        $base = $base !== '' ? $base : self::slug((string)($scene['name'] ?? ''), 'room-' . ($n + 1));
        $id = $base;
        for ($k = 2; isset($used[$id]); $k++) {
            $id = substr($base, 0, 34) . '-' . $k;
        }
        return $id;
    }

    /**
     * A room id made of a text: lower-case letters, digits and dashes, 1 to 40.
     *
     * @param string $text The text.
     * @param string $fallback When nothing is left of it.
     * @return string
     */
    private static function slug(string $text, string $fallback): string {
        $slug = trim(preg_replace('/[^a-z0-9]+/', '-', \core_text::strtolower($text)), '-');
        $slug = rtrim(substr($slug, 0, 40), '-');
        return preg_match(environment_registry::ROOM_PATTERN, $slug) ? $slug : $fallback;
    }

    /**
     * A scene whose room cannot be carried, moved into a built-in hall (its objects keep their places; those placed by
     * direction in a 360° photo keep their positions only).
     *
     * @param array $scene The scene.
     * @return array
     */
    private static function in_hall(array $scene): array {
        $hall = environment_registry::get(self::HALL);
        if ($hall === null) {
            $presets = \mod_vrroom\local\scene\presets::get_all();
            $hall = $presets ? environment_registry::get((string)array_key_first($presets)) : null;
        }
        if ($hall !== null) {
            $scene['environment'] = $hall['environment'];
        }
        foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $j => $item) {
            if (is_array($item)) {
                unset($scene['interactables'][$j]['placement']);
            }
        }
        return $scene;
    }

    /**
     * Add the editor files a scene uses at files/<area>/<item id><file path><file name> (world_reader::file_path()),
     * each once; a 360° photo's smaller copies are not written (the importing site makes its own).
     *
     * @param \ZipArchive $zip The world being written.
     * @param array $scene The scene.
     * @param \context_module $context The activity's context.
     * @param string $work A directory for the files copied out of the file pool.
     * @return string[] The references the activity has no file for.
     */
    private static function add_files(\ZipArchive $zip, array $scene, \context_module $context, string $work): array {
        $fs = get_file_storage();
        $missing = [];
        foreach (editor_manager::file_refs([$scene]) as $ref) {
            $path = world_reader::file_path($ref);
            if ($zip->locateName($path) !== false) {
                continue;
            }
            $file = is_int($ref['itemid'] ?? null) ? $fs->get_file(
                $context->id,
                'mod_vrroom',
                (string)$ref['area'],
                $ref['itemid'],
                (string)$ref['filepath'],
                (string)$ref['filename']
            ) : false;
            if (!$file || $file->is_directory()) {
                $missing[] = $path;
                continue;
            }
            $copy = $work . '/' . $file->get_id();
            $file->copy_content_to($copy);
            $zip->addFile($copy, $path);
        }
        return $missing;
    }

    /**
     * Add the exhibits a scene places at exhibits/pkg<n>/, each once, laid out as its exhibit package.
     *
     * @param \ZipArchive $zip The world being written.
     * @param array $scene The scene.
     * @param string $work A directory for the files copied out of the file pool.
     * @param array $done Exhibits written so far: [pkg<n> => true], added to.
     * @param int $vrroomid The activity (only its own exhibits and the site library's are written).
     * @return array The exhibits left out (their package is gone, or is not the activity's): [item id => name].
     */
    private static function add_exhibits(\ZipArchive $zip, array $scene, string $work, array &$done, int $vrroomid): array {
        $leftout = [];
        foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $item) {
            if (($item['kind'] ?? null) !== 'exhibit' || array_key_exists('builtin', $item)) {
                // A room's own exhibit (builtin) travels with its room: no package.
                continue;
            }
            $package = (string)($item['package'] ?? '');
            if (isset($done[$package])) {
                continue;
            }
            $row = exhibit_view::package_of($package, $vrroomid);
            if (!$row) {
                $leftout[(string)($item['id'] ?? '')] = (string)($item['name'] ?? $package);
                continue;
            }
            self::add_package_files($zip, $row, "exhibits/{$package}/", $work);
            $done[$package] = true;
        }
        return $leftout;
    }

    /**
     * Add a stored package's files (as they were in the package; not the kept original) under a folder.
     *
     * @param \ZipArchive $zip The world being written.
     * @param \stdClass $row The package.
     * @param string $prefix The folder, ending in /.
     * @param string $work A directory for the files copied out of the file pool.
     */
    private static function add_package_files(\ZipArchive $zip, \stdClass $row, string $prefix, string $work): void {
        [$place, $area] = package_store::place((int)$row->vrroomid);
        foreach (get_file_storage()->get_area_files($place->id, 'mod_vrroom', $area, (int)$row->id, 'id', false) as $file) {
            if ($file->get_filepath() === '/_package/') {
                continue;
            }
            // Copied out of the file pool (streamed), and read from there when the world is closed.
            $copy = $work . '/' . $file->get_id();
            $file->copy_content_to($copy);
            $zip->addFile($copy, $prefix . ltrim($file->get_filepath(), '/') . $file->get_filename());
        }
    }

    /**
     * Add a scene's room to the world: an uploaded room's package files, or an installed room exported as a package.
     *
     * @param \ZipArchive $zip The world being written.
     * @param string $prefix rooms/<room id>/
     * @param array $scene The scene.
     * @param string $work A directory for the files copied out of the file pool.
     * @param string $version The world's version (an exported installed room takes it).
     * @param int $vrroomid The activity (only its own room files and the site library's are written).
     * @return string|null A note when the room cannot be carried.
     */
    private static function add_surroundings(
        \ZipArchive $zip,
        string $prefix,
        array $scene,
        string $work,
        string $version,
        int $vrroomid
    ): ?string {
        $environment = is_array($scene['environment'] ?? null) ? $scene['environment'] : [];
        $type = $environment['type'] ?? null;
        $name = (string)($scene['name'] ?? '');
        if ($type !== 'pack') {
            // A built-in hall, or a model or 360° photo carried with the editor files (add_files()).
            return null;
        }
        $pack = (string)($environment['pack'] ?? '');
        $room = (string)($environment['room'] ?? '');
        if (str_starts_with($pack, environment_registry::PACKAGE_PREFIX)) {
            $row = package_store::get((int)substr($pack, strlen(environment_registry::PACKAGE_PREFIX)));
            if (!$row || $row->kind !== 'room' || !in_array((int)$row->vrroomid, [$vrroomid, 0], true)) {
                return "Room {$name}'s room file is missing from the activity; it is written in a built-in hall";
            }
            self::add_package_files($zip, $row, $prefix, $work);
            return null;
        }
        if (!room_exporter::add_room($zip, $prefix, $pack, $room, $version)) {
            return "Room {$name} uses the room {$pack}/{$room}, which this site does not have; it is written in a built-in "
                . 'hall';
        }
        return null;
    }
}
