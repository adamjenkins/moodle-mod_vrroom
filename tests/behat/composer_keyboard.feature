@mod @mod_vrroom @javascript
Feature: A teacher makes a two-level room in the room composer with the keyboard
  In order to make a room of my own without a mouse or a 3D view
  As a teacher
  I need to add a level, put stairs in with the Enter key, give the room a roof and save it

  # Pressing Enter on the view puts the chosen part in the middle of the room, in the 3D view and in the plain
  # panel the composer shows when the browser has no WebGL, so this runs in any browser CI has.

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
      | activity | name       | course | idnumber |
      | vrroom   | Two floors | C1     | vrroom1  |

  Scenario: Add a level, put stairs in by keyboard, choose a roof and save
    Given I am on the "Two floors" "mod_vrroom > Room composer" page logged in as "teacher1"
    And I set the field "Room title" to "Shop with an upstairs"
    When I click on "Add a level above" "button" in the "[data-region='composer-levels']" "css_element"
    Then I should see "Level 2 added" in the "[data-region='composer-list'] [role='status']" "css_element"
    # A new level becomes the one worked on; stairs go up from the ground, so back to it first.
    And I click on "Level 1 (ground)" "button" in the "[data-region='composer-levels']" "css_element"
    And I click on "Stairs" "button" in the "[data-region='composer-palette']" "css_element"
    And I set the focus on the "[data-region='composer-view'] [tabindex='0']" "css_element"
    And I press the enter key
    And I should see "Stairs 1 added at x 0, z 0" in the "[data-region='composer-list'] [role='status']" "css_element"
    And I should see "Stairs 1" in the "[data-region='composer-list'] table" "css_element"
    # The new stairs are the selected part, so the Delete key takes them out again: a flight with no floor at its
    # head on Level 2 is a room the server refuses (no landing), and drawing that floor is a pointer's job.
    And I press the delete key
    And I should see "Stairs 1 removed" in the "[data-region='composer-list'] [role='status']" "css_element"
    And I click on "Level 2" "button" in the "[data-region='composer-levels']" "css_element"
    And I set the field "Roof" to "Flat"
    And I should see "Roof of Level 2: Flat" in the "[data-region='composer-list'] [role='status']" "css_element"
    And I click on "[data-action='composer-save']" "css_element"
    And I should see "Saved."
    And I click on "Back to the list" "link"
    And I should see "Shop with an upstairs"
