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
 * English strings for the Sun, Earth and Moon simulation module.
 *
 * @package    vrroomsim_orrery
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$string['action_nexteclipse'] = 'Next lunar eclipse';
$string['action_nexteclipse_tip'] = 'Go to the greatest moment of the next eclipse of the Moon, with the shadow lines shown.';
$string['action_nextsolar'] = 'Next solar eclipse';
$string['action_nextsolar_tip'] = 'Go to the greatest moment of the next eclipse of the Sun, seen from where it is greatest.';
$string['action_now'] = 'Now';
$string['action_now_tip'] = 'Go to this moment, today.';
$string['choice_axis_0'] = 'Short';
$string['choice_axis_0_tip'] = 'A short stub through the Earth, one and a half times its width.';
$string['choice_axis_1'] = 'To the poles';
$string['choice_axis_1_tip'] = 'The axis drawn out to the poles of the sky.';
$string['choice_diagram_0'] = 'Perspective';
$string['choice_diagram_0_tip'] = 'As the eye sees it: far things look smaller and parallel lines meet.';
$string['choice_diagram_1'] = 'Diagram';
$string['choice_diagram_1_tip'] = 'No perspective: parallel lines stay parallel from anywhere, as in a textbook diagram.';
$string['choice_follow_0'] = 'Free flight';
$string['choice_follow_0_tip'] = 'Fly anywhere: drag to turn, wheel or pinch to come closer.';
$string['choice_follow_1'] = 'Ride with the Earth';
$string['choice_follow_1_tip'] = 'Stay beside the Earth as it goes round the Sun.';
$string['choice_follow_2'] = 'Ride with the Moon';
$string['choice_follow_2_tip'] = 'Stay beside the Moon as it goes round the Earth.';
$string['choice_follow_3'] = 'From the Sun';
$string['choice_follow_3_tip'] = 'Look at the Earth from the Sun: the lit half faces you.';
$string['choice_follow_4'] = 'From the pin';
$string['choice_follow_4_tip'] = 'Stand at the pin on the Earth and look at the sky.';
$string['choice_follow_5'] = 'From the Earth, watch the Moon';
$string['choice_follow_5_tip'] = 'From the Earth, keep the Moon in view through its phases.';
$string['choice_heat_0'] = 'Off';
$string['choice_heat_0_tip'] = 'No heat map.';
$string['choice_heat_1'] = 'Now';
$string['choice_heat_1_tip'] = 'How strongly the Sun heats each place at this moment.';
$string['choice_heat_2'] = 'Day average';
$string['choice_heat_2_tip'] = 'How much sunlight each place gets over the whole day.';
$string['choice_moon_0'] = 'Hidden';
$string['choice_moon_1'] = 'Shown';
$string['choice_pinlock_0'] = 'Lock to the sky';
$string['choice_pinlock_0_tip'] = 'The sky stands still and the ground turns under you.';
$string['choice_pinlock_1'] = 'Lock to the Earth';
$string['choice_pinlock_1_tip'] = 'You turn with the ground, as we do on Earth, and the sky turns over you.';
$string['choice_seasons_0'] = 'Hidden';
$string['choice_seasons_0_tip'] = 'No markers.';
$string['choice_seasons_1'] = 'Shown';
$string['choice_seasons_1_tip'] = 'Faint Earths where it is at the solstices and equinoxes of the year shown.';
$string['choice_shadows_0'] = 'Hidden';
$string['choice_shadows_1'] = 'Shown';
$string['choice_view_0'] = 'Year';
$string['choice_view_0_tip'] = 'Play a year: the Earth goes round the Sun.';
$string['choice_view_1'] = 'Day';
$string['choice_view_1_tip'] = 'Play a day: the Earth turns once.';
$string['choice_view_2'] = 'Month';
$string['choice_view_2_tip'] = 'Play a month: the Moon goes round the Earth.';
$string['choice_yearspin_0'] = 'True spin';
$string['choice_yearspin_0_tip'] = 'The Earth turns as it truly does, 366 times a year: too fast to see.';
$string['choice_yearspin_1'] = 'Pin faces the Sun';
$string['choice_yearspin_1_tip'] = 'Slow the spin so the pin always faces the Sun: noon all year.';
$string['choice_yearspin_2'] = 'Pin at midnight';
$string['choice_yearspin_2_tip'] = 'Slow the spin so the pin always faces away: midnight all year.';
$string['choicerow_follow_0'] = 'Move freely';
$string['choicerow_follow_1'] = 'Ride along (drag to look round, wheel to come closer)';
$string['choicerow_follow_2'] = 'Look from';
$string['exhibit_summary'] = 'The Earth goes round the Sun with its axis tilted towards Polaris, and the Moon goes round the Earth with the same face always towards it. The maps are NASA\'s, and every motion runs at its real rate: the Earth turns once in 23 h 56 min, the Moon goes round in 27.3 days, 29.5 days from new Moon to new Moon. Year view: a year a minute, the Earth spinning at its true rate (366 turns, so fast its map blurs into bands), or held with the pin at noon (or midnight) on each date. Month view: a month a minute, the Earth turning about 27 times while the Moon goes round once. Day view: one turn in 20 seconds. Follow views carry only you: ride with the Earth or the Moon (drag to look round, wheel to come closer), look from the Sun, stand at the pin (drag to look round, with the view locked to the sky, which then stands still while the ground turns, or to the Earth, turning with it), or watch the Moon from the Earth. Eclipses show on their real dates, the Moon dimming in the Earth\'s penumbra and turning copper-red in its umbra; while an eclipse happens, "Shadow lines" draws the umbra and penumbra, the Earth\'s through the Moon or the Moon\'s onto the Earth, true to the drawn bodies\' sizes (their distances are not to scale); "Next lunar eclipse" goes to an hour before the next one begins; "Next solar eclipse" goes to the next one\'s greatest moment and puts the pin where it is greatest, looking at the Sun, the Sun\'s and the Moon\'s discs drawn true to each other (magnified sixteen times) so a total, annular or partial eclipse looks as it does from there; move the pin to see it from elsewhere; "Now" comes back to this moment. The date runs from 1800 to 2200, where every eclipse in NASA\'s catalogue falls within about a minute of NASA\'s time (the Moon and the Sun after Meeus, Astronomical Algorithms; ΔT after Espenak and Meeus). Maps: NASA Earth Observatory (Blue Marble: Next Generation, Reto Stöckli) and NASA\'s Scientific Visualization Studio (CGI Moon Kit, LRO).';
$string['exhibit_title'] = 'The Sun, the Earth and the Moon';
$string['label_autumn'] = 'Autumn';
$string['label_begins'] = '{$a} begins';
$string['label_crux'] = 'Southern Cross';
$string['label_eclipse0'] = 'None';
$string['label_eclipse1'] = 'Penumbral';
$string['label_eclipse2'] = 'Partial';
$string['label_eclipse3'] = 'Total';
$string['label_event0'] = 'March equinox';
$string['label_event1'] = 'June solstice';
$string['label_event2'] = 'September equinox';
$string['label_event3'] = 'December solstice';
$string['label_north'] = 'North';
$string['label_pointers'] = 'The Pointers';
$string['label_polaris'] = 'Polaris';
$string['label_polarisnote'] = 'The North Star: the Earth\'s axis points here';
$string['label_scp'] = 'South Celestial Pole';
$string['label_scpnote'] = 'The Earth\'s axis points here';
$string['label_solar0'] = 'None';
$string['label_solar1'] = 'Partial';
$string['label_solar2'] = 'Annular';
$string['label_solar3'] = 'Total';
$string['label_south'] = 'South';
$string['label_spring'] = 'Spring';
$string['label_summer'] = 'Summer';
$string['label_winter'] = 'Winter';
$string['label_yearmidnight'] = 'Pin at midnight';
$string['label_yearnoon'] = 'Pin at noon';
$string['output_date'] = 'Date';
$string['output_daylight'] = 'Daylight at the pin (formula)';
$string['output_distance'] = 'Distance from the Sun';
$string['output_eclipse'] = 'Lunar eclipse';
$string['output_insolation'] = 'Energy reaching the ground at the pin (day average)';
$string['output_moonage'] = 'Moon\'s age (days since new Moon)';
$string['output_noonheight'] = 'Sun\'s height at noon at the pin';
$string['output_seasonnorth'] = 'Season, northern hemisphere';
$string['output_seasonsouth'] = 'Season, southern hemisphere';
$string['output_solar'] = 'Solar eclipse at the pin';
$string['output_sunnow'] = 'Sun\'s height at the pin now';
$string['output_time'] = 'Time shown';
$string['param_axis'] = 'Axis length';
$string['param_axis_tip'] = 'How far the Earth\'s axis is drawn. Only you see this choice.';
$string['param_day'] = 'Date (day of the year)';
$string['param_day_tip'] = 'The date: drag to move through the year.';
$string['param_diagram'] = 'Diagram view (no perspective)';
$string['param_diagram_tip'] = 'Show the room without perspective, so the Earth\'s axis stays parallel all year from anywhere. On a screen only, not in a headset. Only you see this choice.';
$string['param_follow'] = 'Follow view (your own)';
$string['param_heat'] = 'Heat map (your own)';
$string['param_heat_tip'] = 'Colour the Earth by how much the Sun warms it. Only you see this choice.';
$string['param_latitude'] = 'Pin latitude (north +)';
$string['param_latitude_tip'] = 'How far north (+) or south (-) the pin stands.';
$string['param_longitude'] = 'Pin longitude (east +)';
$string['param_longitude_tip'] = 'How far east (+) or west (-) the pin stands.';
$string['param_moon'] = 'Moon';
$string['param_pinlock'] = 'From the pin (drag to look round)';
$string['param_seasons'] = 'Season markers';
$string['param_seasons_tip'] = 'Mark the solstices and equinoxes of the year shown with faint Earths, their axes and dates. Only you see this choice.';
$string['param_shadows'] = 'Shadow lines';
$string['param_shadows_tip'] = 'Draw the shadows of the Earth and the Moon as cones during an eclipse.';
$string['param_view'] = 'Time span';
$string['param_view_tip'] = 'How much time one turn of the clock plays: a year, a month or a day.';
$string['param_yearspin'] = 'Spin in year view';
$string['param_yearspin_tip'] = 'How the Earth turns while a year plays.';
$string['pluginname'] = 'Sun, Earth and Moon';
$string['privacy:metadata'] = 'The Sun, Earth and Moon simulation stores no personal data.';
$string['unit_distance'] = 'million km';
$string['unit_moonage'] = 'days';
