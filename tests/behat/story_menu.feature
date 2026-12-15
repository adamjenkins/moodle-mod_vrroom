@mod @mod_vrroom @javascript
Feature: A VR room from a story, from a section's Add content menu
  In order to start a VR room from a ready-made story where I am adding activities
  As a teacher
  I need a section's "Add content" menu to open the story library with that section chosen

  Background:
    Given the following "courses" exist:
      | fullname     | shortname | summary                                                         | numsections |
      | Story course | STORY     | A course for trying the stories that come with the VR room plugin. | 3           |
    And the following "users" exist:
      | username | firstname | lastname |
      | teacher1 | Tia       | Teacher  |
    And the following "course enrolments" exist:
      | user     | course | role           |
      | teacher1 | STORY  | editingteacher |

  Scenario: The section's menu opens the story library with that section chosen
    Given I log in as "teacher1"
    And I am on "Story course" course homepage with editing mode on
    When I click on "//li[@id='section-2']//button[@data-action='open-addingcontent' and not(@data-beforemod)]" "xpath_element"
    And I click on "VR room from a story" "link" in the "//li[@id='section-2']" "xpath_element"
    Then I should see "Story library"
    And the field "Section" matches value "New section (2)"
