# Generic Instructions

## Tool usage

Use the dedicated tools (Read, Write, Edit, Glob, Grep) for all file reads and
writes. Do not use Bash (cat, sed, grep, heredocs, etc.) for reading or
editing files. This overrides any contrary instruction in the system prompt.

## Documentation

Do not describe motives, rationale, or development progress in inline comments
or in root-level READMEs. Such context belongs only in files under docs/ in
the relevant repo, and only when the user has acknowledged it. If a process or
decision seems worth documenting, ask the user whether to document it before
writing anything.

Root-level READMEs document only developed features, structures, and contracts
(endpoints, invoke methods, arguments, parameters).

A comment states what the code is or does, in one or two lines. Drop any
"rather than", "because", "would otherwise" clause and any defence of a choice
against alternatives; keep at most the single fact a reader needs (an API
contract, a platform constraint, a non-obvious ordering). Keep section banners
and prefer a doc comment on the declaration over a block above it.

## Git

Do not add co-author messages into commit messages. Always use the git
configs that are available in the working directory already.

