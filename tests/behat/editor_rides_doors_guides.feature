@mod @mod_vrroom @javascript
Feature: A teacher sets a ride, a door's look and what the guides know in the room editor
  In order to make a land one can travel through
  As a teacher
  I need to send a model along a line, choose how a door looks and keep a guide to its own room

  # The list and the fields are enough: no 3D view is needed.

  Background:
    Given the following "users" exist:
      | username | firstname | lastname | email                |
      | teacher1 | Teacher   | One      | teacher1@example.com |
    And the following "courses" exist:
      | fullname | shortname | summary |
      | Course 1 | C1        |         |
    And the following "course enrolments" exist:
      | user     | course | role           |
      | teacher1 | C1     | editingteacher |
    And the following "activities" exist:
      | activity | name | course | idnumber |
      | vrroom   | Land | C1     | vrroom1  |
    And the VR room "Land" has the uploaded model "boat.glb" made from the composer fixture "model-flat-floor"
    And the VR room "Land" has only the model "boat.glb" called "Boat", a door and a guide "Rosa"
    And I am on the "Land" "mod_vrroom > Room editor" page logged in as "teacher1"
    And the VR room room editor is ready

  Scenario: Send a model along a line with three points, name a stop, take one barrier away and save
    Given I click on "Boat" "button" in the "[data-region='vrroom-editor-outline']" "css_element"
    And I should not see "Speed (metres a second)"
    When I set the field "Carries visitors along a line" to "1"
    # A line of two points, 6 m long, with a stop and a barrier at each end.
    Then the field "Point 2: Position Z" matches value "-6"
    And the field "Point 1: Barrier while it is away" matches value "1"
    And the field "Point 2: Barrier while it is away" matches value "1"
    And I click on "Add a point" "button"
    And the field "Point 3: Position Z" matches value "-12"
    And I set the field "Point 2: Position X" to "5"
    And I press the tab key
    And I set the field "Speed (metres a second)" to "1.5"
    And I press the tab key
    And I set the field "Goes" to "Once"
    And I set the field "Point 3: Name of the stop" to "Island"
    And I press the tab key
    And I set the field "Point 1: Barrier while it is away" to "0"
    And I click on "[data-action='vrroom-editor-save']" "css_element"
    And I should see "All changes saved" in the "[data-region='vrroom-editor-status']" "css_element"
    And I reload the page
    And the VR room room editor is ready
    And I click on "Boat" "button" in the "[data-region='vrroom-editor-outline']" "css_element"
    And the field "Point 2: Position X" matches value "5"
    And the field "Speed (metres a second)" matches value "1.5"
    And the field "Goes" matches value "Once"
    And the field "Point 3: Name of the stop" matches value "Island"
    And the field "Point 1: Barrier while it is away" matches value ""
    And the field "Point 3: Barrier while it is away" matches value "1"

  Scenario: Taking the ride away takes its barriers away, and undo brings both back
    Given I click on "Boat" "button" in the "[data-region='vrroom-editor-outline']" "css_element"
    And I should not see "Barrier" in the "[data-region='vrroom-editor-outline']" "css_element"
    When I set the field "Carries visitors along a line" to "1"
    And I should see "Barrier" in the "[data-region='vrroom-editor-outline']" "css_element"
    And I set the field "Carries visitors along a line" to "0"
    Then I should not see "Barrier" in the "[data-region='vrroom-editor-outline']" "css_element"
    And I should not see "Speed (metres a second)"
    And I click on "[data-action='vrroom-editor-undo']" "css_element"
    And I should see "Barrier" in the "[data-region='vrroom-editor-outline']" "css_element"

  Scenario: A door without a frame in another colour stays so
    Given I click on "Door" "button" in the "[data-region='vrroom-editor-outline']" "css_element"
    And the field "Frame" matches value "1"
    And I should see "Picture of the place beyond"
    When I set the field "Frame" to "0"
    And I pick the colour "#d8c27a" in the VR room editor field "Colour"
    And I click on "[data-action='vrroom-editor-save']" "css_element"
    Then I should see "All changes saved" in the "[data-region='vrroom-editor-status']" "css_element"
    And I reload the page
    And the VR room room editor is ready
    And I click on "Door" "button" in the "[data-region='vrroom-editor-outline']" "css_element"
    And the field "Frame" matches value ""
    And the field "Colour" matches value "#d8c27a"

  Scenario: Keep the guides to their own room
    When I set the field "Guides speak of this room only" to "1"
    And I click on "[data-action='vrroom-editor-save']" "css_element"
    Then I should see "All changes saved" in the "[data-region='vrroom-editor-status']" "css_element"
    And I reload the page
    And the VR room room editor is ready
    And the field "Guides speak of this room only" matches value "1"
