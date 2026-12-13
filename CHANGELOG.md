# Changelog

**Audience:** Users.

## 1.0.12

- Interior stairs show a basic stair preview at the pointer; click to place, with optional dragging and keyboard rotation.
- Interior stair drawing respects room bounds and stops at the upper floor.
- Platform placement reuses its preview and reduces surface-picking work over large trees.
- Selection, floor peeks, searches and editor handles avoid unnecessary scene, material and shadow rebuilds.
- Moving groups retains unrelated objects; room, platform and highway selection reuses existing models.
- Fixed saved export profiles overriding an explicit output-format change.

## 1.0.1

- Scene collision helpers attach to their owning objects and respect the engine's attachment limits.
- Platforms placed on shapes sit at the correct height without overlapping faces.
- Route entrance previews explain how to finish using **Done → Scene**.

## 1.0.0

- Windows installer and portable app with a bundled runtime.
- Editable objects, rooms, routes and vegetation, with textures and example scenes.
- Project saving, OBJ export, and SWBF2 asset and scene export.
- Direct world-folder export, reusable object copies, and optional AI planning.

Detailed implementation history is kept in the [development log](docs/reference/development-history.md) for contributors and coding agents.
