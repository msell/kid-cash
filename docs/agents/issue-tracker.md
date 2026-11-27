# Issue tracker

Issues and specs live in `.scratch/<feature-slug>/`. Save the spec as `spec.md`
and each implementation issue as `issues/<NN>-<slug>.md`, starting at `01`.

Record triage state in a `Status:` line near the top of the issue. Append
discussion under `## Comments`. To publish an issue, create its Markdown file.
To fetch an issue, read the referenced file.

## Wayfinding

Save the map as `map.md` and each child ticket in `issues/`. Record the
ticket's `Type:` and `Status:` near the top. Use `Blocked by: NN, NN` to list
dependencies. Claim the first open, unblocked, unclaimed ticket by number.
On resolution, add an `## Answer`, set `Status: resolved`, and link the
answer from the map's Decisions-so-far section.
