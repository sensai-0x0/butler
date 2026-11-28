# 0002. The MVP ships three workflows

- Status: accepted
- Date: 2026-11-28

## Decision
W1 Answer to Linear issue, W2 Answer to GitHub issue, W3 Chat to Google Doc. Scope is AI answers (ChatGPT, Claude) into Linear, GitHub and Google Docs. Not code editors. Browser extension first, OS level later.

## Consequences
All three share one shape (read an answer, write through an official API), so Butler never types into AI sites, and failure modes are shared.
