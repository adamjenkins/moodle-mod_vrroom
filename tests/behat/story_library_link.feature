@mod @mod_vrroom @javascript
Feature: The site library opens a course's story library
  In order to see the stories as teachers see them
  As an admin
  I need to open a course's story library from the site library

  Background:
    Given the following "courses" exist:
      | fullname     | shortname | summary                                                         | numsections |
      | Story course | STORY     | A course for trying the stories that come with the VR room plugin. | 3           |

  Scenario: An admin picks a course and lands on its story library, its unnamed sections told apart
    Given I log in as "admin"
    And I visit "/mod/vrroom/library.php"
    When I set the field "See the story library of a course" to "Story course"
    And I press "Open its story library"
    Then I should see "Story library"
    And I should see "Story course"
    And the "Section" select box should contain "New section (1)"
    And the "Section" select box should contain "New section (3)"
