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

namespace mod_vrroom\local\launch;

use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\graph\evaluator;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\panorama;
use mod_vrroom\local\scene\environment_registry;
use mod_vrroom\local\scene\room_actions;
use mod_vrroom\local\xapi\iri;

/**
 * Formats stored scene documents for a client, for VR room itself and for other plugins.
 *
 * Teacher (or student) content leaves the server formatted: hotspot text as format_text() HTML,
 * names and titles through format_string() (tags stripped, entities decoded, because the client
 * escapes them in its templates), and every file reference with a URL. Where the URL comes from is
 * up to the caller: by default it is a mod_vrroom pluginfile URL in the given context; another plugin
 * (the virtual tour assignment submission) passes a callback that maps a reference to its own files.
 *
 * Runtime-only keys added here (removed again by editor_manager::strip_runtime_keys):
 * file references get `url`; a 360° photo environment gets `variants` {desktop?, mobile?} (URLs of
 * the smaller copies beside the photo); hotspot media entries get `kind` (image, audio or video).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class scene_formatter {
    /** @var string[] What only the server adds to a scene's surroundings for the viewer (prepare_pack_environment()). */
    public const ENVIRONMENT_KEYS = ['url', 'roomname', 'credit', 'missing', 'walk', 'levels', 'links', 'previewurl', 'view',
        'ambient', 'thunder', 'env', 'roleplay', 'slides', 'slots', 'seats', 'lecterns', 'walkclear', 'stages', 'creatures',
        'floor', 'stairs', 'flight', 'movement', 'keepout', 'places', 'moods', 'parts', 'props', 'figures', 'screens',
        'weathers'];

    /** @var string[] What the viewer reads of a character (scene_validator::validate_characters()). */
    public const CHARACTER_KEYS = ['id', 'name', 'look', 'place', 'routine', 'dialogue', 'passing', 'directions', 'guide', 'leads',
        'nametag', 'tour'];

    /** @var string[] What is stored of a character and never sent; nor are the keys of the installed brains (host). */
    public const CHARACTER_KEYS_KEPT = ['persona', 'goal', 'ai'];

    /** @var string[] What the editor and the check of a room know of a scene's surroundings as stored: all of it is sent. */
    public const ENVIRONMENT_KEYS_STORED = ['type', 'preset', 'pack', 'room', 'file', 'shape', 'sky', 'bounds', 'lights',
        'northoffset', 'disc'];

    /** @var string[] File areas a scene may reference (mod_vrroom's own areas). */
    public const FILE_AREAS = ['models', 'media', 'environment', 'assets'];

    /**
     * The VR room activity a context belongs to.
     *
     * @param \context $context
     * @return int the activity id, or 0 outside a VR room module context
     */
    private static function vrroom_of(\context $context): int {
        if ($context->contextlevel !== CONTEXT_MODULE) {
            return 0;
        }
        $cm = get_coursemodule_from_id('vrroom', $context->instanceid, 0, false, IGNORE_MISSING);
        return $cm ? (int)$cm->instance : 0;
    }

    /**
     * Format a stored scene for the client.
     *
     * @param array $scene decoded vrroom-scene/1 document
     * @param \context $context context the content belongs to (filters and the default file URLs)
     * @param callable|null $fileurl function(array $ref): ?array returning ['url' => string, 'file' => ?\stored_file]
     *     for a reference, or null when the reference is unknown; null means mod_vrroom's areas in $context
     * @return array
     */
    public static function prepare_scene(array $scene, \context $context, ?callable $fileurl = null): array {
        $fileurl = $fileurl ?? self::default_fileurl($context);
        if (isset($scene['name'])) {
            $scene['name'] = self::plain((string)$scene['name'], $context);
        }
        if (isset($scene['environment']) && is_array($scene['environment'])) {
            $environment = $scene['environment'];
            unset($environment['variants']);
            if (isset($environment['file']) && is_array($environment['file'])) {
                $resolved = self::resolve($environment['file'], $fileurl);
                $environment['file'] = $resolved['ref'];
                if (($environment['type'] ?? '') === 'panorama' && $resolved['file'] instanceof \stored_file) {
                    $variants = [];
                    foreach (panorama::find_variants($resolved['file']) as $name => $variant) {
                        if ($variant instanceof \stored_file) {
                            $variants[$name] = self::stored_file_url($variant);
                        }
                    }
                    $environment['variants'] = (object)$variants;
                }
            }
            // What the server says of a room, and the addresses it names, are never the stored room's, whatever its type.
            $environment = array_diff_key($environment, array_flip(self::ENVIRONMENT_KEYS));
            if (($environment['type'] ?? '') === 'pack') {
                $environment = self::prepare_pack_environment($environment, self::vrroom_of($context));
            }
            // The activity's own role-play places (edited in the room editor) in place of the room's.
            if (isset($scene['roleplaces']) && is_array($scene['roleplaces']) && ($environment['type'] ?? '') !== 'panorama') {
                $environment['roleplay'] = \mod_vrroom\local\scene\roleplaces::to_pairs(
                    $scene['roleplaces'],
                    $environment['roleplay'] ?? [],
                    $context
                );
            }
            unset($scene['roleplaces']);
            $scene['environment'] = $environment;
        }
        foreach (['spawn', 'zones', 'interactables'] as $list) {
            if (empty($scene[$list]) || !is_array($scene[$list])) {
                continue;
            }
            foreach ($scene[$list] as $i => $item) {
                if (!is_array($item)) {
                    continue;
                }
                if (isset($item['name'])) {
                    $item['name'] = self::plain((string)$item['name'], $context);
                }
                if (isset($item['file']) && is_array($item['file'])) {
                    $item['file'] = self::resolve($item['file'], $fileurl)['ref'];
                }
                if (in_array($item['kind'] ?? '', ['text', 'paint'], true) && isset($item['text'])) {
                    $item['text'] = self::plain((string)$item['text'], $context);
                }
                if (isset($item['content']) && is_array($item['content'])) {
                    $item['content'] = self::prepare_content($item['content'], $context, $fileurl);
                }
                if (isset($item['alt']) && is_string($item['alt'])) {
                    $item['alt'] = self::plain($item['alt'], $context);
                }
                if ($list === 'interactables') {
                    if (is_array($item['handle'] ?? null)) {
                        // What its buttons say.
                        $item['handle'] = self::plain_names([$item['handle']], $context)[0];
                        if (is_array($item['handle']['stops'] ?? null)) {
                            $item['handle']['stops'] = self::plain_names($item['handle']['stops'], $context);
                        }
                    }
                    foreach (is_array($item['held'] ?? null) ? ['tips', 'shield', 'names'] : [] as $key) {
                        if (is_array($item['held'][$key] ?? null)) {
                            // A tip has its name beside its way; the others are names by what they name.
                            $item['held'][$key] = $key === 'tips' ? self::plain_names($item['held'][$key], $context) : array_map(
                                fn($name) => is_string($name) ? self::plain($name, $context) : $name,
                                $item['held'][$key]
                            );
                        }
                    }
                    if (is_string($item['button'] ?? null)) {
                        $item['button'] = self::plain($item['button'], $context);
                    }
                    if (is_array($item['line']['stops'] ?? null)) {
                        $item['line']['stops'] = self::plain_names($item['line']['stops'], $context);
                    }
                    $item = self::place_in_slot($item, $scene['environment']['slots'] ?? []);
                    if (($item['kind'] ?? '') === 'exhibit') {
                        $item = self::prepare_exhibit($item, $context);
                    }
                }
                $scene[$list][$i] = $item;
            }
        }
        if (is_array($scene['strikes']['places'] ?? null)) {
            $scene['strikes']['places'] = self::plain_names($scene['strikes']['places'], $context);
        }
        if (is_array($scene['gestures'] ?? null)) {
            foreach (self::plain_names($scene['gestures'], $context) as $i => $gesture) {
                if (is_array($gesture) && is_string($gesture['after'] ?? null)) {
                    $gesture['after'] = self::plain($gesture['after'], $context);
                }
                $scene['gestures'][$i] = $gesture;
            }
        }
        // The lanes: their names, and the words that come along them.
        foreach (is_array($scene['lanes'] ?? null) ? self::plain_names($scene['lanes'], $context) : [] as $i => $lane) {
            foreach (is_array($lane) && is_array($lane['things'] ?? null) ? $lane['things'] : [] as $k => $thing) {
                if (is_array($thing) && is_string($thing['text'] ?? null)) {
                    $lane['things'][$k]['text'] = self::plain($thing['text'], $context);
                }
            }
            $scene['lanes'][$i] = $lane;
        }
        // What the buttons of the shadow play say.
        $waynames = fn(array $names) => array_replace($names, array_map(
            fn($name) => is_string($name) ? self::plain($name, $context) : $name,
            array_intersect_key($names, array_flip(array_merge(...array_values(room_actions::SHADOW_WAYS))))
        ));
        if (is_array($scene['shadow']['hands'] ?? null)) {
            $scene['shadow']['hands'] = $waynames($scene['shadow']['hands']);
        }
        if (is_array($scene['shadow']['things'] ?? null)) {
            $scene['shadow']['things'] = array_map(
                fn($thing) => is_array($thing) ? $waynames($thing) : $thing,
                $scene['shadow']['things']
            );
        }
        // The room's own exhibits (contract C1), unless the teacher's saved copy of one is in the scene already.
        $scene = self::add_room_exhibits($scene, $context);
        // The scene's people, or its room's example people while it has none of its own (room_characters).
        $characters = \mod_vrroom\local\scene\room_characters::of($scene);
        if ($characters) {
            $scene['characters'] = self::prepare_characters($characters, $context);
        }
        // The things a student can carry in this room (DESIGN-carry-and-show): kept for the runtime, name and text as
        // plain text (the runtime fills {time:name} and escapes); malformed entries left out, the icon filled in.
        if (array_key_exists('items', $scene)) {
            $scene['items'] = self::prepare_items($scene, $context);
        }
        // Room labels (DESIGN-room-labels): text as plain text (the viewer draws it on a canvas and the list view sets
        // it as text), malformed entries and labels with no text left out, the size filled in.
        if (is_array($scene['places'] ?? null)) {
            foreach ($scene['places'] as $i => $place) {
                if (is_array($place) && isset($place['name'])) {
                    $scene['places'][$i]['name'] = self::plain((string)$place['name'], $context);
                }
            }
        }
        if (array_key_exists('labels', $scene)) {
            $scene['labels'] = self::prepare_labels($scene, $context);
        }
        // An empty object is "physical with the standard settings": decoded as an array, it would go out as a list.
        return instance_manager::physics_objects($scene);
    }

    /**
     * An exhibit for the viewer: its package's description (model address, parts, layers, time, texts in the user's
     * language), or missing when the activity may not use that package (another activity's, or deleted).
     *
     * @param array $item The exhibit item.
     * @param \context $context The activity's context.
     * @return array
     */
    private static function prepare_exhibit(array $item, \context $context): array {
        if (is_string($item['stuck'] ?? null)) {
            $item['stuck'] = self::plain($item['stuck'], $context);
        }
        // What is said to help with a goal: plain, as all that people say.
        foreach (is_array($item['goals'] ?? null) ? $item['goals'] : [] as $i => $goal) {
            if (is_string($goal['hint']['text'] ?? null)) {
                $item['goals'][$i]['hint']['text'] = self::plain($goal['hint']['text'], $context);
            }
        }
        $vrroomid = 0;
        if ($context instanceof \context_module) {
            $cm = get_coursemodule_from_id('vrroom', $context->instanceid);
            $vrroomid = $cm ? (int)$cm->instance : 0;
        }
        if (array_key_exists('builtin', $item)) {
            // A room's own exhibit: described by its simulation module, missing when this site does not have it.
            $described = is_string($item['builtin'])
                ? \mod_vrroom\local\packages\exhibit_view::describe_builtin($item['builtin'], $item['variant'] ?? null) : null;
            if (!$described) {
                $item['missing'] = true;
                unset($item['exhibit']);
                return $item;
            }
            $item['exhibit'] = $described;
            return $item;
        }
        $row = $vrroomid ? \mod_vrroom\local\packages\exhibit_view::package_of($item['package'] ?? null, $vrroomid) : null;
        if (!$row) {
            $item['missing'] = true;
            unset($item['exhibit']);
            return $item;
        }
        $item['exhibit'] = \mod_vrroom\local\packages\exhibit_view::describe($row);
        return $item;
    }

    /**
     * The exhibits a pack room carries itself ("exhibits" in its manifest, contract C1), as exhibit items: id
     * room-<module>, at the room's position and yaw. A scene that holds the teacher's saved copy (same builtin) keeps
     * it instead; a module this site lacks gives nothing.
     *
     * @param array $scene The scene, its interactables already prepared.
     * @param \context $context The activity's context.
     * @return array
     */
    private static function add_room_exhibits(array $scene, \context $context): array {
        $env = $scene['environment'] ?? null;
        if (!is_array($env) || ($env['type'] ?? '') !== 'pack' || !empty($env['missing'])) {
            return $scene;
        }
        $def = \mod_vrroom\local\scene\environment_registry::get_pack_room(
            (string)($env['pack'] ?? ''),
            (string)($env['room'] ?? ''),
            self::vrroom_of($context)
        );
        $exhibits = is_array($def['exhibits'] ?? null) ? $def['exhibits'] : [];
        if (!$exhibits) {
            return $scene;
        }
        $have = [];
        foreach ($scene['interactables'] ?? [] as $item) {
            if (is_array($item) && isset($item['builtin']) && is_string($item['builtin'])) {
                $have[$item['builtin']] = true;
            }
        }
        foreach ($exhibits as $exhibit) {
            $name = (string)($exhibit['builtin'] ?? '');
            if ($name === '' || isset($have[$name])) {
                continue;
            }
            $item = self::prepare_exhibit(self::room_exhibit_item($exhibit), $context);
            if (empty($item['missing'])) {
                $scene['interactables'][] = $item;
            }
        }
        return $scene;
    }

    /**
     * A room's own exhibit as the exhibit item the editor saves and the viewer shows (contract C1).
     *
     * @param array $exhibit {builtin, position, yaw} from the room's manifest.
     * @return array
     */
    public static function room_exhibit_item(array $exhibit): array {
        $name = (string)($exhibit['builtin'] ?? '');
        return ['id' => 'room-' . $name, 'kind' => 'exhibit', 'builtin' => $name,
            'name' => '', 'position' => array_map('floatval', $exhibit['position'] ?? [0, 0, 0]),
            'rotation' => [0.0, (float)($exhibit['yaw'] ?? 0), 0.0]];
    }

    /**
     * Characters for the viewer: their name and every line and reply as plain text (filters and multilang, as
     * station text); the persona and goal are not sent (they are for a later AI conversation, not the room).
     *
     * @param array $characters the scene's characters
     * @param \context $context the content's context
     * @return array
     */
    public static function prepare_characters(array $characters, \context $context): array {
        foreach ($characters as $i => $character) {
            if (!is_array($character)) {
                continue;
            }
            // Only what the viewer reads: not the persona and the goal, not what an AI is told (its plugin installed or not),
            // and not which module speaks for them, which only the server says (host::prepare_characters()).
            $character = array_intersect_key($character, array_flip(self::CHARACTER_KEYS));
            $character['name'] = self::plain((string)($character['name'] ?? ''), $context);
            if (array_key_exists('passing', $character)) {
                $character['passing'] = is_string($character['passing']) ? self::plain($character['passing'], $context) : '';
            }
            $lines = $character['dialogue']['lines'] ?? [];
            if (is_array($lines)) {
                foreach ($lines as $id => $line) {
                    if (!is_array($line)) {
                        continue;
                    }
                    $line['text'] = self::plain((string)($line['text'] ?? ''), $context);
                    if (is_array($line['glitch'] ?? null)) {
                        $line['glitch']['text'] = self::plain((string)($line['glitch']['text'] ?? ''), $context);
                    }
                    foreach ($line['replies'] ?? [] as $r => $reply) {
                        if (is_array($reply)) {
                            $line['replies'][$r]['text'] = self::plain((string)($reply['text'] ?? ''), $context);
                            if (is_string($reply['title'] ?? null)) {
                                $line['replies'][$r]['title'] = self::plain($reply['title'], $context);
                            }
                        }
                    }
                    $character['dialogue']['lines'][$id] = $line;
                }
            }
            $characters[$i] = $character;
        }
        return $characters;
    }

    /**
     * A scene's items for the runtime (DESIGN-carry-and-show §4): room_items::of() (malformed entries left out, the
     * icon filled in), each name and text as plain text (filters and multilang, as the characters' lines).
     *
     * @param array $scene the scene document
     * @param \context $context the content's context
     * @return array[] [{id, name, text, icon}]
     */
    public static function prepare_items(array $scene, \context $context): array {
        $items = [];
        foreach (\mod_vrroom\local\scene\room_items::of($scene) as $item) {
            $item['name'] = self::plain($item['name'], $context);
            $item['text'] = $item['text'] === '' ? '' : self::plain($item['text'], $context);
            $items[] = $item;
        }
        return $items;
    }

    /**
     * A scene's labels for the runtime: the text filtered to plain text, the size filled in, empty ones left out.
     *
     * @param array $scene the scene document
     * @param \context $context the content's context
     * @return array[] [{id, text, position, size}]
     */
    public static function prepare_labels(array $scene, \context $context): array {
        $labels = [];
        foreach (\mod_vrroom\local\scene\room_labels::of($scene) as $label) {
            $label['text'] = trim(self::plain($label['text'], $context));
            if ($label['text'] !== '') {
                $labels[] = $label;
            }
        }
        return $labels;
    }

    /**
     * Put a picture that names a slot of its room where the room has that slot now.
     *
     * The stored position, rotation and width are where the editor placed the picture last; the room's slot
     * wins, so a room update that moves a slot moves the picture too. A picture whose slot the room no
     * longer has stays where it was stored. A placed picture gets 'fitbox' ([width, height]: the viewer fits
     * it inside, keeping its shape) and 'slotkind'.
     *
     * @param array $item an interactable
     * @param mixed $slots the room's slots (environment 'slots')
     * @return array
     */
    public static function place_in_slot(array $item, $slots): array {
        if (($item['kind'] ?? '') !== 'image' || !is_string($item['slot'] ?? null) || !is_array($slots)) {
            return $item;
        }
        foreach ($slots as $slot) {
            if (is_array($slot) && ($slot['name'] ?? null) === $item['slot']) {
                $item['position'] = array_values($slot['position']);
                $item['rotation'] = [0.0, (float)$slot['yaw'], 0.0];
                $item['width'] = (float)$slot['size'][0];
                $item['fitbox'] = array_values($slot['size']);
                $item['slotkind'] = $slot['kind'];
                return $item;
            }
        }
        return $item;
    }

    /**
     * A vrroom-launch/1 preview config for a viewer embedded by another plugin (no attempt, no grade).
     *
     * Nothing is recorded: the session runs as a preview, with an empty graph, no questions, no
     * resume position and live sessions off.
     *
     * @param array $scenes decoded vrroom-scene/1 documents in room order (the first is the start room)
     * @param \context $context context the content belongs to
     * @param \stdClass $user the user viewing
     * @param callable|null $fileurl reference to URL callback, see prepare_scene()
     * @param array $extra optional 'uid' (int, sent as cmid: a stable id for the viewer root) and 'finishurl'
     * @return array
     */
    public static function standalone_config(
        array $scenes,
        \context $context,
        \stdClass $user,
        ?callable $fileurl,
        array $extra = []
    ): array {
        global $CFG;

        $prepared = [];
        foreach ($scenes as $scene) {
            if (is_array($scene)) {
                $prepared[] = self::prepare_scene($scene, $context, $fileurl);
            }
        }
        $graph = ['schema' => 'vrroom-graph/1', 'hidden' => [], 'objectives' => [], 'rules' => []];
        $result = (new evaluator($graph, []))->evaluate([]);
        $coursecontext = $context->get_course_context(false);
        $uid = (int)($extra['uid'] ?? 0);

        return [
            'schema' => config_builder::SCHEMA,
            'preview' => true,
            'standalone' => true,
            'testhooks' => config_builder::test_hooks(),
            'cmid' => $uid,
            'contextid' => (int)$context->id,
            'courseid' => $coursecontext ? (int)$coursecontext->instanceid : (int)SITEID,
            'userid' => (int)$user->id,
            'attemptid' => 0,
            'attemptnumber' => 0,
            'activityiri' => '',
            'actor' => [
                'objectType' => 'Agent',
                'account' => ['homePage' => $CFG->wwwroot, 'name' => (string)$user->id],
            ],
            'extbase' => iri::EXT_BASE,
            'verbs' => iri::VERBS,
            'maxbatch' => config_builder::get_maxbatch(),
            'startscene' => $prepared ? (string)($prepared[0]['id'] ?? '') : '',
            'scenes' => $prepared,
            'graph' => $graph,
            'hints' => (object)[],
            'state' => attempt_manager::build_state(0, 'preview', 0, $result, 0, 0),
            'events' => [],
            'questions' => [],
            'resume' => null,
            'finishurl' => (string)($extra['finishurl'] ?? ''),
            'questionmode' => ['mode' => 'once', 'retrypenalty' => 0],
            'look' => self::look($user),
            'live' => ['available' => false],
        ];
    }

    /**
     * The user's look preferences (mouse inversion, vertical lock), whether they dismissed the
     * controls guide and the headset's guide to the controllers, the pace they chose (walk, run or fly),
     * whether they chose the follow view (a step behind their own avatar) and whether what they say to an AI
     * character is sent by itself, as the launch config carries them.
     *
     * @param \stdClass $user
     * @return array
     */
    public static function look(\stdClass $user): array {
        return [
            'controlsseen' => (bool)get_user_preferences('mod_vrroom_controlsseen', 0, $user),
            'headsetseen' => (bool)get_user_preferences('mod_vrroom_headsetseen', 0, $user),
            'invertx' => (bool)get_user_preferences('mod_vrroom_invertx', 0, $user),
            'inverty' => (bool)get_user_preferences('mod_vrroom_inverty', 0, $user),
            'locky' => (bool)get_user_preferences('mod_vrroom_locky', 0, $user),
            'middlering' => (bool)get_user_preferences('mod_vrroom_middlering', 0, $user),
            'followview' => self::follow(get_user_preferences('mod_vrroom_followview', 0, $user)),
            'movement' => self::pace((string)get_user_preferences('mod_vrroom_movement', 'walk', $user)),
            'autosend' => (bool)get_user_preferences('mod_vrroom_autosend', 1, $user),
        ];
    }

    /**
     * A stored follow view choice as the viewer takes it: 0 off, 1 over the right shoulder, 2 over the left, 3 the whole
     * avatar from further back (0 for anything else).
     *
     * @param mixed $value The preference's value.
     * @return int
     */
    public static function follow($value): int {
        $value = (int)$value;
        return in_array($value, [1, 2, 3], true) ? $value : 0;
    }

    /**
     * A stored pace as the viewer takes it: 'walk', 'run', 'fly' or 'noclip' ('walk' for anything else).
     *
     * @param string $value The stored preference.
     * @return string
     */
    public static function pace(string $value): string {
        return in_array($value, ['walk', 'run', 'fly', 'noclip'], true) ? $value : 'walk';
    }

    /**
     * The default reference to URL callback: mod_vrroom's own areas in a context.
     *
     * @param \context $context
     * @return callable function(array $ref): ?array
     */
    public static function default_fileurl(\context $context): callable {
        return function (array $ref) use ($context): ?array {
            $area = (string)($ref['area'] ?? '');
            if (!in_array($area, self::FILE_AREAS, true) || !isset($ref['filename'])) {
                return null;
            }
            $filepath = (string)($ref['filepath'] ?? '/');
            $filepath = $filepath === '' ? '/' : $filepath;
            $itemid = (int)($ref['itemid'] ?? 0);
            $filename = (string)$ref['filename'];
            $url = \moodle_url::make_pluginfile_url($context->id, 'mod_vrroom', $area, $itemid, $filepath, $filename)
                ->out(false);
            $file = get_file_storage()->get_file($context->id, 'mod_vrroom', $area, $itemid, $filepath, $filename);
            return ['url' => $url, 'file' => $file ?: null];
        };
    }

    /**
     * The pluginfile URL of a stored file.
     *
     * @param \stored_file $file
     * @return string
     */
    public static function stored_file_url(\stored_file $file): string {
        return \moodle_url::make_pluginfile_url(
            $file->get_contextid(),
            $file->get_component(),
            $file->get_filearea(),
            $file->get_itemid(),
            $file->get_filepath(),
            $file->get_filename()
        )->out(false);
    }

    /**
     * The media kind of a hotspot media file: image, audio or video.
     *
     * @param string $mimetype the file's mimetype ('' when not known)
     * @param string $filename the file name, used when there is no mimetype
     * @return string
     */
    public static function media_kind(string $mimetype, string $filename = ''): string {
        if ($mimetype === '' && $filename !== '') {
            $mimetype = (string)mimeinfo('type', $filename);
        }
        if (str_starts_with($mimetype, 'audio/')) {
            return 'audio';
        }
        if (str_starts_with($mimetype, 'video/')) {
            return 'video';
        }
        return 'image';
    }

    /**
     * Add the URL to a reference through the callback.
     *
     * @param array $ref file reference
     * @param callable $fileurl see prepare_scene()
     * @return array ['ref' => the reference with url (or without, when unknown), 'file' => ?\stored_file]
     */
    private static function resolve(array $ref, callable $fileurl): array {
        unset($ref['url']);
        $found = $fileurl($ref);
        if (!is_array($found) || !isset($found['url'])) {
            return ['ref' => $ref, 'file' => null];
        }
        $ref['url'] = (string)$found['url'];
        $file = $found['file'] ?? null;
        return ['ref' => $ref, 'file' => $file instanceof \stored_file ? $file : null];
    }

    /**
     * Add the model URL, room name and credit of a room from a room pack, or mark it missing.
     *
     * The viewer falls back to a plain hall sized from the stored bounds when there is no URL. A room
     * with a walk mesh also gets 'walk' (its URL), 'levels' (key, display name, y, optional start) and
     * 'links' (teleport pads: from, to, yaw) when it has any, and 'view' (position, look), 'ambient' (url,
     * gain), 'thunder' (as ambient), 'env' (image URL or colours), 'roleplay' (spots with display-text roles) and 'slides' (poles
     * down to the floor below) when given. A block without its own 'sky' or 'lights' gets the room's.
     *
     * @param array $environment environment block of type 'pack'
     * @param int $vrroomid the activity showing the room: another activity's uploaded package counts as missing
     * @return array
     */
    private static function prepare_pack_environment(array $environment, int $vrroomid): array {
        $def = null;
        if (is_string($environment['pack'] ?? null) && is_string($environment['room'] ?? null)) {
            $def = environment_registry::get_pack_room($environment['pack'], $environment['room'], $vrroomid);
        }
        if ($def === null) {
            $environment['missing'] = true;
            return $environment;
        }
        $environment['url'] = $def['url'];
        // A scene that names the room without its sky or lights (a script's or a hand-made document's bare reference)
        // gets the room's own: the viewer lights a room only from the scene's block, and its defaults are dim. A
        // scene's own sky or lights, even an empty list, are kept as stored.
        foreach (['sky', 'lights'] as $key) {
            if (!array_key_exists($key, $environment) && array_key_exists($key, $def)) {
                $environment[$key] = $def[$key];
            }
        }
        // The room's own current walkable area (a room that grew since the activity stored it).
        if (is_array($def['bounds'] ?? null)) {
            $environment['bounds'] = $def['bounds'];
        }
        $environment['roomname'] = $def['name'];
        $environment['credit'] = environment_registry::credit_line($def);
        // The picture shown blurred behind the loading bar while the room downloads.
        $environment['previewurl'] = environment_registry::preview_url($def);
        if (!empty($def['walkurl'])) {
            $environment['walk'] = $def['walkurl'];
        }
        if (!empty($def['levels'])) {
            $environment['levels'] = $def['levels'];
        }
        // Creatures (the cat) and the uncut floor they walk on.
        if (!empty($def['creatures'])) {
            $environment['creatures'] = $def['creatures'];
            if (!empty($def['floorurl'])) {
                $environment['floor'] = $def['floorurl'];
            }
        }
        if (!empty($def['links'])) {
            $environment['links'] = $def['links'];
        }
        // Optional keys: opening view, room sound, environment map (URL or colours), role-play spots, slides,
        // picture slots, seats, lecterns, the walk mesh's cut-back; how one flies there, a fly-only room, its keep-out
        // spheres and the named places of house rules and cut scenes (cameras, doors, spots); its times of day, the parts a
        // meter drives and its props and figures (room_looks); its live text screens (room_screens).
        foreach (
            ['view', 'ambient', 'thunder', 'env', 'roleplay', 'slides', 'slots', 'seats', 'lecterns', 'walkclear', 'stages',
                'stairs', 'flight', 'movement', 'keepout', 'places', 'moods', 'parts', 'props', 'figures', 'screens',
                'weathers'] as $key
        ) {
            if (!empty($def[$key])) {
                $environment[$key] = $def[$key];
            }
        }
        // The room's sun or moon, unless the scene has its own or none (sky_disc).
        if (!empty($def['disc']) && !array_key_exists('disc', $environment)) {
            $environment['disc'] = $def['disc'];
        }
        return $environment;
    }

    /**
     * Format hotspot content: html from text/textformat, plain title, media file URLs and kinds.
     *
     * @param array $content hotspot content
     * @param \context $context context the content belongs to
     * @param callable|null $fileurl see prepare_scene(); null for mod_vrroom's areas in $context
     * @return array
     */
    public static function prepare_content(array $content, \context $context, ?callable $fileurl = null): array {
        $fileurl = $fileurl ?? self::default_fileurl($context);
        $format = isset($content['textformat']) ? (string)$content['textformat'] : (string)FORMAT_HTML;
        $content['html'] = format_text((string)($content['text'] ?? ''), $format, ['context' => $context]);
        unset($content['text']);
        if (isset($content['title'])) {
            $content['title'] = self::plain((string)$content['title'], $context);
        }
        if (!empty($content['media']) && is_array($content['media'])) {
            foreach ($content['media'] as $i => $media) {
                if (is_array($media) && isset($media['area'])) {
                    unset($media['kind']);
                    $resolved = self::resolve($media, $fileurl);
                    $media = $resolved['ref'];
                    $media['kind'] = self::kind_of($resolved['file'], (string)($media['filename'] ?? ''));
                    $content['media'][$i] = $media;
                } else if (is_array($media) && isset($media['file']) && is_array($media['file'])) {
                    $resolved = self::resolve($media['file'], $fileurl);
                    $media['file'] = $resolved['ref'];
                    $media['kind'] = self::kind_of($resolved['file'], (string)($media['file']['filename'] ?? ''));
                    $content['media'][$i] = $media;
                }
            }
        }
        return $content;
    }

    /**
     * Add a URL to a file reference through the callback (the reference is returned without one when unknown).
     *
     * @param array $ref ['area', 'itemid', 'filepath', 'filename']
     * @param \context $context context of the default callback
     * @param callable|null $fileurl see prepare_scene()
     * @return array
     */
    public static function file_ref(array $ref, \context $context, ?callable $fileurl = null): array {
        return self::resolve($ref, $fileurl ?? self::default_fileurl($context))['ref'];
    }

    /**
     * A list of things with their names as plain-text labels.
     *
     * @param array $things The things.
     * @param \context $context
     * @return array
     */
    private static function plain_names(array $things, \context $context): array {
        foreach ($things as $i => $thing) {
            if (is_array($thing) && isset($thing['name']) && is_string($thing['name'])) {
                $things[$i]['name'] = self::plain($thing['name'], $context);
            }
        }
        return $things;
    }

    /**
     * A plain-text label: filtered, tags stripped, entities decoded (client templates escape it).
     *
     * @param string $text
     * @param \context $context
     * @return string
     */
    public static function plain(string $text, \context $context): string {
        return html_entity_decode(
            strip_tags(format_string($text, true, ['context' => $context, 'escape' => false])),
            ENT_QUOTES | ENT_HTML5,
            'UTF-8'
        );
    }

    /**
     * The media kind of a resolved file.
     *
     * @param \stored_file|null $file the stored file, when the callback found one
     * @param string $filename the reference's file name
     * @return string image, audio or video
     */
    private static function kind_of(?\stored_file $file, string $filename): string {
        return self::media_kind($file ? (string)$file->get_mimetype() : '', $filename);
    }
}
