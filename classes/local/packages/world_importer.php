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
use mod_vrroom\local\graph\common_meters;
use mod_vrroom\local\graph\graph_validator;
use mod_vrroom\local\graph\shuffles;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\live_settings;
use mod_vrroom\local\panorama;
use mod_vrroom\local\questions\slots;
use mod_vrroom\local\scene\environment_registry;
use mod_vrroom\local\scene\id_paths;
use mod_vrroom\local\scene\room_actions;
use mod_vrroom\local\scene\room_strikes;
use mod_vrroom\local\scene\scene_validator;
use mod_vrroom\local\template\compiled_activity;

/**
 * Make a world package (world_reader) part of an activity: one activity with one scene per room.
 *
 * Each room with files becomes one of the activity's own room packages (package_store, as an uploaded room file does)
 * and one scene in that room; each link of world.json becomes a portal standing at its "at" in the room it leaves,
 * leading to its "arrive" in the room it leads to. A room's scene document, when the world has one, is that room's
 * scene (its props, physical things, plates, doors, characters, zones); the world's task graph, when it has one,
 * becomes the activity's. The editor files the scenes use (files/) become the activity's own editor
 * files, each checked as the room editor's upload checks it, and the scenes' references point at them; the exhibits
 * they place (exhibits/) become the activity's own exhibit packages.
 *
 * Ids are made to fit the activity: a scene id or an id of a start point, zone, prop, object, character or role-play
 * place already used (by the activity, or by an earlier room of the world) is renamed, and so is an objective, rule or
 * meter id of the task graph the activity's graph already has; everything that names it follows, at every place
 * id_paths lists (portals, plates, doors, house rules, the conditions of house rules, dialogue starts and screens, the
 * task graph). A condition that waits on a course activity ({activity: cmid}) names an activity of the course the world
 * came from: it is kept, and one notice lists them to be chosen again.
 *
 * Questions are never carried: an answer-question objective keeps its slot with no question chosen (one notice lists
 * those tasks), and nothing is ever created in a question bank. A file a scene names that neither the world nor the
 * activity holds refuses the import; an exhibit the world does not carry is the activity's own, or a site library
 * exhibit copied into the activity (as the room editor does), or else it is left out with a notice, and refuses the
 * import only when a task depends on it; a task naming anything else that is missing refuses the import, naming the task
 * and the thing (check()).
 *
 * With its settings asked for (replace only), the world's settings.json becomes the activity's settings
 * (apply_settings()).
 *
 * Two ways in: replace (the activity's rooms and tasks become the world's: a new activity, refused once students have
 * attempts) or add (the world's rooms are added after the activity's, its tasks after the activity's tasks, the
 * activity's questions kept).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class world_importer {
    /** @var string[] The lists of a scene whose objects have ids (all unique in a room; most across rooms too). */
    public const ID_LISTS = ['spawn', 'zones', 'props', 'interactables', 'characters', 'roleplaces', 'gestures',
        'lanes'];

    /** @var string The id given to the start point of a room the world gives no scene document. */
    public const START_ID = 'start';

    /** @var float Width of a portal made from a link (m), as the room editor makes one. */
    public const PORTAL_WIDTH = 1.2;

    /** @var float Height of a portal made from a link (m), as the room editor makes one. */
    public const PORTAL_HEIGHT = 2.2;

    /** @var int Seconds to wait for the activity's editor lock. */
    private const LOCK_TIMEOUT = 10;

    /** @var array Errors so far: [{file, key, message}]. */
    private array $errors = [];

    /** @var array Advice so far: [{file, key, message}]. */
    private array $warnings = [];

    /** @var array Ids in use in the activity (and the rooms added so far): [id => true]. */
    private array $usedids = [];

    /** @var array Scene ids in use: [id => true]. */
    private array $usedscenes = [];

    /** @var array Per room, its renamed ids: [room id => [old => new]]. */
    private array $renamed = [];

    /** @var array The first renaming of each old id, for the task graph (which names ids without a room): [old => new]. */
    private array $global = [];

    /** @var array Ids of the world kept as they were (the task graph names these, not a later room's renaming). */
    private array $keptworld = [];

    /** @var array Per room, its scene id in the world's scene document (or '' when it has none): [room id => id]. */
    private array $docscene = [];

    /** @var array Per room, its new scene id: [room id => id]. */
    private array $sceneof = [];

    /** @var array The world's exhibits kept: [pkg<n> in the world => pkg<id> of the activity's copy]. */
    private array $exhibitmap = [];

    /** @var array The world's editor files kept: [files/... path => the stored copy's file reference]. */
    private array $filemap = [];

    /** @var \stored_file[] The editor files kept, with their smaller copies (removed again when the import fails). */
    private array $storedfiles = [];

    /** @var int[] Exhibit packages copied from the site library for this import (removed again when it fails). */
    private array $copies = [];

    /** @var array Exhibits left out (placed in a room, not in the world): [item id => its name]. */
    private array $leftout = [];

    /** @var array Per room, every id of its objects and what it is now: [room id => [old => new]]. */
    private array $roomids = [];

    /** @var array Per room, its characters' ids and what each is now: [room id => [old => new]]. */
    private array $characterids = [];

    /** @var array The world's objective ids and what each is now: [old => new]. */
    private array $objectiveids = [];

    /** @var array The world's task graph rule ids and what each is now: [old => new]. */
    private array $ruleids = [];

    /** @var array The world's meter ids and what each is now: [old => new]. */
    private array $meterids = [];

    /** @var array The ids of the world's random orders and what each is now: [old => new]. */
    private array $shuffleids = [];

    /** @var array[] The activity's meters that the world fills too, as they become: [id => meter]. */
    private array $joined = [];

    /** @var string[] The hint ids of the activity's graph (add mode). */
    private array $existinghints = [];

    /** @var int[] Course module ids the world's conditions wait on (another course's): [cmid => cmid]. */
    private array $activities = [];

    /**
     * Read a world package and make it part of an activity.
     *
     * @param string $zip The uploaded file.
     * @param \stdClass $vrroom The activity's row (its id is used; the row is read again under the lock).
     * @param \context_module $context The activity's context.
     * @param int $userid Who uploads it.
     * @param bool $replace True: the activity's rooms and tasks become the world's; false: the world's are added.
     * @param string $licence The site licence chosen for its rooms (licences::FROM_PACKAGE: as each room states).
     * @param bool $applysettings With $replace: the world's settings (settings.json: description, live rooms, clock and
     *     time pressure, failing, completion by tasks) become the activity's. Never in add mode.
     * @return array {ok: bool, errors: [{file, key, message}], warnings: [{file, key, message}],
     *     scenes: [room id => scene id], packages: [room id => package row id]}
     */
    public static function import(
        string $zip,
        \stdClass $vrroom,
        \context_module $context,
        int $userid,
        bool $replace,
        string $licence = licences::FROM_PACKAGE,
        bool $applysettings = false
    ): array {
        $read = world_reader::read($zip, make_request_directory());
        if (!$read['ok']) {
            return ['ok' => false, 'errors' => $read['errors'], 'warnings' => $read['warnings'], 'scenes' => [],
                'packages' => []];
        }
        $importer = new self();
        // What reading the world left out is told with what importing it left out.
        $importer->warnings = $read['warnings'];
        return $importer->run($read, $vrroom, $context, $userid, $replace, $licence, $replace && $applysettings);
    }

    /**
     * As import(), throwing the refusal (packagerefused, every reason listed) instead of returning it: for the activity
     * form, whose save must fail whole.
     *
     * @param string $zip The uploaded file.
     * @param \stdClass $vrroom The activity's row.
     * @param \context_module $context The activity's context.
     * @param int $userid Who uploads it.
     * @param bool $replace See import().
     * @param string $licence See import().
     * @return array import()'s result (ok)
     * @throws \moodle_exception packagerefused
     */
    public static function import_or_throw(
        string $zip,
        \stdClass $vrroom,
        \context_module $context,
        int $userid,
        bool $replace,
        string $licence = licences::FROM_PACKAGE
    ): array {
        $result = self::import($zip, $vrroom, $context, $userid, $replace, $licence);
        if (!$result['ok']) {
            throw new \moodle_exception('packagerefused', 'mod_vrroom', '', package_form::describe($result['errors']));
        }
        return $result;
    }

    /**
     * The import, under the activity's editor lock (a room editor save and an import never interleave).
     *
     * @param array $read world_reader::read()'s result, ok.
     * @param \stdClass $vrroom The activity's row.
     * @param \context_module $context The activity's context.
     * @param int $userid Who uploads it.
     * @param bool $replace See import().
     * @param string $licence See import().
     * @param bool $applysettings Whether the world's settings become the activity's (replace only).
     * @return array See import().
     */
    private function run(
        array $read,
        \stdClass $vrroom,
        \context_module $context,
        int $userid,
        bool $replace,
        string $licence,
        bool $applysettings = false
    ): array {
        global $DB;
        $lock = \core\lock\lock_config::get_lock_factory('mod_vrroom')->get_lock('editor_' . (int)$vrroom->id, self::LOCK_TIMEOUT);
        if (!$lock) {
            throw new \moodle_exception('erroreditorconflict', 'mod_vrroom');
        }
        $stored = [];
        $settingsapplied = false;
        try {
            $fresh = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
            if ($replace && instance_manager::has_attempts((int)$fresh->id)) {
                $this->fail('', '', get_string('worldhasattempts', 'mod_vrroom'));
                return $this->result([], []);
            }
            $existing = $replace ? [] : instance_manager::get_scenes((int)$fresh->id);
            $graph = $replace ? null : json_decode((string)$fresh->graphjson, true);
            $graph = is_array($graph) && $graph !== [] ? $graph : self::empty_graph();
            $bindings = [];
            if (!$replace) {
                foreach (slots::get_slots((int)$fresh->id, $context) as $slot) {
                    $bindings[] = ['slot' => (int)$slot->slot, 'questionbankentryid' => (int)$slot->questionbankentryid,
                        'maxmark' => (float)$slot->maxmark, 'objectiveid' => (string)$slot->objectiveid];
                }
            }
            foreach ($existing as $scene) {
                $this->note_used($scene);
            }
            try {
                // 1. The rooms, as the activity's own room packages.
                foreach ($read['rooms'] as $roomid => $room) {
                    if ($room !== null) {
                        $stored[$roomid] = package_store::keep_checked(
                            $room['read'],
                            $room['zip'],
                            (int)$fresh->id,
                            $userid,
                            $context,
                            $licence
                        );
                    }
                }
                // The exhibits the rooms place, as the activity's own exhibit packages.
                foreach ($read['exhibits'] as $key => $exhibit) {
                    $stored['exhibit:' . $key] = package_store::keep_checked(
                        $exhibit['read'],
                        $exhibit['zip'],
                        (int)$fresh->id,
                        $userid,
                        $context,
                        $licence
                    );
                    $this->exhibitmap[$key] = environment_registry::PACKAGE_PREFIX . $stored['exhibit:' . $key];
                }
                // The editor files the rooms use, each checked as the room editor's own upload checks it.
                $this->store_files($read, $context, $userid);
                // 2. A scene per room, the portals, the tasks (the task graph's new ids first: the rooms' conditions name
                // its objectives).
                $this->graph_ids($read['graph'], $graph);
                $scenes = $this->scenes($read, $stored, $context, (int)$fresh->id);
                $slotoffset = self::max_slot($graph, $bindings);
                if ($read['graph'] !== null) {
                    $graph = $this->merge_graph($graph, $this->world_graph($read['graph'], $slotoffset));
                }
                if ($this->activities) {
                    $this->advise('', '', get_string('worldactivitiesfrom', 'mod_vrroom', implode(', ', $this->activities)));
                }
                foreach ($scenes as $i => $scene) {
                    $scenes[$i] = $this->offset_questions($scene, $slotoffset);
                }
                $all = array_merge($existing, $scenes);
                // 3. Checked whole, as the room editor checks a save.
                if (!$this->errors) {
                    $before = instance_manager::get_scenes((int)$fresh->id);
                    $questiontasks = self::question_tasks($read['graph']);
                    $this->check($all, $graph, $bindings, $context, $questiontasks, $before, (int)$vrroom->id);
                }
                if ($this->errors) {
                    $this->forget($stored, $context);
                    return $this->result([], []);
                }
                // 4. Stored.
                $transaction = $DB->start_delegated_transaction();
                try {
                    $versionbefore = (int)$fresh->graphversion;
                    $version = instance_manager::apply_compiled($fresh, $context, new compiled_activity($all, $graph, $bindings));
                    // The room is now the world's, not the template's: the template no longer rebuilds it.
                    $now = time();
                    $customised = (int)($fresh->customised ?? 0) > 0 ? (int)$fresh->customised : $now;
                    $DB->set_field('vrroom', 'customised', $customised, ['id' => $fresh->id]);
                    $DB->set_field('vrroom', 'timemodified', $now, ['id' => $fresh->id]);
                    $settingsapplied = $applysettings && $this->apply_settings($fresh, $read['settings'] ?? []);
                    $transaction->allow_commit();
                } catch (\Throwable $e) {
                    $transaction->rollback($e);
                }
            } catch (\Throwable $e) {
                // Inside another transaction (the activity form's save) the rows and files go back with it; on their
                // own they are removed here, never hiding the first failure.
                if (!$DB->is_transaction_started()) {
                    try {
                        $this->forget($stored, $context);
                    } catch (\Throwable $ignored) {
                        debugging('A world import could not remove its rooms after failing: ' . $ignored->getMessage());
                    }
                }
                throw $e;
            }
        } finally {
            $lock->release();
        }
        if (!empty($settingsapplied)) {
            // The course page and completion read the description and the completion rule from the course cache.
            rebuild_course_cache((int)$fresh->course, true);
        }
        \mod_vrroom\event\scene_updated::create([
            'objectid' => $fresh->id,
            'context' => $context,
            'other' => ['scenecount' => count($all)],
        ])->trigger();
        if ($version !== $versionbefore) {
            $graphid = (int)$DB->get_field('vrroom_graphs', 'id', ['vrroomid' => $fresh->id, 'version' => $version], MUST_EXIST);
            \mod_vrroom\event\graph_updated::create([
                'objectid' => $graphid,
                'context' => $context,
                'other' => ['vrroomid' => (int)$fresh->id, 'version' => $version],
            ])->trigger();
        }
        return $this->result($this->sceneof, $stored);
    }

    /**
     * The result of an import.
     *
     * @param array $scenes [room id => scene id]
     * @param array $packages [room id => package row id]
     * @return array See import().
     */
    private function result(array $scenes, array $packages): array {
        return ['ok' => !$this->errors, 'errors' => $this->errors, 'warnings' => $this->warnings,
            'scenes' => $this->errors ? [] : $scenes, 'packages' => $this->errors ? [] : $packages];
    }

    /**
     * Note a failure.
     *
     * @param string $file The file in the world ('' for the world itself).
     * @param string $key The key concerned ('' when none).
     * @param string $message What is wrong.
     */
    private function fail(string $file, string $key, string $message): void {
        $this->errors[] = ['file' => $file, 'key' => $key, 'message' => $message];
    }

    /**
     * Note what was left out or is worth knowing.
     *
     * @param string $file The file in the world.
     * @param string $key The key concerned ('' when none).
     * @param string $message What to say.
     */
    private function advise(string $file, string $key, string $message): void {
        $this->warnings[] = ['file' => $file, 'key' => $key, 'message' => $message];
    }

    /**
     * Remove the room and exhibit packages and the editor files kept by an import that then failed (by the activity's
     * context: inside add_instance() the activity cannot be looked up yet).
     *
     * @param array $stored [room id => package row id]
     * @param \context_module $context The activity's context.
     */
    private function forget(array $stored, \context_module $context): void {
        global $DB;
        $fs = get_file_storage();
        foreach ($stored as $id) {
            $fs->delete_area_files($context->id, 'mod_vrroom', package_store::ACTIVITY_AREA, $id);
            $DB->delete_records('vrroom_packages', ['id' => $id]);
        }
        foreach ($this->copies as $id) {
            $fs->delete_area_files($context->id, 'mod_vrroom', package_store::ACTIVITY_AREA, $id);
            $DB->delete_records('vrroom_packages', ['id' => $id]);
        }
        // Only the files this import stored: an item id is never emptied whole, so that a room editor upload that
        // happened meanwhile is never touched.
        foreach ($this->storedfiles as $file) {
            panorama::delete_variants($file);
            $file->delete();
        }
        if ($stored || $this->copies) {
            environment_registry::reset_caches();
        }
    }

    /**
     * An empty task graph.
     *
     * @return array
     */
    private static function empty_graph(): array {
        return ['schema' => graph_validator::SCHEMA, 'hidden' => [], 'objectives' => [], 'rules' => []];
    }

    /**
     * Note a scene's ids as used.
     *
     * @param array $scene The scene.
     */
    private function note_used(array $scene): void {
        if (is_string($scene['id'] ?? null)) {
            $this->usedscenes[$scene['id']] = true;
        }
        foreach (self::ID_LISTS as $list) {
            foreach (is_array($scene[$list] ?? null) ? $scene[$list] : [] as $object) {
                if (is_array($object) && is_string($object['id'] ?? null)) {
                    $this->usedids[$object['id']] = true;
                }
            }
        }
        foreach (array_keys(room_strikes::places($scene)) as $id) {
            $this->usedids[$id] = true;
        }
        if (is_string($scene['shadow']['id'] ?? null)) {
            $this->usedids[$scene['shadow']['id']] = true;
        }
    }

    /**
     * Note the id something of a room of the world has here.
     *
     * @param string $roomid The room.
     * @param string $old Its id in the world.
     * @param string $new Its id here.
     */
    private function note_id(string $roomid, string $old, string $new): void {
        if ($new !== $old) {
            $this->renamed[$roomid][$old] = $new;
            // The graph names the first room's: kept as it was, or its first renaming.
            if (!isset($this->keptworld[$old])) {
                $this->global[$old] = $this->global[$old] ?? $new;
            }
        } else {
            $this->keptworld[$old] = true;
        }
        $this->roomids[$roomid][$old] = $new;
        $this->usedids[$new] = true;
    }

    /**
     * An id not used yet: the id itself when it is free, else the id with -2, -3 ... (shortened to fit).
     *
     * @param string $id The id wanted.
     * @param array $used [id => true]
     * @param int $max The longest id allowed.
     * @return string
     */
    private static function free_id(string $id, array $used, int $max = 64): string {
        if (!isset($used[$id]) && strlen($id) <= $max && preg_match(scene_validator::ID_PATTERN, $id) === 1) {
            return $id;
        }
        $base = substr(preg_replace('/[^A-Za-z0-9_-]/', '-', $id), 0, $max - 6) ?: 'id';
        for ($n = 2;; $n++) {
            $candidate = "{$base}-{$n}";
            if (!isset($used[$candidate])) {
                return $candidate;
            }
        }
    }

    /**
     * The world's rooms as scenes, in the world's order with its start room first; the portals of its links added.
     *
     * @param array $read world_reader::read()'s result.
     * @param array $stored [room id => package row id]
     * @param \context_module $context The activity's context.
     * @param int $vrroomid The activity.
     * @return array[] The scenes.
     */
    private function scenes(array $read, array $stored, \context_module $context, int $vrroomid): array {
        $titles = array_column($read['world']['rooms'], 'title', 'id');
        $order = array_keys($titles);
        $start = $read['world']['start'];
        $order = array_values(array_unique(array_merge([$start], $order)));

        // Pass 1: each room's scene, its surroundings and its own ids.
        $scenes = [];
        foreach ($order as $roomid) {
            $doc = $read['scenes'][$roomid] ?? null;
            $def = null;
            if (isset($stored[$roomid])) {
                $packageid = (string)$read['rooms'][$roomid]['read']['package']['id'];
                $def = environment_registry::get_pack_room(environment_registry::PACKAGE_PREFIX . $stored[$roomid], $packageid);
                if ($def === null) {
                    $this->fail("rooms/{$roomid}/", '', get_string('worldroomnotadded', 'mod_vrroom'));
                    continue;
                }
            }
            $scene = $doc !== null ? editor_manager::strip_runtime_keys($doc) : $this->default_scene($titles[$roomid], $def);
            if ($scene === null) {
                continue;
            }
            if ($def !== null) {
                $scene['environment'] = self::surroundings($scene['environment'] ?? null, $def);
            }
            if (!is_string($scene['name'] ?? null) || trim($scene['name']) === '') {
                $scene['name'] = $titles[$roomid];
            }
            $this->docscene[$roomid] = $doc !== null ? (string)$scene['id'] : '';
            $sceneid = (string)($scene['id'] ?? '');
            if ($doc === null || isset($this->usedscenes[$sceneid])) {
                $sceneid = strtolower(\core\uuid::generate());
            }
            $scene['id'] = $sceneid;
            $this->usedscenes[$sceneid] = true;
            $this->sceneof[$roomid] = $sceneid;
            $this->renamed[$roomid] = [];
            $this->roomids[$roomid] = [];
            $this->characterids[$roomid] = [];
            $casters = room_actions::casters($scene);
            foreach (self::ID_LISTS as $list) {
                if (!is_array($scene[$list] ?? null)) {
                    continue;
                }
                foreach ($scene[$list] as $k => $object) {
                    if (!is_array($object) || !is_string($object['id'] ?? null)) {
                        continue;
                    }
                    $old = $object['id'];
                    $most = room_actions::max_id($object);
                    // The id of what its shadow does holds its own and the shadow play's.
                    $most = isset($casters[$old]) ? min($most, room_actions::SHADOW_THING_ID) : $most;
                    $new = self::free_id($old, $this->usedids, $most);
                    $scene[$list][$k]['id'] = $new;
                    $this->note_id($roomid, $old, $new);
                    if ($list === 'characters') {
                        $this->characterids[$roomid][$old] = $new;
                    }
                }
            }
            // The places that draw lightning (room_strikes): a list one level down, its ids shorter.
            foreach (is_array($scene['strikes']['places'] ?? null) ? $scene['strikes']['places'] : [] as $k => $place) {
                if (is_array($place) && is_string($place['id'] ?? null)) {
                    $new = self::free_id($place['id'], $this->usedids, room_strikes::MAX_ID);
                    $scene['strikes']['places'][$k]['id'] = $new;
                    $this->note_id($roomid, $place['id'], $new);
                }
            }
            // The shadow play: what is done there has an id of two, the play's own and the thing's.
            if (is_string($scene['shadow']['id'] ?? null)) {
                $old = $scene['shadow']['id'];
                $new = self::free_id($old, $this->usedids, room_actions::SHADOW_ID);
                $scene['shadow']['id'] = $new;
                $this->note_id($roomid, $old, $new);
                foreach ($casters as $id => $caster) {
                    $thing = $id === 'hands' ? $id : ($this->renamed[$roomid][$id] ?? $id);
                    foreach (array_merge(array_keys($caster['ways']), ['off']) as $way) {
                        $this->note_id($roomid, "{$old}-{$id}-{$way}", "{$new}-{$thing}-{$way}");
                    }
                }
            }
            $scenes[$roomid] = $scene;
        }
        if ($this->errors) {
            return [];
        }

        // Pass 2: what each room names, and what the world cannot carry.
        foreach ($scenes as $roomid => $scene) {
            $scenes[$roomid] = $this->references($roomid, $this->carried($roomid, $scene, $context, $vrroomid));
        }
        if ($this->errors) {
            return [];
        }

        // Pass 3: a portal at each link.
        foreach ($read['world']['links'] as $i => $link) {
            if (!isset($scenes[$link['from']], $scenes[$link['to']])) {
                continue;
            }
            $this->link($i, $link, $scenes, $titles);
        }
        return array_values($scenes);
    }

    /**
     * The scene of a room the world gives no scene document: the room with its own start point, empty.
     *
     * @param string $title The room's title.
     * @param array|null $def The room (environment_registry definition).
     * @return array|null
     */
    private function default_scene(string $title, ?array $def): ?array {
        if ($def === null) {
            return null;
        }
        $position = array_map(fn($v) => round((float)$v, 3), array_values($def['spawn']['position'] ?? [0, 0, 0]));
        return [
            'schema' => scene_validator::SCHEMA,
            'id' => '',
            'name' => $title,
            'environment' => $def['environment'],
            'spawn' => [['id' => self::START_ID, 'position' => $position, 'yaw' => (float)($def['spawn']['yaw'] ?? 0)]],
            'zones' => [],
            'props' => [],
            'interactables' => [],
        ];
    }

    /**
     * A room's surroundings: always the world's own copy of the room (its package, now the activity's); a scene
     * document that already had a room keeps its sky, its sun or moon, its lights and walkable bounds.
     *
     * @param mixed $environment The scene document's environment.
     * @param array $def The room kept from the world.
     * @return array
     */
    private static function surroundings($environment, array $def): array {
        $kept = $def['environment'];
        if (is_array($environment) && ($environment['type'] ?? null) === 'pack') {
            foreach (['sky', 'lights', 'bounds', 'disc'] as $key) {
                if (array_key_exists($key, $environment)) {
                    $kept[$key] = $environment[$key];
                }
            }
        }
        return $kept;
    }

    /**
     * Keep the editor files the world carries: each stored as one of the activity's editor files (a new item id of the
     * assets area, as a room editor upload is) and checked exactly as the room editor's upload checks it
     * (asset_upload): its type by its name, a model with editor_manager::is_glb() (glb_problem() says why), a 360° photo
     * with panorama::check() (and its smaller copies made). No other limit.
     *
     * @param array $read world_reader::read()'s result.
     * @param \context_module $context The activity's context.
     * @param int $userid Who uploads it.
     */
    private function store_files(array $read, \context_module $context, int $userid): void {
        if (!$read['files']) {
            return;
        }
        $models = [];
        $panoramas = [];
        foreach ($read['scenes'] as $scene) {
            foreach (editor_manager::model_refs([$scene]) as $ref) {
                $models[world_reader::file_path($ref)] = true;
            }
            if (scene_validator::is_panorama($scene['environment'] ?? null)) {
                $panoramas[world_reader::file_path($scene['environment']['file'])] = true;
            }
        }
        $fs = get_file_storage();
        foreach ($read['files'] as $path => $file) {
            $filename = basename($path);
            $kind = isset($panoramas[$path]) ? 'panorama' : editor_manager::asset_kind($filename);
            $extension = \core_text::strtolower(pathinfo($filename, PATHINFO_EXTENSION));
            if (!in_array($extension, editor_manager::KIND_EXTENSIONS[$kind] ?? [], true)) {
                $this->fail($path, '', get_string('worldfiletype', 'mod_vrroom'));
                continue;
            }
            // The site's own limit for the room editor's files (Maximum model file size; a 360° photo's own, checked
            // by panorama::check()), as for an upload in the editor.
            if ($kind !== 'panorama' && (int)filesize($file) > editor_manager::get_max_bytes()) {
                $max = display_size(editor_manager::get_max_bytes());
                $this->fail($path, '', get_string('worldfiletoolarge', 'mod_vrroom', $max));
                continue;
            }
            $stored = $this->store_file($context, $filename, $file, $userid);
            $itemid = (int)$stored->get_itemid();
            $problem = null;
            if (isset($models[$path]) || $kind === 'model') {
                if (!editor_manager::is_glb($stored)) {
                    $problem = editor_manager::glb_problem($stored)
                        ?? get_string('erroreditorbadglb', 'mod_vrroom', $filename);
                }
            } else if ($kind === 'panorama') {
                $check = panorama::check($stored);
                if ($check !== null) {
                    $problem = panorama::message($check);
                } else {
                    panorama::make_variants($stored);
                }
            }
            if ($problem !== null) {
                $this->fail($path, '', $problem);
                continue;
            }
            $this->filemap[$path] = ['area' => editor_manager::ASSET_AREA, 'itemid' => $itemid, 'filepath' => '/',
                'filename' => $filename];
        }
    }

    /**
     * Store one editor file under an item id of its own. The room editor's uploads do not take the editor lock, so the
     * next item id is read again for each file, and a file that finds another beside it (an upload that took the same
     * id meanwhile) moves on to the next id: an item id holds one upload.
     *
     * @param \context_module $context The activity's context.
     * @param string $filename The file's name.
     * @param string $file The extracted file.
     * @param int $userid Who uploads it.
     * @return \stored_file
     */
    private function store_file(\context_module $context, string $filename, string $file, int $userid): \stored_file {
        $fs = get_file_storage();
        $itemid = editor_manager::next_asset_itemid($context);
        while (true) {
            $record = ['contextid' => $context->id, 'component' => 'mod_vrroom', 'filearea' => editor_manager::ASSET_AREA,
                'itemid' => $itemid, 'filepath' => '/', 'filename' => $filename, 'userid' => $userid];
            if (!$fs->file_exists($context->id, 'mod_vrroom', editor_manager::ASSET_AREA, $itemid, '/', $filename)) {
                $stored = $fs->create_file_from_pathname($record, $file);
                $others = $fs->get_area_files($context->id, 'mod_vrroom', editor_manager::ASSET_AREA, $itemid, 'id', false);
                if (count($others) === 1) {
                    $this->storedfiles[] = $stored;
                    return $stored;
                }
                $stored->delete();
            }
            $itemid = max($itemid + 1, editor_manager::next_asset_itemid($context));
        }
    }

    /**
     * A scene's file reference in the activity: the stored copy of the world's file, or the activity's own file of
     * that reference (a world added to the activity it came from); otherwise the import is refused.
     *
     * @param string $roomid The room.
     * @param mixed $ref The reference.
     * @param \context_module $context The activity's context.
     * @return array|null The reference to store, or null (refused).
     */
    private function file_ref(string $roomid, $ref, \context_module $context): ?array {
        if (!is_array($ref) || !isset($ref['area'], $ref['itemid'], $ref['filepath'], $ref['filename'])) {
            return null;
        }
        $path = world_reader::file_path($ref);
        if (isset($this->filemap[$path])) {
            return $this->filemap[$path];
        }
        $here = is_int($ref['itemid']) && get_file_storage()->file_exists(
            $context->id,
            'mod_vrroom',
            (string)$ref['area'],
            $ref['itemid'],
            (string)$ref['filepath'],
            (string)$ref['filename']
        );
        if ($here) {
            return $ref;
        }
        $this->fail("scenes/{$roomid}.json", $path, get_string('worldfilenotheld', 'mod_vrroom', $path));
        return null;
    }

    /**
     * Point a scene at what the activity now holds: its file references at the stored copies of the world's files, its
     * exhibits at the activity's copies. An exhibit the world does not carry (and the activity does not have) is left
     * out and named (a task that depends on it then refuses the import, check()).
     *
     * @param string $roomid The room.
     * @param array $scene The scene.
     * @param \context_module $context The activity's context.
     * @param int $vrroomid The activity.
     * @return array The scene.
     */
    private function carried(string $roomid, array $scene, \context_module $context, int $vrroomid): array {
        $where = "scenes/{$roomid}.json";
        if (is_array($scene['environment']['file'] ?? null)) {
            $ref = $this->file_ref($roomid, $scene['environment']['file'], $context);
            if ($ref !== null) {
                $scene['environment']['file'] = $ref;
            }
        }
        $kept = [];
        foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $item) {
            $id = (string)($item['id'] ?? '');
            if (($item['kind'] ?? null) === 'exhibit' && !array_key_exists('builtin', $item)) {
                // A room's own exhibit (builtin) is kept as it is: its room brings it.
                $package = (string)($item['package'] ?? '');
                if (isset($this->exhibitmap[$package])) {
                    $item['package'] = $this->exhibitmap[$package];
                } else {
                    // As the room editor does: the activity's own exhibit, or one of the site library, copied into the
                    // activity (editor_manager::pin_library_rooms()).
                    $row = exhibit_view::package_of($package, $vrroomid);
                    if (!$row) {
                        $name = is_string($item['name'] ?? null) && trim($item['name']) !== '' ? trim($item['name']) : $id;
                        $this->leftout[$id] = $name;
                        $this->advise($where, $id, get_string('worldexhibitleftout', 'mod_vrroom', $name));
                        continue;
                    }
                    if ((int)$row->vrroomid === 0) {
                        $copy = $this->library_copy((int)$row->id, $vrroomid, $context);
                        $this->exhibitmap[$package] = environment_registry::PACKAGE_PREFIX . $copy;
                        $item['package'] = $this->exhibitmap[$package];
                    }
                }
            }
            if (isset($item['file']) && is_array($item['file'])) {
                $ref = $this->file_ref($roomid, $item['file'], $context);
                if ($ref !== null) {
                    $item['file'] = $ref;
                }
            }
            if (isset($item['content']['media']) && is_array($item['content']['media'])) {
                foreach ($item['content']['media'] as $m => $media) {
                    $ref = $this->file_ref($roomid, $media, $context);
                    if ($ref !== null) {
                        $item['content']['media'][$m] = $ref;
                    }
                }
            }
            $kept[] = $item;
        }
        if (array_key_exists('interactables', $scene)) {
            $scene['interactables'] = $kept;
        }
        return $scene;
    }

    /**
     * The activity's copy of a site library exhibit (package_store::copy_to_activity(), as a room editor save makes it),
     * noted for removal when the import fails unless the activity had it already.
     *
     * @param int $libraryid The library package.
     * @param int $vrroomid The activity.
     * @param \context_module $context The activity's context.
     * @return int The copy's package id.
     */
    private function library_copy(int $libraryid, int $vrroomid, \context_module $context): int {
        global $DB;
        $before = $DB->get_fieldset_select('vrroom_packages', 'id', 'vrroomid = ?', [$vrroomid]);
        $copy = package_store::copy_to_activity($libraryid, $vrroomid, $context);
        if (!in_array($copy, array_map('intval', $before), true)) {
            $this->copies[] = $copy;
        }
        return $copy;
    }

    /**
     * Point what a room names at the ids it now has, at every place id_paths lists: an object's zone and the object it
     * opens, a plate's doors, a house rule's zone, enforcers and landing, and the conditions of house rules, dialogue
     * starts and screens (a renamed thing, person or objective; an ending of a renamed person). A portal leads to the
     * room and start point it named (portal_target()); a portal to a room the world does not hold is left out, as is a
     * door that names nothing the room has.
     *
     * @param string $roomid The room.
     * @param array $scene The scene.
     * @return array The scene.
     */
    private function references(string $roomid, array $scene): array {
        $exact = fn($id) => is_string($id) ? ($this->renamed[$roomid][$id] ?? $id) : $id;
        $scene = id_paths::map(shuffles::renamed($scene, $this->shuffleids), id_paths::SCENE, [
            'zone' => $exact,
            'spawn' => $exact,
            'character' => $exact,
            'place' => $exact,
            // A thing, or a part of an exhibit ('<id>-<part>').
            'object' => fn($id) => is_string($id) ? self::prefixed($id, $this->roomids[$roomid]) : $id,
            'piece' => fn($id) => is_string($id) ? self::piece($id, fn($base) => self::prefixed($base, $this->roomids[$roomid]))
                : $id,
            // An ending ('<person>-<ending>'): the person's new id.
            'ending' => fn($id) => is_string($id) ? self::prefixed($id, $this->characterids[$roomid], false) : $id,
            'objective' => fn($id) => is_string($id) ? ($this->objectiveids[$id] ?? $id) : $id,
            'activity' => function ($id) {
                if (is_int($id)) {
                    $this->activities[$id] = $id;
                }
                return $id;
            },
        ]);
        $ids = [];
        foreach (['interactables', 'props'] as $list) {
            foreach (is_array($scene[$list] ?? null) ? $scene[$list] : [] as $object) {
                if (is_array($object) && is_string($object['id'] ?? null)) {
                    $ids[$object['id']] = true;
                }
            }
        }
        $plate = function (array $object) use ($ids): array {
            if (isset($object['physics']['plate']['opens']) && is_array($object['physics']['plate']['opens'])) {
                $object['physics']['plate']['opens'] = array_values(array_filter(
                    $object['physics']['plate']['opens'],
                    fn($id) => is_string($id) && isset($ids[$id])
                ));
            }
            return $object;
        };
        foreach (is_array($scene['props'] ?? null) ? $scene['props'] : [] as $k => $prop) {
            if (is_array($prop)) {
                $scene['props'][$k] = $plate($prop);
            }
        }
        $kept = [];
        foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $item) {
            if (isset($item['opens']) && is_string($item['opens']) && !isset($ids[$item['opens']])) {
                unset($item['opens']);
            }
            $item = $plate($item);
            if (($item['kind'] ?? null) === 'portal') {
                $target = $this->portal_target($item['target'] ?? null);
                if ($target === null) {
                    $this->advise(
                        "scenes/{$roomid}.json",
                        (string)($item['id'] ?? ''),
                        get_string('worldportalnoroom', 'mod_vrroom')
                    );
                    continue;
                }
                $item['target'] = $target;
            }
            $kept[] = $item;
        }
        if (array_key_exists('interactables', $scene)) {
            $scene['interactables'] = $kept;
        }
        return $scene;
    }

    /**
     * An id in the new ids when it is one of a room's own ids, or when it starts with one and a dash (an exhibit's
     * part '<id>-<part>', a person's ending '<id>-<ending>'): the longest such id decides, so a kept "lamp-shade" beside
     * a renamed "lamp" stays "lamp-shade".
     *
     * @param string $id The id.
     * @param array $ids The room's ids: [old => new].
     * @param bool $exact Whether the id itself may be one of them (false: only '<id>-<rest>').
     * @return string
     */
    private static function prefixed(string $id, array $ids, bool $exact = true): string {
        if ($exact && isset($ids[$id])) {
            return (string)$ids[$id];
        }
        $best = null;
        foreach (array_keys($ids) as $old) {
            $old = (string)$old;
            if (str_starts_with($id, $old . '-') && ($best === null || strlen($old) > strlen($best))) {
                $best = $old;
            }
        }
        return $best === null ? $id : $ids[$best] . substr($id, strlen($best));
    }

    /**
     * A piece ('<id>', or '<id>#<n>': one copy of a set) with its id in the new ids.
     *
     * @param string $piece The piece.
     * @param callable $id Gives an id in the new ids.
     * @return string
     */
    private static function piece(string $piece, callable $id): string {
        $hash = strpos($piece, '#');
        return $hash === false ? (string)$id($piece) : $id(substr($piece, 0, $hash)) . substr($piece, $hash);
    }

    /**
     * Where a portal of a scene document leads, in the new ids: the room of the world whose scene document had that
     * scene id, at the start point it names.
     *
     * @param mixed $target The portal's {scene, spawn}.
     * @return array|null {scene, spawn}, or null when the world has no such room
     */
    private function portal_target($target): ?array {
        if (!is_array($target) || !is_string($target['scene'] ?? null) || !is_string($target['spawn'] ?? null)) {
            return null;
        }
        $roomid = array_search($target['scene'], $this->docscene, true);
        if ($roomid === false || $target['scene'] === '') {
            return null;
        }
        return ['scene' => $this->sceneof[$roomid], 'spawn' => $this->renamed[$roomid][$target['spawn']] ?? $target['spawn']];
    }

    /**
     * A link of world.json as a portal in the room it leaves. A link with an id that names a portal the room's scene
     * document has already is that portal (a world exported from an activity lists its portals as links too).
     *
     * @param int $i The link's place in world.json.
     * @param array $link The link, checked.
     * @param array $scenes [room id => scene], changed.
     * @param array $titles [room id => title]
     */
    private function link(int $i, array $link, array &$scenes, array $titles): void {
        $from = $link['from'];
        $to = $link['to'];
        if (isset($link['id']) && $this->docscene[$from] !== '') {
            $id = $this->renamed[$from][$link['id']] ?? $link['id'];
            foreach ($scenes[$from]['interactables'] ?? [] as $item) {
                if (($item['id'] ?? null) === $id && ($item['kind'] ?? null) === 'portal') {
                    return;
                }
            }
        }
        $spawns = is_array($scenes[$to]['spawn'] ?? null) ? $scenes[$to]['spawn'] : [];
        $arrive = $link['arrive'];
        if (is_array($arrive)) {
            $spawnid = self::free_id('arrive-' . $from, $this->usedids);
            $this->usedids[$spawnid] = true;
            $spawn = ['id' => $spawnid, 'position' => $arrive, 'yaw' => 0.0];
            if ($link['label'] !== '') {
                $spawn['name'] = $link['label'];
            }
            $scenes[$to]['spawn'][] = $spawn;
        } else {
            $spawnid = $this->renamed[$to][$arrive] ?? $arrive;
            if (!in_array($spawnid, array_column($spawns, 'id'), true)) {
                // The start point "start": the room's first.
                $spawnid = (string)($spawns[0]['id'] ?? '');
            }
        }
        $bounds = scene_validator::walkable_bounds($scenes[$from]['environment'] ?? null);
        if ($bounds !== null && !scene_validator::inside_bounds($link['at'], $bounds)) {
            $this->advise('world.json', "links[{$i}].at", get_string('worldlinkoutside', 'mod_vrroom', $from));
        }
        $portalid = self::free_id(isset($link['id']) ? $link['id'] : 'portal-' . $to, $this->usedids);
        $this->usedids[$portalid] = true;
        $scenes[$from]['interactables'][] = [
            'id' => $portalid,
            'kind' => 'portal',
            'name' => $link['label'] !== '' ? $link['label'] : $titles[$to],
            'position' => $link['at'],
            'rotation' => [0.0, (float)($link['yaw'] ?? 0), 0.0],
            'width' => self::PORTAL_WIDTH,
            'height' => self::PORTAL_HEIGHT,
            'target' => ['scene' => $this->sceneof[$to], 'spawn' => $spawnid],
        ];
    }

    /**
     * The highest question slot an activity's tasks or questions use (the world's slots are numbered after it).
     *
     * @param array $graph The activity's graph.
     * @param array $bindings Its questions.
     * @return int
     */
    private static function max_slot(array $graph, array $bindings): int {
        $max = 0;
        foreach (is_array($graph['objectives'] ?? null) ? $graph['objectives'] : [] as $objective) {
            if (is_array($objective) && is_int($objective['slot'] ?? null)) {
                $max = max($max, $objective['slot']);
            }
        }
        foreach ($bindings as $binding) {
            $max = max($max, (int)$binding['slot']);
        }
        return $max;
    }

    /**
     * An information point's question slot, numbered after the activity's own.
     *
     * @param array $scene The scene.
     * @param int $offset The activity's highest slot.
     * @return array The scene.
     */
    private function offset_questions(array $scene, int $offset): array {
        if ($offset === 0) {
            return $scene;
        }
        foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $j => $item) {
            if (is_array($item) && is_int($item['content']['question'] ?? null)) {
                $scene['interactables'][$j]['content']['question'] = $item['content']['question'] + $offset;
            }
        }
        return $scene;
    }

    /**
     * An id the task graph names (a zone, object, prop, start point or character, or an exhibit part or a dialogue
     * ending '<id>-<name>'), in the new ids.
     *
     * @param mixed $id The id.
     * @return mixed
     */
    private function graph_id($id) {
        if (!is_string($id)) {
            return $id;
        }
        if (isset($this->global[$id])) {
            return $this->global[$id];
        }
        // A real id of the world kept as it was ("lamp-shade" beside a renamed "lamp") is that thing, not a part.
        if (isset($this->keptworld[$id])) {
            return $id;
        }
        // An exhibit part or dialogue ending '<id>-<name>': the longest renamed id it starts with.
        $best = null;
        foreach (array_keys($this->global) as $old) {
            $old = (string)$old;
            if (str_starts_with($id, $old . '-') && ($best === null || strlen($old) > strlen($best))) {
                $best = $old;
            }
        }
        return $best === null ? $id : $this->global[$best] . substr($id, strlen($best));
    }

    /**
     * A scene id the task graph names, in the new ids.
     *
     * @param mixed $id The id.
     * @return mixed
     */
    private function graph_scene($id) {
        if (!is_string($id) || $id === '') {
            return $id;
        }
        $roomid = array_search($id, $this->docscene, true);
        return $roomid === false ? $id : $this->sceneof[$roomid];
    }

    /**
     * The new ids of the world's objectives, rules, meters and random orders: each kept, or renamed when the activity's graph
     * has it already (add mode); a meter both have in common keeps its id (common_meters). Worked out before the rooms, whose
     * conditions name the objectives.
     *
     * @param array|null $world The world's graph (checked), or null when it has none.
     * @param array $graph The activity's graph (in add mode; empty in replace mode).
     */
    private function graph_ids(?array $world, array $graph): void {
        if ($world === null) {
            return;
        }
        $used = [];
        $lists = ['objectives' => 'objective', 'rules' => 'rule', 'meters' => 'meter', 'shuffles' => 'shuffle'];
        foreach ($lists as $list => $kind) {
            $used[$kind] = [];
            foreach (is_array($graph[$list] ?? null) ? $graph[$list] : [] as $entry) {
                if (is_array($entry) && isset($entry['id'])) {
                    $used[$kind][(string)$entry['id']] = true;
                }
            }
        }
        foreach (is_array($graph['objectives'] ?? null) ? $graph['objectives'] : [] as $objective) {
            foreach (is_array($objective['hints'] ?? null) ? $objective['hints'] : [] as $hint) {
                $this->existinghints[] = (string)($hint['id'] ?? '');
            }
        }
        $maps = ['objective' => [], 'rule' => [], 'meter' => [], 'shuffle' => []];
        $meters = array_column(is_array($graph['meters'] ?? null) ? $graph['meters'] : [], null, 'id');
        $rules = is_array($world['rules'] ?? null) ? $world['rules'] : [];
        foreach ($lists as $list => $kind) {
            foreach (is_array($world[$list] ?? null) ? $world[$list] : [] as $entry) {
                $old = (string)$entry['id'];
                if ($kind === 'meter' && isset($meters[$old]) && common_meters::meant($meters[$old], $entry)) {
                    // One meter for both, when they fit together; else the world's stands beside the activity's.
                    $one = common_meters::join($meters[$old], $entry, $rules);
                    if ($one !== null) {
                        $this->joined[$old] = $one;
                        $maps[$kind][$old] = $old;
                        continue;
                    }
                    $this->advise('graph.json', '', get_string('worldmeterapart', 'mod_vrroom', (string)($entry['name'] ?? $old)));
                }
                // An all-digit id is refused by graph_validator; free_id() keeps letters, so a renamed one stays valid.
                $new = self::free_id($old, $used[$kind]);
                $used[$kind][$new] = true;
                $maps[$kind][$old] = $new;
            }
        }
        $this->objectiveids = $maps['objective'];
        $this->ruleids = $maps['rule'];
        $this->meterids = $maps['meter'];
        $this->shuffleids = $maps['shuffle'];
    }

    /**
     * The world's task graph in the activity's ids: its objective, rule, hint and meter ids made unique beside the
     * activity's (graph_ids()), what it names followed at every place id_paths lists (the renamed rooms, things, people,
     * objectives, rules and meters), its question slots numbered after the activity's.
     *
     * @param array $world The world's graph (checked; question links cleared).
     * @param int $offset The activity's highest question slot.
     * @return array The world's graph.
     */
    private function world_graph(array $world, int $offset): array {
        $world = shuffles::renamed($world, $this->shuffleids);
        $usedhints = [];
        foreach ($this->existinghints as $hintid) {
            $usedhints[$hintid] = true;
        }
        foreach ($world['objectives'] as $k => $objective) {
            $world['objectives'][$k]['id'] = $this->objectiveids[(string)$objective['id']] ?? $objective['id'];
            foreach (is_array($objective['hints'] ?? null) ? $objective['hints'] : [] as $h => $hint) {
                $hintid = self::free_id((string)$hint['id'], $usedhints);
                $usedhints[$hintid] = true;
                $world['objectives'][$k]['hints'][$h]['id'] = $hintid;
            }
            if ($objective['type'] === 'answer_question') {
                $world['objectives'][$k]['slot'] = (int)$objective['slot'] + $offset;
            }
        }
        foreach (is_array($world['rules'] ?? null) ? $world['rules'] : [] as $k => $rule) {
            $world['rules'][$k]['id'] = $this->ruleids[(string)$rule['id']] ?? $rule['id'];
            foreach (is_array($rule['actions'] ?? null) ? $rule['actions'] : [] as $a => $action) {
                if (($action['do'] ?? null) === 'open_question' && is_int($action['slot'] ?? null)) {
                    $world['rules'][$k]['actions'][$a]['slot'] = $action['slot'] + $offset;
                }
            }
        }
        foreach (is_array($world['meters'] ?? null) ? $world['meters'] : [] as $k => $meter) {
            if (is_array($meter) && isset($meter['id'])) {
                $world['meters'][$k]['id'] = $this->meterids[(string)$meter['id']] ?? $meter['id'];
            }
        }
        // A task or a meter hidden at the start, shown or hidden by a rule is named by its own id, not by a thing's.
        $task = fn($id) => is_string($id) && !isset($this->global[$id]) && !isset($this->keptworld[$id])
            ? ($this->objectiveids[$id] ?? $this->meterids[$id] ?? null) : null;
        $hiddentasks = array_filter(array_map($task, is_array($world['hidden'] ?? null) ? $world['hidden'] : []));
        $shownrules = [];
        foreach (is_array($world['rules'] ?? null) ? $world['rules'] : [] as $k => $rule) {
            foreach (is_array($rule['actions'] ?? null) ? $rule['actions'] : [] as $a => $action) {
                $new = in_array($action['do'] ?? null, ['show', 'hide'], true) ? $task($action['target'] ?? null) : null;
                if ($new !== null) {
                    $shownrules[] = [$k, $a, $new];
                }
            }
        }
        $thing = fn($id) => $this->graph_id($id);
        $world = id_paths::map($world, id_paths::GRAPH, [
            'zone' => $thing,
            'spawn' => $thing,
            'object' => $thing,
            'character' => $thing,
            'piece' => fn($id) => is_string($id) ? self::piece($id, $thing) : $id,
            'scene' => fn($id) => $this->graph_scene($id),
            'objective' => fn($id) => is_string($id) ? ($this->objectiveids[$id] ?? $id) : $id,
            'rule' => fn($id) => is_string($id) ? ($this->ruleids[$id] ?? $id) : $id,
            'meter' => fn($id) => is_string($id) ? ($this->meterids[$id] ?? $id) : $id,
            // What a card of a random order names: a task or a meter by its own id, a room, or a thing (a set's copy too).
            'any' => fn($id) => !is_string($id) ? $id
                : ($task($id) ?? (in_array($id, $this->docscene, true) ? $this->graph_scene($id) : self::piece($id, $thing))),
            // In a rule's condition: a conversation's ending, and an activity of the other course (told once imported).
            'ending' => $thing,
            'activity' => function ($id) {
                if (is_int($id)) {
                    $this->activities[$id] = $id;
                }
                return $id;
            },
        ]);
        $world['hidden'] = array_replace(is_array($world['hidden'] ?? null) ? $world['hidden'] : [], $hiddentasks);
        foreach ($shownrules as [$k, $a, $new]) {
            $world['rules'][$k]['actions'][$a]['target'] = $new;
        }
        return $world;
    }

    /**
     * The activity's tasks with the world's after them (replace mode: the activity's graph is empty), its meters,
     * roles and random orders with the world's after them, and the world's timelimit, roles_alone, movement, hide_locked,
     * rules_while_locked and quiet_take where the activity has none. Every top-level key graph_validator and the runtime
     * read is carried; one left out here is lost on import.
     *
     * @param array $graph The activity's graph.
     * @param array $world The world's graph, in the activity's ids.
     * @return array
     */
    private function merge_graph(array $graph, array $world): array {
        $merged = $graph;
        $merged['schema'] = graph_validator::SCHEMA;
        $merged['objectives'] = array_merge(
            is_array($graph['objectives'] ?? null) ? $graph['objectives'] : [],
            $world['objectives']
        );
        $merged['rules'] = array_merge(
            is_array($graph['rules'] ?? null) ? $graph['rules'] : [],
            is_array($world['rules'] ?? null) ? $world['rules'] : []
        );
        $merged['hidden'] = array_values(array_unique(array_merge(
            is_array($graph['hidden'] ?? null) ? $graph['hidden'] : [],
            $world['hidden']
        )));
        // A meter the two have in common is the activity's, as graph_ids() made it.
        $mine = is_array($graph['meters'] ?? null) ? $graph['meters'] : [];
        $theirs = is_array($world['meters'] ?? null) ? $world['meters'] : [];
        $meters = array_merge(
            array_map(fn($meter) => $this->joined[$meter['id'] ?? ''] ?? $meter, $mine),
            array_values(array_filter($theirs, fn($meter) => !isset($this->joined[$meter['id'] ?? ''])))
        );
        if ($meters || array_key_exists('meters', $graph)) {
            $merged['meters'] = $meters;
        }
        // The roles (DESIGN-shared-state, stage 3): the world's after the activity's. Role ids are not renamed: a world's
        // role with an id the activity has already is that role, kept as the activity has it, so a task or spot of the
        // world that names it means the activity's.
        $roles = is_array($graph['roles'] ?? null) ? $graph['roles'] : [];
        $roleids = array_flip(array_map(fn($role) => (string)($role['id'] ?? ''), $roles));
        foreach (is_array($world['roles'] ?? null) ? $world['roles'] : [] as $role) {
            if (!array_key_exists((string)($role['id'] ?? ''), $roleids)) {
                $roles[] = $role;
                $roleids[(string)($role['id'] ?? '')] = true;
            }
        }
        if ($roles || array_key_exists('roles', $graph)) {
            $merged['roles'] = $roles;
        }
        $orders = array_merge(
            is_array($graph['shuffles'] ?? null) ? $graph['shuffles'] : [],
            is_array($world['shuffles'] ?? null) ? $world['shuffles'] : []
        );
        if ($orders || array_key_exists('shuffles', $graph)) {
            $merged['shuffles'] = $orders;
        }
        // One value each: the activity's when it has one, else the world's.
        foreach (['timelimit', 'roles_alone', 'movement', 'hide_locked', 'rules_while_locked', 'quiet_take'] as $key) {
            if (!array_key_exists($key, $graph) && array_key_exists($key, $world)) {
                $merged[$key] = $world[$key];
            }
        }
        return $merged;
    }

    /**
     * Make a world's settings (world_reader: checked, known keys only) the activity's, one column at a time (never the
     * whole row: what the world does not set is left as it is). The live mode and rooms are cleaned for the activity's
     * run mode, as the activity form cleans them.
     *
     * @param \stdClass $vrroom The activity's row.
     * @param array $settings The world's settings.
     * @return bool Whether any column was set.
     */
    private function apply_settings(\stdClass $vrroom, array $settings): bool {
        global $DB;
        $values = array_intersect_key($settings, array_flip(world_reader::SETTINGS));
        if (array_key_exists('livemode', $values)) {
            $values['livemode'] = live_settings::clean_mode(
                $values['livemode'],
                live_settings::runtime_has_multirooms((string)$vrroom->runtime)
            );
        }
        if (array_key_exists('liverooms', $values)) {
            $mode = (int)($values['livemode'] ?? $vrroom->livemode);
            $values['liverooms'] = live_settings::clean_rooms($values['liverooms'], $mode);
        }
        foreach ($values as $column => $value) {
            $DB->set_field('vrroom', $column, $value, ['id' => $vrroom->id]);
        }
        return (bool)$values;
    }

    /**
     * The titles of a world's answer-question tasks: each needs its question chosen in the room editor (a world carries
     * none, so each is imported with no question).
     *
     * @param array|null $graph The world's graph.
     * @return string[]
     */
    private static function question_tasks(?array $graph): array {
        $titles = [];
        foreach (is_array($graph['objectives'] ?? null) ? $graph['objectives'] : [] as $objective) {
            if (is_array($objective) && ($objective['type'] ?? null) === 'answer_question') {
                $titles[] = is_string($objective['title'] ?? null) && $objective['title'] !== '' ? $objective['title']
                    : (string)($objective['id'] ?? '');
            }
        }
        return $titles;
    }

    /**
     * Check the activity's rooms and tasks as they will be, with the room editor's own save checks
     * (editor_manager::check_rooms(): the rooms, their files, text formats, start points and zones inside their room),
     * the graph, and that the tasks name only what the rooms hold. For an import:
     * - a task that names something left out or missing refuses the whole import, naming the task and the thing
     *   (worldmissing; worldmissingexhibit when it is an exhibit the world did not carry);
     * - an answer-question task is no refusal: it is imported with no question, and one notice lists every such task
     *   (worldquestionscleared);
     * - an exhibit left out is a notice only (carried()), unless a task depends on it.
     *
     * @param array $scenes Every room of the activity.
     * @param array $graph The activity's graph.
     * @param array $bindings The activity's questions.
     * @param \context_module $context The activity's context.
     * @param string[] $questiontasks Titles of the world's answer-question tasks.
     * @param array $before The activity's rooms as stored before the import.
     * @param int $vrroomid The activity (its exhibit packages, with the site library's, are the ones a room may name).
     */
    private function check(
        array $scenes,
        array $graph,
        array $bindings,
        \context_module $context,
        array $questiontasks,
        array $before,
        int $vrroomid
    ): void {
        try {
            editor_manager::check_rooms($scenes, $context, $before, $vrroomid);
        } catch (\moodle_exception $e) {
            // The editor's messages carry names already escaped (s()) for its own HTML; the import's messages are plain
            // text, escaped once where they are shown (package_form::describe()).
            $this->fail('', '', html_entity_decode($e->getMessage(), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        }
        foreach (graph_validator::validate($graph, $scenes) as $error) {
            $this->fail('graph.json', '', $error);
        }
        if ($this->errors) {
            return;
        }
        // Every answer-question task counts as having its question for this check: those of the world have none.
        $answered = $bindings;
        $bound = array_column($bindings, 'slot');
        foreach ($graph['objectives'] as $objective) {
            if (($objective['type'] ?? null) === 'answer_question' && !in_array((int)$objective['slot'], $bound, true)) {
                $answered[] = ['slot' => (int)$objective['slot'], 'questionbankentryid' => 0, 'maxmark' => 1.0,
                    'objectiveid' => (string)$objective['id']];
            }
        }
        foreach (editor_manager::cross_check_details($scenes, $graph, $answered, $context, $vrroomid) as $problem) {
            $missing = $problem['missing'] ?? null;
            $exhibit = null;
            if (is_string($missing)) {
                foreach ($this->leftout as $id => $name) {
                    if ($missing === (string)$id || str_starts_with($missing, $id . '-')) {
                        $exhibit = $name;
                        break;
                    }
                }
            }
            $why = $exhibit !== null ? get_string('worldmissingexhibit', 'mod_vrroom', $exhibit)
                : (is_string($missing) ? get_string('worldmissing', 'mod_vrroom', $missing) : '');
            $this->fail('graph.json', is_string($missing) ? $missing : '', trim($problem['message'] . ' ' . $why));
        }
        if (!$this->errors && $questiontasks) {
            $this->advise('graph.json', '', get_string('worldquestionscleared', 'mod_vrroom', implode(', ', array_map(
                fn($title) => '"' . $title . '"',
                $questiontasks
            ))));
        }
    }
}
