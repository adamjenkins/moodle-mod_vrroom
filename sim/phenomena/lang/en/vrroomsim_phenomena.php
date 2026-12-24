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
 * English strings for the Phenomena simulation module.
 *
 * @package    vrroomsim_phenomena
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$string['about_earthquake'] = 'The waves are sped up: in real life P needs about 20 minutes to cross the Earth. Only the main waves are drawn. Real records show many more, from waves that bounce and change their type, and waves that run along the surface are left out. The Earth is drawn as perfect shells; real rock varies from place to place. The edges of the shadows are about right, and other waves do reach the P shadow. The shaking is drawn far larger than in reality. The times are calculated from a model of the Earth, those of the P waves that creep round the core too. The record shows when a wave comes, not how strong it is: all are drawn alike.';
$string['choice_labels_0'] = 'Hidden';
$string['choice_labels_1'] = 'Shown';
$string['layer_earthquake_earth'] = 'Earth';
$string['layer_earthquake_p'] = 'P waves';
$string['layer_earthquake_record'] = 'Station and record';
$string['layer_earthquake_s'] = 'S waves';
$string['layer_earthquake_shadows'] = 'Shadows';
$string['moment_earthquake_p60'] = 'P at 60°';
$string['moment_earthquake_p90'] = 'P at 90°';
$string['moment_earthquake_pcore'] = 'P at the core';
$string['moment_earthquake_pfar'] = 'P at the far side';
$string['moment_earthquake_quake'] = 'Earthquake';
$string['moment_earthquake_s60'] = 'S at 60°';
$string['moment_earthquake_s90'] = 'S at 90°';
$string['moment_earthquake_score'] = 'S stops at the core';
$string['moment_earthquake_shadows'] = 'The shadows';
$string['output_earthquake_came'] = 'Come so far';
$string['output_earthquake_minutes'] = 'Time since the earthquake';
$string['output_earthquake_ptime'] = 'P comes after';
$string['output_earthquake_stime'] = 'S comes after';
$string['output_earthquake_sway'] = 'S at the station';
$string['output_earthquake_way'] = 'P at the station';
$string['output_faster'] = 'Faster than in reality';
$string['output_slower'] = 'Slower than in reality';
$string['param_earthquake_place'] = 'Place of the earthquake';
$string['param_earthquake_station'] = 'Station: distance from the earthquake';
$string['param_earthquake_view'] = 'Show';
$string['param_earthquake_waves'] = 'Waves';
$string['param_labels'] = 'Names';
$string['part_earthquake_crust'] = 'Crust';
$string['part_earthquake_innercore'] = 'Inner core';
$string['part_earthquake_mantle'] = 'Mantle';
$string['part_earthquake_outercore'] = 'Outer core';
$string['part_earthquake_pshadow'] = 'P shadow';
$string['part_earthquake_pwaves'] = 'P waves';
$string['part_earthquake_quake'] = 'Earthquake';
$string['part_earthquake_record'] = 'Record';
$string['part_earthquake_sshadow'] = 'S shadow';
$string['part_earthquake_station'] = 'Station';
$string['part_earthquake_swaves'] = 'S waves';
$string['parttext_earthquake_crust'] = 'The thin outer layer. At this size it is thinner than the line that is drawn. There is a mark every 30° round the Earth.';
$string['parttext_earthquake_innercore'] = 'Solid. It begins at a depth of about 5150 km. In 1936 Inge Lehmann showed with earthquake waves that it is there.';
$string['parttext_earthquake_mantle'] = 'Solid rock, down to 2891 km. Waves get faster with depth here, so their paths curve back up.';
$string['parttext_earthquake_outercore'] = 'Liquid. S waves cannot pass through a liquid, so they stop at its edge. P waves slow down here and bend.';
$string['parttext_earthquake_pshadow'] = 'From about 104 to 140 degrees no direct P wave comes. The core has bent the waves away. Other waves still arrive here: some creep round the edge of the core, some come through the inner core.';
$string['parttext_earthquake_pwaves'] = 'They push and pull the ground along the way they travel. They are the fastest and come first. They pass through solids and liquids. The faint paths creep round the edge of the core, or come up in the P shadow through the inner core.';
$string['parttext_earthquake_quake'] = 'From here waves go out in all directions.';
$string['parttext_earthquake_record'] = 'What the station writes in 30 minutes, with a mark every five minutes. The first shaking is P, the second is S.';
$string['parttext_earthquake_sshadow'] = 'Beyond about 104 degrees no direct S wave comes, right to the far side. The liquid outer core has stopped them.';
$string['parttext_earthquake_station'] = 'It writes down how the ground shakes. Its distance is the angle between it and the earthquake, seen from the middle of the Earth.';
$string['parttext_earthquake_swaves'] = 'They shake the ground across the way they travel. They are slower than P waves and pass through solids only. Their paths are dashed.';
$string['phenomenon_earthquake'] = 'Earthquake waves through the Earth';
$string['pluginname'] = 'Phenomena';
$string['privacy:metadata'] = 'The Phenomena simulation module does not store any personal data.';
$string['summary_earthquake'] = 'How the waves of an earthquake travel through the Earth, and where they do not come.';
$string['value_earthquake_came_0'] = 'Nothing yet';
$string['value_earthquake_came_1'] = 'One wave';
$string['value_earthquake_came_2'] = 'P and S';
$string['value_earthquake_sway_0'] = 'Straight from the earthquake, through the mantle';
$string['value_earthquake_sway_1'] = 'No direct S: S shadow';
$string['value_earthquake_view_0'] = 'Paths';
$string['value_earthquake_view_1'] = 'Wave fronts';
$string['value_earthquake_view_2'] = 'Paths and wave fronts';
$string['value_earthquake_waves_0'] = 'P waves';
$string['value_earthquake_waves_1'] = 'S waves';
$string['value_earthquake_waves_2'] = 'P and S waves';
$string['value_earthquake_way_0'] = 'Straight from the earthquake, through the mantle';
$string['value_earthquake_way_1'] = 'Creeps round the edge of the core';
$string['value_earthquake_way_2'] = 'No direct P: P shadow';
$string['value_earthquake_way_3'] = 'Through the outer core';
$string['value_earthquake_way_4'] = 'Through the inner core';
