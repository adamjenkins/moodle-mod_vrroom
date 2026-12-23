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

namespace mod_vrroom\local\composer;

use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\packages\package_reader;
use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\scene\environment_registry;

/**
 * Saving a room made with the room composer as an ordinary room package of its activity (pkg<id>), and reading its
 * composition back (dev-docs mavr/moodle-mod_vrroom DESIGN-room-composer.md, "Saving").
 *
 * The browser sends the composition and the model it drew (room.glb) with a preview; the server checks the composition,
 * works out the walk floor itself (composer_walk) and writes walk.glb, builds package.json and lang/en.json, and runs
 * the whole package through package_reader before keeping it. A resave replaces the package in place, so the scenes that
 * use it keep their key.
 *
 * A room made from an uploaded model (stage 3, "Module contracts, stage 3: an uploaded model") sends no model: the
 * server takes the .glb the composition names from this activity's own assets area, byte for byte, and works out the
 * walk floor from its triangles (composer_model).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class composer_store {
    /** @var string[] Walk problems that stop a save: nobody could stand at the start, a named place is cut off, or a
     * flight of stairs is wrong (its levels, a rise of exactly 1.2 m, or no clear landing at its foot or head). */
    public const REFUSING = ['startblocked', 'placeunreached', 'stairbadlevels', 'stairexact', 'stairlanding'];

    /** @var string A new room's version. */
    public const FIRST_VERSION = '1.0.0';

    /**
     * Check, build and keep a composed room.
     *
     * @param \cm_info|\stdClass $cm The activity's course module.
     * @param \context_module $context Its context.
     * @param int $packageid The package to replace (a resave), or 0 for a new room.
     * @param string $compositionjson composer.json as the browser sent it.
     * @param string $roomglb The room's model as the browser drew it (GLB bytes); '' for a room made from an uploaded
     *     model, whose model is the activity's own asset the composition names.
     * @param string $preview A JPEG preview, or '' for none.
     * @param int $userid Who saves it.
     * @return array {packageid: int, key: string (pkg<id>/<room id>), problems: [{code, name}] (floor nobody can reach,
     *     left out of the walk floor)}
     * @throws \moodle_exception When the composition, its walk floor or the package is refused, or the package to
     *     replace is not a composed room of this activity; for a model room also composermodelbytes (the browser sent a
     *     model), composermodelmissing (no such file in this activity's assets) and composermodelbad (not a GLB the
     *     viewer can show, with the reason).
     */
    public static function save(
        $cm,
        \context_module $context,
        int $packageid,
        string $compositionjson,
        string $roomglb,
        string $preview,
        int $userid
    ): array {
        global $DB;
        $vrroomid = (int)$cm->instance;
        if ((int)$context->instanceid !== (int)$cm->id) {
            throw new \coding_exception('The context is not the activity\'s');
        }
        $existing = null;
        if ($packageid > 0) {
            // Only a composed room of this very activity may be replaced.
            $existing = $DB->get_record('vrroom_packages', ['id' => $packageid, 'vrroomid' => $vrroomid]);
            if (!$existing || !package_store::composed($existing)) {
                throw new \moodle_exception('composernotfound', 'mod_vrroom');
            }
        }

        [$doc, $errors] = composer_document::check($compositionjson);
        if ($doc === null) {
            throw new \moodle_exception('composerrefused', 'mod_vrroom', '', self::listed($errors));
        }
        if ($existing) {
            // A resave keeps the room's id, so its key (pkg<id>/<room id>) stays the one the scenes use.
            $doc['id'] = (string)$existing->packageid;
        }
        $catalogue = composer_document::catalogue();
        $model = composer_document::is_model($doc);
        $modelbounds = null;
        $read = null;
        if ($model) {
            // The model is the activity's own file, never bytes or an address from the browser.
            if ($roomglb !== '') {
                throw new \moodle_exception('composermodelbytes', 'mod_vrroom');
            }
            $file = self::model_file($context, $doc, $existing);
            if (!editor_manager::is_glb($file)) {
                $problem = editor_manager::glb_problem($file)
                    ?? get_string('erroreditorbadglb', 'mod_vrroom', $file->get_filename());
                throw new \moodle_exception('composermodelbad', 'mod_vrroom', '', s($problem));
            }
            // Before the model is read: reading it takes most of the memory (up to composer_model::MAX_TRIANGLES).
            raise_memory_limit(MEMORY_HUGE);
            \core_php_time_limit::raise(300);
            $roomglb = $file->get_content();
            // A model room's places reach as far as its model does (its bounds + composer_document::MODEL_REACH): the
            // composition is checked again now that they are known.
            $read = composer_model::read_glb($roomglb);
            if (in_array('toomany', array_column($read['problems'], 'code'), true)) {
                throw new \moodle_exception(
                    'composermodelbad',
                    'mod_vrroom',
                    '',
                    get_string('composermodeltoomany', 'mod_vrroom', composer_model::MAX_TRIANGLES)
                );
            }
            $modelbounds = $read['bounds'];
            $id = $doc['id'];
            [$doc, $errors] = composer_document::check($compositionjson, $modelbounds);
            if ($doc === null) {
                throw new \moodle_exception('composerrefused', 'mod_vrroom', '', self::listed($errors));
            }
            $doc['id'] = $id;
        }
        // The walk grid is at most 1000 x 1000 cells (composer_document::MAX_EXTENT); give it room to be worked out.
        raise_memory_limit(MEMORY_EXTRA);
        if ($model) {
            // A model's grid covers its content, not its scenery, in at most composer_model::MAX_CELLS (400000) cells.
            // Measured 2026-12-15 on the airport and campsite room models (500 m ground planes and sky domes): about
            // 2.3 to 2.7 s and 80 to 90 MB in PHP 8.4 for the read, the walk and walk.glb. MEMORY_HUGE and five minutes
            // stay as a safety net for larger models (1.5 million triangles are allowed).
            $walk = self::model_walk($doc, $read);
        } else {
            $walk = composer_walk::walk($doc, $catalogue);
            // Seats whose approach point was not reached carry the one the walk found (composer_walk::settle_seats()).
            $doc = $walk['doc'];
        }
        $refusing = [];
        $problems = [];
        foreach ($walk['problems'] as $problem) {
            $code = is_array($problem) ? (string)($problem['code'] ?? '') : '';
            $name = is_array($problem) && is_string($problem['name'] ?? null) ? $problem['name'] : '';
            if (in_array($code, self::REFUSING, true)) {
                $seats = array_filter(
                    $doc['places'] ?? [],
                    fn($p) => is_array($p) && ($p['kind'] ?? null) === 'seat'
                );
                $seat = $code === 'placeunreached' && in_array($name, array_column($seats, 'name'), true);
                $refusing[] = self::refusal($code, $name, $seat);
            } else if ($code !== '') {
                $problems[] = ['code' => $code, 'name' => $name];
            }
        }
        if ($refusing) {
            throw new \moodle_exception('composerrefusedwalk', 'mod_vrroom', '', self::listed(array_unique($refusing)));
        }

        $work = make_request_directory();
        $zip = $work . '/room.vrpack';
        $version = $existing ? self::next_version((string)$existing->version) : self::FIRST_VERSION;
        self::write_zip($zip, $doc, $catalogue, $version, $roomglb, (string)$walk['glb'], $preview, $modelbounds);
        $read = package_reader::read($zip, make_request_directory());
        if (!$read['ok']) {
            $lines = array_map(
                fn($e) => s(trim($e['file'] . ($e['key'] !== '' ? " ({$e['key']})" : '') . ' ' . $e['message'])),
                $read['errors']
            );
            throw new \moodle_exception('composerpackagebad', 'mod_vrroom', '', self::listed($lines));
        }

        if ($existing) {
            package_store::replace((int)$existing->id, $read, $zip, $userid, $context);
            $id = (int)$existing->id;
        } else {
            $transaction = $DB->start_delegated_transaction();
            $id = package_store::keep_checked($read, $zip, $vrroomid, $userid, $context);
            $manifest = package_store::get($id)->data;
            $manifest['composer'] = true;
            $DB->set_field(
                'vrroom_packages',
                'manifest',
                json_encode($manifest, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                ['id' => $id]
            );
            $transaction->allow_commit();
            environment_registry::reset_caches();
        }
        return [
            'packageid' => $id,
            'key' => environment_registry::PACKAGE_PREFIX . $id . '/' . $doc['id'],
            'problems' => $problems,
        ];
    }

    /**
     * The file of a model room: the composition's asset, looked up only in this activity's own assets area (its context,
     * mod_vrroom, editor_manager::ASSET_AREA, the item id and file name, filepath '/').
     *
     * The room editor prunes assets no room uses, so a composed model room may outlive its asset. On a resave of such a
     * room that names the same asset as when it was saved, the package's own room.glb (the asset's bytes as they were
     * then) stands in for it.
     *
     * @param \context_module $context The activity's context.
     * @param array $doc The checked composition (a model room).
     * @param \stdClass|null $existing The composed room being replaced, or null.
     * @return \stored_file
     * @throws \moodle_exception composermodelmissing when there is no such file.
     */
    private static function model_file(\context_module $context, array $doc, ?\stdClass $existing): \stored_file {
        $asset = $doc['base']['asset'];
        $file = get_file_storage()->get_file(
            $context->id,
            'mod_vrroom',
            editor_manager::ASSET_AREA,
            (int)$asset['itemid'],
            '/',
            (string)$asset['filename']
        );
        if ($file && !$file->is_directory()) {
            return $file;
        }
        if ($existing) {
            $saved = package_store::file($existing, 'composer.json');
            $before = $saved ? json_decode($saved->get_content(), true) : null;
            $kept = package_store::file($existing, 'room.glb');
            if (is_array($before) && ($before['base'] ?? null) === $doc['base'] && $kept) {
                return $kept;
            }
        }
        throw new \moodle_exception('composermodelmissing', 'mod_vrroom', '', s((string)$asset['filename']));
    }

    /**
     * The walk floor of a model room (composer_model): its triangles read from the GLB, the floor reached from the
     * start, walk.glb, and every problem: the reader's, the walk's, then the places not on reached floor.
     *
     * @param array $doc The checked composition (a model room).
     * @param array $read composer_model::read_glb()'s result for the model's GLB bytes.
     * @return array ['result' => composer_model::walk()'s result, 'glb' => string (walk.glb), 'problems' => array[]]
     */
    private static function model_walk(array $doc, array $read): array {
        $start = null;
        foreach ($doc['places'] as $place) {
            if ($place['kind'] === 'start') {
                $start = $place['position'];
            }
        }
        $result = composer_model::walk($read['triangles'], $start);
        $problems = [];
        $codes = [];
        foreach (array_merge($read['problems'] ?? [], $result['problems'] ?? []) as $problem) {
            $code = is_array($problem) ? (string)($problem['code'] ?? '') : (string)$problem;
            // The reader's notices and the walk's may repeat (unreadable, outsidewindow): each is listed once.
            if ($code !== 'unreached' && isset($codes[$code])) {
                continue;
            }
            $codes[$code] = true;
            $problems[] = is_array($problem) ? $problem : ['code' => $code];
        }
        $problems = array_merge($problems, composer_model::place_problems($result, $doc['places']));
        return [
            'result' => $result,
            'glb' => composer_walk::glb(composer_model::walk_mesh($result)),
            'problems' => $problems,
        ];
    }

    /**
     * A walk problem that stops a save, in words: composerproblem<code> for the start and a place, composerrefused<code>
     * for a flight of stairs (its {$a} is the flight's name), or composerproblemother when there is no such string.
     *
     * @param string $code The problem's code (one of REFUSING).
     * @param string $name The place's or the flight's name, or ''.
     * @param bool $seat Whether the place is a seat (it says how to fix it: leave room beside it or in front of it).
     * @return string
     */
    private static function refusal(string $code, string $name, bool $seat = false): string {
        if ($code === 'startblocked') {
            return get_string('composerproblemstartblocked', 'mod_vrroom');
        }
        if ($code === 'placeunreached' && $seat) {
            return get_string('composerproblemseatunreached', 'mod_vrroom', ['name' => s($name)]);
        }
        if ($code === 'placeunreached') {
            return get_string('composerproblemplaceunreached', 'mod_vrroom', s($name));
        }
        if (get_string_manager()->string_exists('composerrefused' . $code, 'mod_vrroom')) {
            return get_string('composerrefused' . $code, 'mod_vrroom', s($name));
        }
        return get_string('composerproblemother', 'mod_vrroom', ['code' => s($code), 'name' => s($name)]);
    }

    /**
     * Write the package: package.json, lang/en.json, composer.json, room.glb, walk.glb, preview.jpg (when there is one)
     * and LICENSE (when the composition states a licence).
     *
     * @param string $zip Where to write it.
     * @param array $doc The checked composition.
     * @param array $catalogue The catalogue.
     * @param string $version The package's version.
     * @param string $roomglb The room's model.
     * @param string $walkglb The walk floor's model.
     * @param string $preview The preview JPEG, or ''.
     * @param array|null $modelbounds For a model room, the model's bounds (composer_document::room()); else null.
     */
    private static function write_zip(
        string $zip,
        array $doc,
        array $catalogue,
        string $version,
        string $roomglb,
        string $walkglb,
        string $preview,
        ?array $modelbounds = null
    ): void {
        $package = [
            'schema' => package_reader::SCHEMA,
            'kind' => 'room',
            'id' => $doc['id'],
            'version' => $version,
            'title' => 'title',
            'summary' => 'summary',
        ];
        if (isset($doc['licence'])) {
            $package['licence'] = $doc['licence'];
        }
        $package['room'] = composer_document::room($doc, $catalogue, $modelbounds);
        // The package's own texts are English (lang/en.json), whatever the language of the person saving it.
        $texts = [
            'title' => $doc['title'],
            'summary' => get_string_manager()->get_string('composersummary', 'mod_vrroom', $doc['title'], 'en'),
        ];
        foreach ($package['room']['levels'] ?? [] as $i => $level) {
            $texts[$level['name']] = $doc['levels'][$i]['name'];
        }
        $flags = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION | JSON_PRETTY_PRINT;
        $archive = new \ZipArchive();
        if ($archive->open($zip, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
            throw new \moodle_exception('composersavefailed', 'mod_vrroom');
        }
        $archive->addFromString('package.json', json_encode($package, $flags));
        $archive->addFromString('lang/en.json', json_encode($texts, $flags));
        $archive->addFromString('composer.json', json_encode($doc, $flags));
        $archive->addFromString('room.glb', $roomglb);
        $archive->addFromString('walk.glb', $walkglb);
        if ($preview !== '') {
            $archive->addFromString('preview.jpg', $preview);
        }
        if (isset($doc['licence'])) {
            $archive->addFromString('LICENSE', $doc['licence'] . "\n");
        }
        if (!$archive->close()) {
            throw new \moodle_exception('composersavefailed', 'mod_vrroom');
        }
    }

    /**
     * The composition of a composed room of an activity, as it was saved (composer.json in its package).
     *
     * @param int $packageid The package.
     * @param int $vrroomid The activity it must belong to.
     * @return string|null composer.json, or null when the package is not a composed room of that activity
     */
    public static function composition(int $packageid, int $vrroomid): ?string {
        global $DB;
        $row = $DB->get_record('vrroom_packages', ['id' => $packageid, 'vrroomid' => $vrroomid]);
        if ($vrroomid <= 0 || !$row || !package_store::composed($row)) {
            return null;
        }
        $file = package_store::file($row, 'composer.json');
        return $file ? $file->get_content() : null;
    }

    /**
     * The address of a composed model room's own model (room.glb in its package), from which the composer reopens it:
     * the asset it was made from may have been pruned since.
     *
     * @param int $packageid The package.
     * @param int $vrroomid The activity it must belong to.
     * @return string|null The URL, or null when the package is not a composed room of that activity made from a model.
     */
    public static function model_url(int $packageid, int $vrroomid): ?string {
        global $DB;
        $composition = self::composition($packageid, $vrroomid);
        $doc = $composition === null ? null : json_decode($composition, true);
        if (!is_array($doc) || !composer_document::is_model($doc)) {
            return null;
        }
        $row = $DB->get_record('vrroom_packages', ['id' => $packageid, 'vrroomid' => $vrroomid], 'id, sha256', MUST_EXIST);
        return \moodle_url::make_file_url(
            '/mod/vrroom/packagefile.php',
            '/' . $row->id . '/' . substr((string)$row->sha256, 0, 16) . '/' . environment_registry::MODEL_NAME
        )->out(false);
    }

    /**
     * The composed rooms of an activity, newest first.
     *
     * @param int $vrroomid The activity.
     * @return \stdClass[] {id, packageid (the room's id), title, key (pkg<id>/<room id>), timecreated}
     */
    public static function list(int $vrroomid): array {
        $rooms = [];
        $rows = package_store::own($vrroomid);
        usort($rows, fn($a, $b) => [(int)$b->timecreated, (int)$b->id] <=> [(int)$a->timecreated, (int)$a->id]);
        foreach ($rows as $row) {
            if ($row->kind !== 'room' || !package_store::composed($row)) {
                continue;
            }
            $rooms[] = (object)[
                'id' => (int)$row->id,
                'packageid' => (string)$row->packageid,
                'title' => (string)$row->title,
                'key' => environment_registry::PACKAGE_PREFIX . $row->id . '/' . $row->packageid,
                'timecreated' => (int)$row->timecreated,
            ];
        }
        return $rooms;
    }

    /**
     * Whether any of the activity's rooms (scenes) or its template's settings use a package (their
     * surroundings).
     *
     * @param int $packageid The package.
     * @param int $vrroomid The activity.
     * @return bool
     */
    public static function in_use(int $packageid, int $vrroomid): bool {
        global $DB;
        $pack = environment_registry::PACKAGE_PREFIX . $packageid;
        $uses = fn($value): bool => is_string($value) && preg_match('/^' . preg_quote($pack, '/') . '(\/|$)/', $value) === 1;
        foreach ($DB->get_records('vrroom_scenes', ['vrroomid' => $vrroomid], '', 'id, scenejson') as $row) {
            $scene = json_decode((string)$row->scenejson, true);
            $env = is_array($scene) && is_array($scene['environment'] ?? null) ? $scene['environment'] : [];
            if (($env['type'] ?? null) === 'pack' && $uses($env['pack'] ?? null)) {
                return true;
            }
        }
        $config = json_decode((string)$DB->get_field('vrroom', 'templateconfig', ['id' => $vrroomid]), true);
        return is_array($config) && $uses($config['environment'] ?? null);
    }

    /**
     * Delete a composed room of an activity, which none of its rooms uses.
     *
     * @param int $packageid The package.
     * @param int $vrroomid The activity it must belong to.
     * @throws \moodle_exception composernotfound (not a composed room of this activity) or composerinuse
     */
    public static function delete(int $packageid, int $vrroomid): void {
        global $DB;
        $row = $DB->get_record('vrroom_packages', ['id' => $packageid, 'vrroomid' => $vrroomid]);
        if ($vrroomid <= 0 || !$row || !package_store::composed($row)) {
            throw new \moodle_exception('composernotfound', 'mod_vrroom');
        }
        if (self::in_use($packageid, $vrroomid)) {
            throw new \moodle_exception('composerinuse', 'mod_vrroom', '', format_string($row->title));
        }
        package_store::delete($packageid);
    }

    /**
     * The version after another: its last number one up (1.0.0 → 1.0.1).
     *
     * @param string $version x.y.z
     * @return string
     */
    public static function next_version(string $version): string {
        if (preg_match('/^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/', $version, $m) !== 1) {
            return self::FIRST_VERSION;
        }
        $z = (int)$m[3] + 1;
        if ($z > 9999) {
            return ((int)$m[1]) . '.' . ((int)$m[2] + 1) . '.0';
        }
        return "{$m[1]}.{$m[2]}.{$z}";
    }

    /**
     * Reasons as one line for a message: "a; b; c".
     *
     * @param string[] $reasons The reasons (already escaped where they hold the maker's words).
     * @return string
     */
    private static function listed(array $reasons): string {
        return implode('; ', array_values($reasons));
    }
}
