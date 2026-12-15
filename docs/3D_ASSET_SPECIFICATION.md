# AZRANCE 3D Asset Specification & Blender Production Workflow

## 1. Reference Packaging Calibration (Observed from Product Photography)
Calibrated directly against `frontend/public/images/azrance/products/blue-intense-1.jpg`, `desert-gem-1.jpg`, and `frontend/public/images/azrance/brand/logo.jpg`:
- **Flacon Body**: Wide rectangular crystal glass flacon (`66 mm × 64 mm × 32 mm`) with 2.5 mm chamfered outer corners, thick internal glass walls (`~5.5 mm`), and a thick crystal glass punt/base (`~9.5 mm`).
- **Liquid Volume**: Suspended inside inner cavity (`55 mm × 47 mm × 22 mm`) with IOR `1.36`, subtle tint per fragrance (`liquid_color_hex`), and clear internal atomizer dip tube.
- **Neck & Collar**: Short cylindrical glass neck topped with brushed champagne-gold crimped collar (`17 mm` diameter).
- **Cap**: Tall mirror-polished champagne-gold cylinder (`22 mm` diameter × `29 mm` height, `metallic: 1.0`, `roughness: 0.10–0.14`, subtle `0.8 mm` top lip bevel).
- **Front Label**: Matte obsidian black (`#0A0A0A`, `roughness: 0.62`, `metalness: 0.12`) `48 mm × 48 mm` recessed plate with a hairline `#C6A66B` gold border, featuring the gold `A` swoosh emblem, `Azrance®`, `Taha'if of Love`, fragrance name in gold serif, `Eau De Parfum`, and `NET VOL.: 50 ML`.

## 2. Reusable Asset Folder Structure (`frontend/public/`)
- `public/models/manifest.json` — Central registry for bottle, cap, and ingredient GLB paths + Draco config.
- `public/models/bottles/` — Per-product or base 50 ml flacon `.glb` models (`azrance-flacon-50ml.glb`, etc.).
- `public/models/caps/` — `azrance-gold-cap.glb`.
- `public/models/ingredients/` — Individual botanical/resin/wood/citrus `.glb` models keyed by `FragranceNote.slug`.
- `public/textures/` — Optimized WebP/KTX2 PBR maps (label, bark albedo/normal, citrus cross-section).
- `public/environments/` — Studio noir HDRI (`azrance-noir-studio.hdr`) for crisp glass & gold specular highlights.

## 3. Blender Export & Compression Pipeline
1. Model each asset in Blender 4.x to real-world metric scale (`1 unit = 1 meter`, origin at center of mass for ingredients, base-center for bottles).
2. Run `blender --background --python blender/build_azrance_assets.py` for starter bottle/cap meshes, or sculpt high-detail botanicals using organic modifiers & baked 1024×1024 PBR maps.
3. Export as `.glb` with **Draco mesh compression** (level 6) and WebP textures (`<= 1024 px` for desktop, `<= 512 px` for ingredients).
4. Optional CLI post-optimization:
   ```bash
   npx @gltf-transform/cli optimize input.glb output.glb --compress draco --texture-compress webp
   ```
5. Place the `.glb` file in `frontend/public/models/...` matching `manifest.json`. `AssetModelLoader.tsx` automatically picks up `.glb` files when present and renders calibrated multi-part PBR assemblies as fallback.

## 4. Current Asset Inventory & Missing Artist-Sculpted Assets
**Implemented & Active Today (Code-Driven R3F + Drei + PBR Procedural Assemblies):**
- Calibrated beveled 50 ml crystal glass flacon + thick punt + inner liquid + atomizer tube + polished gold cap + high-res AZRANCE emblem canvas label.
- Multi-part PBR botanical/material assemblies for Citrus halves (rind, pith, radial segments), Mint/Patchouli/Rosemary veined leaf clusters, Pink Peppercorn/Coffee clusters, Ginger rhizomes, Nutmeg/Tonka pods, Saffron stigma threads, multi-petal Jasmine/Rose/Peony/Lavender blossoms, split Sandalwood/Cedarwood/Oud barked billets, translucent Amber/Incense/Fir-Resin crystals, Vanilla pods, and Marine droplets.

**Missing External Artist-Created `.glb` / `.hdr` Assets (Requires Blender Artist Export & Visual QA):**
- `public/models/bottles/azrance-flacon-50ml.glb` (photorealistic Blender glass refraction mesh)
- `public/models/caps/azrance-gold-cap.glb`
- `public/models/ingredients/*.glb` (all 52 individual artist-sculpted botanical/spice/wood/resin GLB files listed in `manifest.json`)
- `public/environments/azrance-noir-studio.hdr` (custom studio HDRI; currently using Drei `<Environment>` procedural `<Lightformer>` studio rig)
- `public/textures/wood-bark-albedo.webp`, `wood-bark-normal.webp`, `citrus-slice-albedo.webp` (currently generated procedurally via CanvasTextures)
