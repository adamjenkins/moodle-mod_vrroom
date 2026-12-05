@mod @mod_vrroom
Feature: A teacher decides whether visitors may fly in a VR room
  In order to keep a room's puzzles and time limit fair, or to let visitors look round freely
  As a teacher
  I need to turn flying on or off for the activity

  Background:
    Given the following "users" exist:
      | username | firstname | lastname | email                |
      | teacher1 | Teacher   | One      | teacher1@example.com |
      | student1 | Student   | One      | student1@example.com |
    And the following "courses" exist:
      | fullname | shortname |
      | Course 1 | C1        |
    And the following "course enrolments" exist:
      | user     | course | role           |
      | teacher1 | C1     | editingteacher |
      | student1 | C1     | student        |
    And the following "activities" exist:
      | activity | name        | course | idnumber | stationtitles  |
      | vrroom   | Museum walk | C1     | vrroom1  | Vase\|Portrait |

  @javascript
  Scenario: Flying and flying through walls are on by default, and turning both off is saved and removes flying from the activity page
    Given I am on the "Museum walk" "vrroom activity" page logged in as "student1"
    And I should see "Press R to run."
    And I should see "to fly over the room (walls stop you)"
    And I log out
    When I am on the "Museum walk" "vrroom activity editing" page logged in as "teacher1"
    Then the field "Flying" matches value "1"
    And the field "Flying through walls" matches value "1"
    And I set the field "Flying" to "0"
    And I set the field "Flying through walls" to "0"
    And I press "Save and display"
    And I should not see "Save and return to course"
    And I log out
    And I am on the "Museum walk" "vrroom activity" page logged in as "student1"
    And I should see "Press R to run."
    And I should not see "to fly over the room"
    And I log out
    And I am on the "Museum walk" "vrroom activity editing" page logged in as "teacher1"
    And the field "Flying" matches value "0"
    And the field "Flying through walls" matches value "0"
