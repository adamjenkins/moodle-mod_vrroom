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
 * Activity settings form for mod_vrroom.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

require_once($CFG->dirroot . '/course/moodleform_mod.php');

use mod_vrroom\local\attempt\mechanics;
use mod_vrroom\local\daylight;
use mod_vrroom\local\grading\grader;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\live_settings;
use mod_vrroom\local\weather;
use mod_vrroom\local\movement;
use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\questions\mode;
use mod_vrroom\local\runtime\preflight;
use mod_vrroom\local\runtime\registry as runtime_registry;
use mod_vrroom\local\template\field_carry;
use mod_vrroom\local\template\registry as template_registry;

/**
 * Activity settings form: general settings, run mode, template fields, live mode, attempts and grading.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class mod_vrroom_mod_form extends moodleform_mod {
    /** @var string Template shown first for a new activity. */
    private const DEFAULT_TEMPLATE = 'gallery';

    /** @var string|null|false Resolved template name, null for none, false until resolved. */
    private string|null|false $resolvedtemplate = false;

    /**
     * Define the form.
     */
    public function definition() {
        global $PAGE;
        $mform = $this->_form;
        $courseid = (int)$this->current->course;

        // General.
        $mform->addElement('header', 'general', get_string('general', 'form'));
        $mform->addElement('text', 'name', get_string('name'), ['size' => '64']);
        $mform->setType('name', PARAM_TEXT);
        $mform->addRule('name', null, 'required', null, 'client');
        $mform->addRule('name', get_string('maximumchars', '', 255), 'maxlength', 255, 'client');
        $this->standard_intro_elements();

        // Run mode and template.
        $mform->addElement('header', 'vrroomsettings', get_string('vrroomsettings', 'vrroom'));
        $mform->setExpanded('vrroomsettings');
        // A new activity may instead start from a story of the story library (stories.php).
        if (empty($this->_instance) && \mod_vrroom\local\stories\story_library::can_use(\context_course::instance($courseid))) {
            $mform->addElement('static', 'vrroom_storylink', '', html_writer::link(
                \mod_vrroom\local\stories\story_library::url($courseid),
                get_string('storystartfrom', 'mod_vrroom')
            ));
        }

        // Only run modes that can launch now are offered, plus the activity's own one (marked when it
        // is not ready), so a teacher cannot pick a run mode that would lock students out (view.php).
        $runtimechoices = $this->get_runtime_choices();
        if (count($runtimechoices) === 1) {
            // Nothing to choose: say which run mode the room uses.
            $mform->addElement('hidden', 'runtime', array_key_first($runtimechoices));
            $mform->setType('runtime', PARAM_PLUGIN);
            $mform->setConstant('runtime', array_key_first($runtimechoices));
            $mform->addElement('static', 'runtimestatic', get_string('runtime', 'vrroom'), reset($runtimechoices));
            $mform->addHelpButton('runtimestatic', 'runtime', 'vrroom');
        } else {
            $mform->addElement('select', 'runtime', get_string('runtime', 'vrroom'), $runtimechoices);
            $mform->setType('runtime', PARAM_PLUGIN);
            $mform->setDefault('runtime', isset($runtimechoices['builtin']) ? 'builtin' : array_key_first($runtimechoices));
            $mform->addHelpButton('runtime', 'runtime', 'vrroom');
        }

        // Registered on every request, so the reload that follows a press still counts as a
        // no-submit press although the select has become a hidden field by then.
        $mform->registerNoSubmitButton('vrroom_choosetemplate');

        $name = $this->resolve_template();
        if ($name !== null) {
            // What was typed in another template's fields survives switching to it and back
            // (Gallery, Escape, Gallery): kept in the session for this form, posted again here.
            field_carry::apply(
                $courseid . ':' . ($this->_instance ? 'cm' . (int)$this->_cm->id : 'section' . (int)$this->_section),
                $name,
                // A submit button: only whether it was sent counts (PARAM_INT would clean its label to 0).
                optional_param('vrroom_choosetemplate', '', PARAM_RAW) !== '',
                optional_param('vrroom_formtemplate', '', PARAM_PLUGIN)
            );
        }
        if ($name === null && $this->_instance) {
            // The activity's template is no longer installed: nothing to show or change.
            $mform->addElement(
                'static',
                'templatemissing',
                get_string('template', 'vrroom'),
                get_string('errorunknowntemplate', 'vrroom', s((string)($this->current->template ?? '')))
            );
        } else if ($name !== null) {
            $template = template_registry::get($name);
            $lockreason = $this->template_lock_reason();
            if ($lockreason === null) {
                // The template can still be chosen: changing it reloads the form with that template's
                // fields (the no-submit button, pressed by mod_vrroom/template_select on change), as the
                // course format select does (course/edit_form.php). Nothing is saved until Save.
                $mform->addElement('select', 'template', get_string('template', 'vrroom'), template_registry::get_choices());
                $mform->setType('template', PARAM_PLUGIN);
                $mform->setDefault('template', $name);
                $mform->addHelpButton('template', 'template', 'vrroom');
                $mform->addElement('submit', 'vrroom_choosetemplate', get_string('choosetemplatebutton', 'vrroom'));
                $PAGE->requires->js_call_amd('mod_vrroom/template_select', 'init', ['id_template', 'id_vrroom_choosetemplate']);
                // Which template's fields this page shows: a Save pressed after changing the select
                // without the reload button (no JavaScript) keeps these fields and what was typed in
                // them, and validation() asks for the reload instead of saving.
                $mform->addElement('hidden', 'vrroom_formtemplate', $name);
                $mform->setType('vrroom_formtemplate', PARAM_PLUGIN);
                $mform->setConstant('vrroom_formtemplate', $name);
            } else {
                // Students have attempts, or the room was edited in the room editor: changing the
                // template would rebuild the room and lose that work.
                $mform->addElement('hidden', 'template', $name);
                $mform->setType('template', PARAM_PLUGIN);
                $mform->setDefault('template', $name);
                $mform->addElement('static', 'templatename', get_string('template', 'vrroom'), s($template->get_display_name()));
                $mform->addElement('static', 'templatelocked', '', get_string('templatelocked' . $lockreason, 'vrroom'));
            }
            $help = $template->get_chooser_help();
            if ($help !== '') {
                $mform->addElement('static', 'templatedescription', '', s($help));
            }

            if ($this->is_customised()) {
                // The room editor owns the room now: the template's fields would not be used.
                $mform->addElement('static', 'customisednotice', '', get_string('customisednotice', 'vrroom'));
                $mform->addElement('advcheckbox', 'vrroom_rebuild', get_string('rebuild', 'vrroom'));
                $mform->addHelpButton('vrroom_rebuild', 'rebuild', 'vrroom');
                $mform->setDefault('vrroom_rebuild', 0);
            } else {
                $template->define_form($this, $mform, $courseid);
            }
        } else {
            // No template plugin is installed at all.
            $mform->addElement(
                'static',
                'templatemissing',
                get_string('template', 'vrroom'),
                get_string('notemplates', 'vrroom')
            );
        }

        // This activity's own room and exhibit files, to download as they were uploaded.
        $this->add_package_downloads($mform);

        // Flying (also through walls); running is always allowed.
        $this->define_flying($mform, $name);

        // Live mode.
        $this->define_live_mode($mform);

        // Attempts and grading.
        $mform->addElement('header', 'attemptsandgrading', get_string('attemptsandgrading', 'vrroom'));

        $mform->addElement('select', 'grademethod', get_string('grademethod', 'vrroom'), grader::grade_options());
        $mform->setDefault('grademethod', grader::GRADE_HIGHEST);
        $mform->addHelpButton('grademethod', 'grademethod', 'vrroom');

        $attemptoptions = [0 => get_string('unlimited')];
        for ($i = 1; $i <= 10; $i++) {
            $attemptoptions[$i] = $i;
        }
        $mform->addElement('select', 'maxattempts', get_string('maxattempts', 'vrroom'), $attemptoptions);
        $mform->setDefault('maxattempts', 0);

        $mform->addElement(
            'select',
            'questionmode',
            get_string('questionmode', 'vrroom'),
            mode::mode_options()
        );
        $mform->setDefault('questionmode', mode::ONCE);
        $mform->addHelpButton('questionmode', 'questionmode', 'vrroom');
        // Once students have attempts the question mode is fixed: open attempts were started under
        // it, and finished ones are graded with it (instance_manager::update_instance() keeps the
        // stored values too). A hard-frozen field shows the stored value and submits it unchanged.
        $questionslocked = $this->_instance && instance_manager::has_attempts((int)$this->_instance);
        if ($questionslocked) {
            $mform->hardFreeze('questionmode');
        }
        if (!$questionslocked || mode::clean($this->current->questionmode ?? null) === mode::RETRY) {
            $mform->addElement(
                'select',
                'retrypenalty',
                get_string('retrypenalty', 'vrroom'),
                mode::penalty_options()
            );
            $mform->setDefault('retrypenalty', (string)mode::DEFAULT_PENALTY);
            $mform->addHelpButton('retrypenalty', 'retrypenalty', 'vrroom');
            if ($questionslocked) {
                $mform->hardFreeze('retrypenalty');
            } else {
                $mform->hideIf('retrypenalty', 'questionmode', 'neq', mode::RETRY);
            }
        }
        if ($questionslocked) {
            $mform->addElement('static', 'questionmodelocked', '', get_string('questionmodelockedattempts', 'vrroom'));
        }

        // A room's mechanics: meters that run down (a time limit, so it can be slowed or switched off), and an attempt
        // that can fail (the fire goes out).
        $mform->addElement('select', 'timepressure', get_string('timepressure', 'vrroom'), mechanics::timepressure_options());
        $mform->setDefault('timepressure', mechanics::TIMEPRESSURE_DEFAULT);
        $mform->addHelpButton('timepressure', 'timepressure', 'vrroom');
        $mform->addElement('select', 'failgrade', get_string('failgrade', 'vrroom'), [
            mechanics::FAILGRADE_ZERO => get_string('failgrade_zero', 'vrroom'),
            mechanics::FAILGRADE_EARNED => get_string('failgrade_earned', 'vrroom'),
        ]);
        $mform->setDefault('failgrade', mechanics::FAILGRADE_ZERO);
        $mform->addHelpButton('failgrade', 'failgrade', 'vrroom');
        $mform->addElement('select', 'failretry', get_string('failretry', 'vrroom'), [
            mechanics::FAILRETRY_NOW => get_string('failretry_now', 'vrroom'),
            mechanics::FAILRETRY_TEACHER => get_string('failretry_teacher', 'vrroom'),
        ]);
        $mform->setDefault('failretry', mechanics::FAILRETRY_NOW);
        $mform->addHelpButton('failretry', 'failretry', 'vrroom');

        // The time of day, in rooms that have times of day (the campsite): when it starts, and whether days cycle.
        $mform->addElement('select', 'startmood', get_string('startmood', 'vrroom'), daylight::startmood_options());
        $mform->setDefault('startmood', '');
        $mform->addHelpButton('startmood', 'startmood', 'vrroom');
        $mform->addElement('select', 'daycycle', get_string('daycycle', 'vrroom'), daylight::daycycle_options());
        $mform->setDefault('daycycle', 0);
        $mform->addHelpButton('daycycle', 'daycycle', 'vrroom');
        // The weather, in rooms that declare weathers (the campsite): laid over the time of day.
        $mform->addElement('select', 'weather', get_string('weather', 'vrroom'), weather::options());
        $mform->setDefault('weather', '');
        $mform->addHelpButton('weather', 'weather', 'vrroom');
        // The room's switch over its characters' brains; not offered where no brain is installed (the choice is kept).
        if (\mod_vrroom\local\character\host::enabled()) {
            $mform->addElement('select', 'characterai', get_string('characterai', 'vrroom'), [
                1 => get_string('characterai_on', 'vrroom'),
                0 => get_string('characterai_off', 'vrroom'),
            ]);
            $mform->setDefault('characterai', 1);
            $mform->addHelpButton('characterai', 'characterai', 'vrroom');
            $mform->addElement('selectyesno', 'characterhint', get_string('characterhint', 'vrroom'));
            $mform->setDefault('characterhint', 1);
            $mform->addHelpButton('characterhint', 'characterhint', 'vrroom');
            $mform->hideIf('characterhint', 'characterai', 'eq', 0);
        }

        $this->standard_grading_coursemodule_elements();

        $this->standard_coursemodule_elements();
        $this->add_action_buttons();
    }

    /**
     * Prepare the defaults: the stored template config fills the template's fields.
     *
     * Only the resolved template is asked, and only when its fields are on the form (not for a
     * customised room, whose template fields are not shown).
     *
     * @param array $defaultvalues Form defaults, changed in place.
     */
    public function data_preprocessing(&$defaultvalues) {
        parent::data_preprocessing($defaultvalues);

        if (isset($defaultvalues['retrypenalty'])) {
            // The stored number ("0.5000000") as the key of its choice ("0.5"), so a frozen field shows it.
            $defaultvalues['retrypenalty'] = (string)mode::clean_penalty($defaultvalues['retrypenalty']);
        }

        $name = $this->resolve_template();
        if ($name === null || $this->is_customised()) {
            return;
        }
        $template = template_registry::get($name);

        if ($this->_instance && !empty($this->_cm)) {
            $config = instance_manager::decode_config($defaultvalues['templateconfig'] ?? null);
            $template->data_preprocessing($defaultvalues, $config, context_module::instance($this->_cm->id));
            return;
        }
        $template->data_preprocessing($defaultvalues, null, null);
    }

    /**
     * Validate the form.
     *
     * @param array $data Submitted data.
     * @param array $files Submitted files.
     * @return array element name => error
     */
    public function validation($data, $files) {
        $errors = parent::validation($data, $files);

        if (isset($data['grade']) && (int)$data['grade'] < 0) {
            $errors['grade'] = get_string('errorscalenotsupported', 'vrroom');
        }

        $runtimechoices = $this->get_runtime_choices();
        if (isset($data['runtime']) && !isset($runtimechoices[(string)$data['runtime']])) {
            $errors['runtime'] = get_string('errorruntimenotready', 'vrroom');
        }
        $errors = array_merge($errors, $this->validate_live_mode($data));
        if (isset($errors['runtime']) && count($runtimechoices) === 1) {
            // The run mode is shown as text (a hidden field carries it): put the error where it is seen.
            $errors['runtimestatic'] = $errors['runtime'];
            unset($errors['runtime']);
        }

        $name = $this->resolve_template();
        if ($name === null && $this->_instance) {
            $errors['name'] = get_string('errorunknowntemplate', 'vrroom', s((string)($this->current->template ?? '')));
            return $errors;
        }
        if ($name === null) {
            $errors['name'] = get_string('notemplates', 'vrroom');
            return $errors;
        }
        if (isset($data['template']) && (string)$data['template'] !== $name) {
            // The select was changed but the page still shows the fields of the template it was
            // loaded with (Save pressed instead of the reload button): saving would build the new
            // template from the old one's fields.
            $errors['template'] = get_string('errortemplatenotshown', 'vrroom', get_string('choosetemplatebutton', 'vrroom'));
        }
        if ($this->is_customised()) {
            // The template's fields are not on the form, so there is nothing of it to validate.
            return $errors;
        }
        $template = template_registry::get($name);
        return array_merge($errors, $template->validation($data, $files, (int)$this->current->course));
    }

    /**
     * The run modes the form offers: those ready to launch, plus the activity's current one.
     *
     * The current run mode is kept even when it is not ready (or no longer installed), marked as such,
     * so that editing the activity never changes its run mode silently.
     *
     * @return array run mode name => escaped label, sorted as the registry sorts them
     */
    protected function get_runtime_choices(): array {
        $current = $this->_instance ? (string)($this->current->runtime ?? '') : '';
        $choices = [];
        foreach (runtime_registry::get_all() as $runtimename => $runtime) {
            try {
                $ready = $runtime->readiness()->ready;
            } catch (\Throwable $e) {
                $ready = false;
            }
            $label = s($runtime->get_display_name());
            if ($ready) {
                $choices[$runtimename] = $label;
            } else if ($runtimename === $current) {
                $choices[$runtimename] = get_string('runtimenotreadychoice', 'vrroom', $label);
            }
        }
        if ($current !== '' && !isset($choices[$current])) {
            // The activity's run mode is no longer installed.
            $choices[$current] = get_string('runtimenotreadychoice', 'vrroom', s($current));
        }
        if (!$choices) {
            // No run mode is ready on this site (none should be missing the built-in viewer): offer all,
            // so the form can still be saved; the activity page explains what is wrong.
            foreach (runtime_registry::get_all() as $runtimename => $runtime) {
                $choices[$runtimename] = get_string('runtimenotreadychoice', 'vrroom', s($runtime->get_display_name()));
            }
        }
        return $choices;
    }

    /**
     * Add the live mode settings, offered only when an installed run mode can run a live room.
     *
     * @param \MoodleQuickForm $mform The form.
     */
    protected function define_live_mode(\MoodleQuickForm $mform): void {
        $livecapable = [];
        $singleroom = [];
        $livemax = 0;
        foreach (runtime_registry::get_all() as $runtimename => $runtime) {
            $capabilities = $runtime->capabilities();
            if ($capabilities->maxusers >= 2) {
                $livecapable[] = $runtimename;
                $livemax = max($livemax, $capabilities->maxusers);
                if (!$capabilities->multirooms) {
                    $singleroom[] = $runtimename;
                }
            }
        }
        $mform->addElement('header', 'livemodeheader', get_string('livemodeheader', 'vrroom'));
        if (!$livecapable) {
            $mform->addElement('static', 'livemodeunavailable', '', get_string('livemodeunavailable', 'vrroom'));
            return;
        }
        $mform->addElement(
            'select',
            'livemode',
            get_string('livemode', 'vrroom'),
            [
                live_settings::MODE_OFF => get_string('livemodeoff', 'vrroom'),
                live_settings::MODE_FIXED => get_string('livemodeon', 'vrroom'),
                live_settings::MODE_DYNAMIC => get_string('livemodedynamic', 'vrroom'),
            ]
        );
        $mform->setDefault('livemode', live_settings::MODE_OFF);
        $mform->addHelpButton('livemode', 'livemode', 'vrroom');
        // Each live run mode may say plainly whether its live rooms will work here, shown for that run mode only.
        $allruntimes = runtime_registry::get_all();
        $vrroom = $this->_instance && $this->current ? (object)(array)$this->current : null;
        foreach ($livecapable as $runtimename) {
            $check = preflight::check($allruntimes[$runtimename], $vrroom, $this->context);
            if ($check === null) {
                continue;
            }
            $element = 'livepreflight_' . $runtimename;
            $mform->addElement('static', $element, get_string('livepreflight', 'vrroom'), preflight::render_alert($check));
            $mform->hideIf($element, 'livemode', 'eq', live_settings::MODE_OFF);
            $mform->hideIf($element, 'runtime', 'neq', $runtimename);
        }
        $rooms = [0 => get_string('liveroomsnolimit', 'vrroom')];
        for ($i = 1; $i <= live_settings::MAX_ROOMS; $i++) {
            $rooms[$i] = $i;
        }
        $mform->addElement('select', 'liverooms', get_string('liverooms', 'vrroom'), $rooms);
        $mform->setDefault('liverooms', live_settings::DEFAULT_ROOMS);
        $mform->addHelpButton('liverooms', 'liverooms', 'vrroom');
        $mform->hideIf('liverooms', 'livemode', 'eq', live_settings::MODE_OFF);
        $options = [];
        for ($i = 2; $i <= $livemax; $i++) {
            $options[$i] = $i;
        }
        $mform->addElement('select', 'livemaxusers', get_string('livemaxusers', 'vrroom'), $options);
        $mform->setDefault('livemaxusers', min(6, $livemax));
        $mform->addHelpButton('livemaxusers', 'livemaxusers', 'vrroom');
        $mform->hideIf('livemaxusers', 'livemode', 'eq', live_settings::MODE_OFF);
        // Webcams on the avatars: only the built-in run mode sends video (browser to browser, like the voice).
        $mform->addElement('advcheckbox', 'livevideo', get_string('livevideo', 'vrroom'));
        $mform->setDefault('livevideo', live_settings::DEFAULT_VIDEO);
        $mform->addHelpButton('livevideo', 'livevideo', 'vrroom');
        $mform->hideIf('livevideo', 'livemode', 'eq', live_settings::MODE_OFF);
        $mform->hideIf('livevideo', 'runtime', 'neq', live_settings::VIDEO_RUNTIME);

        // Who may change the slides on a room's screen in a live room.
        $mform->addElement('select', 'presenters', get_string('presenters', 'vrroom'), [
            0 => get_string('presenters_teachers', 'vrroom'),
            1 => get_string('presenters_lectern', 'vrroom'),
        ]);
        $mform->setDefault('presenters', 0);
        $mform->addHelpButton('presenters', 'presenters', 'vrroom');
        $mform->hideIf('presenters', 'livemode', 'eq', live_settings::MODE_OFF);

        // A speaker on one of the room's stages is heard by everyone in the live room.
        $mform->addElement(
            'advcheckbox',
            'stagevoice',
            get_string('stagevoice', 'vrroom'),
            get_string('stagevoice_label', 'vrroom')
        );
        $mform->setDefault('stagevoice', 1);
        $mform->addHelpButton('stagevoice', 'stagevoice', 'vrroom');
        $mform->hideIf('stagevoice', 'livemode', 'eq', live_settings::MODE_OFF);

        // Dancing (the avatar's moves) for the others to see in a live room.
        $mform->addElement('advcheckbox', 'livedance', get_string('livedance', 'vrroom'), get_string('livedance_label', 'vrroom'));
        $mform->setDefault('livedance', 1);
        $mform->addHelpButton('livedance', 'livedance', 'vrroom');
        $mform->hideIf('livedance', 'livemode', 'eq', live_settings::MODE_OFF);
        // Pokes reach the room's characters when alone too, so this is not hidden with the live room off.
        $mform->addElement('advcheckbox', 'allowpoke', get_string('allowpoke', 'vrroom'), get_string('allowpoke_label', 'vrroom'));
        $mform->setDefault('allowpoke', 1);
        $mform->addHelpButton('allowpoke', 'allowpoke', 'vrroom');
        // The person menu in a live room: one-to-one talks, and teachers muting one another for everyone.
        $mform->addElement(
            'advcheckbox',
            'onetoone',
            get_string('onetoone', 'vrroom'),
            get_string('onetoone_label', 'vrroom')
        );
        $mform->setDefault('onetoone', 1);
        $mform->addHelpButton('onetoone', 'onetoone', 'vrroom');
        $mform->hideIf('onetoone', 'livemode', 'eq', live_settings::MODE_OFF);
        $mform->addElement(
            'advcheckbox',
            'teachermute',
            get_string('teachermute', 'vrroom'),
            get_string('teachermute_label', 'vrroom')
        );
        $mform->setDefault('teachermute', 0);
        $mform->addHelpButton('teachermute', 'teachermute', 'vrroom');
        $mform->hideIf('teachermute', 'livemode', 'eq', live_settings::MODE_OFF);
        foreach (array_diff(array_keys(runtime_registry::get_all()), $livecapable) as $other) {
            $mform->hideIf('livemode', 'runtime', 'eq', $other);
            $mform->hideIf('liverooms', 'runtime', 'eq', $other);
            $mform->hideIf('livemaxusers', 'runtime', 'eq', $other);
        }
        // A run mode with one live room only (the companion service) ignores the number of rooms.
        foreach ($singleroom as $single) {
            $mform->hideIf('liverooms', 'runtime', 'eq', $single);
        }
    }

    /**
     * Check the live mode settings against what the chosen run mode can do.
     *
     * @param array $data Submitted data.
     * @return array element name => error
     */
    protected function validate_live_mode(array $data): array {
        if (empty($data['livemode'])) {
            return [];
        }
        $runtimename = (string)($data['runtime'] ?? ($this->current->runtime ?? 'builtin'));
        $all = runtime_registry::get_all();
        $max = isset($all[$runtimename]) ? $all[$runtimename]->capabilities()->maxusers : 0;
        if ($max < 2) {
            // The live fields are hidden for this run mode, so the error goes on the run mode select.
            return ['runtime' => get_string('errorlivenotsupported', 'vrroom')];
        }
        $errors = [];
        $users = (int)($data['livemaxusers'] ?? 0);
        if ($users < 2 || $users > $max) {
            $errors['livemaxusers'] = get_string('errorlivemaxusers', 'vrroom', $max);
        }
        $mode = (int)$data['livemode'];
        if (!live_settings::runtime_has_multirooms($runtimename)) {
            // One room only: the number of rooms is hidden and ignored, dynamic rooms are impossible.
            if ($mode === live_settings::MODE_DYNAMIC) {
                $errors['livemode'] = get_string('errorlivedynamicnotsupported', 'vrroom');
            }
            return $errors;
        }
        $rooms = (int)($data['liverooms'] ?? live_settings::DEFAULT_ROOMS);
        if ($rooms < 0 || $rooms > live_settings::MAX_ROOMS) {
            $errors['liverooms'] = get_string('errorliveroomsrange', 'vrroom', live_settings::MAX_ROOMS);
        } else if ($mode === live_settings::MODE_FIXED && $rooms === 0) {
            $errors['liverooms'] = get_string('errorliveroomsfixed', 'vrroom', live_settings::MAX_ROOMS);
        }
        return $errors;
    }

    /**
     * How visitors may move besides walking, which is always allowed: Running and Flying (walls stop the flier), on by
     * default, and Flying through walls, on by default unless the activity has an exit or a time limit a visitor could
     * get round through the walls (an escape room always has an exit), with a note saying which.
     *
     * @param \MoodleQuickForm $mform The form.
     * @param string|null $template The template shown.
     * @return void
     */
    protected function define_flying(\MoodleQuickForm $mform, ?string $template): void {
        $graphjson = $this->_instance ? (string)($this->current->graphjson ?? '') : '';
        $reasons = movement::graph_reasons($graphjson, (string)$template);
        $defaults = ['allowrun' => 1, 'allowfly' => 1, 'allownoclip' => $reasons ? 0 : 1];
        // The reload that changed the template posts the whole form, and a posted value beats a default: show the new
        // template's own (an escape room is made without flying through walls). A later save posts what the teacher chose.
        $shown = optional_param('vrroom_formtemplate', '', PARAM_PLUGIN);
        // PARAM_RAW: a submit button, only whether it was sent counts (PARAM_INT would clean its label to 0).
        $switched = optional_param('vrroom_choosetemplate', '', PARAM_RAW) !== '' && $shown !== '' && $shown !== $template;
        foreach ($defaults as $name => $default) {
            $mform->addElement('advcheckbox', $name, get_string($name, 'vrroom'), get_string($name . '_label', 'vrroom'));
            $mform->setDefault($name, $default);
            if ($switched) {
                $mform->setConstant($name, $default);
            }
            $mform->addHelpButton($name, $name, 'vrroom');
        }
        if ($reasons) {
            $mform->addElement('static', 'allowflywarning', '', \html_writer::div(
                s(get_string('allowflywarning_' . implode('', $reasons), 'vrroom')),
                'alert alert-warning mb-0'
            ));
        }
    }

    /**
     * Add the custom completion rule.
     *
     * @return string[] Names of the added elements.
     */
    public function add_completion_rules() {
        $mform = $this->_form;
        $name = 'completionobjectives' . $this->get_suffix();
        $mform->addElement('advcheckbox', $name, '', get_string('completionobjectives', 'vrroom'));
        $mform->addHelpButton($name, 'completionobjectives', 'vrroom');
        return [$name];
    }

    /**
     * Whether the custom completion rule is enabled in the submitted data.
     *
     * @param array $data Submitted data.
     * @return bool
     */
    public function completion_rule_enabled($data) {
        return !empty($data['completionobjectives' . $this->get_suffix()]);
    }

    /**
     * Clear the custom completion rule unless completion is automatic.
     *
     * @param stdClass $data Submitted data, changed in place.
     */
    public function data_postprocessing($data) {
        parent::data_postprocessing($data);
        $this->add_stored_template_values($data);
        if (!empty($data->completionunlocked)) {
            $suffix = $this->get_suffix();
            $completion = $data->{'completion' . $suffix} ?? COMPLETION_TRACKING_NONE;
            if ($completion != COMPLETION_TRACKING_AUTOMATIC) {
                $data->{'completionobjectives' . $suffix} = 0;
            }
        }
    }

    /**
     * The template this form is for.
     *
     * An existing activity keeps its template. A new one takes the template parameter (from the
     * activity chooser link, the hidden field, or the template select on a reload) when that
     * template is installed, else the only installed template, else none.
     *
     * @return string|null Template short name, or null when the teacher has to choose one first.
     */
    protected function resolve_template(): ?string {
        if ($this->resolvedtemplate !== false) {
            return $this->resolvedtemplate;
        }
        $all = template_registry::get_all();
        $name = null;
        $requested = optional_param('template', '', PARAM_PLUGIN);
        $shown = optional_param('vrroom_formtemplate', '', PARAM_PLUGIN);
        // The reload button is read raw only to test that it was sent; its value is never used.
        if ($shown !== '' && isset($all[$shown]) && optional_param('vrroom_choosetemplate', '', PARAM_RAW) === '') {
            // A submission other than the reload button keeps the fields the page showed, so what
            // the teacher typed in them survives; validation() then asks for the reload.
            $requested = $shown;
        }
        if ($this->_instance) {
            $current = (string)($this->current->template ?? '');
            $name = isset($all[$current]) ? $current : null;
            // While the template can still be changed, a reload with another template shows its fields.
            if ($name !== null && $requested !== '' && isset($all[$requested]) && $this->template_lock_reason() === null) {
                $name = $requested;
            }
        } else if ($requested !== '' && isset($all[$requested])) {
            $name = $requested;
        } else if ($all) {
            $name = isset($all[self::DEFAULT_TEMPLATE]) ? self::DEFAULT_TEMPLATE : (string)array_key_first($all);
        }
        $this->resolvedtemplate = $name;
        return $name;
    }

    /**
     * Why the template of the activity being edited can no longer be changed, or null while it can.
     *
     * @return string|null 'attempts', 'edited' or null (also null for a new activity).
     */
    protected function template_lock_reason(): ?string {
        if (!$this->_instance) {
            return null;
        }
        return instance_manager::template_lock_reason((object)[
            'id' => $this->_instance,
            'customised' => (int)($this->current->customised ?? 0),
        ]);
    }

    /**
     * Whether the room of the activity being edited was changed in the room editor.
     *
     * @return bool
     */
    protected function is_customised(): bool {
        return $this->_instance && (int)($this->current->customised ?? 0) > 0;
    }

    /**
     * For "Rebuild from the template" on a customised room, add the stored template settings.
     *
     * A customised room's form does not show the template's fields, so a rebuild would otherwise
     * compile from empty fields. The template's own data_preprocessing() turns the stored config
     * back into form values (draft file areas included), exactly as if the unchanged fields had
     * been submitted. Only absent "<template>_" keys are added.
     *
     * @param stdClass $data Submitted data, changed in place.
     */
    protected function add_stored_template_values(stdClass $data): void {
        if (!$this->is_customised() || empty($data->vrroom_rebuild) || empty($this->_cm)) {
            return;
        }
        $name = $this->resolve_template();
        if ($name === null) {
            return;
        }
        $template = template_registry::get($name);
        $values = [];
        $config = instance_manager::decode_config($this->current->templateconfig ?? null);
        $template->data_preprocessing($values, $config, context_module::instance($this->_cm->id));
        $prefix = $name . '_';
        foreach ($values as $key => $value) {
            if (str_starts_with((string)$key, $prefix) && !property_exists($data, $key)) {
                $data->{$key} = $value;
            }
        }
    }

    /**
     * This activity's own room packages (rooms and exhibits uploaded to it), each with a link that downloads it as it
     * was uploaded: for those who may edit the activity's room (mod/vrroom:manage).
     *
     * @param \MoodleQuickForm $mform The form.
     */
    private function add_package_downloads(\MoodleQuickForm $mform): void {
        if (empty($this->_instance) || empty($this->_cm)) {
            return;
        }
        if (!has_capability('mod/vrroom:manage', context_module::instance($this->_cm->id))) {
            return;
        }
        $rows = package_store::list((int)$this->_instance);
        if (!$rows) {
            return;
        }
        $canlicence = has_capability('mod/vrroom:uploadpackage', context_module::instance($this->_cm->id));
        $items = array_map(function ($row) use ($canlicence) {
            // Its licence beside its version, as its maker gave it.
            $licence = package_store::licence_label($row);
            $title = format_string($row->title) . ' (' . s($row->version) . '; ' . s($licence) . ')';
            // The links' names go into attributes, which html_writer escapes itself.
            $plain = format_string($row->title, true, ['escape' => false]) . ' (' . $row->version . '; ' . $licence . ')';
            $links = html_writer::link(
                package_store::download_url($row),
                get_string('packagedownload', 'vrroom'),
                ['aria-label' => get_string('packagedownload', 'vrroom') . ': ' . $plain]
            );
            if ($canlicence && $row->readable) {
                $links .= ' · ' . html_writer::link(
                    new moodle_url('/mod/vrroom/packagelicence.php', ['id' => $row->id]),
                    get_string('packagelicencechange', 'vrroom'),
                    ['aria-label' => get_string('packagelicencechange', 'vrroom') . ': ' . $plain]
                );
            }
            return html_writer::tag('li', $title . package_store::unreadable_mark($row) . ' ' . $links);
        }, array_values($rows));
        $mform->addElement(
            'static',
            'packagedownloads',
            get_string('packagedownloads', 'vrroom'),
            html_writer::tag('ul', implode('', $items), ['class' => 'list-unstyled mb-0'])
        );
        $mform->addHelpButton('packagedownloads', 'packagedownloads', 'vrroom');
    }
}
