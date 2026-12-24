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

/**
 * Export an installed pack room (a built-in room, or a room pack's) as a room package (.vrpack): its model, walk
 * and creature floors, preview and environment picture, its props (in models/), its texts from the pack's lang
 * strings, a licence notice, and package.json with the room's manifest keys. A room sound is left out (packages hold
 * no audio).
 *
 * The package carries the room's own licence as it is, never another one: package.json names it and LICENSE states it
 * (with the address of a licence VR room knows, or "All rights reserved").
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_exporter {
    /**
     * The licence line of an exported package's LICENSE file: the room's licence as it is.
     *
     * @param string $licence The room's licence.
     * @return string
     */
    public static function licence_notice(string $licence): string {
        if ($licence === '') {
            return 'No licence stated.';
        }
        if ($licence === environment_registry::CLOSED_LICENCE) {
            return 'All rights reserved by its makers. It is not licensed for others to copy or share.';
        }
        $url = environment_registry::LICENCE_URLS[$licence] ?? null;
        return "Licensed under {$licence}" . ($url ? ": {$url}" : '.');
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
        if (!environment_registry::raw_pack_room($pack, $room)) {
            return ['ok' => false, 'message' => "no installed room {$pack}/{$room}"];
        }
        $zip = new \ZipArchive();
        if ($zip->open($out, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
            return ['ok' => false, 'message' => "cannot write {$out}"];
        }
        self::add_room($zip, '', $pack, $room, $version);
        $zip->close();
        return ['ok' => true, 'message' => "wrote {$out}"];
    }

    /**
     * Add a pack room's package contents to an open zip, under a folder (a world package's rooms/<room id>/) or at its
     * root (a room package).
     *
     * @param \ZipArchive $zip The zip being written (the files are read when it is closed).
     * @param string $prefix '' or a folder ending in /.
     * @param string $pack The pack ('vrroom' for the built-in rooms).
     * @param string $room The room id.
     * @param string $version The package's version.
     * @return bool False when the room is not installed.
     */
    public static function add_room(\ZipArchive $zip, string $prefix, string $pack, string $room, string $version = '1.0.0'): bool {
        $found = environment_registry::raw_pack_room($pack, $room);
        if (!$found) {
            return false;
        }
        $raw = $found['raw'];
        $licence = (string)($raw['licence'] ?? '');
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
            $room0['ambient'],
            $room0['thunder']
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
        $zip->addFile($found['dir'] . '/' . $raw['file'], $prefix . 'room.glb');
        foreach (['walk' => 'walk.glb', 'floor' => 'floor.glb'] as $key => $name) {
            if (isset($raw[$key]) && is_readable("{$dir}/{$raw[$key]}")) {
                $zip->addFile("{$dir}/{$raw[$key]}", $prefix . $name);
                $room0[$key] = $name;
            }
        }
        if (isset($raw['env']) && is_string($raw['env']) && is_readable("{$dir}/{$raw['env']}")) {
            $zip->addFile("{$dir}/{$raw['env']}", $prefix . $raw['env']);
        }
        // The room's props (room_looks: the campsite's log) and figures go in the package's models/ folder, its root files
        // being fixed; one whose file is missing is left out.
        foreach (['props', 'figures'] as $list) {
            if (!isset($room0[$list])) {
                continue;
            }
            $models = [];
            foreach (is_array($room0[$list]) ? $room0[$list] : [] as $model) {
                $file = is_array($model) && is_string($model['file'] ?? null) ? $model['file'] : '';
                if (preg_match(room_looks::PROP_FILE_PATTERN, $file) === 1 && is_readable("{$dir}/{$file}")) {
                    $zip->addFile("{$dir}/{$file}", $prefix . 'models/' . $file);
                    $models[] = array_merge($model, ['file' => 'models/' . $file]);
                }
            }
            $room0[$list] = $models;
            if (!$models) {
                unset($room0[$list]);
            }
        }
        $preview = $found['dir'] . '/' . ($raw['preview'] ?? '');
        foreach (['.jpg', '.png'] as $type) {
            if (str_ends_with($preview, $type) && is_readable($preview)) {
                $zip->addFile($preview, $prefix . 'preview' . $type);
            }
        }
        $notice = self::licence_notice($licence);
        $credit = (string)($raw['credit'] ?? '');
        $licencetext = $credit !== '' ? "{$title}\n\n{$credit}\n\n{$notice}\n" : "{$title}\n\n{$notice}\n";
        $zip->addFromString($prefix . 'LICENSE', $licencetext);
        $zip->addFromString($prefix . 'lang/en.json', json_encode($texts, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        // The room's own credit and source as they are; nothing made up for ages or subjects.
        $package = ['schema' => package_reader::SCHEMA, 'kind' => 'room', 'id' => $room, 'version' => $version,
            'title' => 'title', 'summary' => 'summary', 'licence' => $licence,
            'credits' => $credit !== '' ? [['name' => trim($credit), 'role' => 'room']] : [],
            'source' => (string)($raw['source'] ?? ''), 'review' => new \stdClass(),
            'requires' => ['vrroom' => (string)get_config('mod_vrroom', 'version')], 'room' => $room0];
        $zip->addFromString($prefix . 'package.json', json_encode($package, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
        return true;
    }
}
