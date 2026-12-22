@mod @mod_vrroom @javascript
Feature: A student talks to a person in the room and the teacher sees the ending reached
  In order to practise a conversation such as checking in at an airport
  As a student
  I need to answer a person's questions with the replies offered, and my teacher needs to see how it ended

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
      | activity | name             | course | idnumber | template | blank_environment |
      | vrroom   | Airport check-in | C1     | vrroom1  | blank    | vrroom/airport    |

  # A new airport activity starts with the room's people: its house rules (on by default there since b9b816e,
  # room_houserules::DEFAULT_ON) need the guards as enforcers and the check-in agent, whose ending clears one.
  Scenario: A new airport activity starts with the airport's people; the check-in agent's conversation
    Given I am on the "Airport check-in" "mod_vrroom > Room editor" page logged in as "teacher1"
    And the VR room room editor is ready
    And I should see "This is a role-play place (checkin (b)): students taking it stand here too."
    And "[data-action='vrroom-character-examples']" "css_element" should not exist
    And I log out
    And I am on the "Airport check-in" "vrroom activity" page logged in as "student1"
    When I press "Open the list view"
    And the VR room room is ready
    Then I should see "People in the room"
    And I should see "Good afternoon! Where are you flying to today?"
    And I click on "Talk to Check-in agent" "button"
    And I click on "To Edinburgh." "button"
    And I should see "May I see your passport and your booking, please?"
    And I click on "Here they are." "button"
    And I should see "Here is your boarding pass"
    And I click on "Thank you!" "button"
    And I should see "The conversation has ended: Checked in"
    And "Start the conversation again" "button" should exist
    And I log out
    And I am on the "Airport check-in" "mod_vrroom > Report" page logged in as "teacher1"
    And I click on "View details" "link" in the "Student One" "table_row"
    And I should see "Check-in agent: Checked in" in the "[data-region='vrroom-report-statements']" "css_element"

  Scenario: A person is asked where something is, and the conversation goes on
    Given I am on the "Airport check-in" "vrroom activity" page logged in as "student1"
    And I press "Open the list view"
    And the VR room room is ready
    When I click on "Talk to Check-in agent" "button"
    And I click on "Where is…?" "button"
    And I should see "What are you looking for?"
    And I click on "Security officer" "button" in the "[data-person='c-airport-checkin']" "css_element"
    Then I should see "Security officer: "
    And I click on "To Edinburgh." "button"
    And I should see "May I see your passport and your booking, please?"
