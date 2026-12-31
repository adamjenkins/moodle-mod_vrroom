# Changes

## 0.2.13 (2026-12-31) — BETA

Needs Moodle 5.3 (5.3.0 or later). Checkpoints in a random order, things that hands work, gestures, and menus and better
controls for VR headsets. The upgrade adds two columns to the table of attempts, and two
tables for paintings.

### New

- **Checkpoints in a random order.** For a race, a treasure hunt or a story that differs on each visit: in the room editor "Random
  orders", under the tasks and rules. Each card has a task, what appears with it, and its own clue. The next card comes when one is done, or all at once. A
  first and a last one can be fixed, and some of the cards can be left out each time. Each visit and each new start has another
  order; if you want a race against each other, everybody who starts on the same day can have the same one.
- **Rules, conversations, screens and texts can ask for the card** that comes next, so one rule can give the clue whatever the order is.
  The story check says when an order could get stuck.
- **A guided tour can begin by itself.** In the room editor "Begins on arrival": the guide speaks to each visitor who comes in. On a
  tour where visitors must stay with the guide, they answer the first question before they walk off, in a headset too.
- **A guide who runs.** With the pace "Run" a guide who takes visitors along runs from stop to stop, and slows down on stairs and
  before each stop.
- **A guide who stays.** With "Stays at the end" the guide does not go home after the tour: they stay with the visitor, can be asked the
  way at once, and stay wherever they lead somebody.
- **People who walk keep their feet on the floor.** On a tour, leading the way or on a round they follow slopes and stairs step by step;
  before, they could sink into the ground or walk above it where the floor rises or falls. Somebody who leads you up a stair
  no longer stops on it while you stand close behind.
- **People walk and run like grown-ups.** The heel comes down first and the toes push off, the standing leg is straight, the feet go
  near one line, the steps are as long as the speed asks for. Walking, the arms swing loosely from the shoulders, bending a little as
  they come forward; running, the elbows stay bent and the hands come up to the chest. Trousers pass smoothly from the hips into the
  legs. This goes for everybody: characters, visitors in a live room, in trousers, skirts and robes.
- **Things reached from afar.** The Earth in the Moon's sky or a clock on a distant tower: with "Can be reached from anywhere in the
  room" a thing can be clicked, taken with Enter and pointed at in a headset from any distance, even when it looks small.
- **A tour in two languages.** The first answer can choose between up to four ways, each with its own stops and words. A room's file
  sets this up; the room editor shows the ways and keeps them.
- **A menu on your hand in a headset.** Press Menu on the back of the left hand: one button for walk, run and fly, the tasks
  with their hints and "Take me there", dance, the things you carry, the sound, the microphone in a live room, back to the start, the list view, and the
  way out.
- **A guide to the controllers.** The first time in a headset a card shows what each stick and button does. After "Got it" it is in
  the menu, under Controls.
- **A second menu, on your right hand,** for the exhibit you are at: what its buttons do on a screen, such as following the Earth or
  looking from the Sun, its speed, and letting go. Every simulation has it.
- **A way out that is always there:** A or X brings the menu in front of you, and held for some seconds it leaves the headset's view.
- **Dance in a headset.** Your own avatar dances in front of you; in a live room the others see it too.
- **Things that hands work.** A model can be a lever, a line to pull, a drawer, a ring or a pipe that is kept turning: in the room
  editor "Moved by hand where it stands". Each of its stops has a name, which is also its button on the screen and in the list view,
  and tasks and rules can wait for it. Other things can change their shape or size with it.
- **Tools that stay in the hand.** A stick, a net, a torch or a finder takes the place of the controller, one for each hand if you like.
  Always there, or picked up and put down again: you choose for each tool. It strikes, touches, wipes, lights or finds things, and
  tasks and rules hear which thing and which hand. In the room editor "Tool in the hand" and "Worked on by tools". It works with
  one controller, on a screen and in the list view too.
- **Dark rooms and real torches.** Any room can be made dark, from a little to almost nothing, and a rule can bring the light back. A
  torch in the hand then truly lights it, in the colours of what it falls on. In a live room everybody has a torch of their own and
  sees where the others shine; a thing can ask for two of them at once. In the room editor "Darkness" in the settings of the room.
- **Words that come towards you.** "Hit the verbs with the left hand and the nouns with the right": in the room editor "Lanes" in the
  settings of the room, one word to a line, in rounds that can get faster. With "less movement" the words stand still.
- **A canvas to paint on.** Twelve brushes from watercolour to palette knife, 34 artists' colours and any you mix yourself, undo and
  redo. In a headset with the brush in your hand, on a screen with mouse, finger, pen or keyboard. The painting is saved as it
  grows, and is yours to keep as PNG or PDF for printing on A4 or A3. In the room editor: Add, Canvas.
