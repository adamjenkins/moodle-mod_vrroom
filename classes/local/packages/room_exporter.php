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
 * Export an installed pack room (a built-in room, or a room pack's) as a room package (.vrpack): its model, walk
 * and creature floors, preview and environment picture, its texts from the pack's lang strings, a licence notice,
 * and package.json with the room's manifest keys. A room sound is left out (packages hold no audio).
 *
 * The package carries the room's own licence: a room marked all rights reserved stays so (package.json and LICENSE say
 * it), and a room under a licence a package cannot carry is not exported rather than given another licence.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_exporter {
    /** @var array Licence notices: SPDX id => address. */
    private const LICENCE_URLS = [
        'CC0-1.0' => 'https://creativecommons.org/publicdomain/zero/1.0/',
        'CC-BY-4.0' => 'https://creativecommons.org/licenses/by/4.0/',
        'CC-BY-SA-4.0' => 'https://creativecommons.org/licenses/by-sa/4.0/',
    ];

    /**
     * The licence line of an exported package's LICENSE file, or null for a licence a package cannot carry (the room
     * is then not exported: it is never given another licence).
     *
     * @param string $licence The room's licence.
     * @return string|null
     */
    public static function licence_notice(string $licence): ?string {
        if ($licence === environment_registry::CLOSED_LICENCE) {
            return 'All rights reserved by its makers. It is not licensed for others to copy or share.';
        }
        return isset(self::LICENCE_URLS[$licence]) ? "Licensed under {$licence}: " . self::LICENCE_URLS[$licence] : null;
    }

    /**
     * Write a pack room as a package.
     *
     * @param string $pack The pack ('vrroom' for the built-in rooms).
     * @param string $room The room id.
     * @param string $out The .vrpack file to write.
     * @param string $version The package's version.
     * @return array {ok: bool, message: string}
     */
    public static function export(string $pack, string $room, string $out, string $version = '1.0.0'): array {
        $found = environment_registry::raw_pack_room($pack, $room);
        if (!$found) {
            return ['ok' => false, 'message' => "no installed room {$pack}/{$room}"];
        }
        $raw = $found['raw'];
        $licence = (string)($raw['licence'] ?? '');
        if (self::licence_notice($licence) === null) {
            return ['ok' => false, 'message' => "{$pack}/{$room} is licensed {$licence}, which a package cannot carry "
                . '(' . implode(', ', package_reader::LICENCES) . '): not exported'];
        }
        $dir = $found['dir'] . '/' . dirname($raw['file']);
        $strings = get_string_manager();
        $text = fn($key) => $strings->string_exists($key, $found['component'])
            ? $strings->get_string($key, $found['component'], null, 'en')
            : ($strings->string_exists($key, 'mod_vrroom') ? $strings->get_string($key, 'mod_vrroom', null, 'en') : $key);
        $title = $text($raw['name']);
        $texts = ['title' => $title, 'summary' => "{$title}: a room for VR room, exported from {$pack}."];
        $room0 = $raw;
        unset(
            $room0['name'],
            $room0['file'],
            $room0['preview'],
            $room0['bytes'],
            $room0['credit'],
            $room0['licence'],
            $room0['source'],
            $room0['ambient']
        );
        // Text keys the room names: level and anchor names.
        $keyed = function (array &$list) use ($text, &$texts): void {
            foreach ($list as &$entry) {
                if (is_array($entry) && is_string($entry['name'] ?? null)) {
                    $key = preg_match('/^[a-z0-9_]{1,100}$/', $entry['name']) ? $entry['name']
                        : 'text_' . substr(sha1($entry['name']), 0, 8);
                    $texts[$key] = $text($entry['name']);
                    $entry['name'] = $key;
                }
            }
        };
        if (is_array($room0['anchors'] ?? null)) {
            $keyed($room0['anchors']);
        }
        if (is_array($room0['levels'] ?? null)) {
            $keyed($room0['levels']);
            foreach ($room0['levels'] as &$level) {
                if (is_array($level['anchors'] ?? null)) {
                    $keyed($level['anchors']);
                }
            }
            unset($level);
        }
        $zip = new \ZipArchive();
        if ($zip->open($out, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
            return ['ok' => false, 'message' => "cannot write {$out}"];
        }
        $zip->addFile($found['dir'] . '/' . $raw['file'], 'room.glb');
        foreach (['walk' => 'walk.glb', 'floor' => 'floor.glb'] as $key => $name) {
            if (isset($raw[$key]) && is_readable("{$dir}/{$raw[$key]}")) {
                $zip->addFile("{$dir}/{$raw[$key]}", $name);
                $room0[$key] = $name;
            }
        }
        if (isset($raw['env']) && is_string($raw['env']) && is_readable("{$dir}/{$raw['env']}")) {
            $zip->addFile("{$dir}/{$raw['env']}", $raw['env']);
        }
        $preview = $found['dir'] . '/' . $raw['preview'];
        if (str_ends_with($preview, '.jpg') && is_readable($preview)) {
            $zip->addFile($preview, 'preview.jpg');
        }
        $notice = self::licence_notice($licence);
        $zip->addFromString('LICENSE', "{$title}\n\n{$raw['credit']}\n\n{$notice}\n");
        $zip->addFromString('lang/en.json', json_encode($texts, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        $source = str_starts_with((string)$raw['source'], 'https://') ? $raw['source'] : 'https://moodle.org/plugins/mod_vrroom';
        $package = ['schema' => package_reader::SCHEMA, 'kind' => 'room', 'id' => $room, 'version' => $version,
            'title' => 'title', 'summary' => 'summary', 'licence' => $licence,
            'credits' => [['name' => \core_text::substr(trim($raw['credit']), 0, 100), 'role' => 'room']],
            'source' => $source, 'ages' => [5, 19], 'subjects' => ['other'], 'review' => new \stdClass(),
            'requires' => ['vrroom' => (string)get_config('mod_vrroom', 'version')], 'room' => $room0];
        $zip->addFromString('package.json', json_encode($package, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
        $zip->close();
        return ['ok' => true, 'message' => "wrote {$out}"];
    }
}
