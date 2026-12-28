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

namespace mod_vrroom\local\scene;

/**
 * Every environment a room can use: the bundled presets and the rooms of installed room packs.
 *
 * One key space: a preset is keyed by its id ('gallery-hall'), a pack room by '<pack>/<room>'
 * ('rooms/atrium'). A room pack (sub-plugin type vrroomenv) ships an environments.json manifest
 * (schema vrroom-envpack/1) naming its rooms, their GLB model and preview image, the layout the
 * templates use (start point, walkable bounds, station anchors, optional exit) and the credit line.
 *
 * mod_vrroom bundles rooms of its own in environments/builtin (same manifest schema), loaded as the pseudo-pack
 * BUILTIN_PACK ('vrroom', keys 'vrroom/<room>', names from mod_vrroom's lang file) whether or not any room
 * pack is installed.
 *
 * A room may also give a walk mesh ('walk': a .glb file in its own folder, never drawn; the viewer stands the
 * visitor on it), named floors ('levels': name string key, floor height, optional start and station anchors)
 * and teleport pads ('links'), an opening view ('view'), a looping room sound ('ambient'), an environment
 * map ('env'), role-play spots ('roleplay'), slides ('slides': a pole down to the floor below), picture
 * slots ('slots': named places made to hold a picture the teacher puts there), seats ('seats': chairs a
 * visitor can sit on) and lecterns ('lecterns': the controls of a screen slot's slide deck); a bad value in
 * any optional key drops only that key.
 * The station list is the top-level anchors followed by every level's anchors.
 *
 * Definitions of both kinds have the same layout keys as a preset ('spawn', 'bounds', 'anchors',
 * 'exit', 'sky', 'lights'), so the templates' layout code accepts either unchanged, plus 'key',
 * 'kind', 'name', 'group', 'category', the 'environment' block a scene stores, and the small-room
 * keys 'zonesize' (station zone edge in metres, MIN_ZONE_SIZE to ZONE_SIZE, default ZONE_SIZE) and
 * 'small' (a hint for the templates). A room may have any number of anchors, none included.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class environment_registry {
    /** @var string Manifest schema. */
    public const SCHEMA = 'vrroom-envpack/1';
    /** @var string Prefix of the pack name of an uploaded room package: pkg<row id>. */
    public const PACKAGE_PREFIX = 'pkg';
    /** @var string Manifest file name at the pack root. */
    public const MANIFEST = 'environments.json';
    /** @var string Sub-plugin type of room packs. */
    public const PLUGINTYPE = 'vrroomenv';
    /** @var string Pattern of a room id. */
    public const ROOM_PATTERN = '/^[a-z0-9][a-z0-9-]{0,39}$/';
    /** @var string Pattern of a room's name string key in the pack's lang file. */
    public const NAME_PATTERN = '/^room_[a-z0-9_]{1,60}$/';
    /** @var string[] Room categories, in the order the choice lists show them. */
    public const CATEGORIES = ['learning', 'culture', 'work', 'home', 'historic', 'outdoors', 'scifi', 'other'];
    /** @var string The licence id for a room whose maker keeps every right; shown as "All rights reserved". */
    public const CLOSED_LICENCE = 'All-rights-reserved';
    /** @var array Licence ids shown with their address: id => address. */
    public const LICENCE_URLS = [
        'CC0-1.0' => 'https://creativecommons.org/publicdomain/zero/1.0/',
        'CC-BY-3.0' => 'https://creativecommons.org/licenses/by/3.0/',
        'CC-BY-4.0' => 'https://creativecommons.org/licenses/by/4.0/',
        'CC-BY-SA-4.0' => 'https://creativecommons.org/licenses/by-sa/4.0/',
    ];
    /** @var int Longest licence an uploaded package may state, in characters. */
    public const MAX_LICENCE_LENGTH = 100;
    /**
     * @var string[] Licences a room of an installed room pack may carry (what was checked for the rooms shipped in
     * packs). An uploaded package's licence is not held to this list: it is its maker's own statement
     * (valid_package_licence()).
     */
    public const LICENCES = ['CC0-1.0', 'PD', 'CC-BY-3.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'MPL-2.0', 'MIT', 'Apache-2.0',
        self::CLOSED_LICENCE];
    /**
     * @var int Anchors a room is expected to have for the templates' station layouts, 2 when 'small': not enforced since
     *     0.2.5 (a room may have any number, none included); kept for room packs' own tests (vrroomenv_rooms).
     */
    public const MIN_ANCHORS = 4;

    /** @var int See MIN_ANCHORS: the expectation for a room marked 'small'. Not enforced. */
    public const MIN_ANCHORS_SMALL = 2;

    /** @var int What room packs' own tests take as a room's usual most anchors. Not enforced since 0.2.5. */
    public const MAX_ANCHORS = 20;

    /** @var float Default and largest gallery zone edge in metres (zones are squares centred half an edge in front). */
    public const ZONE_SIZE = 3.0;
    /** @var float Smallest gallery zone edge in metres a room may declare ('zonesize'). */
    public const MIN_ZONE_SIZE = 1.5;
    /** @var string File name of a room's model. */
    public const MODEL_NAME = 'room.glb';
    /** @var string[] Accepted file names of a room's preview image. */
    public const PREVIEW_NAMES = ['preview.jpg', 'preview.png', 'preview.webp'];
    /** @var string Sky colour of a room without one (indoor). */
    public const DEFAULT_SKY = '#20242a';
    /** @var string Pack name of the rooms bundled with mod_vrroom (keys 'vrroom/<room>'). */
    public const BUILTIN_PACK = 'vrroom';
    /** @var string Directory of the bundled rooms, relative to mod_vrroom's root. */
    public const BUILTIN_DIR = 'environments/builtin';
    /** @var string Pattern of a walk mesh file name (a file in the room's own folder). */
    public const WALK_PATTERN = '/^[a-z0-9][a-z0-9_-]{0,39}\.glb$/';

    /** @var string[] Optional floor keys a room keeps working without: an error in them leaves the room flat. */
    public const FLOOR_KEYS = ['walk', 'levels', 'links'];
    /** @var string[] Every optional key a room keeps working without: a bad one is dropped, never the room. */
    public const OPTIONAL_KEYS = ['walk', 'levels', 'links', 'view', 'ambient', 'thunder', 'env', 'roleplay', 'slides', 'slots',
        'seats', 'lecterns', 'walkclear', 'stages', 'creatures', 'floor', 'stairs', 'audience', 'flight', 'movement', 'keepout',
        'spawns', 'zones', 'spots', 'cameras', 'doors', 'exhibits', 'moods', 'parts', 'props', 'figures', 'screens',
        'weathers', 'disc'];
    /** @var string[] A room's movement: "fly" makes flying the only pace (no walking, no landing, no floor). */
    public const MOVEMENTS = ['fly'];
    /** @var string[] What a room's flight may say (check_flight()). */
    public const FLIGHT_KEYS = ['speed', 'allow', 'ceiling', 'start'];
    /** @var string[] A room's flight.ceiling: "bounds" lets flight through walls rise as far over the bounds as plain flight. */
    public const FLIGHT_CEILINGS = ['bounds'];
    /** @var float[] Least and greatest flight.speed, in metres per second (rooms without one: 5). */
    public const FLIGHT_SPEED = [1.0, 100.0];
    /** @var float[] Least and greatest flight.start as a height over the start point, in metres. */
    public const FLIGHT_START = [1.0, 1000.0];
    /** @var string[] The room keys of named places for house rules and cut scenes (VRRoom, 2026-12-13). */
    public const PLACE_KEYS = ['spawns', 'zones', 'spots', 'cameras', 'doors'];
    /** @var float Largest keep-out sphere's radius, in metres. */
    public const MAX_KEEPOUT_RADIUS = 100.0;
    /** @var float Longest door animation, in seconds. */
    public const MAX_DOOR_SECONDS = 10.0;
    /** @var string Pattern of an ambient sound file name (a file in the room's own folder). */
    public const AMBIENT_PATTERN = '/^[a-z0-9][a-z0-9_-]{0,39}\.(ogg|mp3|wav)$/';
    /** @var string Pattern of an environment map image file name (a file in the room's own folder). */
    public const ENV_PATTERN = '/^[a-z0-9][a-z0-9_-]{0,39}\.(jpg|jpeg|png)$/';
    /** @var float How far in metres an opening view's eye point may lie above bounds.max in y. */
    public const VIEW_EYE_ALLOWANCE = 2.0;
    /** @var string[] A room's sounds: the one heard all round it, and a storm's thunder. */
    public const SOUND_KEYS = ['ambient', 'thunder'];
    /** @var float Default gain of a room's sound. */
    public const DEFAULT_AMBIENT_GAIN = 0.35;

    /** @var string A slide's name and trigger node name (the node of room.glb that is clicked). */
    public const SLIDE_NAME_PATTERN = '/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/';

    /** @var string Pattern of a slot's name (what a picture placed in it stores). */
    public const SLOT_NAME_PATTERN = '/^[a-z0-9][a-z0-9_]{0,59}$/';

    /** @var string[] Kinds of slot: a picture in a frame, one pinned to a board, a projection screen. */
    public const SLOT_KINDS = ['frame', 'board', 'screen'];

    /**
     * @var int Most seats a room may declare: kept, because a seat's number travels on the live wire as 1 to 400
     *     (runtime/builtin/amd/src/live/codec.js MAX_SEAT, and the companion server's copy of it).
     */
    public const MAX_SEATS = 400;

    /** @var float Farthest a seat's standing point may be from the seat, in plan (m). */
    public const SEAT_REACH = 0.8;

    /**
     * @var float Steepest look a seat may set, up or down, in degrees: the way a seated person looks on sitting down
     *     (negative: down, at a table in front); the walker's own tilt limit is 80°.
     */
    public const SEAT_PITCH = 60.0;

    /**
     * @var int Most creatures a room may declare: kept, because the runtime starts at most 6
     *     (runtime/builtin/amd/src/creaturechase.js MAX_CREATURES) and the live wire carries at most 12 actors (codec.js).
     */
    public const MAX_CREATURES = 6;
    /** @var int Most exhibits a room carries itself (contract C1). */
    public const MAX_EXHIBITS = 4;

    /** @var float Farthest (m) across from a perch the floor spot it is jumped up to from may be. */
    public const PERCH_ACROSS = 1.6;

    /** @var float Highest (m) a perch may be above the floor spot it is jumped up to from. */
    public const PERCH_UP = 1.6;

    /** @var string[] Creature kinds the runtime builds in code (live/creature-lazy.js and live/bird-lazy.js). */
    public const CREATURE_KINDS = ['cat', 'dog', 'parrot', 'songbird', 'hen'];

    /** @var array Coats or colours each kind may have: kind => ids (the same as creatureways.js KIND_COATS). */
    public const CREATURE_COATS = [
        'cat' => ['tabby', 'black', 'ginger', 'tuxedo', 'calico', 'grey', 'siamese'],
        'dog' => ['shiba', 'golden', 'brown', 'black', 'white', 'spotted'],
        'parrot' => ['scarlet', 'bluegold', 'green', 'grey', 'white'],
        'songbird' => ['sparrow', 'robin', 'bluetit', 'canary'],
        'hen' => ['brown', 'white', 'black', 'speckled'],
    ];

    /** @var array Behaviour numbers a creature may set: key => [least, most]. */
    public const CREATURE_BEHAVIOUR = ['walk' => [0.1, 2], 'trot' => [0.2, 3], 'run' => [0.5, 6], 'flee' => [0.5, 6],
        'chase' => [0.2, 4]];

    /** @var string Pattern of a role-play spot name. */
    public const ROLEPLAY_NAME_PATTERN = '/^[a-z0-9][a-z0-9_]{0,59}$/';
    /** @var string[] Mime types of the extra room files, by extension. */
    private const EXTRA_TYPES = [
        'ogg' => 'audio/ogg',
        'mp3' => 'audio/mpeg',
        'wav' => 'audio/wav',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'png' => 'image/png',
    ];
    /** @var string Pattern of a level's name string key. */
    public const LEVEL_NAME_PATTERN = '/^level_[a-z0-9_]{1,60}$/';
    /** @var float How far in metres a start, station or link may lie below bounds.min or above bounds.max in y. */
    public const HEIGHT_TOLERANCE = 0.5;
    /** @var float Height of a gallery zone box in metres: zones whose anchors are this far apart in y never overlap. */
    public const ZONE_HEIGHT = 3.0;

    /** @var array|null Parsed manifests: pack => ['dir' => string, 'rooms' => id => room, 'errors' => string[]]. */
    private static ?array $packs = null;

    /** @var array Uploaded packages already read, as packs: row id => pack info, or null when there is none. */
    private static array $uploaded = [];

    /** @var array|null PHPUnit only: pack => dir replacing discovery. */
    private static ?array $testpacks = null;

    /** @var bool Whether manifest errors were already reported in this request. */
    private static bool $reported = false;

    /**
     * Every environment: presets first (presets.json order), then installed pack rooms (pack, then room id order).
     *
     * Manifest errors are reported once per request with debugging(DEBUG_DEVELOPER).
     *
     * @param int $vrroomid the activity: its own uploaded rooms are listed with the site library's (0: the library's)
     * @return array key => definition
     */
    public static function get_all(int $vrroomid = 0): array {
        $all = [];
        foreach (presets::get_all() as $id => $preset) {
            $all[$id] = self::preset_def($id, $preset);
        }
        foreach (self::offered_packs($vrroomid) as $pack => $info) {
            foreach ($info['rooms'] as $room => $raw) {
                $all["{$pack}/{$room}"] = self::pack_def($pack, $room, $raw, $info['dir']);
            }
        }
        if (!self::$reported) {
            self::$reported = true;
            $errors = [];
            foreach (self::get_packs() as $pack => $info) {
                foreach ($info['errors'] as $error) {
                    $errors[] = self::component((string)$pack) . ": {$error}";
                }
            }
            if ($errors) {
                debugging('Room pack manifest errors: ' . implode('; ', $errors), DEBUG_DEVELOPER);
            }
        }
        return $all;
    }

    /**
     * One environment by key.
     *
     * @param string $key preset id ('gallery-hall') or '<pack>/<room>' ('rooms/atrium')
     * @return array|null the definition, or null when there is no such environment on this site
     */
    public static function get(string $key): ?array {
        $parsed = self::split_key($key);
        if ($parsed !== null) {
            return self::get_pack_room($parsed[0], $parsed[1]);
        }
        $preset = presets::get($key);
        return $preset === null ? null : self::preset_def($key, $preset);
    }

    /**
     * The current walkable area of an environment block's pack room, when the room is installed.
     *
     * A scene stores its room's bounds when the room is chosen; a pack room (the built-in rooms among them) may grow
     * later (the airport's forecourt), and then the room's own current bounds are the truth, not the stored copy.
     *
     * @param mixed $environment a scene's environment block
     * @return array|null ['min' => [x, y, z], 'max' => [x, y, z]], or null when not a pack room or not installed
     */
    public static function current_bounds($environment): ?array {
        if (!is_array($environment) || ($environment['type'] ?? null) !== 'pack') {
            return null;
        }
        if (!is_string($environment['pack'] ?? null) || !is_string($environment['room'] ?? null)) {
            return null;
        }
        $def = self::get_pack_room($environment['pack'], $environment['room']);
        return $def !== null && is_array($def['bounds'] ?? null) ? $def['bounds'] : null;
    }

    /**
     * A scene's environment block with an installed pack room's current bounds in place of the stored ones.
     *
     * @param mixed $environment a scene's environment block
     * @return mixed the block, its bounds brought up to date when it is an installed pack room
     */
    public static function with_current_bounds($environment) {
        $bounds = self::current_bounds($environment);
        if ($bounds !== null) {
            $environment['bounds'] = $bounds;
        }
        return $environment;
    }

    /**
     * One installed pack room.
     *
     * @param string $pack pack name ('rooms' for vrroomenv_rooms)
     * @param string $room room id
     * @param int|null $vrroomid the activity that uses the room: an uploaded package of another activity then counts
     *     as not installed (pack_owned()); null for no owner check
     * @return array|null the definition, or null when the pack or the room is not installed
     */
    public static function get_pack_room(string $pack, string $room, ?int $vrroomid = null): ?array {
        $info = self::get_pack($pack);
        if (!isset($info['rooms'][$room]) || ($vrroomid !== null && !self::offered($info, $vrroomid))) {
            return null;
        }
        return self::pack_def($pack, $room, $info['rooms'][$room], $info['dir']);
    }

    /**
     * Resolve a stored environment key.
     *
     * The installed definition wins (the pack's current layout). Otherwise, when a template stored a
     * snapshot of that pack room, a definition rebuilt from it with 'missing' => true (no model URL,
     * no credit), so the activity still compiles and the viewer shows a plain hall. Otherwise null.
     *
     * @param string $key environment key
     * @param array|\stdClass|null $snapshot what snapshot() returned when the room was chosen
     * @return array|null
     */
    public static function resolve(string $key, $snapshot = null): ?array {
        $def = self::get($key);
        if ($def !== null) {
            return $def;
        }
        $parsed = self::split_key($key);
        if ($parsed === null || $snapshot === null) {
            return null;
        }
        $snap = self::to_array($snapshot);
        if (!is_array($snap) || ($snap['key'] ?? null) !== $key) {
            return null;
        }
        $errors = [];
        $layout = [
            'start' => $snap['spawn'] ?? null,
            'bounds' => $snap['bounds'] ?? null,
            'anchors' => $snap['anchors'] ?? null,
        ];
        if (isset($snap['exit'])) {
            $layout['exit'] = $snap['exit'];
        }
        foreach (['zonesize', 'small'] as $field) {
            if (isset($snap[$field])) {
                $layout[$field] = $snap[$field];
            }
        }
        self::check_layout($layout, $errors);
        if (isset($snap['sky']) && !self::is_colour($snap['sky'])) {
            $errors[] = 'sky';
        }
        if (isset($snap['lights']) && !self::check_lights($snap['lights'])) {
            $errors[] = 'lights';
        }
        if ($errors) {
            return null;
        }
        [$pack, $room] = $parsed;
        $name = is_string($snap['name'] ?? null) ? clean_param($snap['name'], PARAM_TEXT) : '';
        $sky = $snap['sky'] ?? self::DEFAULT_SKY;
        $lights = $snap['lights'] ?? [];
        $def = [
            'key' => $key,
            'kind' => 'pack',
            'name' => $name !== '' ? $name : $key,
            'group' => get_string('envgroup_missing', 'mod_vrroom'),
            'category' => 'other',
            'spawn' => $snap['spawn'],
            'bounds' => $snap['bounds'],
            'anchors' => array_values($snap['anchors']),
            'zonesize' => (float)($snap['zonesize'] ?? self::ZONE_SIZE),
            'small' => !empty($snap['small']),
            'sky' => $sky,
            'lights' => $lights,
            'environment' => self::pack_environment($pack, $room, $sky, $lights, $snap['bounds']),
            'levels' => [],
            'links' => [],
            'walkurl' => null,
            'view' => null,
            'ambient' => null,
            'thunder' => null,
            'env' => null,
            'roleplay' => [],
            'slides' => [],
            'slots' => [],
            'seats' => [],
            'lecterns' => [],
            'walkclear' => 0.0,
            'stages' => [],
            'pack' => $pack,
            'room' => $room,
            'credit' => '',
            'licence' => '',
            'source' => '',
            'lightmap' => false,
            'path' => null,
            'previewpath' => null,
            'url' => null,
            'previewurl' => null,
            'missing' => true,
        ];
        if (isset($snap['exit'])) {
            $def['exit'] = $snap['exit'];
        }
        return $def;
    }

    /**
     * What a template stores so it can recompile the activity without the pack.
     *
     * @param array $def a definition from get() or resolve()
     * @return array|null the snapshot, or null for a preset (presets always exist)
     */
    public static function snapshot(array $def): ?array {
        if (($def['kind'] ?? null) !== 'pack') {
            return null;
        }
        return [
            'key' => $def['key'],
            'pack' => $def['pack'],
            'room' => $def['room'],
            'name' => (string)$def['name'],
            'spawn' => $def['spawn'],
            'bounds' => $def['bounds'],
            'anchors' => $def['anchors'],
            'zonesize' => (float)($def['zonesize'] ?? self::ZONE_SIZE),
            'small' => !empty($def['small']),
            'exit' => $def['exit'] ?? null,
            'sky' => $def['sky'],
            'lights' => $def['lights'],
        ];
    }

    /**
     * A room's credit as people see it (the viewer's credits, the room editor, the room picker). An uploaded package's
     * room adds its licence: Moodle's name for the site licence it is held under, with its maker's statement beside it
     * when that says something else (licences::label()). A pack room's credit line names its licence already.
     *
     * @param array $def a definition from get(), get_pack_room() or resolve()
     * @return string plain text, '' when the room has no credit
     */
    public static function credit_line(array $def): string {
        $credit = trim((string)($def['credit'] ?? ''));
        if (!is_string($def['sitelicence'] ?? null)) {
            return $credit;
        }
        $licence = \mod_vrroom\local\packages\licences::label($def['sitelicence'], (string)($def['licence'] ?? ''));
        return $credit === '' ? $licence
            : get_string('creditlicence', 'mod_vrroom', (object)['credit' => rtrim($credit, '.'), 'licence' => $licence]);
    }

    /**
     * Whether a licence is one an uploaded package may state: none (missing, null or '': the maker has not stated one,
     * which is allowed), or its maker's own words (an id such as CC-BY-NC-4.0, or a phrase), 1 to MAX_LICENCE_LENGTH
     * characters of plain text with no control characters and no markup. It is not held to a list: a maker licenses
     * their work as they choose, or not yet.
     *
     * @param mixed $licence The value of package.json's licence.
     * @return bool
     */
    public static function valid_package_licence($licence): bool {
        if ($licence === null || $licence === '') {
            return true;
        }
        return is_string($licence) && trim($licence) === $licence
            && mb_check_encoding($licence, 'UTF-8') && \core_text::strlen($licence) <= self::MAX_LICENCE_LENGTH
            && preg_match('~[\p{Cc}<>]~u', $licence) === 0;
    }

    /**
     * URL of an environment's preview image, for the settings forms and the room editor.
     *
     * A pack room's preview is served by envfile.php; a preset's is pix/environments/<id>.jpg of
     * this plugin, served by the theme image script. A room without one (a missing pack room, a
     * preset without a picture) has none.
     *
     * @param array $def a definition from get(), get_all() or resolve()
     * @return string|null the URL, or null when there is no preview
     */
    public static function preview_url(array $def): ?string {
        global $OUTPUT;
        if (($def['kind'] ?? null) === 'pack') {
            return isset($def['previewurl']) && is_string($def['previewurl']) ? $def['previewurl'] : null;
        }
        $key = (string)($def['key'] ?? '');
        if ($key === '' || preg_match('/^[a-z0-9][a-z0-9-]*$/', $key) !== 1) {
            return null;
        }
        if (!is_readable(dirname(__DIR__, 3) . "/pix/environments/{$key}.jpg")) {
            return null;
        }
        return $OUTPUT->image_url('environments/' . $key, 'mod_vrroom')->out(false);
    }

    /**
     * Options for a 'selectgroups' form element.
     *
     * Groups: the presets, then one group per category (CATEGORIES order, rooms sorted by name,
     * empty groups left out), then, when $keep names a pack room this site lacks, a "Not installed"
     * group holding it (selectgroups drops any submitted value that is not an option).
     *
     * @param string|null $keep the stored key, kept as a choice even when not installed
     * @param bool $includepacks false lists the presets only
     * @param int $vrroomid the activity: its own uploaded rooms are offered with the site library's (0: the library's)
     * @return array group label => [key => name], labels and names plain text
     */
    public static function get_choices(?string $keep = null, bool $includepacks = true, int $vrroomid = 0): array {
        $choices = [];
        $builtin = [];
        foreach (presets::get_all() as $id => $preset) {
            $builtin[$id] = get_string($preset['string'], 'mod_vrroom');
        }
        $choices[get_string('envgroup_builtin', 'mod_vrroom')] = $builtin;

        if ($includepacks) {
            $bycategory = array_fill_keys(self::CATEGORIES, []);
            $library = [];
            $own = [];
            foreach (self::offered_packs($vrroomid, $keep) as $pack => $info) {
                foreach ($info['rooms'] as $room => $raw) {
                    $name = self::room_name($pack, $room, $raw);
                    if (!isset($info['package'])) {
                        $bycategory[self::category($raw)]["{$pack}/{$room}"] = $name;
                    } else if ($info['package']['vrroomid'] === 0) {
                        $library["{$pack}/{$room}"] = $name;
                    } else {
                        $own["{$pack}/{$room}"] = $name;
                    }
                }
            }
            foreach ($bycategory as $category => $rooms) {
                if (!$rooms) {
                    continue;
                }
                \core_collator::asort($rooms);
                // The plugin's own modelled rooms first in each group, then the room packs' rooms.
                $builtin = array_filter($rooms, fn($key) => str_starts_with($key, self::BUILTIN_PACK . '/'), ARRAY_FILTER_USE_KEY);
                $choices[get_string('envcategory_' . $category, 'mod_vrroom')] = $builtin + array_diff_key($rooms, $builtin);
            }
            // Uploaded room packages: the site library's, and this activity's own.
            if ($library) {
                \core_collator::asort($library);
                $choices[get_string('envgroup_library', 'mod_vrroom')] = $library;
            }
            if ($own) {
                \core_collator::asort($own);
                $choices[get_string('envgroup_own', 'mod_vrroom')] = $own;
            }
        }

        if ($keep !== null && self::split_key($keep) !== null && self::get($keep) === null) {
            $choices[get_string('envgroup_missing', 'mod_vrroom')] = [
                $keep => get_string('envmissingoption', 'mod_vrroom', $keep),
            ];
        }
        return $choices;
    }

    /**
     * A file of an installed pack room, by the name the manifest gives it.
     *
     * Only the model ('room.glb'), the walk mesh, the props, the figures, ambient sound and environment map the manifest names
     * and the manifest's preview image are served; no path is ever built from the request.
     *
     * @param string $pack pack name
     * @param string $room room id
     * @param string $filename 'room.glb', the walk mesh's or the preview's file name
     * @return array|null ['path' => absolute path, 'mimetype' => string], or null
     */
    public static function get_file(string $pack, string $room, string $filename): ?array {
        $info = self::get_pack($pack);
        if (!isset($info['rooms'][$room])) {
            return null;
        }
        $raw = $info['rooms'][$room];
        $dir = $info['dir'];
        if ($filename === self::MODEL_NAME) {
            $path = self::inside($dir, $raw['file']);
            return $path === null ? null : ['path' => $path, 'mimetype' => 'model/gltf-binary'];
        }
        if (
            (isset($raw['walk']) && $filename === $raw['walk']) || (isset($raw['floor']) && $filename === $raw['floor'])
                || room_looks::names_model($raw, $filename)
        ) {
            $path = self::inside($dir, dirname($raw['file']) . '/' . $filename);
            return $path === null ? null : ['path' => $path, 'mimetype' => 'model/gltf-binary'];
        }
        $extras = [];
        foreach (self::SOUND_KEYS as $key) {
            if (isset($raw[$key]['src'])) {
                $extras[] = $raw[$key]['src'];
            }
        }
        if (isset($raw['env']) && is_string($raw['env'])) {
            $extras[] = $raw['env'];
        }
        if (in_array($filename, $extras, true)) {
            $path = self::inside($dir, dirname($raw['file']) . '/' . $filename);
            $extension = pathinfo($filename, PATHINFO_EXTENSION);
            return $path === null ? null : ['path' => $path, 'mimetype' => self::EXTRA_TYPES[$extension]];
        }
        if (in_array($filename, self::PREVIEW_NAMES, true) && $filename === basename($raw['preview'])) {
            $path = self::inside($dir, $raw['preview']);
            $types = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'];
            $extension = pathinfo($filename, PATHINFO_EXTENSION);
            return $path === null ? null : ['path' => $path, 'mimetype' => $types[$extension]];
        }
        return null;
    }

    /**
     * URL of a pack room file through envfile.php (the pack revision makes it cacheable forever).
     *
     * @param string $pack pack name
     * @param string $room room id
     * @param string $filename 'room.glb', the walk mesh's, a prop's or the preview's file name
     * @return \moodle_url
     */
    public static function file_url(string $pack, string $room, string $filename): \moodle_url {
        $info = self::get_pack($pack);
        if (isset($info['package'])) {
            // An uploaded package: served from the File API, its hash in the address so it caches for good.
            $package = $info['package'];
            return \moodle_url::make_file_url(
                '/mod/vrroom/packagefile.php',
                '/' . $package['id'] . '/' . substr($package['sha256'], 0, 16) . '/' . $filename
            );
        }
        $revision = self::file_revision($pack, $room, $filename);
        return \moodle_url::make_file_url('/mod/vrroom/envfile.php', "/{$pack}/{$revision}/{$room}/{$filename}");
    }

    /**
     * The URL revision of one room file: the pack's version and a short hash of the file's size and modification time.
     *
     * envfile.php sends a file under its current revision as immutable, so the revision must change whenever the
     * file does. The pack's version alone did not: a room redrawn without a version bump stayed cached for good.
     *
     * @param string $pack pack name
     * @param string $room room id
     * @param string $filename a file get_file() serves
     * @return string '<version>-<hash>', or '' when the pack does not serve that file
     */
    public static function file_revision(string $pack, string $room, string $filename): string {
        $file = self::get_file($pack, $room, $filename);
        if ($file === null) {
            return '';
        }
        clearstatcache(true, $file['path']);
        $stamp = @filesize($file['path']) . ':' . @filemtime($file['path']);
        return self::get_revision($pack) . '-' . substr(sha1($stamp), 0, 10);
    }

    /**
     * Whether a revision from a URL is the file's current one (envfile.php then sends it as immutable).
     *
     * Older revisions still name a servable file, sent with a short lifetime, so pages already open keep working.
     *
     * @param string $pack pack name
     * @param string $room room id
     * @param string $filename file name
     * @param string $revision the revision from the URL
     * @return bool
     */
    public static function is_current_revision(string $pack, string $room, string $filename, string $revision): bool {
        $current = self::file_revision($pack, $room, $filename);
        return $current !== '' && hash_equals($current, $revision);
    }

    /**
     * Installed version of a pack, the first part of a room file's URL revision (file_revision()).
     *
     * The bundled rooms (BUILTIN_PACK) use mod_vrroom's installed version.
     *
     * @param string $pack pack name
     * @return int the pack's version, 0 when not installed (1 for a PHPUnit test pack without one)
     */
    public static function get_revision(string $pack): int {
        if (self::get_pack($pack) === null) {
            return 0;
        }
        $version = (int)get_config(self::component($pack), 'version');
        return $version > 0 ? $version : 1;
    }

    /**
     * Credits and missing rooms of a set of scenes.
     *
     * @param array $scenes decoded vrroom-scene/1 documents
     * @return array ['credits' => string[] plain credit lines, 'missing' => string[] keys of rooms not installed]
     */
    public static function describe_scenes(array $scenes): array {
        $credits = [];
        $missing = [];
        foreach ($scenes as $scene) {
            $environment = is_array($scene) ? ($scene['environment'] ?? null) : null;
            if (!is_array($environment) || ($environment['type'] ?? null) !== 'pack') {
                continue;
            }
            $pack = $environment['pack'] ?? null;
            $room = $environment['room'] ?? null;
            if (!is_string($pack) || !is_string($room)) {
                continue;
            }
            $def = self::get_pack_room($pack, $room);
            if ($def === null) {
                $missing["{$pack}/{$room}"] = "{$pack}/{$room}";
            } else if (($line = self::credit_line($def)) !== '') {
                $credits[$line] = $line;
            }
        }
        return ['credits' => array_values($credits), 'missing' => array_values($missing)];
    }

    /**
     * Parse and check one manifest.
     *
     * Invalid JSON or a wrong schema gives no rooms and one error; an invalid room is left out
     * with its errors.
     *
     * @param string $json manifest text
     * @param string $pack pack name (for the room keys in messages)
     * @param string|file_source $dir pack directory (files must resolve inside it), or where its files are
     * @return array ['rooms' => id => raw room, 'errors' => string[]]
     */
    public static function parse_manifest(string $json, string $pack, string|file_source $dir): array {
        $files = is_string($dir) ? new dir_file_source($dir) : $dir;
        $data = json_decode($json, true, 64);
        if (!is_array($data) || ($data['schema'] ?? null) !== self::SCHEMA) {
            $schema = (object)['file' => self::MANIFEST, 'schema' => self::SCHEMA];
            return ['rooms' => [], 'errors' => [get_string('roomcheck_manifestschema', 'mod_vrroom', $schema)]];
        }
        if (!isset($data['rooms']) || !is_array($data['rooms']) || ($data['rooms'] !== [] && array_is_list($data['rooms']))) {
            return ['rooms' => [], 'errors' => [get_string('roomcheck_roomsobject', 'mod_vrroom')]];
        }
        $rooms = [];
        $errors = [];
        foreach ($data['rooms'] as $id => $room) {
            $roomerrors = self::check_room((string)$id, $room, $files);
            if ($roomerrors && is_array($room) && !array_is_list($room)) {
                // A bad optional key never costs the room: first each named place that is not valid (only that place),
                // then each key whose removal clears errors, then re-check.
                $dropped = [];
                $kept = self::without_bad_places($room, $dropped);
                $left = $dropped ? self::check_room((string)$id, $kept, $files) : $roomerrors;
                if (count($left) < count($roomerrors)) {
                    $roomerrors = $left;
                } else {
                    $kept = $room;
                    $dropped = [];
                }
                foreach (self::OPTIONAL_KEYS as $key) {
                    if (!$roomerrors) {
                        break;
                    }
                    if (!array_key_exists($key, $kept)) {
                        continue;
                    }
                    $without = $kept;
                    unset($without[$key]);
                    $left = self::check_room((string)$id, $without, $files);
                    if (count($left) < count($roomerrors)) {
                        $kept = $without;
                        $dropped[] = $key;
                        $roomerrors = $left;
                        if (!$roomerrors) {
                            break;
                        }
                    }
                }
                if ($roomerrors && array_intersect_key($kept, array_flip(self::FLOOR_KEYS))) {
                    // Floor keys depend on each other (level anchors join the station list): try the flat room.
                    $flat = array_diff_key($kept, array_flip(self::FLOOR_KEYS));
                    if (!self::check_room((string)$id, $flat, $files)) {
                        $dropped = array_merge($dropped, array_keys(array_intersect_key($kept, array_flip(self::FLOOR_KEYS))));
                        $kept = $flat;
                        $roomerrors = [];
                    }
                }
                if (!$roomerrors) {
                    $ignored = implode(', ', $dropped);
                    foreach (self::check_room((string)$id, $room, $files) as $error) {
                        $errors[] = get_string(
                            'roomcheck_ignored',
                            'mod_vrroom',
                            (object)['pack' => $pack, 'id' => $id, 'error' => $error, 'ignored' => $ignored]
                        );
                    }
                    $rooms[(string)$id] = $kept;
                    continue;
                }
            }
            if ($roomerrors) {
                foreach ($roomerrors as $error) {
                    $errors[] = "{$pack}/{$id}: {$error}";
                }
                continue;
            }
            $rooms[(string)$id] = $room;
        }
        ksort($rooms, SORT_STRING);
        return ['rooms' => $rooms, 'errors' => $errors];
    }

    /**
     * Forget cached manifests (and report manifest errors again).
     */
    public static function reset_caches(): void {
        self::$packs = null;
        self::$uploaded = [];
        self::$reported = false;
    }

    /**
     * PHPUnit only: replace the installed packs.
     *
     * @param array|null $packs pack name => directory; null restores discovery
     */
    public static function phpunit_set_packs(?array $packs): void {
        if (!defined('PHPUNIT_TEST') || !PHPUNIT_TEST) {
            throw new \coding_exception('environment_registry::phpunit_set_packs() is for PHPUnit only.');
        }
        self::$testpacks = $packs;
        self::reset_caches();
    }

    /**
     * Installed packs with their parsed manifests, the bundled rooms (BUILTIN_PACK) among them.
     *
     * @return array pack => ['dir' => string, 'rooms' => id => raw room, 'errors' => string[]]
     */
    private static function get_packs(): array {
        if (self::$packs !== null) {
            return self::$packs;
        }
        if (self::$testpacks !== null) {
            $dirs = self::$testpacks;
        } else {
            // The bundled rooms first; a manifest-less (or absent) directory is skipped below.
            $dirs = [self::BUILTIN_PACK => dirname(__DIR__, 3) . '/' . self::BUILTIN_DIR];
            foreach (\core_component::get_plugin_list(self::PLUGINTYPE) as $name => $dir) {
                if ($name === self::BUILTIN_PACK) {
                    // The name is taken by the bundled rooms.
                    continue;
                }
                if (get_config(self::PLUGINTYPE . '_' . $name, 'version')) {
                    $dirs[$name] = $dir;
                }
            }
        }
        $packs = [];
        foreach ($dirs as $name => $dir) {
            $file = $dir . '/' . self::MANIFEST;
            if (!is_readable($file)) {
                continue;
            }
            $json = file_get_contents($file);
            $parsed = $json === false
                ? ['rooms' => [], 'errors' => ['cannot read ' . self::MANIFEST]]
                : self::parse_manifest($json, (string)$name, $dir);
            $packs[(string)$name] = ['dir' => $dir] + $parsed;
        }
        ksort($packs, SORT_STRING);
        self::$packs = $packs;
        return self::$packs;
    }

    /**
     * A pack room as its manifest has it, with the pack's directory and component (for exporting it as a package).
     *
     * @param string $pack pack name
     * @param string $room room id
     * @return array|null ['raw' => manifest room, 'dir' => string, 'component' => string], or null
     */
    public static function raw_pack_room(string $pack, string $room): ?array {
        $info = self::get_pack($pack);
        if (!isset($info['rooms'][$room]) || empty($info['dir'])) {
            return null;
        }
        return ['raw' => $info['rooms'][$room], 'dir' => $info['dir'], 'component' => self::component($pack)];
    }

    /**
     * Check an uploaded room package's room strictly: every rule of the schema, nothing dropped (a maker gets every
     * reason). The package's files appear as rooms/<id>/<name> (package_file_source).
     *
     * @param string $id room id
     * @param array $room the room as a pack manifest's room
     * @param file_source $files the package's files
     * @return string[] errors
     */
    public static function check_package_room(string $id, array $room, file_source $files): array {
        return self::check_room($id, $room, $files, true);
    }

    /**
     * One pack: an installed one, or an uploaded room package (pkg<id>), of which only its own row is read.
     *
     * @param string $pack pack name
     * @return array|null as get_packs() has them, an uploaded one with 'package' (package_info()); null when there is none
     */
    private static function get_pack(string $pack): ?array {
        $packs = self::get_packs();
        if (isset($packs[$pack])) {
            return $packs[$pack];
        }
        if (self::$testpacks !== null || preg_match('/^' . self::PACKAGE_PREFIX . '([1-9]\d{0,17})\z/', $pack, $m) !== 1) {
            return null;
        }
        $id = (int)$m[1];
        if (!array_key_exists($id, self::$uploaded)) {
            try {
                $row = \mod_vrroom\local\packages\package_store::get($id);
            } catch (\dml_exception $e) {
                // The table does not exist yet (an upgrade).
                return null;
            }
            self::$uploaded[$id] = $row && $row->kind === 'room' ? self::package_info($row) : null;
        }
        return self::$uploaded[$id];
    }

    /**
     * The packs whose rooms an activity is offered: the installed ones, the site library's room packages and the
     * activity's own (offered()).
     *
     * @param int $vrroomid the activity, or 0
     * @param string|null $keep a room key whose pack is listed too
     * @return array pack name => pack info, by name
     */
    private static function offered_packs(int $vrroomid, ?string $keep = null): array {
        $packs = self::get_packs();
        if (self::$testpacks === null) {
            try {
                foreach (\mod_vrroom\local\packages\package_store::rooms($vrroomid) as $row) {
                    self::$uploaded[(int)$row->id] = self::package_info($row);
                    $packs += [self::PACKAGE_PREFIX . $row->id => self::$uploaded[(int)$row->id]];
                }
            } catch (\dml_exception $e) {
                // The table does not exist yet (an upgrade).
                return $packs;
            }
        }
        $kept = $keep === null ? null : self::split_key($keep);
        if ($kept !== null && !isset($packs[$kept[0]]) && ($info = self::get_pack($kept[0])) !== null) {
            $packs[$kept[0]] = $info;
        }
        ksort($packs, SORT_STRING);
        return $packs;
    }

    /**
     * An uploaded room package as a pack: ['dir' => '', 'rooms' => [id => room], 'errors' => [], 'package' => ['id',
     * 'vrroomid', 'sha256', 'texts', 'title']]. One whose manifest cannot be read has no rooms.
     *
     * @param \stdClass $row package_store::get()'s row
     * @return array
     */
    private static function package_info(\stdClass $row): array {
        $room = $row->data['room'] ?? null;
        $rooms = [];
        if (is_array($room) && $room) {
            $room['sitelicence'] = \mod_vrroom\local\packages\licences::held($row->data);
            $rooms[$row->packageid] = $room;
        }
        return ['dir' => '', 'rooms' => $rooms, 'errors' => [], 'package' => ['id' => (int)$row->id,
            'vrroomid' => (int)$row->vrroomid, 'sha256' => $row->sha256, 'texts' => $row->data['texts'] ?? [],
            'title' => (string)($row->data['package']['title'] ?? 'title')]];
    }

    /**
     * Whether an activity may use a pack: the owner rule of offered(), for a pack name (pkg<id> for an uploaded package).
     * A pack this site does not have is not refused: the room then shows as missing (a plain hall).
     *
     * @param string $pack pack name
     * @param int $vrroomid the activity
     * @return bool
     */
    public static function pack_owned(string $pack, int $vrroomid): bool {
        $info = self::get_pack($pack);
        return $info === null || self::offered($info, $vrroomid);
    }

    /**
     * Whether a pack's rooms are offered to an activity: installed packs always; an uploaded package when it is in the
     * site library or the activity's own copy.
     *
     * @param array $info a pack from get_pack()
     * @param int $vrroomid the activity, or 0
     * @return bool
     */
    private static function offered(array $info, int $vrroomid): bool {
        if (!isset($info['package'])) {
            return true;
        }
        $owner = $info['package']['vrroomid'];
        return $owner === 0 || ($vrroomid > 0 && $owner === $vrroomid);
    }

    /**
     * Whether a pack key is a site-library package (which an activity copies in before using it), and its row id.
     *
     * @param string $key environment key pack/room
     * @return int the library row's id, or 0
     */
    public static function library_package(string $key): int {
        $parsed = self::split_key($key);
        if ($parsed === null) {
            return 0;
        }
        $info = self::get_pack($parsed[0]);
        return isset($info['package']) && $info['rooms'] && $info['package']['vrroomid'] === 0 ? $info['package']['id'] : 0;
    }

    /**
     * A text of a pack: an uploaded package's (in the user's language, else English), else a lang string of the pack's
     * component, else null.
     *
     * @param string $pack pack name
     * @param string $key text key
     * @return string|null plain text
     */
    private static function pack_text(string $pack, string $key): ?string {
        $info = self::get_pack($pack);
        if (isset($info['package'])) {
            $texts = $info['package']['texts'];
            $text = \mod_vrroom\local\packages\package_reader::text($texts, $key);
            return $text === null ? null : clean_param($text, PARAM_TEXT);
        }
        $component = self::component($pack);
        return get_string_manager()->string_exists($key, $component) ? get_string($key, $component) : null;
    }

    /**
     * Check one manifest room against every rule of the schema.
     *
     * @param string $id room id
     * @param mixed $room room value
     * @param file_source $files where the pack's files are
     * @param bool $package an uploaded package's room: its licence is its maker's statement, not one of LICENCES
     * @return string[] errors, [] when valid
     */
    private static function check_room(string $id, $room, file_source $files, bool $package = false): array {
        if (preg_match(self::ROOM_PATTERN, $id) !== 1) {
            return [get_string('roomcheck_roomid', 'mod_vrroom', self::ROOM_PATTERN)];
        }
        if (!is_array($room) || array_is_list($room)) {
            return [get_string('roomcheck_roomobject', 'mod_vrroom')];
        }
        $errors = [];
        if (!is_string($room['name'] ?? null) || preg_match(self::NAME_PATTERN, $room['name']) !== 1) {
            $errors[] = get_string(
                'roomcheck_stringkey',
                'mod_vrroom',
                (object)['where' => 'name', 'pattern' => self::NAME_PATTERN]
            );
        }
        // The maker's own words throughout: a category, credit and source are optional text, and a
        // category not in CATEGORIES is listed under "other".
        foreach (['category', 'credit', 'source'] as $key) {
            if (array_key_exists($key, $room) && !is_string($room[$key])) {
                $errors[] = get_string('roomcheck_text', 'mod_vrroom', $key);
            }
        }
        if ($package) {
            if (!self::valid_package_licence($room['licence'] ?? null)) {
                $errors[] = get_string('roomcheck_licencepackage', 'mod_vrroom', self::MAX_LICENCE_LENGTH);
            }
        } else if (!in_array($room['licence'] ?? null, self::LICENCES, true)) {
            $errors[] = get_string(
                'roomcheck_oneof',
                'mod_vrroom',
                (object)['where' => 'licence', 'list' => implode(', ', self::LICENCES)]
            );
        }
        if (!is_int($room['bytes'] ?? null) || $room['bytes'] < 1) {
            $errors[] = get_string('roomcheck_bytes', 'mod_vrroom');
        }

        $file = $room['file'] ?? null;
        if (!is_string($file) || $file !== "rooms/{$id}/" . self::MODEL_NAME) {
            $errors[] = get_string('roomcheck_modelfile', 'mod_vrroom', (object)['id' => $id, 'model' => self::MODEL_NAME]);
        } else {
            $path = $files->path($file);
            if ($path === null) {
                $errors[] = get_string('roomcheck_notinpack', 'mod_vrroom', 'file');
            }
        }
        $preview = $room['preview'] ?? null;
        $previewnames = implode('|', array_map('preg_quote', self::PREVIEW_NAMES));
        // An uploaded package's preview is optional.
        $pattern = '~^rooms/' . preg_quote($id, '~') . '/(' . $previewnames . ')$~';
        if ($preview === null && $package) {
            $preview = null;
        } else if (!is_string($preview) || preg_match($pattern, $preview) !== 1) {
            $errors[] = get_string(
                'roomcheck_preview',
                'mod_vrroom',
                (object)['id' => $id, 'names' => implode(', ', self::PREVIEW_NAMES)]
            );
        } else if ($files->path($preview) === null) {
            $errors[] = get_string('roomcheck_notinpack', 'mod_vrroom', 'preview');
        }

        if (array_key_exists('walk', $room)) {
            $walk = $room['walk'];
            if (!is_string($walk) || preg_match(self::WALK_PATTERN, $walk) !== 1 || $walk === self::MODEL_NAME) {
                $errors[] = get_string(
                    'roomcheck_glbfile',
                    'mod_vrroom',
                    (object)['where' => 'walk', 'model' => self::MODEL_NAME, 'id' => $id]
                );
            } else {
                $path = $files->path("rooms/{$id}/{$walk}");
                if ($path === null) {
                    $errors[] = get_string('roomcheck_notinpack', 'mod_vrroom', 'walk');
                }
            }
        }

        if (array_key_exists('floor', $room)) {
            // The uncut floor (every level and stair) that a room's creatures walk on: like the walk mesh.
            $floor = $room['floor'];
            if (!is_string($floor) || preg_match(self::WALK_PATTERN, $floor) !== 1 || $floor === self::MODEL_NAME) {
                $errors[] = get_string(
                    'roomcheck_glbfile',
                    'mod_vrroom',
                    (object)['where' => 'floor', 'model' => self::MODEL_NAME, 'id' => $id]
                );
            } else {
                $path = $files->path("rooms/{$id}/{$floor}");
                if ($path === null) {
                    $errors[] = get_string('roomcheck_notinpack', 'mod_vrroom', 'floor');
                }
            }
        }

        // The station list is the top-level anchors followed by every level's anchors.
        $layout = $room;
        if (is_array($room['anchors'] ?? null) && array_is_list($room['anchors'])) {
            $layout['anchors'] = self::merged_anchors($room);
        }
        self::check_layout($layout, $errors);
        self::check_levels($room, $errors);
        self::check_links($room, $errors);
        self::check_view($room, $errors);
        self::check_sounds($id, $room, $files, $errors);
        self::check_env($id, $room, $files, $errors);
        self::check_roleplay($room, $errors);
        self::check_slides($room, $errors);
        self::check_slots($room, $errors);
        self::check_seats($room, $errors);
        self::check_lecterns($room, $errors);
        self::check_stages($room, $errors);
        self::check_creatures($room, $errors);
        self::check_flight($room, $errors);
        self::check_places($room, $errors);
        self::check_stairs($room, $errors);
        self::check_exhibits($room, $errors);
        // Times of day, parts a meter drives, props and figures (room_looks, contract C4).
        room_looks::check($room, function (string $name) use ($id, $files): ?int {
            $path = $files->path("rooms/{$id}/{$name}");
            return $path === null ? null : $files->size($path);
        }, $errors, $package);
        // Live text screens a scene may change (room_screens, DESIGN-airport-round §7).
        room_screens::check($room, $errors);
        if (array_key_exists('walkclear', $room)) {
            // How far the room's walk mesh is cut back from its own geometry: paths keep only the rest of their
            // clearance from it (nav.js). Only with a walk mesh.
            $cut = $room['walkclear'];
            if (!self::is_number($cut) || $cut < 0 || !array_key_exists('walk', $room)) {
                $errors[] = get_string('roomcheck_walkclear', 'mod_vrroom');
            }
        }

        if (array_key_exists('sky', $room) && !self::is_colour($room['sky'])) {
            $errors[] = get_string('roomcheck_colour', 'mod_vrroom', 'sky');
        }
        if (array_key_exists('disc', $room) && !sky_disc::is_valid($room['disc'])) {
            $errors[] = get_string('roomcheck_disc', 'mod_vrroom');
        }
        if (array_key_exists('lights', $room) && !self::check_lights($room['lights'])) {
            $errors[] = get_string('roomcheck_lights', 'mod_vrroom');
        }
        if (array_key_exists('lightmap', $room) && !is_bool($room['lightmap'])) {
            $errors[] = get_string('roomcheck_bool', 'mod_vrroom', 'lightmap');
        }
        // Audience seating (a lecture hall, a theatre): people seated there don't do what an audience shouldn't.
        if (array_key_exists('audience', $room) && !is_bool($room['audience'])) {
            $errors[] = get_string('roomcheck_bool', 'mod_vrroom', 'audience');
        }
        if (array_key_exists('stats', $room) && !is_array($room['stats'])) {
            $errors[] = get_string('roomcheck_object', 'mod_vrroom', 'stats');
        }
        return $errors;
    }

    /**
     * Check a room layout: start, bounds, anchors (count, inside bounds, zones apart) and exit.
     *
     * Zones overlap only when their anchors are also less than ZONE_HEIGHT apart in y (stations on
     * different levels may stand above each other).
     *
     * @param array $room manifest room (or a snapshot mapped to 'start', 'bounds', 'anchors', 'exit')
     * @param string[] $errors errors, appended to
     */
    private static function check_layout(array $room, array &$errors): void {
        $bounds = $room['bounds'] ?? null;
        $okbounds = is_array($bounds) && self::is_vector($bounds['min'] ?? null) && self::is_vector($bounds['max'] ?? null);
        if (!$okbounds) {
            $errors[] = get_string('roomcheck_bounds', 'mod_vrroom');
        } else if (!self::is_box($bounds)) {
            $errors[] = get_string('roomcheck_boundsorder', 'mod_vrroom');
            $okbounds = false;
        }

        $inbounds = fn (array $position): bool => self::in_bounds($position, $bounds);

        if (!self::is_placement($room['start'] ?? null)) {
            $errors[] = get_string('roomcheck_placement', 'mod_vrroom', 'start');
        } else if ($okbounds && !$inbounds($room['start']['position'])) {
            $errors[] = get_string('roomcheck_outside', 'mod_vrroom', 'start');
        }

        if (array_key_exists('exit', $room) && !self::is_placement($room['exit'])) {
            $errors[] = get_string('roomcheck_placement', 'mod_vrroom', 'exit');
        }

        $zone = self::ZONE_SIZE;
        if (array_key_exists('zonesize', $room)) {
            $value = $room['zonesize'];
            // Kept: the templates' layouts clamp a zone to this range (gallery and escape layout::zone_size()).
            if (!self::is_number($value) || $value < self::MIN_ZONE_SIZE || $value > self::ZONE_SIZE) {
                $errors[] = get_string(
                    'roomcheck_zonesize',
                    'mod_vrroom',
                    (object)['min' => self::MIN_ZONE_SIZE, 'max' => self::ZONE_SIZE]
                );
            } else {
                $zone = (float)$value;
            }
        }
        if (array_key_exists('small', $room) && !is_bool($room['small'])) {
            $errors[] = get_string('roomcheck_bool', 'mod_vrroom', 'small');
        }

        $anchors = $room['anchors'] ?? null;
        if (!is_array($anchors) || !array_is_list($anchors)) {
            $errors[] = get_string('roomcheck_list', 'mod_vrroom', 'anchors');
            return;
        }
        $zones = [];
        foreach ($anchors as $i => $anchor) {
            if (!self::is_placement($anchor)) {
                $errors[] = get_string('roomcheck_placement', 'mod_vrroom', "anchors[{$i}]");
                continue;
            }
            if ($okbounds && !$inbounds($anchor['position'])) {
                $errors[] = get_string('roomcheck_outside', 'mod_vrroom', "anchors[{$i}]");
            }
            $zones[$i] = self::zone_centre($anchor, $zone);
        }
        $edge = $zone - 1e-6;
        $height = self::ZONE_HEIGHT - 1e-6;
        $indexes = array_keys($zones);
        foreach ($indexes as $a => $i) {
            foreach (array_slice($indexes, $a + 1) as $j) {
                if (
                    abs($zones[$i][0] - $zones[$j][0]) < $edge && abs($zones[$i][2] - $zones[$j][2]) < $edge
                        && abs($zones[$i][1] - $zones[$j][1]) < $height
                ) {
                    $errors[] = get_string('roomcheck_zonesoverlap', 'mod_vrroom', (object)['first' => $i, 'second' => $j]);
                }
            }
        }
    }

    /**
     * Foot of the gallery zone of an anchor: half a zone edge along its front (sin θ, 0, cos θ), at the anchor's y.
     *
     * @param array $anchor ['position' => [x, y, z], 'yaw' => degrees]
     * @param float $zone zone edge in metres
     * @return float[] [x, y, z]
     */
    private static function zone_centre(array $anchor, float $zone): array {
        $rad = deg2rad((float)$anchor['yaw']);
        $offset = $zone / 2;
        return [
            (float)$anchor['position'][0] + $offset * sin($rad),
            (float)$anchor['position'][1],
            (float)$anchor['position'][2] + $offset * cos($rad),
        ];
    }

    /**
     * Check a room's levels (any number), each a name string key (unique), a floor height, an
     * optional start inside bounds and an optional list of anchors (checked with the station list).
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_levels(array $room, array &$errors): void {
        if (!array_key_exists('levels', $room)) {
            return;
        }
        $levels = $room['levels'];
        if (!is_array($levels) || !array_is_list($levels)) {
            $errors[] = get_string('roomcheck_list', 'mod_vrroom', 'levels');
            return;
        }
        $bounds = $room['bounds'] ?? null;
        $okbounds = self::is_box($bounds);
        $names = [];
        foreach ($levels as $i => $level) {
            if (!is_array($level) || ($level !== [] && array_is_list($level))) {
                $errors[] = get_string('roomcheck_object', 'mod_vrroom', "levels[{$i}]");
                continue;
            }
            $name = $level['name'] ?? null;
            if (!is_string($name) || preg_match(self::LEVEL_NAME_PATTERN, $name) !== 1) {
                $errors[] = get_string(
                    'roomcheck_stringkey',
                    'mod_vrroom',
                    (object)['where' => "levels[{$i}].name", 'pattern' => self::LEVEL_NAME_PATTERN]
                );
            } else if (isset($names[$name])) {
                $errors[] = get_string(
                    'roomcheck_repeats',
                    'mod_vrroom',
                    (object)['where' => "levels[{$i}].name", 'other' => "levels[{$names[$name]}].name"]
                );
            } else {
                $names[$name] = $i;
            }
            if (!self::is_number($level['y'] ?? null)) {
                $errors[] = get_string('roomcheck_finite', 'mod_vrroom', "levels[{$i}].y");
            }
            if (array_key_exists('start', $level)) {
                if (!self::is_placement($level['start'])) {
                    $errors[] = get_string('roomcheck_placement', 'mod_vrroom', "levels[{$i}].start");
                } else if ($okbounds && !self::in_bounds($level['start']['position'], $bounds)) {
                    $errors[] = get_string('roomcheck_outside', 'mod_vrroom', "levels[{$i}].start");
                }
            }
            if (array_key_exists('anchors', $level) && (!is_array($level['anchors']) || !array_is_list($level['anchors']))) {
                $errors[] = get_string('roomcheck_list', 'mod_vrroom', "levels[{$i}].anchors");
            }
        }
    }

    /**
     * Check a room's teleport links (any number), each a from and a to point inside bounds and a yaw.
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_links(array $room, array &$errors): void {
        if (!array_key_exists('links', $room)) {
            return;
        }
        $links = $room['links'];
        if (!is_array($links) || !array_is_list($links)) {
            $errors[] = get_string('roomcheck_list', 'mod_vrroom', 'links');
            return;
        }
        $bounds = $room['bounds'] ?? null;
        $okbounds = self::is_box($bounds);
        foreach ($links as $i => $link) {
            if (!is_array($link) || !self::is_vector($link['from'] ?? null) || !self::is_vector($link['to'] ?? null)) {
                $errors[] = get_string('roomcheck_linkfromto', 'mod_vrroom', "links[{$i}]");
                continue;
            }
            if (!self::is_number($link['yaw'] ?? null)) {
                $errors[] = get_string('roomcheck_finite', 'mod_vrroom', "links[{$i}].yaw");
            }
            if ($okbounds && (!self::in_bounds($link['from'], $bounds) || !self::in_bounds($link['to'], $bounds))) {
                $errors[] = get_string('roomcheck_outside', 'mod_vrroom', "links[{$i}]");
            }
        }
    }

    /**
     * Check a room's opening view: an eye position inside bounds and a different point to look at.
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_view(array $room, array &$errors): void {
        if (!array_key_exists('view', $room)) {
            return;
        }
        $view = $room['view'];
        if (!is_array($view) || !self::is_vector($view['position'] ?? null) || !self::is_vector($view['look'] ?? null)) {
            $errors[] = get_string('roomcheck_view', 'mod_vrroom');
            return;
        }
        if ($view['position'] == $view['look']) {
            $errors[] = get_string('roomcheck_viewlook', 'mod_vrroom');
        }
        $bounds = $room['bounds'] ?? null;
        // The position is an eye point: up to eye height above bounds.max is still in bounds (rooms with flat bounds).
        $eye = $view['position'];
        if (self::is_box($bounds) && $eye[1] > $bounds['max'][1] && $eye[1] <= $bounds['max'][1] + self::VIEW_EYE_ALLOWANCE) {
            $eye[1] = $bounds['max'][1];
        }
        if (self::is_box($bounds) && !self::in_bounds($eye, $bounds)) {
            $errors[] = get_string('roomcheck_outside', 'mod_vrroom', 'view.position');
        }
    }

    /**
     * Check how one flies in a room: flight an object of speed (FLIGHT_SPEED), allow (a boolean), ceiling (FLIGHT_CEILINGS)
     * and start ("view", which needs a valid view, or a height, FLIGHT_START), each optional. A room where one only flies
     * or that begins in the air cannot forbid flying.
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_flight(array $room, array &$errors): void {
        if (!array_key_exists('flight', $room)) {
            return;
        }
        $flight = $room['flight'];
        if (
            !is_array($flight) || ($flight !== [] && array_is_list($flight))
                || array_diff(array_keys($flight), self::FLIGHT_KEYS)
        ) {
            $errors[] = get_string('roomcheck_flight', 'mod_vrroom', implode(', ', self::FLIGHT_KEYS));
            return;
        }
        $within = fn($value, array $range): bool => self::is_number($value) && $value >= $range[0] && $value <= $range[1];
        if (array_key_exists('speed', $flight) && !$within($flight['speed'], self::FLIGHT_SPEED)) {
            $errors[] = get_string(
                'roomcheck_range',
                'mod_vrroom',
                (object)['where' => 'flight.speed', 'least' => self::FLIGHT_SPEED[0], 'most' => self::FLIGHT_SPEED[1]]
            );
        }
        if (array_key_exists('allow', $flight) && !is_bool($flight['allow'])) {
            $errors[] = get_string('roomcheck_oneof', 'mod_vrroom', (object)['where' => 'flight.allow', 'list' => 'true, false']);
        }
        if (array_key_exists('ceiling', $flight) && !in_array($flight['ceiling'], self::FLIGHT_CEILINGS, true)) {
            $errors[] = get_string(
                'roomcheck_oneof',
                'mod_vrroom',
                (object)['where' => 'flight.ceiling', 'list' => implode(', ', self::FLIGHT_CEILINGS)]
            );
        }
        if (array_key_exists('start', $flight)) {
            // A view that is not valid is dropped from the room: the start in it goes too.
            $viewerrors = [];
            self::check_view($room, $viewerrors);
            $hasview = isset($room['view']) && !$viewerrors;
            if (!($flight['start'] === 'view' && $hasview) && !$within($flight['start'], self::FLIGHT_START)) {
                $errors[] = get_string(
                    'roomcheck_flightstart',
                    'mod_vrroom',
                    (object)['least' => self::FLIGHT_START[0], 'most' => self::FLIGHT_START[1]]
                );
            }
        }
        if (($flight['allow'] ?? true) === false && (array_key_exists('start', $flight) || ($room['movement'] ?? '') === 'fly')) {
            $errors[] = get_string('roomcheck_flightallow', 'mod_vrroom');
        }
    }

    /**
     * How one flies in a room, as the viewer reads it (flight.js roomFlight()): only what the room says.
     *
     * @param array $raw manifest room (already checked)
     * @return array empty when it says nothing
     */
    private static function def_flight(array $raw): array {
        $flight = $raw['flight'] ?? [];
        foreach (['speed', 'start'] as $key) {
            if (isset($flight[$key]) && $flight[$key] !== 'view') {
                $flight[$key] = (float)$flight[$key];
            }
        }
        return $flight;
    }

    /**
     * Check a room's sounds (SOUND_KEYS): a sound file in the room's folder and an optional gain from 0 to 1.
     *
     * @param string $id room id
     * @param array $room manifest room
     * @param file_source $files where the pack's files are
     * @param string[] $errors errors, appended to
     */
    private static function check_sounds(string $id, array $room, file_source $files, array &$errors): void {
        foreach (array_intersect(self::SOUND_KEYS, array_keys($room)) as $key) {
            $sound = $room[$key];
            if (!is_array($sound) || ($sound !== [] && array_is_list($sound))) {
                $errors[] = get_string('roomcheck_sound', 'mod_vrroom', $key);
                continue;
            }
            $types = get_string('roomcheck_soundfiles', 'mod_vrroom');
            self::check_extra_file($id, $sound['src'] ?? null, self::AMBIENT_PATTERN, "{$key}.src", $types, $files, $errors);
            $gain = $sound['gain'] ?? null;
            if (array_key_exists('gain', $sound) && (!self::is_number($gain) || $gain < 0 || $gain > 1)) {
                $errors[] = get_string('roomcheck_gain', 'mod_vrroom', $key);
            }
        }
    }

    /**
     * Check a room's environment map: an image file in the room's folder, or sky and ground colours
     * with an optional horizon colour and sun.
     *
     * @param string $id room id
     * @param array $room manifest room
     * @param file_source $files where the pack's files are
     * @param string[] $errors errors, appended to
     */
    private static function check_env(string $id, array $room, file_source $files, array &$errors): void {
        if (!array_key_exists('env', $room)) {
            return;
        }
        $env = $room['env'];
        if (is_string($env)) {
            $types = get_string('roomcheck_imagefiles', 'mod_vrroom');
            self::check_extra_file($id, $env, self::ENV_PATTERN, 'env', $types, $files, $errors);
            return;
        }
        if (!is_array($env) || ($env !== [] && array_is_list($env))) {
            $errors[] = get_string('roomcheck_env', 'mod_vrroom');
            return;
        }
        if (!self::is_colour($env['sky'] ?? null) || !self::is_colour($env['ground'] ?? null)) {
            $errors[] = get_string('roomcheck_envcolours', 'mod_vrroom');
        }
        if (array_key_exists('horizon', $env) && !self::is_colour($env['horizon'])) {
            $errors[] = get_string('roomcheck_colour', 'mod_vrroom', 'env.horizon');
        }
        if (array_key_exists('sun', $env)) {
            $sun = $env['sun'];
            $direction = is_array($sun) ? ($sun['direction'] ?? null) : null;
            $okdirection = self::is_vector($direction) && ($direction[0] != 0 || $direction[1] != 0 || $direction[2] != 0);
            if (!is_array($sun) || !self::is_colour($sun['color'] ?? null) || !$okdirection) {
                $errors[] = get_string('roomcheck_envsun', 'mod_vrroom');
            }
        }
    }

    /**
     * Check a file name of an extra room file (ambient sound, environment map): it matches the pattern
     * (a plain file name, so no folder and no '..') and exists in rooms/<id>/, of any size.
     *
     * @param string $id room id
     * @param mixed $name file name from the manifest
     * @param string $pattern file name pattern
     * @param string $field manifest field, for the messages
     * @param string $types allowed extensions, for the messages
     * @param file_source $files where the pack's files are
     * @param string[] $errors errors, appended to
     */
    private static function check_extra_file(
        string $id,
        $name,
        string $pattern,
        string $field,
        string $types,
        file_source $files,
        array &$errors
    ): void {
        if (!is_string($name) || preg_match($pattern, $name) !== 1) {
            $errors[] = get_string(
                'roomcheck_extrafile',
                'mod_vrroom',
                (object)['field' => $field, 'types' => $types, 'id' => $id]
            );
            return;
        }
        $path = $files->path("rooms/{$id}/{$name}");
        if ($path === null) {
            $errors[] = get_string('roomcheck_notinpack', 'mod_vrroom', $field);
        }
    }

    /**
     * Check a room's slides (any number), each a name, the trigger node's name, the pole's axis
     * [x, z] in plan, and a top and a bottom standing point [x, y, z] inside bounds, the bottom lower.
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_slides(array $room, array &$errors): void {
        if (!array_key_exists('slides', $room)) {
            return;
        }
        $slides = $room['slides'];
        if (!is_array($slides) || !array_is_list($slides)) {
            $errors[] = get_string('roomcheck_list', 'mod_vrroom', 'slides');
            return;
        }
        $bounds = $room['bounds'] ?? null;
        $okbounds = self::is_box($bounds);
        foreach ($slides as $i => $slide) {
            if (!is_array($slide) || ($slide !== [] && array_is_list($slide))) {
                $errors[] = get_string('roomcheck_object', 'mod_vrroom', "slides[{$i}]");
                continue;
            }
            foreach (['name', 'trigger'] as $field) {
                if (!is_string($slide[$field] ?? null) || preg_match(self::SLIDE_NAME_PATTERN, $slide[$field]) !== 1) {
                    $errors[] = get_string(
                        'roomcheck_match',
                        'mod_vrroom',
                        (object)['where' => "slides[{$i}].{$field}", 'pattern' => self::SLIDE_NAME_PATTERN]
                    );
                }
            }
            $axis = $slide['axis'] ?? null;
            $okaxis = is_array($axis) && array_is_list($axis) && count($axis) === 2
                && self::is_number($axis[0]) && self::is_number($axis[1]);
            if (!$okaxis) {
                $errors[] = get_string('roomcheck_axis', 'mod_vrroom', "slides[{$i}].axis");
            }
            foreach (['top', 'bottom'] as $end) {
                if (!self::is_vector($slide[$end] ?? null)) {
                    $errors[] = get_string('roomcheck_vector', 'mod_vrroom', "slides[{$i}].{$end}");
                } else if ($okbounds && !self::in_bounds($slide[$end], $bounds)) {
                    $errors[] = get_string('roomcheck_outside', 'mod_vrroom', "slides[{$i}].{$end}");
                }
            }
            $bothends = self::is_vector($slide['top'] ?? null) && self::is_vector($slide['bottom'] ?? null);
            if ($bothends && (float)$slide['bottom'][1] >= (float)$slide['top'][1] - 0.5) {
                $errors[] = get_string('roomcheck_slidebottom', 'mod_vrroom', "slides[{$i}].bottom");
            }
        }
    }

    /**
     * Check a room's picture slots (any number), each a unique name, a kind (SLOT_KINDS), the centre of
     * the picture's face [x, y, z] inside bounds, a yaw in degrees (the way the picture faces, as an item's
     * rotation y), a size [width, height] in metres (each above 0), and optionally the node of room.glb
     * that holds the room's own picture there (hidden while the slot holds one).
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_slots(array $room, array &$errors): void {
        if (!array_key_exists('slots', $room)) {
            return;
        }
        $slots = $room['slots'];
        if (!is_array($slots) || !array_is_list($slots)) {
            $errors[] = get_string('roomcheck_list', 'mod_vrroom', 'slots');
            return;
        }
        $bounds = $room['bounds'] ?? null;
        $okbounds = self::is_box($bounds);
        $names = [];
        foreach ($slots as $i => $slot) {
            if (!is_array($slot) || ($slot !== [] && array_is_list($slot))) {
                $errors[] = get_string('roomcheck_object', 'mod_vrroom', "slots[{$i}]");
                continue;
            }
            $name = $slot['name'] ?? null;
            if (!is_string($name) || preg_match(self::SLOT_NAME_PATTERN, $name) !== 1) {
                $errors[] = get_string(
                    'roomcheck_match',
                    'mod_vrroom',
                    (object)['where' => "slots[{$i}].name", 'pattern' => self::SLOT_NAME_PATTERN]
                );
            } else if (isset($names[$name])) {
                $errors[] = get_string(
                    'roomcheck_notunique',
                    'mod_vrroom',
                    (object)['where' => "slots[{$i}].name", 'name' => $name]
                );
            } else {
                $names[$name] = true;
            }
            if (!in_array($slot['kind'] ?? null, self::SLOT_KINDS, true)) {
                $errors[] = get_string(
                    'roomcheck_oneof',
                    'mod_vrroom',
                    (object)['where' => "slots[{$i}].kind", 'list' => implode(', ', self::SLOT_KINDS)]
                );
            }
            if (!self::is_vector($slot['position'] ?? null)) {
                $errors[] = get_string('roomcheck_vector', 'mod_vrroom', "slots[{$i}].position");
            } else if ($okbounds && !self::in_bounds($slot['position'], $bounds)) {
                $errors[] = get_string('roomcheck_outside', 'mod_vrroom', "slots[{$i}].position");
            }
            if (!self::is_number($slot['yaw'] ?? null)) {
                $errors[] = get_string('roomcheck_finite', 'mod_vrroom', "slots[{$i}].yaw");
            }
            $size = $slot['size'] ?? null;
            $oksize = is_array($size) && array_is_list($size) && count($size) === 2
                && self::is_number($size[0]) && self::is_number($size[1])
                && min($size) > 0;
            if (!$oksize) {
                $errors[] = get_string('roomcheck_slotsize', 'mod_vrroom', "slots[{$i}].size");
            }
            if (array_key_exists('node', $slot)) {
                if (!is_string($slot['node']) || preg_match(self::SLIDE_NAME_PATTERN, $slot['node']) !== 1) {
                    $errors[] = get_string(
                        'roomcheck_match',
                        'mod_vrroom',
                        (object)['where' => "slots[{$i}].node", 'pattern' => self::SLIDE_NAME_PATTERN]
                    );
                }
            }
        }
    }

    /**
     * Check a room's seats: at most MAX_SEATS, each a unique name, the seat surface centre [x, y, z] inside
     * bounds, a yaw in degrees (the way a seated person faces), a standing point [x, y, z] inside bounds
     * within SEAT_REACH of the seat in plan, and optionally the node of room.glb that is clicked to sit and a look
     * pitch in degrees within ±SEAT_PITCH (the way a seated person looks on sitting down; absent: level).
     *
     * A seat's number is its place in this list plus 1; live rooms send it (0: standing).
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_seats(array $room, array &$errors): void {
        if (!array_key_exists('seats', $room)) {
            return;
        }
        $seats = $room['seats'];
        if (!is_array($seats) || !array_is_list($seats) || count($seats) > self::MAX_SEATS) {
            $errors[] = get_string('roomcheck_seats', 'mod_vrroom', self::MAX_SEATS);
            return;
        }
        $bounds = $room['bounds'] ?? null;
        $okbounds = self::is_box($bounds);
        $names = [];
        foreach ($seats as $i => $seat) {
            if (!is_array($seat) || ($seat !== [] && array_is_list($seat))) {
                $errors[] = get_string('roomcheck_object', 'mod_vrroom', "seats[{$i}]");
                continue;
            }
            $name = $seat['name'] ?? null;
            if (!is_string($name) || preg_match(self::SLOT_NAME_PATTERN, $name) !== 1) {
                $errors[] = get_string(
                    'roomcheck_match',
                    'mod_vrroom',
                    (object)['where' => "seats[{$i}].name", 'pattern' => self::SLOT_NAME_PATTERN]
                );
            } else if (isset($names[$name])) {
                $errors[] = get_string(
                    'roomcheck_notunique',
                    'mod_vrroom',
                    (object)['where' => "seats[{$i}].name", 'name' => $name]
                );
            } else {
                $names[$name] = true;
            }
            foreach (['position', 'approach'] as $key) {
                if (!self::is_vector($seat[$key] ?? null)) {
                    $errors[] = get_string('roomcheck_vector', 'mod_vrroom', "seats[{$i}].{$key}");
                } else if ($okbounds && !self::in_bounds($seat[$key], $bounds)) {
                    $errors[] = get_string('roomcheck_outside', 'mod_vrroom', "seats[{$i}].{$key}");
                }
            }
            if (!self::is_number($seat['yaw'] ?? null)) {
                $errors[] = get_string('roomcheck_finite', 'mod_vrroom', "seats[{$i}].yaw");
            }
            if (self::is_vector($seat['position'] ?? null) && self::is_vector($seat['approach'] ?? null)) {
                $dx = (float)$seat['position'][0] - (float)$seat['approach'][0];
                $dz = (float)$seat['position'][2] - (float)$seat['approach'][2];
                $reach = hypot($dx, $dz);
                if ($reach > self::SEAT_REACH) {
                    $errors[] = get_string(
                        'roomcheck_seatreach',
                        'mod_vrroom',
                        (object)['where' => "seats[{$i}].approach", 'max' => self::SEAT_REACH]
                    );
                }
            }
            if (array_key_exists('trigger', $seat)) {
                if (!is_string($seat['trigger']) || preg_match(self::SLIDE_NAME_PATTERN, $seat['trigger']) !== 1) {
                    $errors[] = get_string(
                        'roomcheck_match',
                        'mod_vrroom',
                        (object)['where' => "seats[{$i}].trigger", 'pattern' => self::SLIDE_NAME_PATTERN]
                    );
                }
            }
            if (array_key_exists('staff', $seat) && !is_bool($seat['staff'])) {
                $errors[] = get_string('roomcheck_bool', 'mod_vrroom', "seats[{$i}].staff");
            }
            if (array_key_exists('audience', $seat) && !is_bool($seat['audience'])) {
                $errors[] = get_string('roomcheck_bool', 'mod_vrroom', "seats[{$i}].audience");
            }
            $pitchok = !array_key_exists('pitch', $seat)
                || (self::is_number($seat['pitch']) && abs((float)$seat['pitch']) <= self::SEAT_PITCH);
            if (!$pitchok) {
                $range = (object)['where' => "seats[{$i}].pitch", 'least' => -self::SEAT_PITCH, 'most' => self::SEAT_PITCH];
                $errors[] = get_string('roomcheck_range', 'mod_vrroom', $range);
            }
        }
    }

    /**
     * Check a room's lecterns (any number), each a unique name, the name of one of the room's screen slots
     * (kind 'screen'), its position [x, y, z] inside bounds, a yaw in degrees (from the lectern to where its
     * presenter stands) and optionally the room.glb nodes of its next and previous buttons and its monitor.
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_lecterns(array $room, array &$errors): void {
        if (!array_key_exists('lecterns', $room)) {
            return;
        }
        $lecterns = $room['lecterns'];
        if (!is_array($lecterns) || !array_is_list($lecterns)) {
            $errors[] = get_string('roomcheck_list', 'mod_vrroom', 'lecterns');
            return;
        }
        $screens = [];
        foreach (is_array($room['slots'] ?? null) ? $room['slots'] : [] as $slot) {
            if (is_array($slot) && ($slot['kind'] ?? null) === 'screen' && is_string($slot['name'] ?? null)) {
                $screens[$slot['name']] = true;
            }
        }
        $bounds = $room['bounds'] ?? null;
        $okbounds = self::is_box($bounds);
        $names = [];
        foreach ($lecterns as $i => $lectern) {
            if (!is_array($lectern) || ($lectern !== [] && array_is_list($lectern))) {
                $errors[] = get_string('roomcheck_object', 'mod_vrroom', "lecterns[{$i}]");
                continue;
            }
            $name = $lectern['name'] ?? null;
            if (!is_string($name) || preg_match(self::SLOT_NAME_PATTERN, $name) !== 1) {
                $errors[] = get_string(
                    'roomcheck_match',
                    'mod_vrroom',
                    (object)['where' => "lecterns[{$i}].name", 'pattern' => self::SLOT_NAME_PATTERN]
                );
            } else if (isset($names[$name])) {
                $errors[] = get_string(
                    'roomcheck_notunique',
                    'mod_vrroom',
                    (object)['where' => "lecterns[{$i}].name", 'name' => $name]
                );
            } else {
                $names[$name] = true;
            }
            if (!is_string($lectern['screen'] ?? null) || !isset($screens[$lectern['screen']])) {
                $errors[] = get_string('roomcheck_lecternscreen', 'mod_vrroom', "lecterns[{$i}].screen");
            }
            if (!self::is_vector($lectern['position'] ?? null)) {
                $errors[] = get_string('roomcheck_vector', 'mod_vrroom', "lecterns[{$i}].position");
            } else if ($okbounds && !self::in_bounds($lectern['position'], $bounds)) {
                $errors[] = get_string('roomcheck_outside', 'mod_vrroom', "lecterns[{$i}].position");
            }
            if (!self::is_number($lectern['yaw'] ?? null)) {
                $errors[] = get_string('roomcheck_finite', 'mod_vrroom', "lecterns[{$i}].yaw");
            }
            foreach (['next', 'prev', 'monitor'] as $node) {
                if (
                    array_key_exists($node, $lectern)
                        && (!is_string($lectern[$node]) || preg_match(self::SLIDE_NAME_PATTERN, $lectern[$node]) !== 1)
                ) {
                    $errors[] = get_string(
                        'roomcheck_match',
                        'mod_vrroom',
                        (object)['where' => "lecterns[{$i}].{$node}", 'pattern' => self::SLIDE_NAME_PATTERN]
                    );
                }
            }
            if (array_key_exists('arrows', $lectern) && !is_bool($lectern['arrows'])) {
                $errors[] = get_string('roomcheck_bool', 'mod_vrroom', "lecterns[{$i}].arrows");
            }
        }
    }

    /**
     * Check a room's flights of stairs (any number), each {name, foot, head, width, nodes}: a unique name, foot
     * and head inside the bounds with the head higher, a width above 0 m, and a list of node names. A click on a flight
     * takes a visitor all the way up or down it.
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_stairs(array $room, array &$errors): void {
        if (!array_key_exists('stairs', $room)) {
            return;
        }
        $stairs = $room['stairs'];
        if (!is_array($stairs) || !array_is_list($stairs)) {
            $errors[] = get_string('roomcheck_list', 'mod_vrroom', 'stairs');
            return;
        }
        $bounds = $room['bounds'] ?? null;
        $okbounds = self::is_box($bounds);
        $names = [];
        foreach ($stairs as $i => $flight) {
            $where = "stairs[{$i}]";
            $name = is_array($flight) ? ($flight['name'] ?? null) : null;
            if (!is_string($name) || preg_match(self::SLOT_NAME_PATTERN, $name) !== 1 || isset($names[$name])) {
                $errors[] = get_string(
                    'roomcheck_uniquename',
                    'mod_vrroom',
                    (object)['where' => "{$where}.name", 'pattern' => self::SLOT_NAME_PATTERN]
                );
            } else {
                $names[$name] = true;
            }
            $foot = is_array($flight) ? ($flight['foot'] ?? null) : null;
            $head = is_array($flight) ? ($flight['head'] ?? null) : null;
            if (
                !self::is_vector($foot) || !self::is_vector($head) || $head[1] <= $foot[1]
                    || ($okbounds && (!self::in_bounds($foot, $bounds) || !self::in_bounds($head, $bounds)))
            ) {
                $errors[] = get_string('roomcheck_stairsends', 'mod_vrroom', $where);
            }
            $width = is_array($flight) ? ($flight['width'] ?? null) : null;
            if (!self::is_number($width) || $width <= 0) {
                $errors[] = get_string('roomcheck_stairswidth', 'mod_vrroom', "{$where}.width");
            }
            $nodes = is_array($flight) ? ($flight['nodes'] ?? []) : [];
            if (
                !is_array($nodes) || !array_is_list($nodes)
                    || count(array_filter($nodes, fn($n) => is_string($n) && $n !== '')) !== count($nodes)
            ) {
                $errors[] = get_string('roomcheck_nodenames', 'mod_vrroom', "{$where}.nodes");
            }
        }
    }

    /**
     * Check a room's movement, keep-out spheres and named places (house rules and cut scenes, 2026-12-13):
     * movement one of MOVEMENTS; keepout a list of {position, radius 0-MAX_KEEPOUT_RADIUS}; spawns and spots lists of
     * {name, position inside the bounds, yaw}; zones a list of {name, min, max} boxes; cameras a list of {name, position,
     * look}; doors a list of {name, clip, nodes, duration 0-MAX_DOOR_SECONDS}. Names match SLOT_NAME_PATTERN and are
     * unique in their list.
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_places(array $room, array &$errors): void {
        if (array_key_exists('movement', $room) && !in_array($room['movement'], self::MOVEMENTS, true)) {
            $errors[] = get_string(
                'roomcheck_oneof',
                'mod_vrroom',
                (object)['where' => 'movement', 'list' => implode(', ', self::MOVEMENTS)]
            );
        }
        if (array_key_exists('keepout', $room)) {
            $keepout = $room['keepout'];
            if (!is_array($keepout) || !array_is_list($keepout)) {
                $errors[] = get_string('roomcheck_list', 'mod_vrroom', 'keepout');
            } else {
                foreach ($keepout as $i => $sphere) {
                    $radius = is_array($sphere) ? ($sphere['radius'] ?? null) : null;
                    if (
                        !is_array($sphere) || !self::is_vector($sphere['position'] ?? null)
                            || !(is_int($radius) || is_float($radius)) || $radius <= 0 || $radius > self::MAX_KEEPOUT_RADIUS
                    ) {
                        $errors[] = get_string(
                            'roomcheck_keepout',
                            'mod_vrroom',
                            (object)['where' => "keepout[{$i}]", 'max' => self::MAX_KEEPOUT_RADIUS]
                        );
                    }
                }
            }
        }
        foreach (self::PLACE_KEYS as $key) {
            if (!array_key_exists($key, $room)) {
                continue;
            }
            $list = $room[$key];
            if (!is_array($list) || !array_is_list($list)) {
                $errors[] = get_string('roomcheck_list', 'mod_vrroom', $key);
                continue;
            }
            $names = [];
            foreach ($list as $i => $entry) {
                $error = self::place_error($key, $i, $entry, $room, $names);
                if ($error !== null) {
                    $errors[] = $error;
                }
            }
        }
    }

    /**
     * What is wrong with one entry of a room's named places (check_places()), or null when it is valid.
     *
     * @param string $key one of PLACE_KEYS
     * @param int $i its index in the list
     * @param mixed $entry the entry
     * @param array $room manifest room (its bounds)
     * @param array $names names taken so far in the list => true (a valid entry's name is added)
     * @return string|null
     */
    private static function place_error(string $key, int $i, $entry, array $room, array &$names): ?string {
        $where = "{$key}[{$i}]";
        $name = is_array($entry) ? ($entry['name'] ?? null) : null;
        if (!is_string($name) || preg_match(self::SLOT_NAME_PATTERN, $name) !== 1 || isset($names[$name])) {
            return get_string(
                'roomcheck_uniquename',
                'mod_vrroom',
                (object)['where' => "{$where}.name", 'pattern' => self::SLOT_NAME_PATTERN]
            );
        }
        $names[$name] = true;
        $bounds = $room['bounds'] ?? null;
        $okbounds = self::is_box($bounds);
        $inside = fn($point) => self::is_vector($point) && (!$okbounds || self::in_bounds($point, $bounds));
        $number = fn($v) => (is_int($v) || is_float($v)) && is_finite((float)$v);
        $ok = match ($key) {
            'spawns', 'spots' => $inside($entry['position'] ?? null)
                && (!array_key_exists('yaw', $entry) || $number($entry['yaw'])),
            'zones' => self::is_box(['min' => $entry['min'] ?? null, 'max' => $entry['max'] ?? null]),
            'cameras' => self::is_vector($entry['position'] ?? null) && self::is_vector($entry['look'] ?? null),
            'doors' => is_string($entry['clip'] ?? null) && preg_match(self::SLIDE_NAME_PATTERN, $entry['clip'])
                && is_array($entry['nodes'] ?? null) && array_is_list($entry['nodes'])
                && count(array_filter($entry['nodes'], fn($n) => is_string($n)
                    && preg_match(self::SLIDE_NAME_PATTERN, $n))) === count($entry['nodes'])
                && $number($entry['duration'] ?? null) && $entry['duration'] > 0
                && $entry['duration'] <= self::MAX_DOOR_SECONDS,
        };
        return $ok ? null : get_string('roomcheck_badentry', 'mod_vrroom', (object)['where' => $where, 'key' => $key]);
    }

    /**
     * A room without the entries of its named places that are not valid (a spot outside its bounds, a second place of
     * the same name): one bad place costs only itself, not every place of its kind (parse_manifest()).
     *
     * @param array $room manifest room
     * @param string[] $dropped the entries left out ("spots[1]"), appended to
     * @return array the room
     */
    private static function without_bad_places(array $room, array &$dropped): array {
        foreach (self::PLACE_KEYS as $key) {
            $list = $room[$key] ?? null;
            if (!is_array($list) || !array_is_list($list)) {
                continue;
            }
            $names = [];
            $kept = [];
            foreach ($list as $i => $entry) {
                if (self::place_error($key, $i, $entry, $room, $names) === null) {
                    $kept[] = $entry;
                } else {
                    $dropped[] = "{$key}[{$i}]";
                }
            }
            $room[$key] = $kept;
        }
        return $room;
    }

    /**
     * Check a room's creatures: at most MAX_CREATURES, each with a unique name, a kind of CREATURE_KINDS, an optional
     * coat of its kind's CREATURE_COATS, a home and any number of perches inside the bounds, an optional body {radius 0.05-0.5,
     * height 0.1-1} and optional behaviour (speeds in CREATURE_BEHAVIOUR's ranges, rest [least, most] seconds 1-600,
     * floors a boolean).
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_creatures(array $room, array &$errors): void {
        if (!array_key_exists('creatures', $room)) {
            return;
        }
        $creatures = $room['creatures'];
        if (!is_array($creatures) || !array_is_list($creatures) || count($creatures) > self::MAX_CREATURES) {
            $errors[] = get_string('roomcheck_creatures', 'mod_vrroom', self::MAX_CREATURES);
            return;
        }
        $bounds = $room['bounds'] ?? null;
        $okbounds = self::is_box($bounds);
        $inside = fn($point) => self::is_vector($point) && (!$okbounds || self::in_bounds($point, $bounds));
        $names = [];
        foreach ($creatures as $i => $creature) {
            $where = "creatures[{$i}]";
            if (!is_array($creature) || ($creature !== [] && array_is_list($creature))) {
                $errors[] = get_string('roomcheck_object', 'mod_vrroom', $where);
                continue;
            }
            $name = $creature['name'] ?? null;
            if (!is_string($name) || preg_match(self::SLOT_NAME_PATTERN, $name) !== 1 || isset($names[$name])) {
                $errors[] = get_string(
                    'roomcheck_uniquename',
                    'mod_vrroom',
                    (object)['where' => "{$where}.name", 'pattern' => self::SLOT_NAME_PATTERN]
                );
            } else {
                $names[$name] = true;
            }
            if (!in_array($creature['kind'] ?? null, self::CREATURE_KINDS, true)) {
                $errors[] = get_string(
                    'roomcheck_oneof',
                    'mod_vrroom',
                    (object)['where' => "{$where}.kind", 'list' => implode(', ', self::CREATURE_KINDS)]
                );
            }
            $coats = self::creature_coats($creature['kind'] ?? null);
            if (array_key_exists('coat', $creature) && !in_array($creature['coat'], $coats, true)) {
                $errors[] = get_string(
                    'roomcheck_oneof',
                    'mod_vrroom',
                    (object)['where' => "{$where}.coat", 'list' => implode(', ', $coats)]
                );
            }
            if (!$inside($creature['home'] ?? null)) {
                $errors[] = get_string('roomcheck_pointinside', 'mod_vrroom', "{$where}.home");
            }
            $perches = $creature['perches'] ?? [];
            if (!is_array($perches) || !array_is_list($perches)) {
                $errors[] = get_string('roomcheck_list', 'mod_vrroom', "{$where}.perches");
                $perches = [];
            }
            foreach ($perches as $j => $perch) {
                if (!self::is_perch($perch, $inside)) {
                    $errors[] = get_string(
                        'roomcheck_perch',
                        'mod_vrroom',
                        (object)['where' => "{$where}.perches[{$j}]", 'across' => self::PERCH_ACROSS, 'up' => self::PERCH_UP]
                    );
                }
            }
            if (array_key_exists('body', $creature)) {
                $body = $creature['body'];
                $radius = is_array($body) ? ($body['radius'] ?? null) : null;
                $height = is_array($body) ? ($body['height'] ?? null) : null;
                if (
                    !self::is_number($radius) || $radius < 0.05 || $radius > 0.5
                        || !self::is_number($height) || $height < 0.1 || $height > 1
                ) {
                    $errors[] = get_string('roomcheck_creaturebody', 'mod_vrroom', "{$where}.body");
                }
            }
            if (array_key_exists('behaviour', $creature)) {
                $behaviour = $creature['behaviour'];
                if (!is_array($behaviour) || ($behaviour !== [] && array_is_list($behaviour))) {
                    $errors[] = get_string('roomcheck_object', 'mod_vrroom', "{$where}.behaviour");
                    continue;
                }
                foreach (self::CREATURE_BEHAVIOUR as $key => [$least, $most]) {
                    if (
                        array_key_exists($key, $behaviour) && (!self::is_number($behaviour[$key])
                            || $behaviour[$key] < $least || $behaviour[$key] > $most)
                    ) {
                        $errors[] = get_string(
                            'roomcheck_range',
                            'mod_vrroom',
                            (object)['where' => "{$where}.behaviour.{$key}", 'least' => $least, 'most' => $most]
                        );
                    }
                }
                $rest = $behaviour['rest'] ?? [8, 40];
                if (
                    !is_array($rest) || !array_is_list($rest) || count($rest) !== 2 || !self::is_number($rest[0])
                        || !self::is_number($rest[1]) || $rest[0] < 1 || $rest[1] > 600 || $rest[0] > $rest[1]
                ) {
                    $errors[] = get_string('roomcheck_creaturerest', 'mod_vrroom', "{$where}.behaviour.rest");
                }
                if (array_key_exists('floors', $behaviour) && !is_bool($behaviour['floors'])) {
                    $errors[] = get_string('roomcheck_bool', 'mod_vrroom', "{$where}.behaviour.floors");
                }
            }
        }
    }

    /**
     * The coats a kind of creature may have (an unknown kind: a cat's).
     *
     * @param mixed $kind the kind
     * @return string[]
     */
    public static function creature_coats($kind): array {
        return is_string($kind) ? self::CREATURE_COATS[$kind] ?? self::CREATURE_COATS['cat'] : self::CREATURE_COATS['cat'];
    }

    /**
     * Whether a perch is a point inside the bounds, or {at, from}: the perch and the floor spot a creature jumps up to
     * it from, near enough across and below it.
     *
     * @param mixed $perch The perch.
     * @param callable $inside point → whether it is inside the bounds
     * @return bool
     */
    private static function is_perch($perch, callable $inside): bool {
        if (!is_array($perch) || !array_key_exists('at', $perch)) {
            return $inside($perch);
        }
        $at = $perch['at'];
        $from = $perch['from'] ?? null;
        if (!$inside($at) || !$inside($from)) {
            return false;
        }
        $up = $at[1] - $from[1];
        return hypot($at[0] - $from[0], $at[2] - $from[2]) <= self::PERCH_ACROSS && $up > 0 && $up <= self::PERCH_UP;
    }

    /**
     * A room's creatures as the viewer gets them (numbers as floats, defaults filled in).
     *
     * @param array $raw manifest room (checked)
     * @return array
     */
    private static function def_creatures(array $raw): array {
        $points = fn($list) => array_map(fn($p) => isset($p['at'])
            ? ['at' => array_map('floatval', $p['at']), 'from' => array_map('floatval', $p['from'])]
            : ['at' => array_map('floatval', $p), 'from' => null], $list);
        $out = [];
        foreach ($raw['creatures'] ?? [] as $creature) {
            $behaviour = $creature['behaviour'] ?? [];
            $speeds = [];
            foreach (array_keys(self::CREATURE_BEHAVIOUR) as $key) {
                if (isset($behaviour[$key])) {
                    $speeds[$key] = (float)$behaviour[$key];
                }
            }
            $out[] = [
                'name' => $creature['name'],
                'kind' => $creature['kind'],
                'coat' => $creature['coat'] ?? null,
                'home' => array_map('floatval', $creature['home']),
                'perches' => $points($creature['perches'] ?? []),
                'body' => ['radius' => (float)($creature['body']['radius'] ?? 0.15),
                    'height' => (float)($creature['body']['height'] ?? 0.3)],
                'behaviour' => $speeds + ['rest' => array_map('floatval', $behaviour['rest'] ?? [8, 40]),
                    'floors' => (bool)($behaviour['floors'] ?? false)],
            ];
        }
        return $out;
    }

    /**
     * A room's own exhibits (contract C1): [{builtin, position, yaw}], at most MAX_EXHIBITS, each naming a simulation
     * module that brings its own exhibit (checked again when the room is shown: a site without the module shows none).
     *
     * @param array $room The room.
     * @param array $errors Errors so far.
     */
    private static function check_exhibits(array $room, array &$errors): void {
        if (!array_key_exists('exhibits', $room)) {
            return;
        }
        $exhibits = $room['exhibits'];
        if (!is_array($exhibits) || !array_is_list($exhibits) || count($exhibits) > self::MAX_EXHIBITS) {
            $errors[] = get_string('roomcheck_exhibits', 'mod_vrroom', self::MAX_EXHIBITS);
            return;
        }
        $seen = [];
        foreach ($exhibits as $i => $exhibit) {
            $where = "exhibits[{$i}]";
            if (!is_array($exhibit) || array_is_list($exhibit)) {
                $errors[] = get_string('roomcheck_exhibitobject', 'mod_vrroom', $where);
                continue;
            }
            $name = $exhibit['builtin'] ?? null;
            $named = is_string($name) && preg_match(\mod_vrroom\local\sim\registry::NAME_PATTERN, $name) === 1;
            if (!$named || isset($seen[$name])) {
                $errors[] = get_string('roomcheck_exhibitbuiltin', 'mod_vrroom', "{$where}.builtin");
                continue;
            }
            $seen[$name] = true;
            $position = $exhibit['position'] ?? null;
            $inroom = fn($v) => (is_int($v) || is_float($v)) && abs($v) <= 1000;
            $point = is_array($position) && array_is_list($position) && count($position) === 3;
            if (!$point || count(array_filter($position, $inroom)) !== 3) {
                $errors[] = get_string('roomcheck_xyz', 'mod_vrroom', "{$where}.position");
            }
            $yaw = $exhibit['yaw'] ?? 0;
            if (!is_int($yaw) && !is_float($yaw)) {
                $errors[] = get_string('roomcheck_degrees', 'mod_vrroom', "{$where}.yaw");
            }
        }
    }

    /**
     * Check a room's stages (any number), each a unique name and a box [min, max] (min below max on every axis)
     * inside the room's bounds. Someone standing in a stage is heard by everyone in a live room (as a PA).
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_stages(array $room, array &$errors): void {
        if (!array_key_exists('stages', $room)) {
            return;
        }
        $stages = $room['stages'];
        if (!is_array($stages) || !array_is_list($stages)) {
            $errors[] = get_string('roomcheck_list', 'mod_vrroom', 'stages');
            return;
        }
        $bounds = $room['bounds'] ?? null;
        $okbounds = self::is_box($bounds);
        $names = [];
        foreach ($stages as $i => $stage) {
            $name = is_array($stage) ? ($stage['name'] ?? null) : null;
            if (!is_string($name) || preg_match(self::SLOT_NAME_PATTERN, $name) !== 1 || isset($names[$name])) {
                $errors[] = get_string(
                    'roomcheck_uniquename',
                    'mod_vrroom',
                    (object)['where' => "stages[{$i}].name", 'pattern' => self::SLOT_NAME_PATTERN]
                );
            } else {
                $names[$name] = true;
            }
            if (!self::is_box($stage)) {
                $errors[] = get_string('roomcheck_box', 'mod_vrroom', "stages[{$i}]");
            } else if ($okbounds && (!self::in_bounds($stage['min'], $bounds) || !self::in_bounds($stage['max'], $bounds))) {
                $errors[] = get_string('roomcheck_outside', 'mod_vrroom', "stages[{$i}]");
            }
        }
    }

    /**
     * Check a room's role-play spots (any number), each a name, two placements a and b inside
     * bounds, an optional label (the pair's display name: text or a string key) and optional roles
     * (exactly two, each a name and a prompt).
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_roleplay(array $room, array &$errors): void {
        if (!array_key_exists('roleplay', $room)) {
            return;
        }
        $spots = $room['roleplay'];
        if (!is_array($spots) || !array_is_list($spots)) {
            $errors[] = get_string('roomcheck_list', 'mod_vrroom', 'roleplay');
            return;
        }
        $bounds = $room['bounds'] ?? null;
        $okbounds = self::is_box($bounds);
        $istext = fn($value): bool => is_string($value) && trim($value) !== '';
        foreach ($spots as $i => $spot) {
            if (!is_array($spot) || ($spot !== [] && array_is_list($spot))) {
                $errors[] = get_string('roomcheck_object', 'mod_vrroom', "roleplay[{$i}]");
                continue;
            }
            if (!is_string($spot['name'] ?? null) || preg_match(self::ROLEPLAY_NAME_PATTERN, $spot['name']) !== 1) {
                $errors[] = get_string(
                    'roomcheck_match',
                    'mod_vrroom',
                    (object)['where' => "roleplay[{$i}].name", 'pattern' => self::ROLEPLAY_NAME_PATTERN]
                );
            }
            if (array_key_exists('label', $spot) && !$istext($spot['label'])) {
                $errors[] = get_string('roomcheck_label', 'mod_vrroom', "roleplay[{$i}].label");
            }
            foreach (['a', 'b'] as $side) {
                if (!self::is_placement($spot[$side] ?? null)) {
                    $errors[] = get_string('roomcheck_placement', 'mod_vrroom', "roleplay[{$i}].{$side}");
                } else if ($okbounds && !self::in_bounds($spot[$side]['position'], $bounds)) {
                    $errors[] = get_string('roomcheck_outside', 'mod_vrroom', "roleplay[{$i}].{$side}");
                }
                if (is_array($spot[$side] ?? null) && array_key_exists('staff', $spot[$side]) && !is_bool($spot[$side]['staff'])) {
                    $errors[] = get_string('roomcheck_bool', 'mod_vrroom', "roleplay[{$i}].{$side}.staff");
                }
            }
            if (!array_key_exists('roles', $spot)) {
                continue;
            }
            $roles = $spot['roles'];
            if (!is_array($roles) || !array_is_list($roles) || count($roles) !== 2) {
                $errors[] = get_string('roomcheck_roles', 'mod_vrroom', "roleplay[{$i}].roles");
                continue;
            }
            foreach ($roles as $r => $role) {
                if (!is_array($role) || !$istext($role['name'] ?? null) || !$istext($role['prompt'] ?? null)) {
                    $errors[] = get_string('roomcheck_role', 'mod_vrroom', "roleplay[{$i}].roles[{$r}]");
                }
            }
        }
    }

    /**
     * The opening view a definition carries.
     *
     * @param array $raw manifest room (already checked)
     * @return array|null ['position' => float[3], 'look' => float[3]], or null
     */
    private static function def_view(array $raw): ?array {
        if (!isset($raw['view'])) {
            return null;
        }
        return [
            'position' => array_map('floatval', $raw['view']['position']),
            'look' => array_map('floatval', $raw['view']['look']),
        ];
    }

    /**
     * A sound a definition carries (SOUND_KEYS).
     *
     * @param string $pack pack name
     * @param string $room room id
     * @param array|null $sound the manifest's {src, gain} (already checked), or null
     * @return array|null ['url' => string, 'gain' => float], or null
     */
    private static function def_sound(string $pack, string $room, ?array $sound): ?array {
        return $sound === null ? null : [
            'url' => self::file_url($pack, $room, $sound['src'])->out(false),
            'gain' => (float)($sound['gain'] ?? self::DEFAULT_AMBIENT_GAIN),
        ];
    }

    /**
     * The environment map a definition carries: the image's URL, or the colours.
     *
     * @param string $pack pack name
     * @param string $room room id
     * @param array $raw manifest room (already checked)
     * @return string|array|null URL, ['sky', 'ground', 'horizon'?, 'sun'? => ['color', 'direction']], or null
     */
    private static function def_env(string $pack, string $room, array $raw) {
        if (!isset($raw['env'])) {
            return null;
        }
        if (is_string($raw['env'])) {
            return self::file_url($pack, $room, $raw['env'])->out(false);
        }
        $env = ['sky' => $raw['env']['sky'], 'ground' => $raw['env']['ground']];
        if (isset($raw['env']['horizon'])) {
            $env['horizon'] = $raw['env']['horizon'];
        }
        if (isset($raw['env']['sun'])) {
            $env['sun'] = [
                'color' => $raw['env']['sun']['color'],
                'direction' => array_map('floatval', $raw['env']['sun']['direction']),
            ];
        }
        return $env;
    }

    /**
     * The slides a definition carries (already checked), as numbers.
     *
     * @param array $raw manifest room
     * @return array list of ['name', 'trigger', 'axis' => [x, z], 'top' => [x, y, z], 'bottom' => [x, y, z]]
     */
    private static function def_slides(array $raw): array {
        $slides = [];
        foreach ($raw['slides'] ?? [] as $slide) {
            $slides[] = [
                'name' => $slide['name'],
                'trigger' => $slide['trigger'],
                'axis' => array_map('floatval', $slide['axis']),
                'top' => array_map('floatval', $slide['top']),
                'bottom' => array_map('floatval', $slide['bottom']),
            ];
        }
        return $slides;
    }

    /**
     * The picture slots a definition carries (already checked), as numbers.
     *
     * @param array $raw manifest room
     * @return array list of ['name', 'kind', 'position' => [x, y, z], 'yaw', 'size' => [w, h], 'node' => string|null]
     */
    private static function def_slots(array $raw): array {
        $slots = [];
        foreach ($raw['slots'] ?? [] as $slot) {
            $slots[] = [
                'name' => $slot['name'],
                'kind' => $slot['kind'],
                'position' => array_map('floatval', $slot['position']),
                'yaw' => (float)$slot['yaw'],
                'size' => array_map('floatval', $slot['size']),
                'node' => $slot['node'] ?? null,
            ];
        }
        return $slots;
    }

    /**
     * The seats a definition carries (already checked), as numbers, in manifest order (a seat's number is its
     * index plus 1).
     *
     * @param array $raw manifest room
     * @return array list of ['name', 'position' => [x, y, z], 'yaw', 'approach' => [x, y, z], 'trigger' => string|null,
     *     'staff' => bool, 'audience' => bool (the seat's own, else the room's, else false),
     *     'pitch' => float (only when the seat sets one: the look on sitting down, degrees, negative down)]
     */
    private static function def_seats(array $raw): array {
        $seats = [];
        foreach ($raw['seats'] ?? [] as $seat) {
            $def = [
                'name' => $seat['name'],
                'position' => array_map('floatval', $seat['position']),
                'yaw' => (float)$seat['yaw'],
                'approach' => array_map('floatval', $seat['approach']),
                'trigger' => $seat['trigger'] ?? null,
                // A place for a character (behind a counter), not offered to visitors.
                'staff' => !empty($seat['staff']),
                // Audience seating: the seat's own flag, else the room's.
                'audience' => (bool)($seat['audience'] ?? $raw['audience'] ?? false),
            ];
            // A room without a seat pitch is defined exactly as before (a level look).
            if (array_key_exists('pitch', $seat)) {
                $def['pitch'] = (float)$seat['pitch'];
            }
            $seats[] = $def;
        }
        return $seats;
    }

    /**
     * The lecterns a definition carries (already checked), as numbers.
     *
     * @param array $raw manifest room
     * @return array list of ['name', 'screen', 'position' => [x, y, z], 'yaw', 'next', 'prev', 'monitor' (null when
     *     not given), 'arrows' (bool)]
     */
    private static function def_lecterns(array $raw): array {
        $lecterns = [];
        foreach ($raw['lecterns'] ?? [] as $lectern) {
            $lecterns[] = [
                'name' => $lectern['name'],
                'screen' => $lectern['screen'],
                'position' => array_map('floatval', $lectern['position']),
                'yaw' => (float)$lectern['yaw'],
                'next' => $lectern['next'] ?? null,
                'prev' => $lectern['prev'] ?? null,
                'monitor' => $lectern['monitor'] ?? null,
                // Whether its button nodes carry their own arrows (the viewer then draws none).
                'arrows' => ($lectern['arrows'] ?? false) === true,
            ];
        }
        return $lecterns;
    }

    /**
     * The role-play spots a definition carries, role names and prompts as display text.
     *
     * A pair's label (its display name, 2026-12-13) and a role's name or prompt that is a string key of the pack
     * (mod_vrroom for the bundled rooms, then mod_vrroom for any pack) is replaced by the string; anything else is
     * shown as written. A pair without a label has no 'label' key.
     *
     * @param string $pack pack name
     * @param array $raw manifest room (already checked)
     * @return array list of ['name' => string, 'label' => string if given, 'a' => placement, 'b' => placement,
     *     'roles' => list of ['name', 'prompt']]
     */
    private static function def_roleplay(string $pack, array $raw): array {
        $spots = [];
        foreach ($raw['roleplay'] ?? [] as $spot) {
            $entry = [
                'name' => $spot['name'],
                'a' => ['position' => array_map('floatval', $spot['a']['position']), 'yaw' => (float)$spot['a']['yaw'],
                    'staff' => !empty($spot['a']['staff'])],
                'b' => ['position' => array_map('floatval', $spot['b']['position']), 'yaw' => (float)$spot['b']['yaw'],
                    'staff' => !empty($spot['b']['staff'])],
                'roles' => [],
            ];
            if (isset($spot['label'])) {
                $entry['label'] = self::display_text($pack, $spot['label']);
            }
            foreach ($spot['roles'] ?? [] as $role) {
                $entry['roles'][] = [
                    'name' => self::display_text($pack, $role['name']),
                    'prompt' => self::display_text($pack, $role['prompt']),
                ];
            }
            $spots[] = $entry;
        }
        return $spots;
    }

    /**
     * Display text of a manifest text: the string when it is a string key of the pack or of mod_vrroom, else the text.
     *
     * @param string $pack pack name
     * @param string $text string key or plain text
     * @return string plain text
     */
    private static function display_text(string $pack, string $text): string {
        if (preg_match('/^[a-z0-9_]{1,100}$/', $text) === 1) {
            $own = self::pack_text($pack, $text);
            if ($own !== null) {
                return $own;
            }
            foreach (['mod_vrroom'] as $component) {
                if (get_string_manager()->string_exists($text, $component)) {
                    return get_string($text, $component);
                }
            }
        }
        return clean_param($text, PARAM_TEXT);
    }

    /**
     * The station list of a manifest room: its top-level anchors followed by every level's anchors.
     *
     * @param array $room manifest room (anchors a list)
     * @return array list of anchors
     */
    private static function merged_anchors(array $room): array {
        $anchors = array_values($room['anchors']);
        $levels = $room['levels'] ?? null;
        if (!is_array($levels) || !array_is_list($levels)) {
            return $anchors;
        }
        foreach ($levels as $level) {
            if (is_array($level) && is_array($level['anchors'] ?? null) && array_is_list($level['anchors'])) {
                foreach ($level['anchors'] as $anchor) {
                    $anchors[] = $anchor;
                }
            }
        }
        return $anchors;
    }

    /**
     * The levels a definition carries: name key, display name (the key when the string is missing), floor y, start.
     *
     * @param string $pack pack name
     * @param array $raw manifest room (already checked)
     * @return array list of ['key' => string, 'name' => string, 'y' => float, 'start' => placement (only when given)]
     */
    private static function def_levels(string $pack, array $raw): array {
        $levels = [];
        foreach ($raw['levels'] ?? [] as $level) {
            $key = $level['name'];
            $entry = [
                'key' => $key,
                'name' => self::pack_text($pack, $key) ?? $key,
                'y' => (float)$level['y'],
            ];
            if (isset($level['start'])) {
                $entry['start'] = $level['start'];
            }
            $levels[] = $entry;
        }
        return $levels;
    }

    /**
     * The links a definition carries.
     *
     * @param array $raw manifest room (already checked)
     * @return array list of ['from' => float[3], 'to' => float[3], 'yaw' => float]
     */
    private static function def_links(array $raw): array {
        $links = [];
        foreach ($raw['links'] ?? [] as $link) {
            $links[] = [
                'from' => array_map('floatval', $link['from']),
                'to' => array_map('floatval', $link['to']),
                'yaw' => (float)$link['yaw'],
            ];
        }
        return $links;
    }

    /**
     * Whether bounds are min and max of 3 finite numbers with min ≤ max on every axis.
     *
     * @param mixed $bounds
     * @return bool
     */
    private static function is_box($bounds): bool {
        if (!is_array($bounds) || !self::is_vector($bounds['min'] ?? null) || !self::is_vector($bounds['max'] ?? null)) {
            return false;
        }
        foreach ([0, 1, 2] as $axis) {
            if ($bounds['min'][$axis] > $bounds['max'][$axis]) {
                return false;
            }
        }
        return true;
    }

    /**
     * Whether a position lies in bounds: x and z inside, y within HEIGHT_TOLERANCE of the y range.
     *
     * @param array $position [x, y, z]
     * @param array $bounds checked bounds
     * @return bool
     */
    private static function in_bounds(array $position, array $bounds): bool {
        return $position[0] >= $bounds['min'][0] && $position[0] <= $bounds['max'][0]
            && $position[2] >= $bounds['min'][2] && $position[2] <= $bounds['max'][2]
            && $position[1] >= $bounds['min'][1] - self::HEIGHT_TOLERANCE
            && $position[1] <= $bounds['max'][1] + self::HEIGHT_TOLERANCE;
    }

    /**
     * Frankenstyle component of a pack: mod_vrroom for the bundled rooms, else vrroomenv_<pack>.
     *
     * @param string $pack pack name
     * @return string
     */
    private static function component(string $pack): string {
        return $pack === self::BUILTIN_PACK ? 'mod_vrroom' : self::PLUGINTYPE . '_' . $pack;
    }

    /**
     * Definition of a preset.
     *
     * @param string $id preset id
     * @param array $preset presets.json entry
     * @return array
     */
    private static function preset_def(string $id, array $preset): array {
        $def = $preset;
        $def['key'] = $id;
        $def['kind'] = 'preset';
        $def['name'] = get_string($preset['string'], 'mod_vrroom');
        $def['group'] = get_string('envgroup_builtin', 'mod_vrroom');
        $def['category'] = 'builtin';
        $def['environment'] = [
            'type' => 'preset',
            'preset' => $id,
            'shape' => $preset['shape'],
            'sky' => $preset['sky'],
            'lights' => $preset['lights'],
            'bounds' => $preset['bounds'],
        ];
        $def['zonesize'] = self::ZONE_SIZE;
        $def['small'] = false;
        $def['missing'] = false;
        return $def;
    }

    /**
     * Definition of an installed pack room.
     *
     * @param string $pack pack name
     * @param string $room room id
     * @param array $raw manifest room (already checked)
     * @param string $dir pack directory
     * @return array
     */
    private static function pack_def(string $pack, string $room, array $raw, string $dir): array {
        $sky = $raw['sky'] ?? self::DEFAULT_SKY;
        $lights = $raw['lights'] ?? [];
        // The preview is optional (an uploaded package may have none).
        $previewname = is_string($raw['preview'] ?? null) ? basename($raw['preview']) : null;
        $def = [
            'key' => "{$pack}/{$room}",
            'kind' => 'pack',
            'name' => self::room_name($pack, $room, $raw),
            'group' => get_string('envcategory_' . self::category($raw), 'mod_vrroom'),
            'category' => self::category($raw),
            'spawn' => $raw['start'],
            'bounds' => $raw['bounds'],
            'anchors' => self::merged_anchors($raw),
            'zonesize' => (float)($raw['zonesize'] ?? self::ZONE_SIZE),
            'small' => !empty($raw['small']),
            'sky' => $sky,
            'lights' => $lights,
            'environment' => self::pack_environment($pack, $room, $sky, $lights, $raw['bounds']),
            'levels' => self::def_levels($pack, $raw),
            'links' => self::def_links($raw),
            'walkurl' => isset($raw['walk']) ? self::file_url($pack, $room, $raw['walk'])->out(false) : null,
            'floorurl' => isset($raw['floor']) ? self::file_url($pack, $room, $raw['floor'])->out(false) : null,
            'creatures' => self::def_creatures($raw),
            // A fly-only room (the Space room), the spheres a flier is kept out of, and the named places house rules
            // and cut scenes use (landing start points, zones, character spots, cut-scene cameras, doors that open).
            'movement' => (string)($raw['movement'] ?? ''),
            'flight' => self::def_flight($raw),
            'keepout' => array_map(fn($k) => ['position' => array_map('floatval', $k['position']),
                'radius' => (float)$k['radius']], $raw['keepout'] ?? []),
            'places' => array_intersect_key($raw, array_flip(self::PLACE_KEYS)),
            'stairs' => array_map(
                fn($f) => ['name' => $f['name'], 'foot' => array_map('floatval', $f['foot']),
                'head' => array_map('floatval', $f['head']), 'width' => (float)$f['width'], 'nodes' => $f['nodes'] ?? []],
                $raw['stairs'] ?? []
            ),
            'view' => self::def_view($raw),
            'ambient' => self::def_sound($pack, $room, $raw['ambient'] ?? null),
            'thunder' => self::def_sound($pack, $room, $raw['thunder'] ?? null),
            'env' => self::def_env($pack, $room, $raw),
            'roleplay' => self::def_roleplay($pack, $raw),
            'slides' => self::def_slides($raw),
            'slots' => self::def_slots($raw),
            'seats' => self::def_seats($raw),
            'lecterns' => self::def_lecterns($raw),
            'walkclear' => (float)($raw['walkclear'] ?? 0),
            // The room's own exhibits (contract C1): a simulation module's exhibit each, at a place in the room.
            'exhibits' => array_map(fn($e) => ['builtin' => (string)$e['builtin'],
                'position' => array_map('floatval', $e['position']), 'yaw' => (float)($e['yaw'] ?? 0)], $raw['exhibits'] ?? []),
            'stages' => array_map(fn($st) => ['name' => $st['name'], 'min' => array_map('floatval', $st['min']),
                'max' => array_map('floatval', $st['max'])], $raw['stages'] ?? []),
            // Times of day, parts a meter drives and props the room ships (room_looks, contract C4).
            'moods' => room_looks::def_moods($raw),
            // Its weathers and seasons, laid over the time of day (room_looks, contract C5).
            'weathers' => room_looks::def_weathers($raw),
            // The sun or moon its fog leaves out (sky_disc).
            'disc' => sky_disc::of_room($raw),
            'parts' => room_looks::def_parts($raw),
            'props' => room_looks::def_props($raw, fn(string $file) => self::file_url($pack, $room, $file)->out(false)),
            // The figures its people may look like (room_looks).
            'figures' => room_looks::def_figures($raw, fn(string $file) => self::file_url($pack, $room, $file)->out(false)),
            // Live text screens (room_screens): where each hangs and what it says when no scene changes it.
            'screens' => room_screens::def_screens($raw),
            'pack' => $pack,
            'room' => $room,
            'credit' => (string)($raw['credit'] ?? ''),
            'licence' => $raw['licence'],
            // An uploaded package's site licence (Site administration > Licence); null for a pack room.
            'sitelicence' => is_string($raw['sitelicence'] ?? null) ? $raw['sitelicence'] : null,
            'source' => (string)($raw['source'] ?? ''),
            'lightmap' => !empty($raw['lightmap']),
            'path' => self::inside($dir, $raw['file']),
            'previewpath' => $previewname !== null ? self::inside($dir, $raw['preview']) : null,
            'url' => self::file_url($pack, $room, self::MODEL_NAME)->out(false),
            'previewurl' => $previewname !== null ? self::file_url($pack, $room, $previewname)->out(false) : null,
            'missing' => false,
        ];
        if (isset($raw['exit'])) {
            $def['exit'] = $raw['exit'];
        }
        return $def;
    }

    /**
     * The environment block a scene stores for a pack room.
     *
     * @param string $pack pack name
     * @param string $room room id
     * @param string $sky sky colour
     * @param array $lights lights ([] = the viewer's default lights)
     * @param array $bounds walkable bounds (also the size of the fallback hall)
     * @return array
     */
    private static function pack_environment(string $pack, string $room, string $sky, array $lights, array $bounds): array {
        return [
            'type' => 'pack',
            'pack' => $pack,
            'room' => $room,
            'sky' => $sky,
            'lights' => $lights,
            'bounds' => $bounds,
        ];
    }

    /**
     * Display name of a pack room: its string in the pack's lang file (mod_vrroom's for the bundled rooms), else the room id.
     *
     * @param string $pack pack name
     * @param string $room room id
     * @param array $raw manifest room
     * @return string plain text
     */
    private static function room_name(string $pack, string $room, array $raw): string {
        $info = self::get_pack($pack);
        if (isset($info['package'])) {
            return self::pack_text($pack, $info['package']['title']) ?? $room;
        }
        return self::pack_text($pack, $raw['name']) ?? $room;
    }

    /**
     * Split a pack key into pack and room.
     *
     * @param string $key environment key
     * @return array|null [pack, room], or null when the key is not a valid pack key
     */
    private static function split_key(string $key): ?array {
        $parts = explode('/', $key);
        if (count($parts) !== 2) {
            return null;
        }
        [$pack, $room] = $parts;
        $validpack = $pack === self::BUILTIN_PACK || \core_component::is_valid_plugin_name(self::PLUGINTYPE, $pack);
        if (!$validpack || preg_match(self::ROOM_PATTERN, $room) !== 1) {
            return null;
        }
        return [$pack, $room];
    }

    /**
     * Absolute path of a relative manifest path, only when it is an existing file inside the pack.
     *
     * @param string $dir pack directory
     * @param string $relative manifest path
     * @return string|null
     */
    private static function inside(string $dir, string $relative): ?string {
        if ($relative === '' || str_contains($relative, '..') || str_contains($relative, '\\') || $relative[0] === '/') {
            return null;
        }
        $root = realpath($dir);
        $path = realpath($dir . '/' . $relative);
        if ($root === false || $path === false || !is_file($path) || !str_starts_with($path, $root . DIRECTORY_SEPARATOR)) {
            return null;
        }
        return $path;
    }

    /**
     * Whether lights are a valid list (same rules as scene_validator).
     *
     * @param mixed $lights
     * @return bool
     */
    private static function check_lights($lights): bool {
        if (!is_array($lights) || !array_is_list($lights)) {
            return false;
        }
        foreach ($lights as $light) {
            if (!is_array($light) || !in_array($light['type'] ?? null, ['ambient', 'directional', 'hemisphere'], true)) {
                return false;
            }
            if (array_key_exists('position', $light) && !self::is_vector($light['position'])) {
                return false;
            }
            if (array_key_exists('intensity', $light) && !self::is_number($light['intensity'])) {
                return false;
            }
        }
        return true;
    }

    /**
     * Whether a value is ['position' => 3 numbers, 'yaw' => number].
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_placement($value): bool {
        return is_array($value) && self::is_vector($value['position'] ?? null) && self::is_number($value['yaw'] ?? null);
    }

    /**
     * Whether a value is a list of 3 finite numbers.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_vector($value): bool {
        if (!is_array($value) || !array_is_list($value) || count($value) !== 3) {
            return false;
        }
        foreach ($value as $component) {
            if (!self::is_number($component)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Whether a value is a finite int or float.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_number($value): bool {
        return (is_int($value) || is_float($value)) && is_finite((float)$value);
    }

    /**
     * Whether a value is a #rrggbb colour.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_colour($value): bool {
        return is_string($value) && preg_match('/^#[0-9a-fA-F]{6}$/', $value) === 1;
    }

    /**
     * Turn a decoded JSON value (objects as stdClass) into arrays.
     *
     * @param mixed $value
     * @return mixed
     */
    private static function to_array($value) {
        if (is_array($value) || is_object($value)) {
            return json_decode(json_encode($value), true);
        }
        return $value;
    }

    /**
     * The category a room is listed under: its own when it is one of CATEGORIES, else "other" (a maker's own word).
     *
     * @param array $raw manifest room
     * @return string
     */
    private static function category(array $raw): string {
        $category = $raw['category'] ?? null;
        return in_array($category, self::CATEGORIES, true) ? $category : 'other';
    }
}
