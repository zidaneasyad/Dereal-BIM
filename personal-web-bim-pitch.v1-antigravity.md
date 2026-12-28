# Personal Web BIM: Lightweight Browser Authoring with Google Drive as BIMcloud

## 1. Product Thesis

Personal Web BIM is a single-user, browser-based architectural authoring studio modeled on Archicad workflows. It focuses on crisp 2D and 3D architectural documentation, exact millimeter drafting, and incremental extensibility without ribbon cockpits or bloated desktop installers.

The web application stays static and lightweight. Every feature lands inside a small, decoupled module so the user can add detailing, quantification, and parametric tools over time without slowing down daily modeling. Target workflows center on Indonesian architectural practice (metric millimeter precision, composite masonry assemblies, RAB quantity schedules, and phased DED deliverables) while remaining standard IFC4 compliant.

## 2. Google Drive as Personal BIMcloud

No dedicated database server or paid cloud subscription is required. The static web app authenticates directly in the browser with Google OAuth (`drive.file` scope) and treats a personal Google Drive folder as its project server:

- Compact project files (`.bim`) hold the entire parametric model as compressed fixed-point data, keeping autosaves and Drive syncs within a few kilobytes for typical buildings.
- External attribute libraries (`.bim-lib`) store reusable Composites, Profiles, Cut Hatches, and Building Materials outside the app bundle so adding presets never bloats page load.
- Open exchange exports (`.ifc`, IFC4 Design Transfer View) sync alongside working files for interoperability with Archicad, Revit, and Bonsai.
- Credentials such as the Google OAuth Client ID and AI API key remain strictly inside browser `localStorage` on the user's machine.

## 3. Open-Source Engine Strategy and References

Building every geometric kernel from zero wastes months on solved math. Instead, this architecture fetches proven, headless open-source modules and places them behind clean TypeScript adapters under one consistent UI:

- BimCraft (`https://github.com/getcadcraft/bimcraft`, Apache-2.0): extract only DOM-free pure-JS modules such as `ifc/api.js`, `ifc-model.js`, `new-model.js`, `model-rooms.js`, `wall-taper.js`, `opening-kinds.js`, `curtain/layout.js`, `rail-types.js`, `ramp-rules.js`, `stair-plan-graphics.js`, `res-roofshape.js`, and `profiles.js`. Discard its 2.1 MB HTML shell, Bootstrap chrome, nested ribbons, and unrelated scientific modules (`mep`, `rdkit`, `coolprop`, path tracer, VR).
- That Open Engine (`https://github.com/ThatOpen/engine_fragment`, MIT): reference for binary fragment streaming, spatial indexing, and instanced large-scene rendering patterns.
- IfcOpenShell and Bonsai (`https://github.com/IfcOpenShell/IfcOpenShell`, LGPL-3.0): reference for open IFC4 data fidelity, drawing documentation rules, and quantity take-off conventions.
- Three.js (`https://github.com/mrdoob/three.js`, MIT): lightweight WebGL preview engine used strictly in flat clay mode for documentation checks.
- Precision and Optimization Reference (`https://www.youtube.com/watch?v=RKDLJu9tV0Q`): architectural guidance for `1/240 mm` fixed-point integer lattice coordinates, compact binary encoding, and stripping idle frame bloat.

Maintain an indexed catalog of archived pure-math modules from BimCraft and other open-source BIM repositories outside the active web bundle. Whenever a new feature is needed (curved walls, section cuts, foundations, DWG export, or sun shadows), fetch that module directly, sever DOM or UI leaks, and wire it into the existing adapter without overwriting working tools.

## 4. Apple G2 Interface and Archicad-Style CAD Discipline

The interface favors clarity, continuous G2 curvature, generous negative space, and SF Pro typographic hierarchy across light and dark themes. Third-party watermarks, ribbon bars, and cockpit panels stay banned.

### Tree and Branches Organization
- Left Tool Dock: five compact root trunks (`Select`, `Structure`, `Enclosure`, `Circulation`, `Openings`) opening horizontal flyouts for individual tools.
- Unified Project Tree: collapsible hierarchy organized as `Stories -> Categories -> Elements -> Hosted Openings`, alongside compact `Layers`, `Attributes`, and `Quantities (RAB)` branches.
- Unified Element Settings (`Ctrl+T`): one modal supporting every Design Element with live SVG cross-section previews for Composites, Profiles, and Cut Hatches.
- Bottom Quick Options Bar: direct selectors for Layer Combinations, Drawing Scale, and Pen Sets.

