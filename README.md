<!-- markdownlint-disable MD013 -->
# Ripples of Words: Game Concept

## 1. Core Idea

**Ripples of Words** is a text-based role-playing game (RPG) where
dialogues are not pre-written. Instead, NPC lines and player response
options are generated in real-time using a large language model (LLM),
creating a unique and dynamic gaming experience.

The key mechanic driving this generation is the **Journal** – the
living memory of the game world.

## 2. Journal Mechanic

The Journal is more than just a quest log. It's a dynamically updated
document that provides context for the LLM and reflects the
consequences of player actions.

1. **Automatic Population:** Journal entries are added automatically
   after key events, conversations, or player actions.

2. **Context for LLM:** The Journal's content becomes part of the
   prompt sent to the LLM when generating dialogues. This allows NPCs
   to "know" about past events.

    > **Example:**
    > 1. The player speaks with the Farmer and learns his cow is sick. An entry is added to the Journal: *"Farmer John is worried about his cow Bessie's health."*
    > 2. Later, the player meets the Veterinarian. When generating dialogue with him, the LLM receives not only the Veterinarian's biography but also this Journal entry as context.
    > 3. As a result, the Veterinarian might generate a line like: *"I heard John's having trouble with his cow. Poor Bessie, I hope it's not the same sickness from last year."*

3. **Living World:** Thanks to this mechanic, the world "remembers"
   the player's actions. NPCs don't exist in a vacuum; they react to
   events, creating a sense of a cohesive and living world.

## 3. Proof-of-Concept (PoC) Goals

At this stage, the goal is to create a Minimum Viable Product (MVP)
that demonstrates the core mechanics.

* **Task 1:** Develop a simple web interface for displaying locations,
  NPCs, and dialogues.
* **Task 2:** Create a game engine that:
  * Forms prompts based on game data (Journal, history, location/NPC
    descriptions).
  * Sends requests to the LLM (e.g., Gemini API).
  * Parses responses from the LLM (in JSON format) for in-game
    display.
  * Manages player movement across the game world graph.

## 4. Technical Design

### Game World as a Graph

The PoC is based on a simplified architecture where the game world is
represented as a **directed graph**.

* **Nodes:** Locations and NPCs.
* **Edges:** Possible transitions between nodes (e.g., from one
  location to another, or to an NPC).

A DOT Language representation of the graph is used as the Single
Source of Truth (SoT) for the game world.

### Journal Population Logic

There are two types of journals. The first is the global
journal. Since it's passed as context to all requests, it should be
populated sparingly. It is populated if the model explicitly provides
an `event` field in a dialogue or event.

The second is a journal for a specific node (NPC or location). It's
passed as context to requests for that specific node.

To avoid overflowing LLM context and reduce request costs, a
summarization mechanism is used. The journal model stores a certain
number of recent entries. Older entries are "compressed" into a
summary paragraph using the LLM.
