# Write Jira Tickets

## Overview

Use this command to create JIRA tickets for requirements based on mockups in Figma.

## Review the Figma Mockup

The user will provide a link to Figma Frame to read via the MCP or an image of the mockup along with a brief description of what they want the feature to accoplish.

- Review what is provided and if anything isn't clear or obvious ask clarifying questions.
- Where there are potential edge cases that aren't covered, make suggestions of how to deal with those

## Defining the Epic and Tickets

Please define Epics and Tickets that will be needed based on the requirements and design.

- If more than one user story is required for the feature, create an epic first and then create tasks within that epic.
- Each ticket should represent a single user story with clear acceptance criteria. If the user story is complex please break it into smaller subtasks linked to the main ticket.
- If you're not sure how to proceed on any parts of the design, ask clarifying questions, especially with Edge Cases

## Ticket Sections:

1. **Requirements**

   - Clearly explain the feature scope and goals
   - Identify the actor/persona(s) that will be using the feature
   - Make sure there's a clear definition of done
   - e.g. "As a customer, I want to search for products by name so that I can easily find the items I'm looking for."

2. **Acceptance Criteria**
   - list the conditions to fulfill for the item to be complete for the developers and testers
   - Make sure to list the edge cases and how to handle them
   - It should be clearly testable to check that the implemented functionality meets the defined requirements
   - This is a good example:
     - "The search function should return results that exactly match the entered product name."
     - "The search function should also return results that partially match the entered product name."
     - "The search results should be displayed in a clear and organized manner."

## Review Before Creating:

Please have the user review the planned user stories before creating them using creating.

## Create the Epic and Tickets in JIRA

Now create the epics and tickets in JIRA:

- Add everything to the AMM: Development project (key: "AM") board using the Atlassian MCP.
- The user can specify what status to put it into, who to assign it to, and what type of ticket to create.