### Core BIM Semantics and Strict CAD Ergonomics
- Identify elements with Archicad-style Element IDs (`W-001`, `CW-001`, `ST-001`, `RL-001`, `RP-001`, `ZN-001`).
- Keep Building Material (cut hatch and intersection priority) separate from Surface Override (3D clay appearance).
- Support both plan Reference Lines (`outside`, `center`, `inside`, `core-outside`, `core-inside`) and vertical placement (`Base` or `Top` of wall or curtain wall).
- Render restrained selection and reference-line highlights (`#0071e3` light, `#3b9cff` dark) with hairline halos and crisp endpoint dots instead of thick neon tubes.
- Enforce strict click-to-select, second-click-to-operate rules with zero hold-to-drag in 2D or 3D.
- Apply Selection Soft-Lock while any element is selected so stray clicks on unselected elements cannot cause misclicks until `Escape`, an empty-space click, `Shift+Click`, or a deliberate Project Tree pick occurs.
- Include face and node snapping with alignment guides, plus an AI Copilot that reads selected elements, Marquee regions, and the Project Tree to propose reviewable JSON command drafts before changing the model.

## 5. Lightweight System and Code Architecture

Every performance choice prioritizes instant startup and zero idle GPU drain:

- 2D-First On-Demand Canvas: open directly in a fast Canvas2D floor plan; initialize WebGL lazily only when switching to `3D` or `ISO`, with zero continuous 60 FPS idle render loops.
- `1/240 mm` Fixed-Point Integer Lattice: store all coordinates as exact integers to eliminate floating-point drift in L/T/X wall miter joins, room loop closure, and compressed `.bim` saves.
- Batched Clay 3D Pipeline: use `MeshLambertMaterial` shaders instead of PBR materials, merge repeating sub-parts (curtain-wall mullions and panels, railing posts and balusters, stair treads and caps) via `mergeGeometries` into 1 or 2 draw calls per element, attach `EdgesGeometry` only to selected, hovered, or draft elements, cap pixel ratio at `1.5`, and turn off camera damping tails.
- Incremental Scene Updates: diff element references on edits and rebuild only changed elements plus affected wall joins instead of tearing down the whole scene.
- Lean Hit Testing: pre-filter 3D raycasts with cached world bounding boxes, throttle hover checks to 40 ms, and skip hover raycasting completely during camera orbits or Selection Soft-Lock.
- Bundle Budget: keep production builds under `2 MB` uncompressed (`< 550 kB` gzipped) with zero heavy WASM blobs and lazy-loaded IFC parser chunks.

### Recommended Source Layout
```text
src/
  core/        lattice math, Zod schemas, undo/redo commands, snap solver, wall joins, project tree
  engine/      adapters over extracted Apache-2.0 BimCraft pure-JS modules + IFC4 round-trip IO
  viewport/    on-demand Plan2DCanvas + batched incremental Clay3DViewport + lightweight materials
  ui/          Apple G2 floating pills, 5-trunk ToolDock, Project Tree, Inspector, unified Ctrl+T modal
  ai/          context serializer (selection, marquee, tree summary) + draft command review loop
```

## 6. Handoff Brief for Fetching Open-Source Features

Use the following brief when requesting new features:

> Extend the Personal Web BIM workspace using a headless-first approach. Check the archived BimCraft pure-JS engine library and other open-source BIM references (`ThatOpen/engine_fragment`, `IfcOpenShell/IfcOpenShell`) before writing custom geometry math from scratch. Extract only DOM-free computational modules, strip UI ribbons, i18n layers, and unrelated dependencies, preserve original license notices (Apache-2.0 / MIT), and wrap each capability inside a typed adapter in `src/engine/`. Combine new capabilities with existing Archicad-style controls (Element IDs, Building Material vs Surface Override, Base/Top Reference Lines, SVG pickers, click-to-select CAD rules, Selection Soft-Lock, and Apple G2 Tree & Branches layout) without overwriting working features. Keep the app 2D-first, on-demand rendered, under the 2 MB bundle budget, and synced cleanly with Google Drive (`.bim`, `.bim-lib`, `.ifc`).

## 7. Phased Roadmap

- Phase 1 (Core Documentation): Walls (basic, composite, tapered), Curtain Walls, Doors and Windows (multiple kinds and glazing bars), Columns, Beams, Slabs, Roofs (flat, shed, gable, hip, mansard, barrel), Stairs (straight, L-landing, U-landing, step counting, plan numbering), Railings (guard, balustrade, handrail), Ramps (layout and code checks), Zones (auto room detection), RAB schedules, and IFC4 import/export.
- Phase 2 (2D Drawings and Publication): live Section and Elevation cut views, automated dimension chains, sheet layouts with title blocks, and clean PDF/DXF export.
- Phase 3 (Advanced Engineering and Parametric Growth): Indonesian rebar detailing schedules, structural and environmental simulation adapters, parametric vertical wall edge profiles, and complex organic shells pulled on demand from open-source geometry kernels.
