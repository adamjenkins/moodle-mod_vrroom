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

$string['about_earthquake'] = 'The waves are sped up: in real life P needs about 20 minutes to cross the Earth. The earthquake is placed at the surface; real ones happen at the surface and deeper. Only the main waves are drawn. Real records show many more, from waves that bounce and change their type, and waves that run along the surface are left out. The Earth is drawn as perfect shells; real rock varies from place to place. The edges of the shadows are about right, and other waves do reach the P shadow. Beyond about 116 degrees weak waves still creep round the core, but only P through the core is shown there: so P seems to come some minutes later all at once. The shaking is drawn far larger than in reality. The times are calculated from a model of the Earth, those of the P waves that creep round the core too. The record shows when a wave comes, not how strong it is: all are drawn alike, though waves that creep round the core are weak in reality.';
$string['about_subduction'] = 'Time runs millions of times faster than real. The earthquake and the sinking are shown at different time speeds: the plates are locked for 100 years here, an example, while the sinking takes millions of years. Everything is drawn at one scale, about 3 millimetres for a kilometre, but the volcanoes are drawn three times too big, and the ground and the sea move far less in a real earthquake. Real slabs differ in steepness; some flatten, bend or tear. How far the volcanoes are from the trench differs too. Colours show kinds of rock. They are not what you would see. Melt is drawn larger than real. The mantle is solid rock. Water travels in minerals and tiny pores, not in streams.';
$string['about_volcano'] = 'Time is sped up, and the steps are not to scale in time. The real eruption lasted hours; the volcano took many thousands of years to build. Everything is drawn at one scale, 5 centimetres for a kilometre, but the conduit is drawn wider than it is, and the close-up is not to scale. The inside is drawn simpler than real. No one has seen it; it is worked out from earthquakes, rocks and ground movement. Heights come from an average formula. Real columns can differ a lot. Whether a magma explodes is a rule of thumb here. The 1980 eruption of Mount St. Helens began with a landslide. Many eruptions do not. In that story gas, magma, rate and wind are not yours to choose, and the wind is left out.';
$string['choice_labels_0'] = 'Hidden';
$string['choice_labels_1'] = 'Shown';
$string['layer_earthquake_earth'] = 'Earth';
$string['layer_earthquake_p'] = 'P waves';
$string['layer_earthquake_record'] = 'Station and record';
$string['layer_earthquake_s'] = 'S waves';
$string['layer_earthquake_shadows'] = 'Shadows';
$string['layer_subduction_melting'] = 'Water and melt';
$string['layer_subduction_plates'] = 'Plates and mantle';
$string['layer_subduction_quakes'] = 'Earthquakes';
$string['layer_subduction_surface'] = 'Sea and land';
$string['layer_volcano_close'] = 'Close-up';
$string['layer_volcano_cloud'] = 'Clouds and ash';
$string['layer_volcano_ground'] = 'On the ground';
$string['layer_volcano_inside'] = 'Under the ground';
$string['layer_volcano_mountain'] = 'Mountain';
$string['moment_earthquake_p60'] = 'P at 60°';
$string['moment_earthquake_p90'] = 'P at 90°';
$string['moment_earthquake_pcore'] = 'P at the core';
$string['moment_earthquake_pfar'] = 'P at the far side';
$string['moment_earthquake_quake'] = 'Earthquake';
$string['moment_earthquake_s60'] = 'S at 60°';
$string['moment_earthquake_s90'] = 'S at 90°';
$string['moment_earthquake_score'] = 'S stops at the core';
$string['moment_earthquake_shadows'] = 'The shadows';
$string['moment_subduction_crust'] = 'Magma in the crust';
$string['moment_subduction_deepquake'] = 'Deep earthquake';
$string['moment_subduction_erupts'] = 'Eruption';
$string['moment_subduction_locked'] = 'Plates locked';
$string['moment_subduction_melting'] = 'Rock melts';
$string['moment_subduction_slips'] = 'Great earthquake';
$string['moment_subduction_trench'] = 'At the trench';
$string['moment_subduction_water'] = 'Water leaves the plate';
$string['moment_volcano_blast'] = 'Blast to the side';
$string['moment_volcano_bubbles'] = 'Bubbles';
$string['moment_volcano_bulge'] = 'The bulge';
$string['moment_volcano_column'] = 'The column';
$string['moment_volcano_dome'] = 'Lava dome';
$string['moment_volcano_flows'] = 'Pyroclastic flows';
$string['moment_volcano_foam'] = 'Foam breaks';
$string['moment_volcano_lahar'] = 'Lahar';
$string['moment_volcano_lava'] = 'Lava flow';
$string['moment_volcano_slides'] = 'The landslide';
$string['moment_volcano_stored'] = 'Magma stored';
$string['moment_volcano_umbrella'] = 'Umbrella cloud';
$string['output_earthquake_came'] = 'Come so far, of the waves shown';
$string['output_earthquake_minutes'] = 'Time since the earthquake';
$string['output_earthquake_ptime'] = 'P comes after';
$string['output_earthquake_stime'] = 'S comes after';
$string['output_earthquake_sway'] = 'S at the station';
$string['output_earthquake_way'] = 'P at the station';
$string['output_faster'] = 'Faster than in reality';
$string['output_slower'] = 'Slower than in reality';
$string['output_subduction_age'] = 'Million years since it was at the trench';
$string['output_subduction_depth'] = 'Depth of the marked piece below the trench';
$string['output_subduction_dip'] = 'How steeply it goes down';
$string['output_subduction_saved'] = 'Slip saved up between the plates';
$string['output_subduction_stage'] = 'Now';
$string['output_volcano_column'] = 'Height of the column above the vent';
$string['output_volcano_outcome'] = 'What this magma does';
$string['output_volcano_stage'] = 'Now';
$string['param_earthquake_place'] = 'Place of the earthquake';
$string['param_earthquake_station'] = 'Station: distance from the earthquake';
$string['param_earthquake_view'] = 'Show';
$string['param_earthquake_waves'] = 'Waves';
$string['param_labels'] = 'Names';
$string['param_subduction_speed'] = 'Speed of the ocean plate';
$string['param_volcano_gas'] = 'Gas in the magma';
$string['param_volcano_power'] = 'Rock erupted per second (5: 100,000 kg, 6: a million, 7: 10 million, 8: 100 million)';
$string['param_volcano_story'] = 'Eruption';
$string['param_volcano_thick'] = 'Magma';
$string['param_volcano_wind'] = 'Wind';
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
$string['part_subduction_contact'] = 'Contact between the plates';
$string['part_subduction_magma'] = 'Magma';
$string['part_subduction_mantle'] = 'Mantle';
$string['part_subduction_melt'] = 'Drops of melt';
$string['part_subduction_motion'] = 'Movement';
$string['part_subduction_oceancrust'] = 'Ocean crust';
$string['part_subduction_oceanplate'] = 'Sinking plate';
$string['part_subduction_overplate'] = 'Other plate';
$string['part_subduction_parcel'] = 'Marked piece';
$string['part_subduction_quakes'] = 'Earthquakes';
$string['part_subduction_sea'] = 'Sea';
$string['part_subduction_sediment'] = 'Scraped-off mud and sand';
$string['part_subduction_trench'] = 'Trench';
$string['part_subduction_volcanoes'] = 'Volcanoes';
$string['part_subduction_water'] = 'Water';
$string['part_volcano_ash'] = 'Falling ash';
$string['part_volcano_blast'] = 'Blast to the side';
$string['part_volcano_bubbles'] = 'Gas bubbles';
$string['part_volcano_bulge'] = 'Bulge';
$string['part_volcano_closeup'] = 'Close-up of the conduit';
$string['part_volcano_column'] = 'Eruption column';
$string['part_volcano_conduit'] = 'Conduit';
$string['part_volcano_cone'] = 'Volcano';
$string['part_volcano_dome'] = 'Lava dome';
$string['part_volcano_flow'] = 'Pyroclastic flow';
$string['part_volcano_lahar'] = 'Lahar';
$string['part_volcano_lava'] = 'Lava flow';
$string['part_volcano_layers'] = 'Layers';
$string['part_volcano_north'] = 'North';
$string['part_volcano_pieces'] = 'Ash and pumice';
$string['part_volcano_rock'] = 'Solid rock';
$string['part_volcano_sidevent'] = 'Side vents and cracks';
$string['part_volcano_slide'] = 'Landslide';
$string['part_volcano_store'] = 'Stored magma';
$string['part_volcano_umbrella'] = 'Umbrella cloud';
$string['parttext_earthquake_crust'] = 'The thin outer layer. At this size it is thinner than the line that is drawn. There is a mark every 30°, counted from the earthquake.';
$string['parttext_earthquake_innercore'] = 'Solid. It begins at a depth of about 5150 km. In 1936 Inge Lehmann showed with earthquake waves that it is there.';
$string['parttext_earthquake_mantle'] = 'Solid rock, down to 2891 km. Waves get faster with depth here, so their paths curve back up.';
$string['parttext_earthquake_outercore'] = 'Liquid. S waves cannot pass through a liquid, so they stop at its edge. P waves slow down here and bend.';
$string['parttext_earthquake_pshadow'] = 'From about 104 to 140 degrees no direct P wave comes. The core has bent the waves away. Other waves still arrive here: some creep round the edge of the core, some come through the inner core.';
$string['parttext_earthquake_pwaves'] = 'They push and pull the ground along the way they travel. They are the fastest and come first. They pass through solids and liquids. The faint paths creep round the edge of the core, or come up in the P shadow through the inner core.';
$string['parttext_earthquake_quake'] = 'From here waves go out in all directions.';
$string['parttext_earthquake_record'] = 'What the station writes in 30 minutes, with a mark every five minutes. It writes only the waves you have chosen. P comes before S. In the S shadow no direct S comes.';
$string['parttext_earthquake_sshadow'] = 'Beyond about 104 degrees no direct S wave comes, right to the far side. The liquid outer core has stopped them.';
$string['parttext_earthquake_station'] = 'It writes down how the ground shakes. Its distance is the angle between it and the earthquake, seen from the middle of the Earth.';
$string['parttext_earthquake_swaves'] = 'They shake the ground across the way they travel. They are slower than P waves and pass through solids only. Their paths are dashed.';
$string['parttext_subduction_contact'] = 'Here the plates can lock together while they go on pushing. When they slip, there is a very large earthquake. This happens only down to about 60 km.';
$string['parttext_subduction_magma'] = 'Melt is lighter than the rock around it and rises. It gathers near the foot of the crust and in the crust. Only some of it erupts.';
$string['parttext_subduction_mantle'] = 'Solid rock that flows very slowly, a few centimetres a year. It is not a sea of magma.';
$string['parttext_subduction_melt'] = 'Water lets hot mantle rock melt at a lower temperature. So a part of the rock melts, in tiny drops. It is not the plate below that heats it: the plate is cold.';
$string['parttext_subduction_motion'] = 'The ocean plate moves a few centimetres a year.';
$string['parttext_subduction_oceancrust'] = 'The top of the ocean plate, only about 7 km thick. The light marks move with it.';
$string['parttext_subduction_oceanplate'] = 'The ocean plate: a thin crust and stiff mantle rock under it, together about 100 km thick. It sinks slowly under the other plate, less steeply at first and more steeply further down.';
$string['parttext_subduction_overplate'] = 'This plate stays on top. Its crust is about 30 km thick here.';
$string['parttext_subduction_parcel'] = 'One piece of the ocean plate, to follow on its way down.';
$string['parttext_subduction_quakes'] = 'Balls: between the plates. Diamonds: inside the sinking plate, deeper and deeper. Cubes: in the crust of the other plate. No earthquakes are known below about 700 km.';
$string['parttext_subduction_sea'] = 'When the sea floor moves suddenly, it pushes all the water above it. That starts a tsunami. The wave is drawn far too high.';
$string['parttext_subduction_sediment'] = 'Some of what lies on the ocean plate is scraped off and piles up. Not every trench has a big pile.';
$string['parttext_subduction_trench'] = 'Where the ocean plate begins to go down. Trenches are thousands of kilometres long and 8 to 10 km deep.';
$string['parttext_subduction_volcanoes'] = 'They stand in a line, far from the trench, where the plate below is about 100 km deep on average. They are drawn three times too big.';
$string['parttext_subduction_water'] = 'The plate carries water inside its minerals. As it gets warmer and is squeezed, the water comes out bit by bit and rises into the mantle above.';
$string['parttext_volcano_ash'] = 'Tiny pieces of rock and glass. The specks are drawn far too large.';
$string['parttext_volcano_blast'] = 'With the side gone the pressure fell at once, and the volcano burst out to the north, at 480 km an hour or more.';
$string['parttext_volcano_bubbles'] = 'On the way up the pressure falls, and gas comes out of the magma, as in a fizzy drink when it is opened. The bubbles grow as they rise. Most of the gas is water vapour.';
$string['parttext_volcano_bulge'] = 'Before the eruption of 1980 the north side was pushed out by about 140 metres, about 2 metres a day. At this scale that is less than a centimetre, so a dashed ring marks the place.';
$string['parttext_volcano_closeup'] = 'What happens in the upper part of the conduit. Not to scale.';
$string['parttext_volcano_column'] = 'Hot gas with broken rock and glass. It is not smoke. The gas throws it up only at the bottom; for most of its height it rises because it is hot and lighter than the air.';
$string['parttext_volcano_conduit'] = 'The way up for the magma. It is drawn wider than it is: a real one can be less than 100 metres across.';
$string['parttext_volcano_cone'] = 'A cone, steeper near the top. This one is 2.5 km high and 12 km across. Most volcanoes of this kind stand above places where one plate sinks under another.';
$string['parttext_volcano_dome'] = 'Lava so sticky that it piles up over the vent.';
$string['parttext_volcano_flow'] = 'Hot rock, ash and gas that rush along the ground, usually faster than 80 km an hour and generally 200 to 700 °C hot. Those of 1980 had at least 700 °C. It is not lava.';
$string['parttext_volcano_lahar'] = 'Water with mud and rock, like wet concrete, that runs down a valley. It can also come without an eruption.';
$string['parttext_volcano_lava'] = 'Runny magma lets its gas go, so it flows out without an explosion. This kind of lava moves only a few km an hour.';
$string['parttext_volcano_layers'] = 'Old lava, ash and broken rock, and mudflows. They are uneven and broken, not neat rings.';
$string['parttext_volcano_north'] = 'In your own eruption you look from the south, and north is behind the volcano. For Mount St. Helens you look from the east, and north is on the right.';
$string['parttext_volcano_pieces'] = 'The foam has broken into pieces. Above this level hot gas carries them up. Where it breaks differs from eruption to eruption.';
$string['parttext_volcano_rock'] = 'The ground under the volcano is solid. There is no sea of magma below.';
$string['parttext_volcano_sidevent'] = 'Magma can also come out at the side. Cracks in the volcano are filled with rock that was magma once.';
$string['parttext_volcano_slide'] = 'On 18 May 1980 an earthquake came, and seconds later the bulge and the summit slid away to the north. The summit was about 400 metres lower afterwards.';
$string['parttext_volcano_store'] = 'A tall, narrow zone of melted rock with crystals in it, from 6 to 14 km down.';
$string['parttext_volcano_umbrella'] = 'Here the column is as heavy as the air around it, so it spreads out. Wind pushes it to one side.';
$string['phenomenon_earthquake'] = 'Earthquake waves through the Earth';
$string['phenomenon_subduction'] = 'Subduction zone';
$string['phenomenon_volcano'] = 'Volcano';
$string['pluginname'] = 'Phenomena';
$string['privacy:metadata'] = 'The Phenomena simulation module does not store any personal data.';
$string['summary_earthquake'] = 'How the waves of an earthquake travel through the Earth, and where they do not come.';
$string['summary_subduction'] = 'An ocean plate sinks under another plate: earthquakes, water, melting rock and volcanoes.';
$string['summary_volcano'] = 'A steep volcano cut open: what is under it, and how it erupts.';
$string['value_earthquake_came_0'] = 'Nothing yet';
$string['value_earthquake_came_1'] = 'One wave';
$string['value_earthquake_came_2'] = 'P and S';
$string['value_earthquake_sway_0'] = 'Direct, through the mantle';
$string['value_earthquake_sway_1'] = 'No direct S: S shadow';
$string['value_earthquake_view_0'] = 'Paths';
$string['value_earthquake_view_1'] = 'Wave fronts';
$string['value_earthquake_view_2'] = 'Paths and wave fronts';
$string['value_earthquake_waves_0'] = 'P waves';
$string['value_earthquake_waves_1'] = 'S waves';
$string['value_earthquake_waves_2'] = 'P and S waves';
$string['value_earthquake_way_0'] = 'Direct, through the mantle';
$string['value_earthquake_way_1'] = 'No direct P: weak, creeping round the core';
$string['value_earthquake_way_2'] = 'Through the outer core';
$string['value_earthquake_way_3'] = 'Through the inner core';
$string['value_subduction_stage_0'] = 'The plate sinks';
$string['value_subduction_stage_1'] = 'The plates are locked together';
$string['value_subduction_stage_2'] = 'They slip: a great earthquake';
$string['value_subduction_stage_3'] = 'Water leaves the plate';
$string['value_subduction_stage_4'] = 'Rock above begins to melt';
$string['value_subduction_stage_5'] = 'Magma gathers in the crust';
$string['value_subduction_stage_6'] = 'A volcano erupts';
$string['value_subduction_stage_7'] = 'An earthquake deep in the plate';
$string['value_volcano_outcome_0'] = 'Explodes';
$string['value_volcano_outcome_1'] = 'Flows out as lava';
$string['value_volcano_outcome_2'] = 'Piles up as a dome';
$string['value_volcano_stage_0'] = 'Magma is stored';
$string['value_volcano_stage_1'] = 'Gas bubbles grow';
$string['value_volcano_stage_10'] = 'A lava dome grows';
$string['value_volcano_stage_11'] = 'Lava flows out';
$string['value_volcano_stage_2'] = 'The side bulges';
$string['value_volcano_stage_3'] = 'The side slides away';
$string['value_volcano_stage_4'] = 'Blast to the side';
$string['value_volcano_stage_5'] = 'The foam breaks into pieces';
$string['value_volcano_stage_6'] = 'The column rises';
$string['value_volcano_stage_7'] = 'The cloud spreads';
$string['value_volcano_stage_8'] = 'Hot flows of ash and rock';
$string['value_volcano_stage_9'] = 'Mudflow';
$string['value_volcano_story_0'] = 'Your own eruption';
$string['value_volcano_story_1'] = 'Mount St. Helens, 1980';
$string['value_volcano_thick_0'] = 'Runny';
$string['value_volcano_thick_1'] = 'Thick';
$string['value_volcano_thick_2'] = 'Sticky';
$string['value_volcano_wind_0'] = 'None';
$string['value_volcano_wind_1'] = 'Some';
$string['value_volcano_wind_2'] = 'Strong';
