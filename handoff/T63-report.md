# T63 report: import engine

Project menu > Import, or the tab Import in the library, or drop files anywhere in an open project. Files, folders and ZIPs. No AI involved.

## What works
- **Reads** GLB, glTF, OBJ (with MTL), FBX, DXF, PAT, pictures (JPG, PNG, WEBP), and a materials table as CSV or JSON. Each reader loads only when used; the first download grew by about 1.5 KB.
- **One list for everything.** What can't be read is named with its reason and the rest goes on. GSM, RFA, SKP, DWG and others say what to export instead.
- **Objects:** unit, up-axis and back are guessed and can be changed. Shown beside a person of 1.80 m and in plan. The plan symbol is made from the body; a DXF with the same name, or one you choose, replaces it. They stand with their back to the wall like the built-in blocks, and can be turned, flipped and sized.
- **Heavy models** are thinned to about 6,000 faces by default, with Light, Medium and Full.
- **Surfaces:** one picture set becomes one material, with its real size. **3D now shows pictures on faces**, also through the surface override.
- **Hatches** with scale and unit. **Materials** table: `name, hatch, surface, colour, priority, source, author, licence`; only the name is needed.
- **Your library** lives in this browser. What a project uses is copied into the project, once. Source, author and licence are kept; a licence text in the folder is recognised.

## Seen in the app, with files made for it
A sofa (OBJ with colours) in the window, plan, Iso and an elevation; oak boards on a wall in Iso; a GLB with its own picture and 96,800 faces in the window (1.6 s); the same shape as OBJ, placed in plan and elevation; a DXF, a PAT, a CSV and an RFA in the list.

## Only tested, not looked at
FBX (one tiny box), a DXF as symbol of a model, mirroring, the folder sorting.

## Not tried
Real downloaded libraries, dropping with the mouse (files were handed to the button), a real ZIP with content, the folder button, a layout or PDF with an imported object, a section or 3D document with one, and a project opened on another computer.

## Limits
- Pictures inside a model (wood on a chair) become one average colour per part. Normal and roughness are kept in the library, not shown. Pictures show in 3D only, not in elevations or 3D documents.
- An imported object is never cut: a section shows it whole or not at all, as with plants.
- It always stands on its lowest point, with its middle as insertion point. Use Offset for lamps and wall cupboards. There is no choice of another insertion point yet.
- A round body that was thinned can show a few small specks in plan and elevation. "Full" avoids it.
- GLB packed with Draco, Meshopt or Basis isn't read; the list says so. IFC materials are left for later.
- The library stays in this browser and isn't in the Drive folder yet.
- A saved item can't be changed in the import window any more; drop the file again.

## By command
Everything that is saved goes through a command that answers in a sentence: `library.model`, `library.material` (also with a picture) and `library.hatch`. Placing is `object.place`. **Gap:** reading a file is not a command yet, because commands answer at once and a file takes time. An AI can hand over a body, a hatch or a material, not a file name.

## For the reviewer
- `app/src/borrowed/cad/dxf-model.js` is taken unchanged from BimCraft (Apache 2.0, LICENSE and NOTICE beside it). T14 should use the same reader.
- `contracts.ts`, only added: `Credit`, `ModelData`, `credit` on materials and hatches, `allowOwnData` on a setting, `pictureOf` on `SceneLook`. New command `library.model`; `library.material` also takes `pictureData`.
- `core/hidden.ts`, `core/section.ts` and `core/geo/mesh.ts`: open bodies that are built no longer draw the edges between all their faces.
- Full check: 367 of 368 pass. The one that fails is the speed test with 40 columns and 40 beams (24 ms, asked 16), which failed before this task too.
