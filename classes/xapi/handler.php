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

namespace mod_vrroom\xapi;

use core_xapi\local\state;
use core_xapi\local\statement;
use core_xapi\xapi_exception;
use mod_vrroom\event\statement_recorded;
use mod_vrroom\local\character\host;
use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\attempt\event_store;
use mod_vrroom\local\attempt\overrides;
use mod_vrroom\local\graph\evaluator;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\packages\exhibit_view;
use mod_vrroom\local\launch\config_builder;
use mod_vrroom\local\live\presence;
use mod_vrroom\local\questions\mode;
use mod_vrroom\local\scene\counted;
use mod_vrroom\local\scene\scene_validator;
use mod_vrroom\local\xapi\iri;

/**
 * xAPI handler of mod_vrroom: validates and stores browser statements (core_xapi_statement_post)
 * and guards the resume state (core_xapi_post_state and friends).
 *
 * Trust rules (DESIGN §5.3): the actor is the logged-in user (core checks it, and the attempt
 * must be theirs); the object must belong to the attempt's activity and exist in its scenes;
 * the attempt must be open; only client verbs are accepted (never present: presence is written by a server witness
 * only); an event whose objective is still
 * locked on the server is rejected; a resent statement id is accepted once and ignored after;
 * batch size and per-attempt volume are limited (the volume under a per-attempt lock); a statement
 * for an attempt whose time ran out is refused and the attempt is finished; a user who can no
 * longer see the activity or is no longer actively enrolled is refused, as validate_context would.
 * The goal and effort endings of a character a character brain runs are refused: the server records them
 * (\mod_vrroom\local\character\host::record_ending()), unless its script stands in for the brain (host::keeps_endings()).
 * Accepted statements are labelled client-asserted. Results sent by a client are ignored.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class handler extends \core_xapi\handler {
    /** @var string Pattern of a lowercase uuid. */
    private const UUID_PATTERN = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/';

    /** @var int Seconds a client timestamp may lie outside the attempt window. */
    private const CLOCK_SKEW = 60;

    /** @var int Seconds to wait for the per-attempt events lock. */
    private const LOCK_TIMEOUT = 5;

    /** @var array Per-batch cache: attempt id => attempt row or false. */
    private array $attempts = [];

    /** @var array Per-batch cache: vrroom id => activity data. */
    private array $activities = [];

    /** @var array Per-batch cache: "vrroomid:version:timepressure" (":attemptid" with a room option) => evaluator. */
    private array $evaluators = [];

    /** @var int[] Per-batch cache: attempt id => its student's time pressure, per cent (overrides). */
    private array $pressures = [];

    /** @var array Per-batch cache: attempt id => the evaluator's room option (attempt_manager::room_option()). */
    private array $rooms = [];

    /** @var array Per-batch cache: attempt id => the evaluator's shared option (attempt_manager::shared_option()). */
    private array $shared = [];

    /** @var array Per-batch cache: attempt id => the evaluator's seeds option (attempt_manager::seeds_option()). */
    private array $seeds = [];

    /** @var array Per-batch cache: attempt id => §4.4.1 events so far. */
    private array $events = [];

    /** @var array Per-request cache: "cmid:userid" => whether the user may still use the activity. */
    private array $access = [];

    /** @var array Per-batch cache: "attemptid:sceneid:characterid" => whether the server keeps the character's endings. */
    private array $brains = [];

    /**
     * Not used: process_statements() is overridden and stores statements itself.
     *
     * @param statement $statement
     * @return \core\event\base|null always null
     */
    public function statement_to_event(statement $statement): ?\core\event\base {
        return null;
    }

    /**
     * Validate and store a batch of statements.
     *
     * @param statement[] $statements statements keyed as posted
     * @return array key => bool (true = stored, or already stored earlier)
     * @throws xapi_exception when the batch is larger than the maxbatch setting
     */
    public function process_statements(array $statements): array {
        if (count($statements) > config_builder::get_maxbatch()) {
            throw new xapi_exception('Too many statements in one batch');
        }
        $this->reset_caches();

        $results = [];
        $touched = [];
        foreach ($statements as $key => $statement) {
            try {
                $results[$key] = $this->process_statement($statement, $touched);
            } catch (\Throwable $e) {
                debugging('VR room statement rejected: ' . $e->getMessage(), DEBUG_DEVELOPER);
                $results[$key] = false;
            }
        }

        foreach ($touched as $attempt) {
            $result = attempt_manager::recompute($attempt);
            // The verdict on each new role claim, for the others' replays (stage 3).
            event_store::store_claim_verdicts((int)$attempt->id, $result->claims);
        }
        $this->reset_caches();
        return $results;
    }

    /**
     * Validate a state request: only the resume state of the user's own open attempt, in a VR room
     * module the user can attempt.
     *
     * @param state $state
     * @return bool
     */
    protected function validate_state(state $state): bool {
        global $DB;
        $attemptid = config_builder::attemptid_from_resume_stateid($state->get_state_id());
        if ($attemptid === null) {
            return false;
        }
        $activityid = $state->get_activity_id();
        if (!preg_match('/^[1-9]\d*$/', $activityid)) {
            return false;
        }
        $context = \context::instance_by_id((int)$activityid, IGNORE_MISSING);
        if (!$context instanceof \context_module) {
            return false;
        }
        $cm = get_coursemodule_from_id('vrroom', $context->instanceid, 0, false, IGNORE_MISSING);
        if (!$cm) {
            return false;
        }
        $userid = (int)$state->get_user()->id;
        $owned = $DB->record_exists('vrroom_attempts', [
            'id' => $attemptid,
            'vrroomid' => $cm->instance,
            'userid' => $userid,
            'state' => attempt_manager::STATE_INPROGRESS,
        ]);
        return $owned && has_capability('mod/vrroom:attempt', $context, $userid) && $this->can_access($cm, $userid);
    }

    /**
     * Validate and store one statement.
     *
     * @param statement $statement
     * @param array $touched attempt id => attempt, filled with attempts that got a new row
     * @return bool
     */
    private function process_statement(statement $statement, array &$touched): bool {
        $userid = (int)$statement->get_user()->id;

        // Ids travel in context extensions: core drops the statement's top-level id.
        $context = $statement->get_context();
        $ext = $context ? (array)($context->get_data()->extensions ?? []) : [];
        $rawattempt = $ext[iri::EXT_ATTEMPT] ?? null;
        $rawsid = $ext[iri::EXT_STATEMENT] ?? null;
        if (is_int($rawattempt)) {
            $attemptid = $rawattempt;
        } else if (is_string($rawattempt) && preg_match('/^[1-9]\d{0,9}$/', $rawattempt)) {
            $attemptid = (int)$rawattempt;
        } else {
            return false;
        }
        if (!is_string($rawsid)) {
            return false;
        }
        $statementid = strtolower($rawsid);
        if (!preg_match(self::UUID_PATTERN, $statementid)) {
            return false;
        }

        // Idempotent resend: accepted (true) but not stored again, only for the same user.
        if (event_store::exists($statementid)) {
            return $this->owns_statement($statementid, $userid);
        }

        $attempt = $this->get_attempt($attemptid);
        if (!$attempt || $attempt->state !== attempt_manager::STATE_INPROGRESS || (int)$attempt->userid !== $userid) {
            return false;
        }
        if (attempt_manager::is_overdue($attempt)) {
            // Nothing is accepted after the deadline; the attempt is finished instead.
            attempt_manager::close_if_overdue($attempt);
            unset($this->attempts[$attemptid], $this->events[$attemptid], $touched[$attemptid]);
            return false;
        }
        $activity = $this->get_activity($attempt);
        if (!$activity || !has_capability('mod/vrroom:attempt', $activity['context'], $userid)) {
            return false;
        }
        if (!$this->can_access($activity['cm'], $userid)) {
            return false;
        }

        $verb = iri::verb_short($statement->get_verb_id());
        if ($verb === null || $verb === presence::VERB || !array_key_exists($verb, iri::CLIENT_VERBS)) {
            // Presence is witnessed by a server (presence::record()), never the browser's say-so (DESIGN-shared-state §5).
            return false;
        }
        $object = iri::parse($statement->get_activity_id());
        if ($object === null || $object['cmid'] !== (int)$activity['cm']->id) {
            return false;
        }
        if (!in_array($object['type'], iri::CLIENT_VERBS[$verb], true)) {
            return false;
        }
        if (!$this->object_exists($activity['index'], $object)) {
            return false;
        }
        if (
            $verb === 'interacted' && $this->server_ending($activity, $attempt, $object)
                && !$this->get_evaluator($attempt)->reached_by_questions(event_store::get_events($attemptid), (string)$object['id'])
        ) {
            // A character brain's goal or effort ending is recorded by the server only (host::record_ending()); not one that
            // the script reached by asking the activity's questions, which the brain cannot do.
            return false;
        }
        if ($object['type'] === 'role' && !$this->role_exists($attempt, (string)$object['id'])) {
            // A role claim names a role of the attempt's own graph (DESIGN-shared-state §6), else it is not stored.
            return false;
        }

        $limit = (int)get_config('mod_vrroom', 'maxattemptevents');
        if ($limit <= 0) {
            $limit = 5000;
        }

        $event = [
            'verb' => $verb,
            'type' => $object['type'],
            'id' => $object['type'] === 'activity' ? '' : (string)$object['id'],
            'scene' => $object['sceneid'],
            'fraction' => null,
        ];
        if ($verb === 'took' || $verb === 'carried') {
            // The piece, from its own extension: a set's copy is <id>#<n>, which an IRI path cannot carry.
            $piece = $this->piece_of($activity['index'], $object, $ext[iri::EXT_PIECE] ?? null);
            if ($piece === null) {
                return false;
            }
            $event['related'] = $piece;
        }
        $places = $activity['index'][$object['sceneid']] ?? [];
        $counts = $object['type'] === 'object' && !isset($places['objects'][$object['id']])
            ? $places['counts'][$object['id']] ?? null : null;
        if ($counts !== null) {
            // A reply that counts, on a line that has it (counted.php).
            $on = $ext[iri::EXT_PIECE] ?? null;
            if ($verb !== 'interacted' || !is_string($on) || !isset($counts[$on])) {
                return false;
            }
            $event['related'] = $on;
        }

        // Trust rule 3: an event whose objectives are all still locked on the server is rejected.
        if (!isset($this->events[$attemptid])) {
            $this->events[$attemptid] = event_store::get_events($attemptid);
        }
        $evaluator = $this->get_evaluator($attempt);
        $second = (float)max(0, time() - (int)$attempt->timestart);
        if ($counts !== null && counted::is_repeat($this->events[$attemptid], $event, $evaluator, $second)) {
            // Accepted, and not stored a second time: it counts once on each line.
            return true;
        }
        if ($evaluator->classify($this->events[$attemptid], $event) === evaluator::STATUS_LOCKED) {
            return false;
        }
        // A piece the room used up (remove_object) cannot be taken until it is back.
        if ($verb === 'took' && $this->used_up($activity['index'], $object, $event['related'], $evaluator, $attempt)) {
            return false;
        }

        $timestamp = $this->clamp_timestamp($statement->get_timestamp(), (int)$attempt->timestart);

        // The volume limit is a hard cap: count and insert under a per-attempt lock, so parallel
        // requests of the same attempt cannot each pass the count with a stale value.
        $lock = \core\lock\lock_config::get_lock_factory('mod_vrroom')->get_lock('events_' . $attemptid, self::LOCK_TIMEOUT);
        if (!$lock) {
            return false;
        }
        try {
            if ($counts !== null && counted::is_repeat(event_store::get_events($attemptid), $event, $evaluator, $second)) {
                // A parallel request counted it first.
                return true;
            }
            if (event_store::count($attemptid) >= $limit) {
                return false;
            }
            $rowid = event_store::insert($attemptid, $statementid, $event, true, null, $timestamp);
        } catch (\dml_exception $e) {
            // A concurrent request stored the same statement id first.
            return event_store::exists($statementid) && $this->owns_statement($statementid, $userid);
        } finally {
            $lock->release();
        }

        // As event_store::get_events() gives it: seconds into the attempt by the server's clock.
        $event['t'] = (float)max(0, time() - (int)$attempt->timestart);
        $this->events[$attemptid][] = $event;
        $touched[$attemptid] = $attempt;

        statement_recorded::create([
            'objectid' => $rowid,
            'relateduserid' => $userid,
            'context' => $activity['context'],
            'other' => [
                'attemptid' => $attemptid,
                'verb' => $verb,
                'objecttype' => $object['type'],
                'objectid' => $object['type'] === 'activity' ? null : (string)$object['id'],
            ],
        ])->trigger();

        return true;
    }

    /**
     * Whether a stored statement belongs to an attempt of the user.
     *
     * @param string $statementid
     * @param int $userid
     * @return bool
     */
    private function owns_statement(string $statementid, int $userid): bool {
        global $DB;
        return $DB->record_exists_sql(
            'SELECT 1 FROM {vrroom_events} e JOIN {vrroom_attempts} a ON a.id = e.attemptid
              WHERE e.statementid = :sid AND a.userid = :userid',
            ['sid' => $statementid, 'userid' => $userid]
        );
    }

    /**
     * Whether the user may still use the activity, as validate_context would decide (cached per request).
     *
     * The capability alone ignores a hidden or restricted activity and a suspended or ended
     * enrolment, so the activity must be visible to the user and the user must be actively
     * enrolled (or viewing the course without enrolment) in a course they can see.
     *
     * @param \stdClass $cm course module row (id, course)
     * @param int $userid
     * @return bool
     */
    private function can_access(\stdClass $cm, int $userid): bool {
        $key = (int)$cm->id . ':' . $userid;
        if (!array_key_exists($key, $this->access)) {
            $this->access[$key] = $this->check_access((int)$cm->course, (int)$cm->id, $userid);
        }
        return $this->access[$key];
    }

    /**
     * Uncached access check of can_access().
     *
     * @param int $courseid
     * @param int $cmid
     * @param int $userid
     * @return bool
     */
    private function check_access(int $courseid, int $cmid, int $userid): bool {
        try {
            $modinfo = get_fast_modinfo($courseid, $userid);
            $cm = $modinfo->get_cm($cmid);
        } catch (\moodle_exception $e) {
            return false;
        }
        if (!$cm->uservisible) {
            return false;
        }
        if ($courseid === (int)SITEID) {
            // Front page activities need no enrolment.
            return true;
        }
        $course = $modinfo->get_course();
        $coursecontext = \context_course::instance($courseid);
        if (!$course->visible && !has_capability('moodle/course:viewhiddencourses', $coursecontext, $userid)) {
            return false;
        }
        return is_enrolled($coursecontext, $userid, '', true) || is_viewing($coursecontext, $userid);
    }

    /**
     * Load an attempt (cached per batch).
     *
     * @param int $attemptid
     * @return \stdClass|null
     */
    private function get_attempt(int $attemptid): ?\stdClass {
        global $DB;
        if (!array_key_exists($attemptid, $this->attempts)) {
            $this->attempts[$attemptid] = $DB->get_record('vrroom_attempts', ['id' => $attemptid]) ?: false;
        }
        return $this->attempts[$attemptid] ?: null;
    }

    /**
     * Load the activity of an attempt with an index of its scene ids (cached per batch).
     *
     * @param \stdClass $attempt
     * @return array|null ['cm' => \stdClass, 'context' => \context_module, 'index' => array]
     */
    private function get_activity(\stdClass $attempt): ?array {
        $vrroomid = (int)$attempt->vrroomid;
        if (!array_key_exists($vrroomid, $this->activities)) {
            $this->activities[$vrroomid] = false;
            $cm = get_coursemodule_from_instance('vrroom', $vrroomid, 0, false, IGNORE_MISSING);
            if ($cm) {
                $index = [];
                foreach (instance_manager::get_scenes($vrroomid) as $scene) {
                    $sceneid = (string)($scene['id'] ?? '');
                    if ($sceneid === '') {
                        continue;
                    }
                    $entry = ['zones' => [], 'objects' => [], 'rules' => [], 'pieces' => [], 'items' => [],
                        'characters' => [], 'counts' => []];
                    // The items a student may hold in this room (DESIGN-carry-and-show): "showed" on their ids.
                    foreach (\mod_vrroom\local\scene\room_items::of($scene) as $item) {
                        $entry['items'][(string)$item['id']] = true;
                    }
                    foreach (\mod_vrroom\local\scene\room_houserules::of($scene) as $rule) {
                        $entry['rules'][(string)$rule['id']] = true;
                    }
                    foreach ($scene['zones'] ?? [] as $zone) {
                        if (isset($zone['id'])) {
                            $entry['zones'][(string)$zone['id']] = true;
                        }
                    }
                    // Lightning on a place of the room: <place>-Struck.
                    foreach (\mod_vrroom\local\scene\room_strikes::event_ids($scene) as $eventid) {
                        $entry['objects'][$eventid] = true;
                    }
                    // What hands do with a thing that has a handle (<thing>-at-<stop>, <thing>-turning, <thing>-stopped) or is
                    // carried (<thing>-tilted, <thing>-shield-left), what the body does (<gesture>, <gesture>-over), and
                    // what is held into the light (<shadow>-<thing>-near, <shadow>-hands-two).
                    foreach (\mod_vrroom\local\scene\room_actions::event_ids($scene) as $eventid) {
                        $entry['objects'][$eventid] = true;
                    }
                    foreach ($scene['interactables'] ?? [] as $item) {
                        if (isset($item['id'])) {
                            $entry['objects'][(string)$item['id']] = true;
                        }
                        // A ride along a line: <id>-at-<stop> and <id>-left-<stop>, with this student on it.
                        foreach (is_array($item) ? \mod_vrroom\local\scene\room_lines::event_ids($item) : [] as $eventid) {
                            $entry['objects'][$eventid] = true;
                        }
                        // An exhibit: <id>-part-<node> for a part looked at, <id>-marker-<id> for a moment reached,
                        // <id>-goal-<id> for a goal set for it in this room.
                        if (($item['kind'] ?? '') === 'exhibit' && isset($item['id'])) {
                            foreach (exhibit_view::placed_event_ids($item, (int)$vrroomid) as $eventid) {
                                $entry['objects'][$eventid] = true;
                            }
                        }
                    }
                    // A plate (a physical prop, 0.2.6) pressed down: "interacted" on its id. A carryable thing (a prop,
                    // or a grabbable or model item, with physics): "interacted" and "took" on its id, for itself or one
                    // of its set (<id>#1 to <id>#<count - 1>, physics.js addCopies()).
                    $physical = array_merge(
                        $scene['props'] ?? [],
                        array_filter($scene['interactables'] ?? [], fn($item) => is_array($item)
                            && in_array($item['kind'] ?? '', ['grabbable', 'model'], true))
                    );
                    foreach ($physical as $thing) {
                        if (!is_array($thing) || !isset($thing['id']) || !is_array($thing['physics'] ?? null)) {
                            continue;
                        }
                        $physics = $thing['physics'];
                        if (isset($physics['plate'])) {
                            $entry['objects'][(string)$thing['id']] = true;
                        }
                        if (scene_validator::carryable($physics)) {
                            $entry['objects'][(string)$thing['id']] = true;
                            $every = $physics['respawn']['every'] ?? null;
                            $entry['pieces'][(string)$thing['id']] = [
                                'count' => max(1, (int)($physics['set']['count'] ?? 1)),
                                'every' => is_int($every) || is_float($every) ? (float)$every : null,
                            ];
                        }
                    }
                    // A character is talked to: "interacted" on its id, and on <id>-<ending> for a dialogue's ending.
                    foreach (\mod_vrroom\local\scene\room_characters::of($scene) as $character) {
                        if (!is_array($character) || !isset($character['id'])) {
                            continue;
                        }
                        // Nobody talks to somebody silent.
                        if (!\mod_vrroom\local\scene\room_characters::is_silent($character)) {
                            $entry['objects'][(string)$character['id']] = true;
                        }
                        $entry['characters'][(string)$character['id']] = $character;
                        // A reply that counts: "interacted" on <id>-<name>, naming the line it was said on.
                        foreach (counted::lines($character) as $name => $on) {
                            $entry['counts'][$character['id'] . '-' . $name] = array_fill_keys($on, true);
                        }
                        foreach ($character['dialogue']['lines'] ?? [] as $line) {
                            foreach (is_array($line) ? ($line['replies'] ?? []) : [] as $reply) {
                                if (is_array($reply) && is_string($reply['end'] ?? null)) {
                                    $entry['objects'][$character['id'] . '-' . $reply['end']] = true;
                                }
                            }
                        }
                    }
                    $index[$sceneid] = $entry;
                }
                $this->activities[$vrroomid] = [
                    'cm' => $cm,
                    'context' => \context_module::instance($cm->id),
                    'index' => $index,
                ];
            }
        }
        return $this->activities[$vrroomid] ?: null;
    }

    /**
     * The piece a took or carried statement names, if it is one of the scene's carryable things: the prop's own id, or
     * <id>#<n> for a copy of its set (n from 1 to count - 1). A took names the prop as its object, so the piece must be
     * of that prop.
     *
     * @param array $index scene id => ['pieces' => prop id => ['count' => int, 'every' => ?float], ...]
     * @param array $object the parsed object IRI
     * @param mixed $raw the piece extension's value
     * @return string|null the piece, or null when it is none
     */
    private function piece_of(array $index, array $object, mixed $raw): ?string {
        if (!is_string($raw) || !preg_match('/^([A-Za-z0-9_-]{1,64})(?:#([1-9][0-9]{0,4}))?$/D', $raw, $m)) {
            return null;
        }
        $prop = $index[$object['sceneid']]['pieces'][$m[1]] ?? null;
        if ($prop === null || (isset($m[2]) && (int)$m[2] >= $prop['count'])) {
            return null;
        }
        if ($object['type'] === 'object' && $object['id'] !== $m[1]) {
            return null;
        }
        return $raw;
    }

    /**
     * Whether a piece is used up now: a remove_object of it has run, and its thing does not
     * respawn, or not yet (respawn.every seconds after the removal, by the server's clock).
     *
     * @param array $index the activity's scene index
     * @param array $object the parsed object IRI (the prop)
     * @param string $piece the piece
     * @param evaluator $evaluator the attempt's evaluator
     * @param \stdClass $attempt the attempt
     * @return bool
     */
    private function used_up(array $index, array $object, string $piece, evaluator $evaluator, \stdClass $attempt): bool {
        $events = $this->events[(int)$attempt->id];
        $result = $evaluator->evaluate($events);
        $removed = null;
        foreach ($result->effects as $effect) {
            if ($effect['do'] === 'start_again') {
                // Every piece is back in its place.
                $removed = null;
            }
            // The effect names the one piece used up (a thing's own id is its first piece).
            if ($effect['do'] === 'remove_object' && $effect['target'] === $piece) {
                $removed = (float)($events[$effect['event']]['t'] ?? 0);
            }
        }
        if ($removed === null) {
            return false;
        }
        $every = $index[$object['sceneid']]['pieces'][$object['id']]['every'] ?? null;
        return $every === null || (float)(time() - (int)$attempt->timestart) < $removed + $every;
    }

    /**
     * Whether the parsed object exists in the activity's scenes.
     *
     * @param array $index scene id => ['zones' => set, 'objects' => set]
     * @param array $object parsed IRI
     * @return bool
     */
    private function object_exists(array $index, array $object): bool {
        switch ($object['type']) {
            case 'activity':
                return true;
            case 'scene':
                return isset($index[$object['sceneid']]);
            case 'zone':
                return isset($index[$object['sceneid']]['zones'][$object['id']]);
            case 'object':
                return isset($index[$object['sceneid']]['objects'][$object['id']])
                    || isset($index[$object['sceneid']]['counts'][$object['id']]);
            case 'rule':
                return isset($index[$object['sceneid']]['rules'][$object['id']]);
            case 'item':
                return isset($index[$object['sceneid']]['items'][$object['id']]);
            case 'role':
                // The scene here; the role itself is checked against the attempt's graph (role_exists()).
                return isset($index[$object['sceneid']]);
        }
        return false;
    }

    /**
     * Whether an object is a character's ending that only the server records: <characterid>-goal or -effort of a
     * character whose launch config comes from a character brain, while that brain can talk (host::keeps_endings()).
     *
     * @param array $activity the activity (get_activity())
     * @param \stdClass $attempt the attempt
     * @param array $object the parsed object IRI
     * @return bool
     */
    private function server_ending(array $activity, \stdClass $attempt, array $object): bool {
        if ($object['type'] !== 'object') {
            return false;
        }
        $endings = implode('|', host::SERVER_ENDINGS);
        if (!preg_match('/^(.+)-(' . $endings . ')$/', (string)$object['id'], $m)) {
            return false;
        }
        $character = $activity['index'][$object['sceneid']]['characters'][$m[1]] ?? null;
        if (!is_array($character)) {
            return false;
        }
        $key = (int)$attempt->id . ':' . $object['sceneid'] . ':' . $m[1];
        if (!array_key_exists($key, $this->brains)) {
            $cm = $activity['cm'];
            $cminfo = get_fast_modinfo((int)$cm->course, (int)$attempt->userid)->get_cm((int)$cm->id);
            $this->brains[$key] = host::keeps_endings($cminfo, $character, $attempt);
        }
        return $this->brains[$key];
    }

    /**
     * Whether a role id is one of the roles of the attempt's graph version (DESIGN-shared-state §6).
     *
     * @param \stdClass $attempt the attempt (its activity and graph version)
     * @param string $roleid role id claimed
     * @return bool
     */
    private function role_exists(\stdClass $attempt, string $roleid): bool {
        try {
            $graph = instance_manager::get_graph((int)$attempt->vrroomid, (int)$attempt->graphversion);
        } catch (\moodle_exception $e) {
            return false;
        }
        foreach (is_array($graph['roles'] ?? null) ? $graph['roles'] : [] as $role) {
            if (is_array($role) && ($role['id'] ?? null) === $roleid) {
                return true;
            }
        }
        return false;
    }

    /**
     * Evaluator for a graph version (cached per batch).
     *
     * @param \stdClass $attempt The attempt: its activity, graph version and student (whose time pressure the meters run
     *     down at, overrides).
     * @return evaluator
     */
    private function get_evaluator(\stdClass $attempt): evaluator {
        global $DB;
        $vrroomid = (int)$attempt->vrroomid;
        $version = (int)$attempt->graphversion;
        if (!isset($this->pressures[(int)$attempt->id])) {
            $vrroom = $DB->get_record('vrroom', ['id' => $vrroomid], 'id, timepressure') ?: (object)[];
            $this->pressures[(int)$attempt->id] = overrides::effective_timepressure($vrroom, (int)$attempt->userid);
        }
        $pressure = $this->pressures[(int)$attempt->id];
        // The rooms' clock, dialogue starts and house rules' from (none for an old room); with them the evaluator is the
        // student's own (the activities they completed).
        if (!isset($this->rooms[(int)$attempt->id])) {
            $this->rooms[(int)$attempt->id] = attempt_manager::room_option($attempt);
        }
        $room = $this->rooms[(int)$attempt->id];
        // With room meters, the live rooms the attempt was in (DESIGN-shared-state §5); the evaluator is then its own too.
        $graph = null;
        if (!isset($this->shared[(int)$attempt->id])) {
            $graph = instance_manager::get_graph($vrroomid, $version);
            $this->shared[(int)$attempt->id] = attempt_manager::shared_option($attempt, $graph);
        }
        $shared = $this->shared[(int)$attempt->id];
        // A room with something in a random order: the orders are the attempt's own.
        if (!isset($this->seeds[(int)$attempt->id])) {
            $graph ??= instance_manager::get_graph($vrroomid, $version);
            $this->seeds[(int)$attempt->id] = attempt_manager::seeds_option($attempt, $graph);
        }
        $seeds = $this->seeds[(int)$attempt->id];
        $key = $vrroomid . ':' . $version . ':' . $pressure . ($room || $shared || $seeds ? ':' . (int)$attempt->id : '');
        if (!isset($this->evaluators[$key])) {
            $this->evaluators[$key] = new evaluator(
                $graph ?? instance_manager::get_graph($vrroomid, $version),
                mode::evaluator_options_for($vrroomid) + ['timepressure' => $pressure / 100.0] + $room + $shared + $seeds
            );
        }
        return $this->evaluators[$key];
    }

    /**
     * Client time, or server time when absent, unparsable or outside the attempt window.
     *
     * @param string|null $timestamp ISO 8601
     * @param int $timestart attempt start
     * @return int
     */
    private function clamp_timestamp(?string $timestamp, int $timestart): int {
        $now = time();
        if ($timestamp === null || $timestamp === '') {
            return $now;
        }
        $time = strtotime($timestamp);
        if ($time === false || $time < $timestart - self::CLOCK_SKEW || $time > $now + self::CLOCK_SKEW) {
            return $now;
        }
        return $time;
    }

    /**
     * Empty the per-batch caches.
     *
     * @return void
     */
    private function reset_caches(): void {
        $this->attempts = [];
        $this->activities = [];
        $this->evaluators = [];
        $this->rooms = [];
        $this->shared = [];
        $this->events = [];
        $this->access = [];
        $this->brains = [];
    }
}
