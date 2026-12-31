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

/**
 * Activity page: the learner's attempts and the room's launcher.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once($CFG->dirroot . '/mod/vrroom/lib.php');

use mod_vrroom\local\character\host;
use mod_vrroom\local\grading\grader;
use mod_vrroom\local\live_settings;
use mod_vrroom\local\packages\lost_files;
use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\runtime\preflight;
use mod_vrroom\local\runtime\registry as runtime_registry;
use mod_vrroom\local\scene\environment_registry;

$id = required_param('id', PARAM_INT);
[$course, $cm] = get_course_and_cm_from_cmid($id, 'vrroom');

require_login($course, true, $cm);
$context = context_module::instance($cm->id);
require_capability('mod/vrroom:view', $context);

$vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);

vrroom_view($vrroom, $course, $cm, $context);

$PAGE->set_url('/mod/vrroom/view.php', ['id' => $cm->id]);
$PAGE->set_title(format_string($vrroom->name, true, ['context' => $context]));
$PAGE->set_heading(format_string($course->fullname, true, ['context' => context_course::instance($course->id)]));

// Resolve the run mode before any output, so a broken one shows a clear message.
$runtime = null;
$runtimeerror = '';
try {
    $runtime = runtime_registry::get($vrroom->runtime);
    $ready = $runtime->readiness();
    if (!$ready->ready) {
        $runtimeerror = get_string('runtimenotready', 'vrroom', s($ready->message));
        $runtime = null;
    }
} catch (\moodle_exception $e) {
    $runtimeerror = get_string('errorunknownruntime', 'vrroom', s($vrroom->runtime));
    $runtime = null;
}

// The user's attempts.
$canattempt = has_capability('mod/vrroom:attempt', $context);
$canpreview = has_capability('mod/vrroom:manage', $context);
$attempts = $DB->get_records('vrroom_attempts', ['vrroomid' => $vrroom->id, 'userid' => $USER->id], 'attempt ASC');
$hasinprogress = false;
foreach ($attempts as $attempt) {
    if ($attempt->state === 'inprogress') {
        $hasinprogress = true;
    }
}
// The table and the final grade (the room draws them again when an attempt ends in place).
$summary = \mod_vrroom\output\attempts_summary::for_user($vrroom, $context, (int)$USER->id);
$attemptcount = count($attempts);
$maxattempts = (int)$vrroom->maxattempts;
$attemptsover = $maxattempts > 0 && $attemptcount >= $maxattempts;
// After a failed attempt the activity may wait for a teacher, as attempt_manager does when an attempt is started.
$waits = \mod_vrroom\local\attempt\attempt_manager::waits_for_teacher($vrroom, (int)$USER->id);
$canstart = $canattempt && ($hasinprogress || (!$attemptsover && !$waits));
$attemptsleft = $maxattempts === 0 ? -1 : max(0, $maxattempts - $attemptcount);

$message = '';
if ($canattempt) {
    if (!$canstart) {
        $message = get_string($attemptsover ? 'nomoreattempts' : 'errorfailedwaitteacher', 'vrroom');
    }
} else if (!$canpreview) {
    $message = get_string('cannotattempt', 'vrroom');
}

// A room whose files did not come with the backup: nobody but those who may edit it enters it.
$lostnotice = lost_files::notice((int)$vrroom->id, $canpreview);
if ($lostnotice !== '' && !$canpreview) {
    $message = $lostnotice;
    $canstart = false;
    $runtime = null;
}

// What to expect: what the room asks for and what entering it starts, before anything starts. The
// activity description above already says the goal; this adds the tasks, the time limit, the hints,
// the attempts and the grading, all from the task graph and the activity settings.
$expect = [];
$expectenter = '';
// A short line under the tiles when hints cost points ('' otherwise).
$hintline = '';
// The front door's facts as tiles: [before, value, after, icon].
$facts = [];
if ($canattempt && $canstart) {
    $graph = json_decode((string)($vrroom->graphjson ?? ''), true);
    $graph = is_array($graph) ? $graph : [];
    $total = 0;
    $required = 0;
    $hintcount = 0;
    $hintcost = 0.0;
    foreach (is_array($graph['objectives'] ?? null) ? $graph['objectives'] : [] as $objective) {
        if (!is_array($objective) || !isset($objective['id'])) {
            continue;
        }
        $total++;
        if (($objective['required'] ?? false) === true) {
            $required++;
        }
        foreach (is_array($objective['hints'] ?? null) ? $objective['hints'] : [] as $hint) {
            if (is_array($hint)) {
                $hintcount++;
                $penalty = $hint['penalty'] ?? 0;
                $hintcost = max($hintcost, is_int($penalty) || is_float($penalty) ? (float)$penalty : 0.0);
            }
        }
    }
    if ($total > 0) {
        $facts[] = ['before' => '', 'value' => (string)$total,
            'after' => get_string($total === 1 ? 'facttask' : 'facttasks', 'vrroom'), 'icontasks' => true];
        if ($required === 0) {
            $expect[] = get_string('expecttasks', 'vrroom', $total);
        } else if ($required === $total) {
            $expect[] = get_string('expecttasksallrequired', 'vrroom', $total);
        } else {
            $expect[] = get_string('expecttasksrequired', 'vrroom', (object)['total' => $total, 'required' => $required]);
        }
    }
    $timelimit = max(0, (int)($graph['timelimit'] ?? 0));
    if ($timelimit > 0) {
        $expect[] = get_string('expecttimelimit', 'vrroom', format_time($timelimit));
        $facts[] = ['before' => '', 'value' => format_time($timelimit), 'after' => get_string('facttimelimit', 'vrroom'),
            'icontime' => true];
    }
    if ($hintcount > 0 && $hintcost > 0) {
        $hintline = get_string('expecthintscost', 'vrroom', format_float($hintcost, 2, true, true));
    }
    if ($hintcount > 0) {
        $expect[] = $hintcost > 0
            ? get_string('expecthintscost', 'vrroom', format_float($hintcost, 2, true, true))
            : get_string('expecthints', 'vrroom');
    }
    if ($maxattempts === 0) {
        $expect[] = get_string('expectattemptsunlimited', 'vrroom');
        $facts[] = ['before' => '', 'value' => get_string('factunlimited', 'vrroom'),
            'after' => get_string('factattempts', 'vrroom'), 'iconattempts' => true];
    } else {
        $expect[] = get_string('expectattempts', 'vrroom', (object)['left' => $attemptsleft, 'max' => $maxattempts]);
        $facts[] = ['before' => '', 'value' => (string)$attemptsleft,
            'after' => get_string($attemptsleft === 1 ? 'factattemptleft' : 'factattemptsleft', 'vrroom'),
            'iconattempts' => true];
    }
    if ((int)$vrroom->grade > 0) {
        $methods = grader::grade_options();
        $method = $methods[(int)$vrroom->grademethod] ?? '';
        $max = format_float((float)$vrroom->grade, 2, true, true);
        $expect[] = ($maxattempts !== 1 && $method !== '')
            ? get_string('expectgradedmethod', 'vrroom', (object)['max' => $max, 'method' => $method])
            : get_string('expectgraded', 'vrroom', $max);
        $facts[] = ['before' => get_string('factgraded', 'vrroom'), 'value' => $max, 'after' => '', 'icongrade' => true];
    } else {
        $expect[] = get_string('expectnotgraded', 'vrroom');
    }
    // The attempt in progress keeps its own deadline: its timer runs whether the room is open or not.
    $inprogress = null;
    foreach ($attempts as $attempt) {
        if ($attempt->state === 'inprogress') {
            $inprogress = $attempt;
        }
    }
    if ($inprogress !== null) {
        $expectenter = get_string((int)($inprogress->timedue ?? 0) > 0 ? 'expectresumetimer' : 'expectresume', 'vrroom');
    } else {
        $expectenter = get_string($timelimit > 0 ? 'expectentertimer' : 'expectenter', 'vrroom');
    }
}

// Rooms from room packs: credits for everyone, a warning to teachers when a pack room is not installed.
$scenes = [];
foreach ($DB->get_fieldset_select('vrroom_scenes', 'scenejson', 'vrroomid = ?', [$vrroom->id]) as $scenejson) {
    $scene = json_decode((string)$scenejson, true);
    if (is_array($scene)) {
        $scenes[] = $scene;
    }
}
$environments = environment_registry::describe_scenes($scenes);

// The front door's picture: the preview of the first room's surroundings (a preset or a pack room).
$previewurl = '';
$firstscene = $DB->get_records('vrroom_scenes', ['vrroomid' => $vrroom->id], 'sortorder ASC, id ASC', 'id, scenejson', 0, 1);
$firstscene = $firstscene ? json_decode((string)reset($firstscene)->scenejson, true) : null;
$firstenv = is_array($firstscene) && is_array($firstscene['environment'] ?? null) ? $firstscene['environment'] : [];
$envdef = null;
if (($firstenv['type'] ?? '') === 'preset' && is_string($firstenv['preset'] ?? null)) {
    $envdef = environment_registry::get($firstenv['preset']);
} else if (($firstenv['type'] ?? '') === 'pack' && is_string($firstenv['pack'] ?? null) && is_string($firstenv['room'] ?? null)) {
    $envdef = environment_registry::get_pack_room($firstenv['pack'], $firstenv['room'], (int)$vrroom->id);
}
if ($envdef !== null) {
    $previewurl = (string)(environment_registry::preview_url($envdef) ?? '');
}

// How to move, beside its picture: the stairs of a room with more than one floor, and flying when
// the activity allows it (Flying and Flying through walls, then the graph's "movement").
$movements = \mod_vrroom\local\movement::allowed($vrroom);
$canfly = in_array('fly', $movements, true) || in_array('noclip', $movements, true);
$flyhint = in_array('fly', $movements, true) ? (in_array('noclip', $movements, true) ? 'both' : 'walls') : 'noclip';
$multilevel = $envdef !== null && !empty($envdef['walkurl']) && is_array($envdef['levels'] ?? null)
    && count($envdef['levels']) > 1;
$howtomoreline = '';
$howtomoretouch = '';
if ($multilevel) {
    $howtomoreline = get_string($canfly ? 'howtomovestairsfly' : 'howtomovestairs', 'vrroom');
    $howtomoretouch = $howtomoreline;
} else if ($canfly) {
    $howtomoreline = get_string('howtomoveflydesktop_' . $flyhint, 'vrroom');
    $howtomoretouch = get_string('howtomoveflytouch', 'vrroom');
}

$rootid = 'vrroom-root-' . $cm->id;
$templatecontext = [
    'rootid' => $rootid,
    'cmid' => (int)$cm->id,
    'hasattempts' => $summary['hasattempts'],
    'attempts' => $summary['attempts'],
    'finalgrade' => $summary['finalgrade'],
    'message' => $message,
    'hasexpect' => $expectenter !== '',
    'expect' => $expect,
    'expectenter' => $expectenter,
    'hintline' => $hintline,
    'howtomoreline' => $howtomoreline,
    'howtomoretouch' => $howtomoretouch,
    'facts' => $facts,
    'hasfacts' => !empty($facts),
    'previewurl' => $previewurl,
    'hasroot' => $runtime !== null,
    'reporturl' => has_capability('mod/vrroom:viewreports', $context)
        ? (new moodle_url('/mod/vrroom/report.php', ['id' => $cm->id]))->out(false) : '',
    'editurl' => $canpreview ? (new moodle_url('/mod/vrroom/edit.php', ['id' => $cm->id]))->out(false) : '',
    ...\mod_vrroom\output\report_attempt::paintings($vrroom, $context, array_map('intval', array_keys($attempts))),
    'hascredits' => !empty($environments['credits']),
    'credits' => $environments['credits'],
];

if ($runtime !== null) {
    $boot = [
        'cmid' => (int)$cm->id,
        'rootid' => $rootid,
        'canattempt' => $canattempt,
        'canpreview' => $canpreview,
        'hasinprogress' => $hasinprogress,
        'canstart' => $canstart,
        'attemptsleft' => $attemptsleft,
        // The page already explains why the room cannot be opened (no attempts left, or no
        // permission), so the client does not add a second, vaguer notice of its own.
        'hasmessage' => $message !== '' && !$canstart && !$canpreview,
    ];
    $entry = $runtime->client_entry();
    $PAGE->requires->js_call_amd($entry['module'], $entry['function'], [$boot]);
}

echo $OUTPUT->header();
if ($runtimeerror !== '') {
    // The message is a lang string whose only variable part went through s() above.
    echo $OUTPUT->notification($runtimeerror, \core\output\notification::NOTIFY_ERROR);
}
// Managers see whether this run mode's live rooms will work, above the room, when live mode is on.
if ($runtime !== null && $canpreview && (int)($vrroom->livemode ?? live_settings::MODE_OFF) !== live_settings::MODE_OFF) {
    $livecheck = preflight::check($runtime, $vrroom, $context);
    if ($livecheck !== null) {
        // Every part of the check is plain text escaped by preflight::render_body().
        echo $OUTPUT->notification(preflight::render_body($livecheck), preflight::notification_type($livecheck), false);
    }
}
// Headsets need HTTPS: one line for teachers here (students see it only in the room's help).
if ($canpreview && !is_https()) {
    echo $OUTPUT->notification(get_string('xrneedshttps', 'vrroom'), \core\output\notification::NOTIFY_INFO);
}
if ($lostnotice !== '' && $canpreview) {
    echo $OUTPUT->notification(s($lostnotice), \core\output\notification::NOTIFY_ERROR, false);
}
// Rooms the notice above does not name already.
$environments['missing'] = array_diff($environments['missing'], array_filter(
    $environments['missing'],
    fn($key) => preg_match('/^' . environment_registry::PACKAGE_PREFIX . '(\d+)\//', $key, $m)
        && package_store::get_lost((int)$m[1]) !== null
));
if ($environments['missing'] && $canpreview) {
    echo $OUTPUT->notification(
        get_string('envmissing', 'vrroom', s(implode(', ', $environments['missing']))),
        \core\output\notification::NOTIFY_WARNING
    );
}
if ($canpreview) {
    echo $OUTPUT->render_from_template(
        'mod_vrroom/story_problems',
        \mod_vrroom\local\story\checker::template_context(\mod_vrroom\external\check_story::problems_of((int)$vrroom->id))
    );
}
// What the character brains tell teachers (a goal that looks hard to reach); none for anyone else (host checks it).
foreach (host::activity_notices($cm) as $notice) {
    // The brain's own HTML, escaped by the brain.
    echo $OUTPUT->notification($notice, \core\output\notification::NOTIFY_WARNING, false);
}
echo $OUTPUT->render_from_template('mod_vrroom/view_page', $templatecontext);
echo $OUTPUT->footer();