- **Things carried with care.** A tray must be kept level or it spills, a comb of honey must not be hurried, a puppet nods when its
  cross is tipped, a hand shields a flame. In the room editor "In the hand"; a thing can also lie on another one and go along with it.
- **Getting down and leaning.** A room can ask for it, and tasks and rules can wait for it. In a headset the body does it, sitting or
  standing; on the screen, on the keys 1 to 9, in the menu on the hand and in the list view there is a button with the same name.
- **Arms and hands.** Raise both arms and lower them, hold them out like a rope walker, hold a hand out to somebody, wave, or keep still:
  a room can wait for each of these too. One hand is enough for somebody with one controller, and each has a button of the same name.
- **Shadow play.** A lamp throws the shadows of your own hands and of cut-outs on a sheet, bigger the nearer they are to the lamp, and
  the story can wait for them. In the room editor "Shadow play" in the settings of the room.
- **A button's own word.** A thing can say "Pull the bell rope" instead of "Use".
- The list view carries everything now that can be carried in the room.
- **People can be child-sized.** In the room editor "Size (%)" of a person, from 50 to 125.
- **Stations and meters can stay hidden** until a rule shows them, and a rule can withdraw an optional task; its points then no longer
  count.
- **The end of a conversation can have a title** for the student.
- A room can choose that rules hear a touch while its task is still locked, that they hear every time a thing is picked up, and that
  things are taken back without a message.
- **Page up, Page down, Home and End on the slider of a machine:** a step that means something on that machine, such as ten pence or a
  quarter turn, and its two ends. A screen reader reads fractions as "1 sixth", not "0.167".
- **What a person wants from a talk** has a field in the room editor, for people who talk with an AI. It needs the AI Characters plugin.

### Changed

- **The right stick goes, the left stick turns.** On foot and in the air the right stick goes forwards, backwards and sideways. The
  left stick turns, and goes up and down while you fly. With one controller the stick goes ahead and turns.
- **Turning is smooth**, and faster the further you push. Somebody whose device asks for less movement still turns in steps.
- **The panels of a talk stand further away and are smaller**, and come nearer only where a wall is in the way.
- The headset says how you move now when you press B or Y.
- **When the room editor cannot save,** the place it names is a link to the field that needs a change. What a meter waits for is said in
  words ("falls to 20") in place of an arrow.
- **Following somebody in a live room ends at a door that is still locked for you,** and you are told. A teacher takes people along through
  any door.

### Fixed

- **On a guided tour nobody is carried into the guide any more.** Where a stop had no free place round the guide, or no way to it for a moment,
  the visitor ended up inside the guide. They now stay two metres behind and go to their place once there is a way.
- **The view from behind sees as far as you do.** In large rooms everything more than 300 m away was missing in it, such as the Earth
  over the Moon; the same goes for the seated view, a dance and cut scenes.
- The Story tab of the room editor showed a code in place of words for a rule that starts the room again.
- **The cranks and wheels of machines can be turned in a headset**, with the grip button or by pinching, one in each hand. Until now
  they moved only with a mouse or a finger.
- **A simulation such as the orrery is seen from where you stand in a headset.** Most of it was drawn from the middle of the room, so
  that neither the Earth nor the menu on the hand could be seen. Views that follow something begin at a good distance, turned to it.
- **The menu on the hand is there with bare hands too**, and stands in front of you when a hand or controller is not seen.
- In a headset the panel of a conversation, a question, the bag or the menu no longer hangs behind a door or a counter, where nobody
  could answer, and you can talk to somebody behind clear glass.
- In a headset a line that somebody says while the room shows a message waits and can be read, and a room that begins in the air keeps
  "Fly through walls".
- "Fly" stops at walls, floors and roofs in a headset too, as on a screen. "Fly through walls" still goes through them.
- Things that are only scenery have no yellow outline any more, and the outline of wide things stays at their edge.
- A first view over a hole in the floor no longer puts you on the storey above, and an invisible touch panel no longer turns you away.
- Sleeves and trousers of some costumes no longer float beside people far from the middle of a large room.
- The list view offers to carry only what is there and in play, says where a thing has gone, and counts every press on a thing.
- The last words are shown before the attempt ends. Old messages no longer come late, what somebody calls out closes by itself, and the
  end of a conversation no longer shows an internal name.
- The text about a jet engine's compressor in the turbofan simulation says which inlet it means.
- The progress panel keeps the keyboard when it was opened with it; Tab began again at the start of the room.
- In the people list of the room editor Tab goes on to the next field after a change.

### Known gaps

- The new controls, the hand menus and the gestures were tried with a simulated headset, not yet with a real one.
- A headset's browser gives the microphone and VR only to sites with HTTPS.
