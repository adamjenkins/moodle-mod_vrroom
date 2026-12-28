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
use mod_vrroom\local\scene\room_looks;
use mod_vrroom\local\sim\registry as sim_registry;

/**
 * Read and check an uploaded VR room package (.vrpack): a zip with package.json, the room's models, texts and
 * pictures (DESIGN-exhibit-framework-BUILD-2026-11-28 sections 2 and 6).
 *
 * Nothing is trusted and nothing is stored here. There is no limit on what a maker puts in a package, its size included:
 * only safety and format are checked, and what may load slowly on phones is advice (warnings).
 * In order:
 * 1. the container: a real zip;
 * 2. its entries, from the central directory only: their names (no path tricks, only known folders), no links or
 *    encryption, allowed types, compression ratios (zip bombs);
 * 3. extraction, one entry at a time, streamed and counted (a zip that lies about sizes is stopped);
 * 4. each file by its own bytes: GLB (glb_inspector), PNG, JPEG or WebP (header only), JSON, Markdown and licence text
 *    (plain, no HTML);
 * 5. package.json: its own keys, then the room through VR room's own room checks (environment_registry), every
 *    text key present in one of the files in lang/ (any language).
 * Every failure is reported as {file, key, message}, in words a maker can act on; a stage that fails stops the
 * stages after it.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class package_reader {
    /** @var string package.json's schema. */
    public const SCHEMA = 'vrroom-package/1';

    /** @var string[] Exhibit keys of later slices (none left since simulations came in slice 7). */
    public const LATER_KEYS = [];

    /** @var float Farthest an inside's point may be from its origin (m). */
    public const INSIDE_REACH = 500.0;

    /** @var string Pattern of a layer or marker id. */
    public const NAME_PATTERN = '/^[a-z0-9][a-z0-9-]{0,39}$/';

    /** @var int Most layers of an exhibit: kept, the live state sends the layers shown as an 8-bit mask (codec.js). */
    public const MAX_LAYERS = 8;

    /** @var int Most parts of an exhibit: kept, part indexes travel in the live state as 0 to 63 (codec.js MAX_PART). */
    public const MAX_PARTS = 64;

    /** @var int Most time markers of an exhibit: kept, the live state sends 0 to 19 (codec.js MAX_MARKER). */
    public const MAX_MARKERS = 20;

    /** @var int Largest model whose cut parts are checked for open edges (glb_inspector::open_edges reads it whole). */
    public const OPEN_EDGES_BYTES = 67108864;

    /** @var string[] Folders a package may have. */
    public const FOLDERS = ['models', 'media', 'lang'];

    /** @var string[] Files at the root a package may have, besides its room files (composer.json: the room composer's). */
    public const ROOT_FILES = ['package.json', 'preview.jpg', 'preview.png', 'room.glb', 'walk.glb', 'floor.glb', 'FACTS.md',
        'LICENSE', 'CREDITS.md', 'composer.json'];

    /** @var array Allowed extensions => the kind of check. */
    public const TYPES = ['glb' => 'glb', 'jpg' => 'image', 'jpeg' => 'image', 'png' => 'image', 'webp' => 'image',
        'json' => 'json', 'md' => 'text', 'mp3' => 'sound', 'ogg' => 'sound'];

    /** @var bool Whether the package was taken in before (read()). */
    private bool $stored = false;

    /** @var array Errors so far: [{file, key, message}]. */
    private array $errors = [];

    /** @var array What is allowed but worth knowing (a cuttable part that is not closed): [{file, key, message}]. */
    private array $warnings = [];

    /** @var bool Whether the server's disk, not the package, is why it could not be read. */
    private bool $diskfull = false;

    /** @var array Text keys already refused (no second "missing" message for them): [key => true]. */
    private array $refusedtexts = [];

    /**
     * Read and check a package.
     *
     * @param string $zip The uploaded file.
     * @param string $workdir An empty directory to extract into (make_request_directory()).
     * @param bool $stored True for a package a site took in before (a restored course): it is held to what can be read
     *     (package_limits::STORED), not to what an upload may have.
     * @return array {ok: bool, errors: [{file, key, message}], package: array (package.json, checked),
     *     room: array (the room as a room pack's manifest room), texts: [lang => [key => text]],
     *     files: [path in the package => extracted file], stats: [path => glb_inspector stats],
     *     diskfull: bool (it could not be unpacked for want of space: nothing is said about the package itself)}
     */
    public static function read(string $zip, string $workdir, bool $stored = false): array {
        $reader = new self();
        $reader->stored = $stored;
        $result = $reader->run($zip, $workdir);
        $result['diskfull'] = $reader->diskfull;
        return $result;
    }

    /**
     * The checks, in order.
     *
     * @param string $zip The uploaded file.
     * @param string $workdir Where to extract.
     * @return array See read().
     */
    private function run(string $zip, string $workdir): array {
        $result = ['ok' => false, 'errors' => [], 'warnings' => [], 'package' => [], 'room' => [], 'texts' => [], 'files' => [],
            'stats' => []];
        // No size limit on a package, so a large one must not run out of time or memory part-way.
        \core_php_time_limit::raise();
        raise_memory_limit(MEMORY_HUGE);
        $entries = $this->entries($zip);
        if ($this->errors) {
            return ['errors' => $this->errors] + $result;
        }
        if (!package_limits::fits(array_sum($entries), $workdir)) {
            $this->diskfull = true;
            $this->fail('', '', get_string('pkgread_nospace', 'mod_vrroom', display_size(array_sum($entries))));
            return ['errors' => $this->errors] + $result;
        }
        $files = $this->extract($zip, $entries, $workdir);
        if ($this->errors) {
            return ['errors' => $this->errors] + $result;
        }
        try {
            $stats = $this->contents($files);
            if ($this->errors) {
                return ['errors' => $this->errors] + $result;
            }
            [$package, $content, $texts] = $this->package($files, $stats);
        } catch (\TypeError $e) {
            // A value of a kind that nobody writes by mistake (a list where a word belongs): refused like any other.
            $this->fail('', '', get_string('pkgread_wrongkind', 'mod_vrroom'));
            return ['errors' => $this->errors] + $result;
        }
        $exhibit = ($package['kind'] ?? null) === 'exhibit';
        // What is stored of it, with room for the keys the store adds (package_store::manifest()).
        $description = json_encode([$package, $content, $texts, package_store::stored_stats($stats)], package_store::JSON_FLAGS);
        if (!$this->errors && strlen((string)$description) > $this->most() - 1024) {
            $this->fail('', '', get_string('pkgread_descriptionlarge', 'mod_vrroom', display_size($this->most())));
        }
        return ['ok' => !$this->errors, 'errors' => $this->errors, 'warnings' => $this->warnings, 'package' => $package,
            'room' => $exhibit ? [] : $content, 'exhibit' => $exhibit ? $content : null,
            'texts' => $texts, 'files' => $files, 'stats' => $stats];
    }

    /**
     * The most this package's description may hold, in bytes.
     *
     * @return int
     */
    private function most(): int {
        return $this->stored ? package_limits::STORED : package_limits::DESCRIPTION;
    }

    /**
     * Note a failure.
     *
     * @param string $file The file in the package ('' for the package itself).
     * @param string $key The key or entry concerned ('' when none).
     * @param string $message What is wrong, and how to fix it where that is not plain.
     */
    private function fail(string $file, string $key, string $message): void {
        $this->errors[] = ['file' => $file, 'key' => $key, 'message' => $message];
    }

    /**
     * Note advice: allowed, but worth knowing.
     *
     * @param string $file The file it concerns ('' for the package).
     * @param string $key The key in it, or ''.
     * @param string $message What to say.
     */
    private function advise(string $file, string $key, string $message): void {
        $this->warnings[] = ['file' => $file, 'key' => $key, 'message' => $message];
    }

    /**
     * Stages 1 and 2: the container and its central directory.
     *
     * @param string $zip The file.
     * @return array [path => declared size]
     */
    private function entries(string $zip): array {
        $size = is_file($zip) ? (int)filesize($zip) : 0;
        $archive = new \ZipArchive();
        if ($size === 0 || $archive->open($zip, \ZipArchive::RDONLY) !== true) {
            $this->fail('', '', get_string('pkgread_notzip', 'mod_vrroom'));
            return [];
        }
        if (package_limits::overlapping($archive, $size)) {
            $archive->close();
            $this->fail('', '', get_string('pkgread_overlapping', 'mod_vrroom'));
            return [];
        }
        $entries = [];
        $seen = [];
        for ($i = 0; $i < $archive->numFiles; $i++) {
            $stat = $archive->statIndex($i, \ZipArchive::FL_UNCHANGED);
            $name = (string)($stat['name'] ?? '');
            if ($name === '' || str_ends_with($name, '/')) {
                // A folder entry: allowed only for the known folders.
                if (!in_array(rtrim($name, '/'), self::FOLDERS, true)) {
                    $this->fail($name, '', get_string('pkgread_folderentry', 'mod_vrroom'));
                }
                continue;
            }
            if (!$this->good_name($name)) {
                continue;
            }
            $lower = \core_text::strtolower($name);
            if (isset($seen[$lower])) {
                $this->fail($name, '', get_string('pkgread_duplicate', 'mod_vrroom'));
                continue;
            }
            $seen[$lower] = true;
            if (
                $archive->getExternalAttributesIndex($i, $opsys, $attr) && $opsys === \ZipArchive::OPSYS_UNIX
                    && (($attr >> 16) & 0170000) === 0120000
            ) {
                $this->fail($name, '', get_string('pkgread_symlink', 'mod_vrroom'));
                continue;
            }
            if (($stat['encryption_method'] ?? 0) !== 0) {
                $this->fail($name, '', get_string('pkgread_encrypted', 'mod_vrroom'));
                continue;
            }
            $declared = (int)($stat['size'] ?? 0);
            $packed = (int)($stat['comp_size'] ?? 0);
            // No size limit on content: only the zip-bomb guard, and what describes the package (package_limits).
            if ($declared > 0 && ($packed === 0 || $declared / $packed > package_limits::RATIO)) {
                $this->fail($name, '', get_string('pkgread_ratio', 'mod_vrroom', package_limits::RATIO));
                continue;
            }
            if (self::type_of($name) === 'json' && $declared > $this->most()) {
                $this->fail($name, '', get_string('pkgread_jsonlarge', 'mod_vrroom', display_size($this->most())));
                continue;
            }
            $entries[$name] = $declared;
        }
        $archive->close();
        return $entries;
    }

    /**
     * Whether an entry's name is one a package may have: ASCII, lower case (but the root's LICENSE, FACTS.md and
     * CREDITS.md), a known root file or a file in one of FOLDERS, an allowed type.
     *
     * @param string $name The entry's name.
     * @return bool
     */
    private function good_name(string $name): bool {
        $segments = explode('/', $name);
        $root = count($segments) === 1;
        if (
            count($segments) > 2 || preg_match('~^[A-Za-z0-9][A-Za-z0-9._-]*(/[a-z0-9][a-z0-9._-]*)?\z~', $name) !== 1
                || str_contains($name, '..')
        ) {
            $this->fail($name, '', get_string('pkgread_badname', 'mod_vrroom'));
            return false;
        }
        // At the root: the known files, pictures the room names (its environment picture) and its sound.
        $picture = preg_match('/^[a-z0-9][a-z0-9_-]*\.(jpg|jpeg|png)$/', $name) === 1;
        $sound = self::type_of($name) === 'sound' && preg_match(environment_registry::AMBIENT_PATTERN, $name) === 1;
        if ($root && !in_array($name, self::ROOT_FILES, true) && !$picture && !$sound) {
            $this->fail($name, '', get_string('pkgread_rootfile', 'mod_vrroom', implode(', ', self::ROOT_FILES)));
            return false;
        }
        if (!$root && !in_array($segments[0], self::FOLDERS, true)) {
            $this->fail($name, '', get_string('pkgread_folder', 'mod_vrroom'));
            return false;
        }
        if ($name !== 'LICENSE' && self::type_of($name) === null) {
            $this->fail($name, '', get_string('pkgread_type', 'mod_vrroom'));
            return false;
        }
        if (!$root && $segments[0] === 'lang' && preg_match('/^[a-z]{2,3}(_[a-z]{2,4})?\.json$/', $segments[1]) !== 1) {
            $this->fail($name, '', get_string('pkgread_langname', 'mod_vrroom'));
            return false;
        }
        return true;
    }

    /**
     * The kind of check a file gets, by its extension.
     *
     * @param string $name The file's name.
     * @return string|null 'glb', 'image', 'json', 'text', 'sound', or null for a type a package may not hold
     */
    private static function type_of(string $name): ?string {
        if ($name === 'LICENSE') {
            return 'text';
        }
        $extension = \core_text::strtolower(pathinfo($name, PATHINFO_EXTENSION));
        return self::TYPES[$extension] ?? null;
    }

    /**
     * Stage 3: extract each entry, streamed, counting the real bytes; stop at the declared size.
     *
     * @param string $zip The file.
     * @param array $entries [path => declared size]
     * @param string $workdir Where to put them.
     * @return array [path => extracted file]
     */
    private function extract(string $zip, array $entries, string $workdir): array {
        $archive = new \ZipArchive();
        if ($archive->open($zip, \ZipArchive::RDONLY) !== true) {
            $this->fail('', '', get_string('pkgread_reopen', 'mod_vrroom'));
            return [];
        }
        $files = [];
        foreach ($entries as $name => $declared) {
            // Never written by its zip name: a flat name made from the checked one.
            $target = $workdir . '/' . str_replace('/', '__', $name);
            $in = $archive->getStream($name);
            $out = fopen($target, 'wb');
            if ($out === false) {
                if ($in) {
                    fclose($in);
                }
                $this->diskfull = true;
                $this->fail($name, '', get_string('pkgread_unpackwrite', 'mod_vrroom'));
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
                $this->diskfull = true;
                $this->fail($name, '', get_string('pkgread_unpackshort', 'mod_vrroom'));
                continue;
            }
            if ($toolong || $count !== $declared) {
                $this->fail($name, '', get_string('pkgread_sizemismatch', 'mod_vrroom'));
                continue;
            }
            $files[$name] = $target;
        }
        $archive->close();
        return $files;
    }

    /**
     * Stage 4: each file by its own bytes.
     *
     * @param array $files [path => extracted file]
     * @return array [path => glb_inspector stats] for the models
     */
    private function contents(array $files): array {
        $stats = [];
        foreach ($files as $name => $file) {
            switch (self::type_of($name)) {
                case 'glb':
                    $inspected = glb_inspector::inspect($file, $this->stored);
                    foreach ($inspected['errors'] as $error) {
                        $this->fail($name, '', $error);
                    }
                    $stats[$name] = $inspected['stats'] + ['nodenames' => $inspected['nodes'], 'clipnames' => $inspected['clips'],
                        'farapart' => $inspected['farapart']];
                    $this->budget($name, $inspected['stats']);
                    break;
                case 'image':
                    $size = image_header::size((string)file_get_contents($file, false, null, 0, 65536));
                    if ($size === null) {
                        $this->fail($name, '', get_string('pkgread_notimage', 'mod_vrroom'));
                    } else if (max($size['width'], $size['height']) > package_limits::ADVICE['texture']) {
                        $a = (object)['width' => $size['width'], 'height' => $size['height'],
                            'limit' => package_limits::ADVICE['texture']];
                        $this->advise($name, '', get_string('pkgread_imagelarge', 'mod_vrroom', $a));
                    }
                    break;
                case 'sound':
                    if (sound_header::type($file) !== pathinfo($name, PATHINFO_EXTENSION)) {
                        $this->fail($name, '', get_string('pkgread_notsound', 'mod_vrroom'));
                    } else if (filesize($file) > package_limits::ADVICE['sound']) {
                        $a = (object)['size' => display_size(filesize($file)),
                            'limit' => display_size(package_limits::ADVICE['sound'])];
                        $this->advise($name, '', get_string('pkgread_soundlarge', 'mod_vrroom', $a));
                    }
                    break;
                case 'json':
                    $data = json_decode((string)file_get_contents($file), true, 32);
                    if (!is_array($data)) {
                        $this->fail($name, '', get_string('pkgread_json', 'mod_vrroom'));
                    }
                    break;
                default:
                    $this->text_file($name, (string)file_get_contents($file));
            }
        }
        return $stats;
    }

    /**
     * A model against what loads well on phones and headsets: advice only, never a refusal.
     *
     * @param string $name The file.
     * @param array $stats glb_inspector stats.
     */
    private function budget(string $name, array $stats): void {
        $checks = [
            'triangles' => [$stats['triangles'], 'pkgread_budgettriangles'],
            'drawcalls' => [$stats['drawcalls'], 'pkgread_budgetdrawcalls'],
            'nodes' => [$stats['nodes'], 'pkgread_budgetnodes'],
            'texturebytes' => [$stats['texturebytes'], 'pkgread_budgettexturebytes'],
        ];
        foreach ($checks as $limit => [$value, $what]) {
            if ($value > package_limits::ADVICE[$limit]) {
                $a = (object)['value' => $value, 'limit' => package_limits::ADVICE[$limit]];
                $this->advise($name, '', get_string($what, 'mod_vrroom', $a));
            }
        }
        foreach ($stats['images'] as $i => $image) {
            if (max($image['width'], $image['height']) > package_limits::ADVICE['texture']) {
                $a = (object)['width' => $image['width'], 'height' => $image['height'], 'index' => $i,
                    'limit' => package_limits::ADVICE['texture']];
                $this->advise($name, '', get_string('pkgread_modelimagelarge', 'mod_vrroom', $a));
            }
        }
    }

    /**
     * A Markdown or licence file: UTF-8 plain text, no HTML.
     *
     * @param string $name The file.
     * @param string $text Its contents.
     */
    private function text_file(string $name, string $text): void {
        if (!mb_check_encoding($text, 'UTF-8')) {
            $this->fail($name, '', get_string('pkgread_notutf8', 'mod_vrroom'));
        } else if (preg_match('~<\s*[A-Za-z!/?]~', $text) === 1) {
            $this->fail($name, '', get_string('pkgread_texthtml', 'mod_vrroom'));
        }
    }

    /**
     * Stage 5: package.json, the room, the texts.
     *
     * @param array $files [path => extracted file]
     * @param array $stats [path => glb stats]
     * @return array [package, room (as a pack manifest room), texts]
     */
    private function package(array $files, array $stats): array {
        if (!isset($files['package.json'])) {
            $this->fail('package.json', '', get_string('pkgread_nopackagejson', 'mod_vrroom'));
            return [[], [], []];
        }
        $package = json_decode((string)file_get_contents($files['package.json']), true, 32);
        $texts = $this->texts($files);
        if (($package['schema'] ?? null) !== self::SCHEMA) {
            $this->fail('package.json', 'schema', get_string('pkgread_schema', 'mod_vrroom', self::SCHEMA));
            return [[], [], $texts];
        }
        $kind = $package['kind'] ?? null;
        if ($kind === world_reader::KIND) {
            // A world (a whole activity, a story) is read by world_reader, from the world.json at its root.
            $this->fail('package.json', 'kind', get_string('pkgread_kindworld', 'mod_vrroom'));
            return [[], [], $texts];
        }
        if ($kind !== 'room' && $kind !== 'exhibit') {
            $this->fail('package.json', 'kind', get_string('pkgread_kind', 'mod_vrroom'));
            return [[], [], $texts];
        }
        $id = $package['id'] ?? null;
        if (!is_string($id) || preg_match(environment_registry::ROOM_PATTERN, $id) !== 1) {
            $this->fail('package.json', 'id', get_string('pkgread_id', 'mod_vrroom'));
            $id = 'room';
        }
        if (!is_string($package['version'] ?? null) || preg_match('/^\d{1,4}\.\d{1,4}\.\d{1,4}$/', $package['version']) !== 1) {
            $this->fail('package.json', 'version', get_string('pkgread_version', 'mod_vrroom'));
        }
        foreach (['title', 'summary'] as $key) {
            if (
                !is_string($package[$key] ?? null) || (!self::has_text($texts, $package[$key])
                    && !isset($this->refusedtexts[$package[$key]]))
            ) {
                $this->fail('package.json', $key, get_string('pkgread_textkey', 'mod_vrroom'));
            }
        }
        // The licence is the maker's own choice, never held to a list, and may be left out: an id
        // such as CC-BY-4.0 or All-rights-reserved, or their own words, with its terms in LICENSE; or none stated yet.
        $licence = $package['licence'] ?? null;
        if (!environment_registry::valid_package_licence($licence)) {
            $a = (object)['length' => environment_registry::MAX_LICENCE_LENGTH,
                'closed' => environment_registry::CLOSED_LICENCE];
            $this->fail('package.json', 'licence', get_string('pkgread_licence', 'mod_vrroom', $a));
        } else if (is_string($licence) && $licence !== '' && !isset($files['LICENSE'])) {
            $this->fail('LICENSE', '', get_string('pkgread_nolicencefile', 'mod_vrroom'));
        }
        // Who made it, where it lives, what it is for and for whom: the maker's own words, none of them required or held
        // to a list. Plain text only.
        $credits = $package['credits'] ?? [];
        if (!is_array($credits) || !array_is_list($credits)) {
            $this->fail('package.json', 'credits', get_string('pkgread_credits', 'mod_vrroom'));
            $credits = [];
        }
        $names = [];
        foreach ($credits as $i => $credit) {
            if (!is_array($credit) || !self::plain($credit['name'] ?? null) || trim($credit['name']) === '') {
                $this->fail('package.json', "credits[{$i}].name", get_string('pkgread_creditname', 'mod_vrroom'));
                continue;
            }
            if (array_key_exists('role', $credit) && !self::plain($credit['role'])) {
                $this->fail('package.json', "credits[{$i}].role", get_string('pkgread_creditrole', 'mod_vrroom'));
                continue;
            }
            $names[] = trim($credit['name']) . (is_string($credit['role'] ?? null) && trim($credit['role']) !== ''
                ? ' (' . trim($credit['role']) . ')' : '');
        }
        if (array_key_exists('source', $package) && !self::plain($package['source'])) {
            $this->fail('package.json', 'source', get_string('pkgread_source', 'mod_vrroom'));
        }
        $subjects = $package['subjects'] ?? [];
        if (
            !is_array($subjects) || !array_is_list($subjects)
                || count(array_filter($subjects, fn($w) => self::plain($w) && trim($w) !== '')) !== count($subjects)
        ) {
            $this->fail('package.json', 'subjects', get_string('pkgread_subjects', 'mod_vrroom'));
        }
        if (array_key_exists('ages', $package)) {
            $ages = $package['ages'];
            if (
                !is_array($ages) || !array_is_list($ages) || count($ages) !== 2 || !is_int($ages[0]) || !is_int($ages[1])
                    || $ages[0] < 0 || $ages[0] > $ages[1]
            ) {
                $this->fail('package.json', 'ages', get_string('pkgread_ages', 'mod_vrroom'));
            }
        }
        if (array_key_exists('review', $package) && !is_array($package['review'])) {
            $this->fail('package.json', 'review', get_string('pkgread_review', 'mod_vrroom'));
        }
        $names = array_merge($names, $this->sound($package, $files, $kind));
        if ($kind === 'exhibit') {
            return [$package, $this->exhibit($package, $files, $stats, $texts), $texts];
        }
        if (!isset($files['room.glb'])) {
            $this->fail('room.glb', '', get_string('pkgread_noroomglb', 'mod_vrroom'));
        }
        $raw = $package['room'] ?? null;
        if (!is_array($raw) || array_is_list($raw)) {
            $this->fail('package.json', 'room', get_string('pkgread_room', 'mod_vrroom'));
            return [$package, [], $texts];
        }
        // The room as VR room's own checks know it: a room of a pack laid out as rooms/<id>/.
        $room = $raw;
        unset($room['file'], $room['preview'], $room['bytes'], $room['credit'], $room['licence'], $room['source']);
        $room['name'] = 'room_package';
        $room['file'] = "rooms/{$id}/room.glb";
        // The preview is optional, a JPEG or a PNG.
        $previewname = self::preview_name($files);
        if ($previewname !== null) {
            $room['preview'] = "rooms/{$id}/{$previewname}";
        }
        $room['bytes'] = isset($files['room.glb']) ? (int)filesize($files['room.glb']) : 0;
        $room['credit'] = implode('; ', $names);
        // As the maker wrote it ('' when none is stated): never mapped or defaulted to another licence.
        $licence = $package['licence'] ?? '';
        $room['licence'] = $licence === null ? '' : $licence;
        $room['source'] = is_string($package['source'] ?? null) ? trim($package['source']) : '';
        $source = new package_file_source($id, $files);
        foreach (environment_registry::check_package_room($id, $room, $source) as $error) {
            $this->fail('package.json', 'room', $error);
        }
        // A figure is a person: it needs a head to look with and the movements everybody has.
        foreach (is_array($room['figures'] ?? null) ? $room['figures'] : [] as $i => $figure) {
            $file = is_array($figure) && is_string($figure['file'] ?? null) ? $figure['file'] : '';
            if (!isset($stats[$file])) {
                continue;
            }
            $lacks = room_looks::figure_lacks(
                $stats[$file]['nodenames'],
                $stats[$file]['clipnames'],
                isset($figure['seat']),
                is_array($figure['rests'] ?? null) ? array_filter($figure['rests'], 'is_string') : []
            );
            if ($lacks) {
                $this->fail($file, "room.figures[{$i}]", get_string('pkgread_figure', 'mod_vrroom', implode(', ', $lacks)));
            }
            if ($stats[$file]['farapart']) {
                $this->warnings[] = ['file' => $file, 'key' => "room.figures[{$i}]",
                    'message' => get_string('pkgread_figurefar', 'mod_vrroom')];
            }
        }
        foreach ($this->text_keys($room) as $key) {
            if (!self::has_text($texts, $key) && !isset($this->refusedtexts[$key])) {
                $this->fail('package.json', $key, get_string('pkgread_roomtext', 'mod_vrroom'));
            }
        }
        return [$package, $room, $texts];
    }

    /**
     * A package's sounds: only those a room plays (environment_registry::SOUND_KEYS), and who made each said beside it,
     * since a recording is somebody else's more often than not.
     *
     * @param array $package package.json
     * @param array $files [path => extracted file]
     * @param string $kind room or exhibit
     * @return string[] who made them, for the room's credit
     */
    private function sound(array $package, array $files, string $kind): array {
        $room = $kind !== 'exhibit' && is_array($package['room'] ?? null) ? $package['room'] : [];
        $sounds = array_filter(array_intersect_key($room, array_flip(environment_registry::SOUND_KEYS)), 'is_array');
        $named = array_column($sounds, 'src');
        foreach (array_keys($files) as $name) {
            if (self::type_of($name) === 'sound' && !in_array($name, $named, true)) {
                $this->fail($name, '', get_string('pkgread_soundunused', 'mod_vrroom'));
            }
        }
        $credits = [];
        foreach ($sounds as $key => $sound) {
            $credit = $sound['credit'] ?? null;
            if (self::plain($credit) && trim($credit) !== '') {
                $credits[] = trim($credit);
            } else {
                $this->fail('package.json', "room.{$key}.credit", get_string('pkgread_soundcredit', 'mod_vrroom'));
            }
        }
        return array_values(array_unique($credits));
    }

    /**
     * An exhibit's own keys (DESIGN-exhibit-framework-BUILD section 2.2): its model, footprint, layers, parts and time.
     * Node and clip names must be in the model; every title and text a key in lang/. The keys of later slices
     * (cut, explode, inside, readouts, sim) are refused until VR room shows them.
     *
     * @param array $package package.json
     * @param array $files [path => extracted file]
     * @param array $stats [path => glb stats]
     * @param array $texts [lang => [key => text]]
     * @return array The exhibit: {model, size, layers, parts, time}
     */
    private function exhibit(array $package, array $files, array $stats, array $texts): array {
        $known = ['schema', 'kind', 'id', 'version', 'title', 'summary', 'licence', 'credits', 'source', 'ages', 'subjects',
            'review', 'requires', 'model', 'size', 'layers', 'parts', 'time', 'cut', 'explode', 'readouts', 'inside', 'sim'];
        foreach (array_keys($package) as $key) {
            if (!in_array($key, $known, true)) {
                $this->fail('package.json', (string)$key, in_array($key, self::LATER_KEYS, true)
                    ? get_string('pkgread_laterkey', 'mod_vrroom')
                    : get_string('pkgread_unknownkey', 'mod_vrroom'));
            }
        }
        $text = function (string $key, $value) use ($texts): string {
            if (!is_string($value) || (!self::has_text($texts, $value) && !isset($this->refusedtexts[$value]))) {
                $this->fail('package.json', $key, get_string('pkgread_textkey', 'mod_vrroom'));
                return '';
            }
            return $value;
        };
        $model = $package['model'] ?? null;
        $modelstats = is_string($model) ? ($stats[$model] ?? null) : null;
        if (
            !is_string($model) || !str_starts_with($model, 'models/') || self::type_of($model) !== 'glb'
                || !isset($files[$model])
        ) {
            $this->fail('package.json', 'model', get_string('pkgread_model', 'mod_vrroom'));
        }
        $nodes = $modelstats['nodenames'] ?? [];
        $clips = $modelstats['clipnames'] ?? [];
        $size = $package['size'] ?? null;
        if (
            !is_array($size) || !array_is_list($size) || count($size) !== 3
                || array_filter($size, fn($v) => !is_int($v) && !is_float($v) || $v <= 0 || $v > 20)
        ) {
            // At most 20 m: a cut plane reaches twice the size from the origin, and the live state carries its offset
            // only up to 40 m (codec.js, exhibit record p).
            $this->fail('package.json', 'size', get_string('pkgread_size', 'mod_vrroom'));
            $size = [1, 1, 1];
        } else if (array_filter($size, fn($v) => $v < 0.02)) {
            $this->advise('package.json', 'size', get_string('pkgread_sizesmall', 'mod_vrroom'));
        }
        $exhibit = ['model' => is_string($model) ? $model : '', 'size' => array_map('floatval', $size), 'layers' => [],
            'parts' => [], 'time' => null];
        $layers = $package['layers'] ?? [];
        if (!is_array($layers) || !array_is_list($layers) || count($layers) > self::MAX_LAYERS) {
            $this->fail('package.json', 'layers', get_string('pkgread_layers', 'mod_vrroom', self::MAX_LAYERS));
            $layers = [];
        }
        $layerids = [];
        foreach ($layers as $i => $layer) {
            $id = is_array($layer) ? ($layer['id'] ?? null) : null;
            if (!is_string($id) || preg_match(self::NAME_PATTERN, $id) !== 1 || isset($layerids[$id])) {
                $this->fail('package.json', "layers[{$i}].id", get_string('pkgread_newname', 'mod_vrroom'));
                continue;
            }
            $layerids[$id] = true;
            $exhibit['layers'][] = ['id' => $id, 'title' => $text("layers[{$i}].title", $layer['title'] ?? null),
                'xray' => !empty($layer['xray']), 'default' => !array_key_exists('default', $layer) || !empty($layer['default'])];
        }
        $parts = $package['parts'] ?? [];
        if (!is_array($parts) || !array_is_list($parts) || count($parts) > self::MAX_PARTS) {
            $this->fail('package.json', 'parts', get_string('pkgread_parts', 'mod_vrroom', self::MAX_PARTS));
            $parts = [];
        }
        $seen = [];
        foreach ($parts as $i => $part) {
            $node = is_array($part) ? ($part['node'] ?? null) : null;
            if (!is_string($node) || !in_array($node, $nodes, true) || isset($seen[$node])) {
                $a = s(implode(', ', array_slice($nodes, 0, 20)));
                $this->fail('package.json', "parts[{$i}].node", get_string('pkgread_partnode', 'mod_vrroom', $a));
                continue;
            }
            $seen[$node] = true;
            $layer = $part['layer'] ?? null;
            if ($layer !== null && (!is_string($layer) || !isset($layerids[$layer]))) {
                $this->fail('package.json', "parts[{$i}].layer", get_string('pkgread_partlayer', 'mod_vrroom'));
                $layer = null;
            }
            $exhibit['parts'][] = ['node' => $node, 'title' => $text("parts[{$i}].title", $part['title'] ?? null),
                'text' => array_key_exists('text', $part) ? $text("parts[{$i}].text", $part['text']) : '',
                'layer' => $layer];
        }
        if (array_key_exists('time', $package)) {
            $exhibit['time'] = $this->exhibit_time($package['time'], $clips, $text);
        }
        $partnodes = array_column($exhibit['parts'], 'node');
        if (array_key_exists('cut', $package)) {
            $exhibit['cut'] = $this->exhibit_cut($package['cut'], $partnodes, $exhibit['size']);
            // A part that can be cut but is not closed shows gaps when cut: said, not refused.
            // Counting open edges reads the whole model into memory: past OPEN_EDGES_BYTES it is skipped, and said.
            $toolarge = isset($files[$exhibit['model']]) && filesize($files[$exhibit['model']]) > self::OPEN_EDGES_BYTES;
            if ($exhibit['cut'] && $toolarge) {
                $this->advise($exhibit['model'], '', get_string('pkgread_cuttoolarge', 'mod_vrroom'));
            } else if ($exhibit['cut'] && isset($files[$exhibit['model']])) {
                $cuttable = array_values(array_diff($partnodes, $exhibit['cut']['keep']));
                foreach (glb_inspector::open_edges($files[$exhibit['model']], $cuttable) as $node => $open) {
                    if ($open > 0) {
                        $exhibit['open'][$node] = $open;
                        $this->warnings[] = ['file' => $exhibit['model'], 'key' => $node,
                            'message' => get_string('pkgread_openedges', 'mod_vrroom', $open)];
                    }
                }
            }
        }
        if (array_key_exists('explode', $package)) {
            $exhibit['explode'] = $this->exhibit_explode($package['explode'], $partnodes);
        }
        if (array_key_exists('sim', $package)) {
            $exhibit['sim'] = $this->exhibit_sim($package['sim'], $exhibit['size'], $package['requires'] ?? null);
        }
        if (array_key_exists('readouts', $package)) {
            $exhibit['readouts'] = $this->exhibit_readouts(
                $package['readouts'],
                $exhibit['time'] ?? null,
                $text,
                $exhibit['sim'] ?? null
            );
        }
        if (array_key_exists('inside', $package)) {
            $exhibit['inside'] = $this->exhibit_inside($package['inside'], $files, $exhibit['model'], $text);
        }
        return $exhibit;
    }

    /**
     * An exhibit's inside (slice 5, scale travel): its own small room at walking scale, entered from the exhibit. Its
     * model (and walk mesh) are other models of the package; where one arrives, the rides along fixed paths (each left
     * at any moment in the viewer) and the still view (a seat with no motion).
     *
     * @param mixed $inside package.json's inside.
     * @param array $files The package's files.
     * @param string $outside The exhibit's own model.
     * @param callable $text (key, value) → the lang key, or '' (failed).
     * @return array|null {model, walk, scale, entry: {position, yaw}, rides: [{id, title, path, speed}], still}
     */
    private function exhibit_inside($inside, array $files, string $outside, callable $text): ?array {
        if (!is_array($inside) || array_is_list($inside)) {
            $this->fail('package.json', 'inside', get_string('pkgread_inside', 'mod_vrroom'));
            return null;
        }
        $glb = fn($path) => is_string($path) && str_starts_with($path, 'models/') && self::type_of($path) === 'glb'
            && isset($files[$path]) && $path !== $outside;
        if (!$glb($inside['model'] ?? null)) {
            $this->fail('package.json', 'inside.model', get_string('pkgread_insidemodel', 'mod_vrroom'));
            return null;
        }
        $walk = $inside['walk'] ?? null;
        if ($walk !== null && (!$glb($walk) || $walk === $inside['model'])) {
            $this->fail('package.json', 'inside.walk', get_string('pkgread_insidewalk', 'mod_vrroom'));
            return null;
        }
        $scale = $inside['scale'] ?? 1;
        if ((!is_int($scale) && !is_float($scale)) || $scale <= 0 || $scale > 1e9) {
            $this->fail('package.json', 'inside.scale', get_string('pkgread_insidescale', 'mod_vrroom'));
            return null;
        }
        if ($scale < 1) {
            $this->advise('package.json', 'inside.scale', get_string('pkgread_insidescalesmall', 'mod_vrroom'));
        }
        $entry = $this->inside_place($inside['entry'] ?? null, 'inside.entry');
        $still = array_key_exists('still', $inside) ? $this->inside_place($inside['still'], 'inside.still') : null;
        $rides = $inside['rides'] ?? [];
        if (!is_array($rides) || !array_is_list($rides)) {
            $this->fail('package.json', 'inside.rides', get_string('pkgread_rides', 'mod_vrroom'));
            $rides = [];
        }
        $kept = [];
        foreach ($rides as $i => $ride) {
            $where = "inside.rides[{$i}]";
            $id = is_array($ride) ? ($ride['id'] ?? null) : null;
            if (!is_string($id) || preg_match(self::NAME_PATTERN, $id) !== 1 || isset($kept[$id])) {
                $this->fail('package.json', "{$where}.id", get_string('pkgread_newname', 'mod_vrroom'));
                continue;
            }
            $path = $ride['path'] ?? null;
            $points = is_array($path) && array_is_list($path) && count($path) >= 2
                ? array_map(fn($p) => $this->inside_point($p), $path) : [null];
            if (in_array(null, $points, true)) {
                $this->fail('package.json', "{$where}.path", get_string('pkgread_ridepath', 'mod_vrroom', (int)self::INSIDE_REACH));
                continue;
            }
            $speed = $ride['speed'] ?? 1.0;
            if ((!is_int($speed) && !is_float($speed)) || $speed <= 0) {
                $this->fail('package.json', "{$where}.speed", get_string('pkgread_ridespeed', 'mod_vrroom'));
                continue;
            }
            if ($speed < 0.1 || $speed > 5) {
                $this->advise('package.json', "{$where}.speed", get_string('pkgread_ridespeedadvice', 'mod_vrroom'));
            }
            $kept[$id] = ['id' => $id, 'title' => $text("{$where}.title", $ride['title'] ?? null), 'path' => $points,
                'speed' => (float)$speed];
        }
        if (!$entry) {
            return null;
        }
        return ['model' => $inside['model'], 'walk' => $walk, 'scale' => (float)$scale, 'entry' => $entry,
            'rides' => array_values($kept), 'still' => $still];
    }

    /**
     * A place inside: {position: [x, y, z], yaw: degrees}.
     *
     * @param mixed $place The place.
     * @param string $where Its key in package.json.
     * @return array|null {position, yaw}
     */
    private function inside_place($place, string $where): ?array {
        $point = is_array($place) ? $this->inside_point($place['position'] ?? null) : null;
        $yaw = is_array($place) ? ($place['yaw'] ?? 0) : null;
        if (!$point || (!is_int($yaw) && !is_float($yaw)) || abs($yaw) > 360) {
            $this->fail('package.json', $where, get_string('pkgread_insideplace', 'mod_vrroom', (int)self::INSIDE_REACH));
            return null;
        }
        return ['position' => $point, 'yaw' => (float)$yaw];
    }

    /**
     * A point inside: [x, y, z], each a number within INSIDE_REACH.
     *
     * @param mixed $point The point.
     * @return float[]|null
     */
    private function inside_point($point): ?array {
        if (!is_array($point) || !array_is_list($point) || count($point) !== 3) {
            return null;
        }
        foreach ($point as $v) {
            if ((!is_int($v) && !is_float($v)) || abs($v) > self::INSIDE_REACH) {
                return null;
            }
        }
        return array_map('floatval', $point);
    }

    /**
     * An exhibit's simulation (slice 7): which installed module drives it (sub-plugin vrroomsim), its major version,
     * the box it fills in the exhibit's own frame, and limits for its parameters within the module's own.
     *
     * A module this site does not have is not a refusal: the package is kept with a warning, and the viewer and the
     * editor say "needs the simulation module X" until an administrator installs it.
     *
     * @param mixed $sim package.json's sim.
     * @param float[] $size The exhibit's [width, height, depth] (m).
     * @param mixed $requires package.json's requires ({"sim": {"<module>": "<major>"}}, optional).
     * @return array|null {module, version, box: {centre, size}, params: {id: {min, max, default}}}
     */
    private function exhibit_sim($sim, array $size, $requires): ?array {
        if (!is_array($sim) || array_is_list($sim)) {
            $this->fail('package.json', 'sim', get_string('pkgread_sim', 'mod_vrroom'));
            return null;
        }
        foreach (array_keys($sim) as $key) {
            if (!in_array($key, ['module', 'version', 'box', 'params'], true)) {
                $this->fail('package.json', "sim.{$key}", get_string('pkgread_simkey', 'mod_vrroom'));
            }
        }
        $name = $sim['module'] ?? null;
        if (!is_string($name) || preg_match(sim_registry::NAME_PATTERN, $name) !== 1) {
            $this->fail('package.json', 'sim.module', get_string('pkgread_simmodule', 'mod_vrroom'));
            return null;
        }
        $version = $sim['version'] ?? null;
        if (!is_int($version) || $version < 1 || $version > 999) {
            $this->fail('package.json', 'sim.version', get_string('pkgread_simversion', 'mod_vrroom'));
            return null;
        }
        if ($requires !== null) {
            $needs = is_array($requires) ? ($requires['sim'] ?? null) : null;
            $needed = is_array($needs) && array_key_exists($name, $needs) ? $needs[$name] : $version;
            if (!is_scalar($needed) || (string)$needed !== (string)$version) {
                $this->fail('package.json', 'requires.sim', get_string('pkgread_simrequires', 'mod_vrroom', $name));
            }
        }
        $box = $sim['box'] ?? null;
        $vector = fn($v, $lo, $hi) => is_array($v) && array_is_list($v) && count($v) === 3
            && !array_filter($v, fn($n) => !is_int($n) && !is_float($n) || $n < $lo || $n > $hi);
        if (!is_array($box) || !$vector($box['centre'] ?? null, -20, 20) || !$vector($box['size'] ?? null, 0.05, 20)) {
            $this->fail('package.json', 'sim.box', get_string('pkgread_simbox', 'mod_vrroom'));
            return null;
        }
        foreach ([0, 1, 2] as $axis) {
            $half = $box['size'][$axis] / 2;
            $lo = $axis === 1 ? 0 : -$size[$axis] / 2;
            $hi = $axis === 1 ? $size[1] : $size[$axis] / 2;
            if ($box['centre'][$axis] - $half < $lo - 0.001 || $box['centre'][$axis] + $half > $hi + 0.001) {
                $this->fail('package.json', 'sim.box', get_string('pkgread_simboxwithin', 'mod_vrroom'));
                return null;
            }
        }
        $kept = ['module' => $name, 'version' => $version,
            'box' => ['centre' => array_map('floatval', $box['centre']), 'size' => array_map('floatval', $box['size'])],
            'params' => []];
        $module = sim_registry::get($name);
        if (!$module) {
            $this->warnings[] = ['file' => 'package.json', 'key' => 'sim.module',
                'message' => get_string('pkgread_simmissing', 'mod_vrroom', $name)];
            $kept['params'] = is_array($sim['params'] ?? null) ? $sim['params'] : [];
            return $kept;
        }
        if ($module->version() !== $version) {
            $a = (object)['version' => $module->version(), 'name' => $name];
            $this->fail('package.json', 'sim.version', get_string('pkgread_simversionsite', 'mod_vrroom', $a));
            return null;
        }
        [$errors, $limits] = sim_registry::limits($module, $sim['params'] ?? null);
        foreach (array_merge($errors, $module->validate($sim)) as $error) {
            $this->fail('package.json', 'sim', $error);
        }
        $kept['params'] = $limits;
        return $kept;
    }

    /**
     * An exhibit's readouts (slice 4): each a value read off its clip's time from a table, linearly between the rows,
     * shown as a gauge, a graph or a line of the panel; or (slice 7) an output of its simulation ("source": "sim",
     * "output", "range" for the gauge's dial), shown as a gauge or a line.
     *
     * @param mixed $readouts package.json's readouts.
     * @param array|null $time The exhibit's time (a clip readout needs one).
     * @param callable $text (key, value) → the lang key, or '' (failed).
     * @param array|null $sim The exhibit's simulation (a sim readout needs one).
     * @return array [{id, title, unit, source, table: [[t, v], ...] | output and range, show: [...]}]
     */
    private function exhibit_readouts($readouts, ?array $time, callable $text, ?array $sim = null): array {
        if (!is_array($readouts) || !array_is_list($readouts)) {
            $this->fail('package.json', 'readouts', get_string('pkgread_readouts', 'mod_vrroom'));
            return [];
        }
        $kept = [];
        foreach ($readouts as $i => $readout) {
            $where = "readouts[{$i}]";
            $id = is_array($readout) ? ($readout['id'] ?? null) : null;
            if (!is_string($id) || preg_match(self::NAME_PATTERN, $id) !== 1 || isset($kept[$id])) {
                $this->fail('package.json', "{$where}.id", get_string('pkgread_newname', 'mod_vrroom'));
                continue;
            }
            $source = $readout['source'] ?? 'clip';
            if ($source === 'sim') {
                $sr = $this->sim_readout($readout, $where, $sim, $text);
                if ($sr) {
                    $kept[$id] = ['id' => $id] + $sr;
                }
                continue;
            }
            if ($source !== 'clip') {
                $this->fail('package.json', "{$where}.source", get_string('pkgread_readoutsource', 'mod_vrroom'));
                continue;
            }
            if (!$time) {
                $this->fail('package.json', "{$where}.source", get_string('pkgread_readoutnotime', 'mod_vrroom'));
                continue;
            }
            $unit = $readout['unit'] ?? '';
            if (!is_string($unit) || $unit !== clean_param($unit, PARAM_NOTAGS)) {
                $this->fail('package.json', "{$where}.unit", get_string('pkgread_unit', 'mod_vrroom'));
                continue;
            }
            $table = $this->readout_table($readout['table'] ?? null, (float)$time['loop'], $where);
            $show = $readout['show'] ?? ['gauge', 'card'];
            if (!is_array($show) || !array_is_list($show) || !$show || self::has_others($show, ['gauge', 'graph', 'card'])) {
                $this->fail('package.json', "{$where}.show", get_string('pkgread_readoutshow', 'mod_vrroom'));
                continue;
            }
            if ($table) {
                $kept[$id] = ['id' => $id, 'title' => $text("{$where}.title", $readout['title'] ?? null), 'unit' => $unit,
                    'source' => 'clip', 'table' => $table, 'show' => array_values(array_unique($show))];
            }
        }
        return array_values($kept);
    }

    /**
     * A readout of the simulation: one of the module's outputs (when the module is installed; any name otherwise), the
     * range its gauge shows, shown as a gauge and/or a line (a graph over the loop has no meaning for a simulation).
     *
     * @param array $readout The readout.
     * @param string $where Its place in package.json.
     * @param array|null $sim The exhibit's simulation.
     * @param callable $text (key, value) → the lang key, or '' (failed).
     * @return array|null {title, unit, source, output, range, show}
     */
    private function sim_readout(array $readout, string $where, ?array $sim, callable $text): ?array {
        if (!$sim) {
            $this->fail('package.json', "{$where}.source", get_string('pkgread_readoutnosim', 'mod_vrroom'));
            return null;
        }
        $output = $readout['output'] ?? null;
        $module = sim_registry::get($sim['module']);
        $outputs = $module ? array_column($module->outputs(), 'id') : null;
        $known = $outputs === null || in_array($output, $outputs, true);
        if (!is_string($output) || preg_match(self::NAME_PATTERN, $output) !== 1 || !$known) {
            $this->fail('package.json', "{$where}.output", $outputs !== null
                ? get_string('pkgread_simoutputs', 'mod_vrroom', implode(', ', $outputs))
                : get_string('pkgread_simoutput', 'mod_vrroom'));
            return null;
        }
        $range = $readout['range'] ?? null;
        $numbers = is_array($range) && array_is_list($range) && count($range) === 2
            && !array_filter($range, fn($v) => !is_int($v) && !is_float($v));
        if (!$numbers || $range[0] >= $range[1]) {
            $this->fail('package.json', "{$where}.range", get_string('pkgread_readoutrange', 'mod_vrroom'));
            return null;
        }
        $unit = $readout['unit'] ?? '';
        if (!is_string($unit) || $unit !== clean_param($unit, PARAM_NOTAGS)) {
            $this->fail('package.json', "{$where}.unit", get_string('pkgread_unit', 'mod_vrroom'));
            return null;
        }
        $show = $readout['show'] ?? ['gauge', 'card'];
        if (!is_array($show) || !array_is_list($show) || !$show || self::has_others($show, ['gauge', 'card'])) {
            $this->fail('package.json', "{$where}.show", get_string('pkgread_simreadoutshow', 'mod_vrroom'));
            return null;
        }
        return ['title' => $text("{$where}.title", $readout['title'] ?? null), 'unit' => $unit, 'source' => 'sim',
            'output' => $output, 'range' => [(float)$range[0], (float)$range[1]], 'show' => array_values(array_unique($show))];
    }

    /**
     * A readout's table: 2 or more rows [t, v], t rising from 0 to the loop's end, v a finite number.
     *
     * @param mixed $table The table.
     * @param float $loop The loop's length (s).
     * @param string $where The readout's place in package.json.
     * @return array|null The rows as floats, or null (failed).
     */
    private function readout_table($table, float $loop, string $where): ?array {
        $number = fn($v) => (is_int($v) || is_float($v)) && is_finite((float)$v) && abs($v) <= 1e9;
        $ok = is_array($table) && array_is_list($table) && count($table) >= 2;
        $rows = [];
        $last = -INF;
        foreach ($ok ? $table : [] as $row) {
            if (
                !is_array($row) || !array_is_list($row) || count($row) !== 2 || !$number($row[0]) || !$number($row[1])
                    || $row[0] <= $last || $row[0] < 0 || $row[0] > $loop + 1e-9
            ) {
                $ok = false;
                break;
            }
            $last = $row[0];
            $rows[] = [(float)$row[0], (float)$row[1]];
        }
        if (!$ok) {
            $this->fail('package.json', "{$where}.table", get_string('pkgread_readouttable', 'mod_vrroom', $loop));
            return null;
        }
        return $rows;
    }

    /**
     * An exhibit's cutaway: up to three planes along its axes (each with the range its offset may take, in the
     * exhibit's own metres), the parts never cut, the cap colour.
     *
     * @param mixed $cut package.json's cut.
     * @param string[] $parts The part nodes.
     * @param float[] $size The exhibit's size.
     * @return array|null {planes: [{axis, min, max}], keep: [nodes], cap: '#rrggbb'}
     */
    private function exhibit_cut($cut, array $parts, array $size): ?array {
        if (!is_array($cut) || array_is_list($cut)) {
            $this->fail('package.json', 'cut', get_string('pkgread_cut', 'mod_vrroom'));
            return null;
        }
        $planes = $cut['planes'] ?? null;
        if ($planes === 'free') {
            $this->fail('package.json', 'cut.planes', get_string('pkgread_cutfree', 'mod_vrroom'));
            return null;
        }
        if (!is_array($planes) || !array_is_list($planes) || !$planes) {
            $this->fail('package.json', 'cut.planes', get_string('pkgread_cutplanes', 'mod_vrroom'));
            return null;
        }
        if (count($planes) > 1) {
            $this->advise('package.json', 'cut.planes', get_string('pkgread_cutplanesmany', 'mod_vrroom'));
        }
        $kept = [];
        $reach = max($size) * 2;
        foreach ($planes as $i => $plane) {
            $axis = is_array($plane) ? ($plane['axis'] ?? null) : null;
            $min = is_array($plane) ? ($plane['min'] ?? null) : null;
            $max = is_array($plane) ? ($plane['max'] ?? null) : null;
            if (
                !in_array($axis, ['x', 'y', 'z'], true) || (!is_int($min) && !is_float($min)) || (!is_int($max) && !is_float($max))
                    || $min >= $max || abs($min) > $reach || abs($max) > $reach
            ) {
                $this->fail('package.json', "cut.planes[{$i}]", get_string('pkgread_cutplane', 'mod_vrroom'));
                continue;
            }
            $kept[] = ['axis' => $axis, 'min' => (float)$min, 'max' => (float)$max];
        }
        $keep = $cut['keep'] ?? [];
        if (!is_array($keep) || !array_is_list($keep) || self::has_others($keep, $parts)) {
            $this->fail('package.json', 'cut.keep', get_string('pkgread_cutkeep', 'mod_vrroom'));
            $keep = [];
        }
        $cap = $cut['cap'] ?? '#c0392b';
        if (!is_string($cap) || preg_match('/^#[0-9a-fA-F]{6}$/', $cap) !== 1) {
            $this->fail('package.json', 'cut.cap', get_string('pkgread_cutcap', 'mod_vrroom'));
            $cap = '#c0392b';
        }
        return $kept ? ['planes' => $kept, 'keep' => array_values($keep), 'cap' => strtolower($cap)] : null;
    }

    /**
     * An exhibit's explode: for each part that moves apart, its direction (in its parent's frame) and distance, and
     * whether they move together or one after another.
     *
     * @param mixed $explode package.json's explode.
     * @param string[] $parts The part nodes.
     * @return array|null {parts: {node: {dir: [x, y, z] (unit), dist}}, order}
     */
    private function exhibit_explode($explode, array $parts): ?array {
        if (
            !is_array($explode) || array_is_list($explode) || !is_array($explode['parts'] ?? null)
                || array_is_list($explode['parts'])
        ) {
            $this->fail('package.json', 'explode', get_string('pkgread_explode', 'mod_vrroom'));
            return null;
        }
        $kept = [];
        foreach ($explode['parts'] as $node => $move) {
            $dir = is_array($move) ? ($move['dir'] ?? null) : null;
            $dist = is_array($move) ? ($move['dist'] ?? null) : null;
            $length = is_array($dir) && count($dir) === 3 && !array_filter($dir, fn($v) => !is_int($v) && !is_float($v))
                ? sqrt($dir[0] ** 2 + $dir[1] ** 2 + $dir[2] ** 2) : 0;
            if (
                !in_array((string)$node, $parts, true) || $length < 1e-6 || (!is_int($dist) && !is_float($dist)) || $dist <= 0
            ) {
                $this->fail('package.json', "explode.parts.{$node}", get_string('pkgread_explodepart', 'mod_vrroom'));
                continue;
            }
            if ($dist > 5) {
                $this->advise('package.json', "explode.parts.{$node}", get_string('pkgread_explodefar', 'mod_vrroom'));
            }
            $kept[(string)$node] = ['dir' => array_map(fn($v) => round($v / $length, 4), $dir), 'dist' => (float)$dist];
        }
        $order = $explode['order'] ?? 'together';
        if (!in_array($order, ['together', 'staged'], true)) {
            $this->fail('package.json', 'explode.order', get_string('pkgread_explodeorder', 'mod_vrroom'));
            $order = 'together';
        }
        return $kept ? ['parts' => $kept, 'order' => $order] : null;
    }

    /**
     * Whether a list has anything but the names it may have.
     *
     * @param array $list The list, of anything.
     * @param string[] $names The names.
     * @return bool
     */
    private static function has_others(array $list, array $names): bool {
        return (bool)array_filter($list, fn($one) => !in_array($one, $names, true));
    }

    /**
     * An exhibit's time: its clips, loop length, unit, speeds and markers.
     *
     * @param mixed $time package.json's time.
     * @param string[] $clips The model's clip names.
     * @param callable $text (key, value) → the lang key, or '' (failed).
     * @return array|null {clips, loop, unit, speeds, markers: [{id, t, title}]}
     */
    private function exhibit_time($time, array $clips, callable $text): ?array {
        if (!is_array($time) || array_is_list($time)) {
            $this->fail('package.json', 'time', get_string('pkgread_time', 'mod_vrroom'));
            return null;
        }
        $names = $time['clips'] ?? null;
        if (!is_array($names) || !array_is_list($names) || !$names || self::has_others($names, $clips)) {
            $a = implode(', ', $clips);
            $this->fail('package.json', 'time.clips', $a
                ? get_string('pkgread_timeclips', 'mod_vrroom', s($a))
                : get_string('pkgread_timeclipsnone', 'mod_vrroom'));
            $names = [];
        }
        $loop = $time['loop'] ?? null;
        // At most an hour: the live state carries the clock's phase as 0 to 3600 seconds (codec.js, exhibit record t).
        if ((!is_int($loop) && !is_float($loop)) || $loop <= 0 || $loop > 3600) {
            $this->fail('package.json', 'time.loop', get_string('pkgread_timeloop', 'mod_vrroom'));
            $loop = 1.0;
        } else if ($loop < 0.1) {
            $this->advise('package.json', 'time.loop', get_string('pkgread_timeloopshort', 'mod_vrroom'));
        }
        $speeds = $time['speeds'] ?? [0.25, 0.5, 1];
        if (
            !is_array($speeds) || !array_is_list($speeds) || !$speeds
                || array_filter($speeds, fn($v) => !is_int($v) && !is_float($v) || $v <= 0 || $v > 16)
        ) {
            // At most 16: the live state carries the clock's rate as -16 to 16 (codec.js, exhibit record t).
            $this->fail('package.json', 'time.speeds', get_string('pkgread_timespeeds', 'mod_vrroom'));
            $speeds = [1];
        } else if (count($speeds) > 8) {
            $this->advise('package.json', 'time.speeds', get_string('pkgread_timespeedsmany', 'mod_vrroom'));
        }
        $markers = [];
        $list = $time['markers'] ?? [];
        if (!is_array($list) || !array_is_list($list) || count($list) > self::MAX_MARKERS) {
            $this->fail('package.json', 'time.markers', get_string('pkgread_timemarkers', 'mod_vrroom', self::MAX_MARKERS));
            $list = [];
        }
        $ids = [];
        foreach ($list as $i => $marker) {
            $id = is_array($marker) ? ($marker['id'] ?? null) : null;
            $t = is_array($marker) ? ($marker['t'] ?? null) : null;
            if (!is_string($id) || preg_match(self::NAME_PATTERN, $id) !== 1 || isset($ids[$id])) {
                $this->fail('package.json', "time.markers[{$i}].id", get_string('pkgread_newname', 'mod_vrroom'));
                continue;
            }
            if ((!is_int($t) && !is_float($t)) || $t < 0 || $t > $loop) {
                $this->fail('package.json', "time.markers[{$i}].t", get_string('pkgread_markertime', 'mod_vrroom'));
                continue;
            }
            $ids[$id] = true;
            $markers[] = ['id' => $id, 't' => (float)$t, 'title' => $text("time.markers[{$i}].title", $marker['title'] ?? null)];
        }
        return ['clips' => array_values($names), 'loop' => (float)$loop,
            'unit' => array_key_exists('unit', $time) ? $text('time.unit', $time['unit']) : '',
            'speeds' => array_map('floatval', $speeds), 'markers' => $markers];
    }

    /**
     * The texts of lang/*.json: plain text only, keys as lang string keys.
     *
     * @param array $files [path => extracted file]
     * @return array [lang => [key => text]]
     */
    private function texts(array $files): array {
        $texts = [];
        foreach ($files as $name => $file) {
            if (!str_starts_with($name, 'lang/')) {
                continue;
            }
            $lang = basename($name, '.json');
            $data = json_decode((string)file_get_contents($file), true, 4);
            if (!is_array($data) || array_is_list($data) && $data) {
                $this->fail($name, '', get_string('pkgread_langobject', 'mod_vrroom'));
                continue;
            }
            foreach ($data as $key => $text) {
                if (
                    preg_match('/^[a-z0-9_]{1,100}$/', (string)$key) !== 1 || !is_string($text)
                        || !mb_check_encoding($text, 'UTF-8')
                ) {
                    $this->fail($name, (string)$key, get_string('pkgread_langkey', 'mod_vrroom'));
                    continue;
                }
                if (preg_match('~<\s*[A-Za-z!/?]~', $text) === 1) {
                    $this->fail($name, (string)$key, get_string('pkgread_langhtml', 'mod_vrroom'));
                    $this->refusedtexts[(string)$key] = true;
                    continue;
                }
                $texts[$lang][(string)$key] = $text;
            }
        }
        return $texts;
    }

    /**
     * The text keys a room names: its levels' and anchors' names, its seats' and role-play spots' labels.
     *
     * @param array $room The room.
     * @return string[]
     */
    private function text_keys(array $room): array {
        $keys = [];
        $named = function ($list) use (&$keys): void {
            foreach (is_array($list) ? $list : [] as $entry) {
                if (is_array($entry) && is_string($entry['name'] ?? null) && preg_match('/^[a-z0-9_]{1,100}$/', $entry['name'])) {
                    $keys[] = $entry['name'];
                }
            }
        };
        $named($room['levels'] ?? []);
        $named($room['anchors'] ?? []);
        foreach (is_array($room['levels'] ?? null) ? $room['levels'] : [] as $level) {
            $named(is_array($level) ? ($level['anchors'] ?? []) : []);
        }
        return array_values(array_unique($keys));
    }

    /**
     * Whether a text key has a text in any of the package's languages (English is not required).
     *
     * @param array $texts [lang => [key => text]]
     * @param string $key The key.
     * @return bool
     */
    private static function has_text(array $texts, string $key): bool {
        foreach ($texts as $strings) {
            if (isset($strings[$key])) {
                return true;
            }
        }
        return false;
    }

    /**
     * A package's text in the user's language, else its base language, else English, else the first language that
     * has it; null when none has.
     *
     * @param array $texts [lang => [key => text]]
     * @param string $key The key.
     * @param string|null $lang The language (current_language() when null).
     * @return string|null
     */
    public static function text(array $texts, string $key, ?string $lang = null): ?string {
        $lang = $lang ?? current_language();
        $text = $texts[$lang][$key] ?? $texts[explode('_', $lang)[0]][$key] ?? $texts['en'][$key] ?? null;
        if ($text === null) {
            foreach ($texts as $strings) {
                if (isset($strings[$key]) && is_string($strings[$key])) {
                    return $strings[$key];
                }
            }
        }
        return $text;
    }

    /**
     * The package's preview picture's name, preview.jpg (first) or preview.png, or null when it has none.
     *
     * @param array $files [path => file]
     * @return string|null
     */
    public static function preview_name(array $files): ?string {
        foreach (['preview.jpg', 'preview.png'] as $name) {
            if (isset($files[$name])) {
                return $name;
            }
        }
        return null;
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
