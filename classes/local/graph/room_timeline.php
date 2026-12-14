<?php
// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * The room timeline: what the evaluator needs of the other people in a live room.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace mod_vrroom\local\graph;

use mod_vrroom\local\attempt\event_store;
use mod_vrroom\local\attempt\overrides;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\live\presence;

/**
 * The room timeline (DESIGN-shared-state §5, "Rebuilding the room"): for an attempt, the evaluator's shared option.
 *
 * Built from witnessed presence only (server-written `present` rows, presence::record()); a browser's say-so is never
 * read. Every query is bound to the attempt's own activity, so attempts of another activity (another course, the same
 * room key string) never mix in.
 *
 * - present: the attempt's own witnessed presence, in seconds into the attempt;
 * - sessions: the room's sessions that touch it: maximal periods during which at least one attempt of the activity was
 *   present in that room, chained over overlaps;
 * - others: the other attempts' own events made while they were present in that room and a session was open, with t in
 *   this attempt's seconds (timecreated - this attempt's timestart) and by 'a<attemptid>';
 * - pressure: the room's time pressure, the gentlest of the attempts present, as steps.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_timeline {
    /** @var int Seconds: how far before the attempt's first presence a session's start is looked for. */
    public const LOOKBACK = 86400;

    /**
     * The evaluator's shared option for an attempt, or null when its graph has no room meter, no room task, no roles and
     * no together, and its rooms no thing too heavy for one
     * (the caller then passes no option: today's behaviour exactly).
     *
     * @param \stdClass $attempt vrroom_attempts row (id, vrroomid, userid, timestart)
     * @param array $graph the attempt's graph
     * @return array|null ['meters', 'objectives', 'present', 'sessions', 'others', 'pressure'] (evaluator, option shared)
     */
    public static function shared_option(\stdClass $attempt, array $graph): ?array {
        global $DB;
        $meters = graph_validator::room_meters($graph);
        $objectives = graph_validator::room_objectives($graph);
        // A graph with roles needs the timeline too: presence decides alone or not, and who holds a role (stage 3); one
        // with together tasks or triggers too: they are made of everyone's parts (stage 4).
        if (
            !$meters && !$objectives && empty($graph['roles']) && !graph_validator::has_together($graph)
                && empty(evaluator::room_options(instance_manager::get_scenes((int)$attempt->vrroomid))['heavy'])
        ) {
            return null;
        }
        $option = ['meters' => $meters, 'objectives' => $objectives, 'present' => [], 'sessions' => [], 'others' => [],
            'pressure' => []];
        $attemptid = (int)$attempt->id;
        $vrroomid = (int)$attempt->vrroomid;
        $timestart = (int)$attempt->timestart;

        $own = $DB->get_records_sql(
            "SELECT e.id, e.objectid, e.timestamp
               FROM {vrroom_events} e
               JOIN {vrroom_attempts} a ON a.id = e.attemptid
              WHERE e.attemptid = :attemptid AND a.vrroomid = :vrroomid AND e.verb = :verb AND e.objecttype = :type
                    AND e.clientasserted = 0
           ORDER BY e.timestamp ASC, e.id ASC",
            ['attemptid' => $attemptid, 'vrroomid' => $vrroomid, 'verb' => presence::VERB, 'type' => 'activity']
        );
        if (!$own) {
            return $option;
        }
        $ownintervals = self::keyed_intervals(array_values($own));
        $bykey = [];
        foreach ($ownintervals as [$from, $to, $key]) {
            $bykey[$key][] = [$from, $to];
        }

        // Sessions per room, each with its members' intervals: attempt id => [[from, to], ...].
        $sessions = [];
        foreach ($bykey as $key => $mine) {
            $rows = $DB->get_records_sql(
                "SELECT e.id, e.attemptid, e.timestamp
                   FROM {vrroom_events} e
                   JOIN {vrroom_attempts} a ON a.id = e.attemptid
                  WHERE a.vrroomid = :vrroomid AND e.attemptid <> :attemptid AND e.verb = :verb AND e.objecttype = :type
                        AND e.objectid = :roomkey AND e.clientasserted = 0 AND e.timestamp >= :wfrom AND e.timestamp <= :wto
               ORDER BY e.timestamp ASC, e.id ASC",
                [
                    'vrroomid' => $vrroomid,
                    'attemptid' => $attemptid,
                    'verb' => presence::VERB,
                    'type' => 'activity',
                    'roomkey' => (string)$key,
                    'wfrom' => $mine[0][0] - self::LOOKBACK,
                    'wto' => $mine[count($mine) - 1][1],
                ]
            );
            $perattempt = [];
            foreach ($rows as $row) {
                $perattempt[(int)$row->attemptid][] = (int)$row->timestamp;
            }
            $all = [];
            foreach ($mine as [$from, $to]) {
                $all[] = [$from, $to, $attemptid];
            }
            foreach ($perattempt as $otherid => $times) {
                foreach (presence::intervals($times) as [$from, $to]) {
                    $all[] = [$from, $to, $otherid];
                }
            }
            usort($all, fn($a, $b) => [$a[0], $a[1], $a[2]] <=> [$b[0], $b[1], $b[2]]);
            $current = null;
            foreach ($all as [$from, $to, $who]) {
                if ($current !== null && $from <= $current['to']) {
                    $current['to'] = max($current['to'], $to);
                    $current['members'][$who][] = [$from, $to];
                    continue;
                }
                if ($current !== null) {
                    $sessions[] = $current;
                }
                $current = ['from' => $from, 'to' => $to, 'key' => (string)$key, 'members' => [$who => [[$from, $to]]]];
            }
            if ($current !== null) {
                $sessions[] = $current;
            }
        }
        // Only the sessions this attempt was present in.
        $sessions = array_values(array_filter($sessions, fn($s) => isset($s['members'][$attemptid])));
        usort($sessions, fn($a, $b) => $a['from'] <=> $b['from']);
        // A student who moved to another room of the activity while the first room's session went on: the first session
        // ends when they arrive in the second, and the second is taken from then (the evaluator reads one at a time).
        for ($k = 1; $k < count($sessions); $k++) {
            $before = &$sessions[$k - 1];
            $after = &$sessions[$k];
            if ($after['from'] < $before['to']) {
                $arrival = min(array_column($after['members'][$attemptid], 0));
                $before['to'] = max($before['from'], min($before['to'], $arrival));
                $after['from'] = max($after['from'], $before['to']);
            }
            unset($before, $after);
        }
        $sessions = array_values(array_filter($sessions, fn($s) => $s['to'] > $s['from']));

        foreach ($ownintervals as [$from, $to]) {
            $option['present'][] = [(float)($from - $timestart), (float)($to - $timestart)];
        }
        if (!$sessions) {
            return $option;
        }
        foreach ($sessions as $session) {
            $option['sessions'][] = [(float)($session['from'] - $timestart), (float)($session['to'] - $timestart)];
        }

        // The others' events made while they were present and a session was open.
        $otherids = [];
        foreach ($sessions as $session) {
            foreach (array_keys($session['members']) as $who) {
                if ($who !== $attemptid) {
                    $otherids[$who] = true;
                }
            }
        }
        $pressures = self::pressures($vrroomid, $attempt, array_keys($otherids));
        if ($otherids) {
            [$insql, $params] = $DB->get_in_or_equal(array_keys($otherids), SQL_PARAMS_NAMED, 'oa');
            [$verbsql, $verbparams] = $DB->get_in_or_equal(
                array_merge(event_store::DERIVED_VERBS, [presence::VERB]),
                SQL_PARAMS_NAMED,
                'vb',
                false
            );
            $rows = $DB->get_recordset_sql(
                "SELECT e.*
                   FROM {vrroom_events} e
                   JOIN {vrroom_attempts} a ON a.id = e.attemptid
                  WHERE a.vrroomid = :vrroomid AND e.attemptid {$insql} AND e.verb {$verbsql}
                        AND e.timecreated >= :wfrom AND e.timecreated < :wto
               ORDER BY e.timecreated ASC, e.id ASC",
                $params + $verbparams + [
                    'vrroomid' => $vrroomid,
                    'wfrom' => $sessions[0]['from'],
                    'wto' => max(array_column($sessions, 'to')),
                ]
            );
            foreach ($rows as $row) {
                $who = (int)$row->attemptid;
                $time = (int)$row->timecreated;
                foreach ($sessions as $session) {
                    if ($time < $session['from'] || $time >= $session['to'] || !isset($session['members'][$who])) {
                        continue;
                    }
                    if (self::covers($session['members'][$who], $time)) {
                        $option['others'][] = evaluator::event_from_record($row)
                            + ['t' => (float)($time - $timestart), 'by' => 'a' . $who];
                    }
                    break;
                }
            }
            $rows->close();
        }

        // The room's time pressure: at each second someone arrives or leaves, the gentlest of those present.
        $steps = [];
        foreach ($sessions as $session) {
            $points = [$session['from']];
            foreach ($session['members'] as $intervals) {
                foreach ($intervals as [$from, $to]) {
                    $points[] = max($session['from'], $from);
                    if ($to < $session['to']) {
                        $points[] = $to;
                    }
                }
            }
            $points = array_values(array_unique($points));
            sort($points, SORT_NUMERIC);
            foreach ($points as $point) {
                $gentlest = null;
                foreach ($session['members'] as $who => $intervals) {
                    if (self::covers($intervals, $point)) {
                        $p = $pressures[$who] ?? 1.0;
                        $gentlest = $gentlest === null ? $p : min($gentlest, $p);
                    }
                }
                if ($gentlest !== null && ($steps === [] || $steps[count($steps) - 1][1] !== $gentlest)) {
                    $steps[] = [(float)($point - $timestart), $gentlest];
                }
            }
        }
        $option['pressure'] = $steps;
        return $option;
    }

    /**
     * Presence intervals of one attempt from its presence rows in any rooms, in time order: as presence::intervals(),
     * and a row in another room ends the stretch in the room before (at that row's second, at the latest).
     *
     * @param \stdClass[] $rows presence rows (objectid, timestamp), sorted by timestamp
     * @return array[] [[from, to, room key], ...] in unix seconds, sorted, disjoint
     */
    private static function keyed_intervals(array $rows): array {
        $out = [];
        $current = null;
        foreach ($rows as $row) {
            $time = (int)$row->timestamp;
            $key = (string)$row->objectid;
            if ($current === null) {
                $current = [$time, $time, $key];
                continue;
            }
            if ($key !== $current[2]) {
                $out[] = [$current[0], min($current[1] + presence::TAIL, $time), $current[2]];
                $current = [$time, $time, $key];
            } else if ($time - $current[1] > presence::GAP) {
                $out[] = [$current[0], $current[1] + presence::TAIL, $current[2]];
                $current = [$time, $time, $key];
            } else {
                $current[1] = $time;
            }
        }
        if ($current !== null) {
            $out[] = [$current[0], $current[1] + presence::TAIL, $current[2]];
        }
        return array_values(array_filter($out, fn($interval) => $interval[1] > $interval[0]));
    }

    /**
     * Whether some intervals cover a second ([from, to)).
     *
     * @param array[] $intervals [[from, to], ...]
     * @param int $time unix time
     * @return bool
     */
    private static function covers(array $intervals, int $time): bool {
        foreach ($intervals as [$from, $to]) {
            if ($from <= $time && $time < $to) {
                return true;
            }
        }
        return false;
    }

    /**
     * Each attempt's time pressure, 0 to 1: its student's override, else the activity's (overrides).
     *
     * @param int $vrroomid the activity
     * @param \stdClass $attempt this attempt (id, userid)
     * @param int[] $otherids the other attempts, all of this activity
     * @return float[] attempt id => time pressure
     */
    private static function pressures(int $vrroomid, \stdClass $attempt, array $otherids): array {
        global $DB;
        $vrroom = $DB->get_record('vrroom', ['id' => $vrroomid], 'id, timepressure') ?: (object)['id' => $vrroomid];
        $pressures = [(int)$attempt->id => overrides::effective_timepressure($vrroom, (int)$attempt->userid) / 100.0];
        if (!$otherids) {
            return $pressures;
        }
        [$insql, $params] = $DB->get_in_or_equal($otherids, SQL_PARAMS_NAMED, 'pa');
        $users = $DB->get_records_select_menu(
            'vrroom_attempts',
            "vrroomid = :vrroomid AND id {$insql}",
            $params + ['vrroomid' => $vrroomid],
            '',
            'id, userid'
        );
        $byuser = [];
        foreach ($users as $id => $userid) {
            $userid = (int)$userid;
            $byuser[$userid] = $byuser[$userid] ?? overrides::effective_timepressure($vrroom, $userid) / 100.0;
            $pressures[(int)$id] = $byuser[$userid];
        }
        return $pressures;
    }
}
