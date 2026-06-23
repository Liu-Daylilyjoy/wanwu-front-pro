# Domain Docs

This repository uses a single-context domain layout.

## Before exploring

- Read root `CONTEXT.md` when it exists.
- Read relevant decisions under `docs/adr/`.
- If these files do not exist, proceed silently; domain-modeling skills create them lazily.

## Expected layout

```
/
|-- CONTEXT.md
|-- docs/adr/
`-- src/
```

## Consumer rules

Use terminology defined in `CONTEXT.md`. Do not replace established terms with synonyms.

If proposed work conflicts with an existing ADR, identify the conflicting ADR explicitly rather than silently overriding it.
