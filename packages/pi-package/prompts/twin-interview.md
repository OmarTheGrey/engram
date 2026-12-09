---
description: "The twin interview, to build your twin's profile from your own answers"
argument-hint: "[again]"
---
The user wants to build their twin's profile from a short work interview: thirteen questions over eight topics (who they are here and their title, what they know, what they are working on, who they work with, how they decide, how they like to work, what they will not do, what people ask them and their usual answer).

Tell the user, in a few lines:

- The interview is the command `/engram-interview` (or `/engram-interview again` to answer the answered questions again). pi asks each question in its own input box; each answer they type there is written verbatim as their own fact, under the question's facet and key, active and confirmed, and shared with no one until they grant it. An empty answer skips, `/back` goes back, escape stops and keeps what they answered; the next run resumes where they left off.
- Outside pi, the same interview runs at their own terminal (the engram command line and its terminal interface) and in the inspector, on their own lane. It is their act: do not run it for them, with the shell or any tool.
- You do not run the interview for them and do not write their answers with the memory tools: what you write is the twin's guess (source model), never their own words, until they answer the question, or say your words are right and you confirm the guess for them through the engram MCP's `twin_confirm` (a plan, then the act).

If the user asks about their profile afterwards, use the engram skill and the memory tools this session has to read it; never read or edit a memory store's files directly.
