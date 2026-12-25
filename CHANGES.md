# Changes

## 0.2.11 (2026-12-26) — BETA

Needs Moodle 5.3 (5.3.0 or later). Talking with AI characters by voice, without hands. No database change.
AI characters come with the plugin AI Characters (vrroomcharacter_ai); for talking without hands use its 0.1.3 or later.

### New

- **The talk with an AI character is a chat.** What you said and what the character said stay in the bubble, in order; after about
  three turns it scrolls. On a phone the bubble is lower, so that the character's face stays in sight.
- **Talking without hands.** What you say is sent by itself a second after it is heard, and after the character's answer the microphone
  opens again. Click in the text box or type to keep the words back. A checkbox beside Speak, "Auto send speech", switches this off;
  each person's choice is remembered.

### Changed

- The rooms that come with VR room are now under the licence CC BY-SA 4.0.

## 0.2.10 (2026-12-25) — BETA

Needs Moodle 5.3 (5.3.0 or later). Thirty-two exhibits that move, from the beating heart to the jet engine; rides, storms and
people who walk along; rules that ask before they act. The upgrade changes the database and runs on install.

### New

- **Phenomena.** Thirty-two exhibits to stop, slow down and open, among them the beating heart, breathing, the ear, a nerve impulse, a
  leaf, engines, a refrigerator, tides, a volcano, and ice, water and steam. In the room editor they are with the other exhibits;
  the list view has them too, with their readouts moment by moment. Their texts are in English only so far.
- **Rides.** A boat, a cart or a lift carries a visitor along a line from stop to stop. The teacher sets points, stops and barriers in
  the room editor, and a task can be to arrive.
- **Somebody who walks with the visitor**, through all rooms of the activity, from the start or when a rule says so.
- **Rules can ask first.** With "If" a rule runs only when a task is done, a thing was used, a talk ended so, something is held or a
  time has come. A rule can also wait for several tasks.
- **Rules can move a thing** to another place, turn and size, and play a model's animation once. An action can wait up to
  30 seconds (it was 10).
- **Weather.** Storm, mist, blowing sand and falling ash, in rooms that have them. In a storm, lightning can strike places the teacher
  chooses; nobody is ever struck. A sun or moon can be set that fog does not hide.
- **People of another kind.** A room package can bring its own figures, such as an animal that talks, tall or small.
- **Room packages can bring their own sound**, with its credit.
- **Doors** can have a colour, no frame, or a picture of the place beyond.
- **By keyboard alone**, Enter takes the nearest thing in front of you; its outline and name show beforehand which it is. Page Up and
  Page Down look up and down.
- **Meters that worlds share.** A world added to an activity can fill the activity's own meter.

### Changed

- **The ring in the middle of the picture is off** to begin with. Each person can switch it on among the view options.
- **On a phone** an exhibit's panel is a sheet at the foot, and the picture moves up over it.
- **Live rooms wait longer.** Somebody whose computer or connection pauses stays in the room for up to 75 seconds instead of 20. In a
  full room their place can be taken after 20 seconds. Who closes the page leaves at once, as before.
- **Faster in fog.** What lies wholly behind a room's fog is not drawn, and figures can have a lighter model for afar.
- **The story checker** also warns of parts of a rule that do nothing, of conditions that cannot be used, and of rides without a
  barrier or a way to set off.

### Fixed

- **Backups without files.** A backup made with "Include files" off no longer empties the rooms without a word. The activity's page
  names what is missing, and the room is whole again when the same package comes to the site. The backup's log warns too.
- **Changes from the room editor** are kept when an uploaded picture, model or sound is not in the backup.
- **After a restore on the same site**, a room whose questions are in another course's question bank can have its settings saved
  again.
- **One tap does one thing.** On a touch screen the tap that opened something also pressed the button that came up under the finger.
- **A long "About this exhibit"** can be read to its end on a low screen, by wheel, finger or keyboard.
- **Panels keep clear of each other.** The progress panel no longer opens half under an exhibit's, the roles panel stays in the
  room, and "Your role" keeps clear of the joystick on a phone.
- **A required visit to a zone drawn a little above the floor** can be made.
- **A click on a slope, a ramp or a short staircase** goes where you clicked.
- **A laptop opened again** goes back into its live room by itself.
- **Less movement.** For somebody whose device asks for less movement, a room's looping animations stand still.
- **With the separate Companion service**, what waits for a completed course activity now opens, and "See yourself" shows your own
  avatar and name.
- **Closed mouths** can be seen on brown and dark skin.
- **Rain and snow** can be seen before fog or a sky of their own colour.
- **Speech bubbles and the view in a talk** keep the face of very tall people, and of people who lean forward, in the picture.

### Security

- **Restored room packages** are read again from their own package file, and only from that; other files or texts beside it in a
  backup are left out. A package whose file is not the one it names is not kept.
- **Question pictures.** A picture in a question's general feedback can no longer be fetched for an earlier try while the question
  is still open to the student.
- **Live rooms** hold to their numbers: nobody gets a place back in a full room after a silence, and rooms whose people are only silent
  count towards the most rooms allowed.
- **Privacy.** The site's data registry now says that a report about a person in a live room is sent as a Moodle notification.

### Known gaps

- Beta. Tested in desktop browsers (Chromium) and at phone size; not yet tried on a real phone, in VR headsets, Firefox or Safari.
- How much several phenomena in one room ask of a headset or a slow computer has not been measured.
- Live voice has not been tried by people talking to each other across networks.
- A timer that rings every few seconds is summed up when a student has been away for over two hours, and one that also does
  many things at each ring can pause while nobody does anything; it goes on with the student's next action.
- A rule or a line that asks for a course activity goes by whether that activity is complete at that moment, so students should finish
  it before they start the room.
- In a room with a timer that rings, the page can play the last ring again instead of the line a student's action causes.
