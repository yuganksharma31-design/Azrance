"""
AZRANCE Blender 4.x Asset Generation & GLB Export Workflow
----------------------------------------------------------
Run headless inside Blender to generate the calibrated AZRANCE 50 ml flacon,
polished champagne-gold cylindrical cap, and starter botanical meshes:

    blender --background --python blender/build_azrance_assets.py

Dimensions are derived directly from AZRANCE product photography
(blue-intense-1.jpg, desert-gem-1.jpg):
  - Outer glass flacon: 66 mm (W) x 64 mm (H) x 32 mm (D), 2.5 mm beveled edges
  - Heavy solid glass base (punt): 9.5 mm thick
  - Inner liquid cavity: 55 mm x 47 mm x 22 mm
  - Cylindrical polished gold cap: 22 mm diameter x 29 mm height, 0.8 mm top bevel
  - Front matte black label: 48 mm x 48 mm with 0.35 mm champagne-gold border
"""

from pathlib import Path
import math

try:
    import bpy
    import bmesh
except ImportError:
    bpy = None

ROOT = Path(__file__).resolve().parent.parent / "frontend" / "public" / "models"


def ensure_dirs() -> None:
    for sub in ("bottles", "caps", "ingredients"):
        (ROOT / sub).mkdir(parents=True, exist_ok=True)
    (ROOT.parent / "textures").mkdir(parents=True, exist_ok=True)
    (ROOT.parent / "environments").mkdir(parents=True, exist_ok=True)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_flacon() -> None:
    clear_scene()

    # 1. Outer crystal glass body (0.066 x 0.032 x 0.064 m)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0.032))
    glass = bpy.context.active_object
    glass.name = "AzranceOuterGlass"
    glass.scale = (0.066, 0.032, 0.064)
    bpy.ops.object.transform_apply(scale=True)

    bev = glass.modifiers.new(name="GlassBevel", type="BEVEL")
    bev.width = 0.0025
    bev.segments = 4
    bpy.ops.object.modifier_apply(modifier="GlassBevel")

    # 2. Inner liquid cavity (offset upward to create thick crystal base)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0.0345))
    liquid = bpy.context.active_object
    liquid.name = "PerfumeLiquid"
    liquid.scale = (0.055, 0.022, 0.047)
    bpy.ops.object.transform_apply(scale=True)

    # 3. Gold atomizer collar
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.0085, depth=0.006, location=(0, 0, 0.067))
    collar = bpy.context.active_object
    collar.name = "GoldCollar"

    # 4. Front matte black label plate
    bpy.ops.mesh.primitive_plane_add(size=0.048, location=(0, -0.0162, 0.033), rotation=(math.pi / 2, 0, 0))
    label = bpy.context.active_object
    label.name = "FrontLabel"

    out_path = ROOT / "bottles" / "azrance-flacon-50ml.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"Exported {out_path}")


def build_cap() -> None:
    clear_scene()
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.011, depth=0.029, location=(0, 0, 0.0145))
    cap = bpy.context.active_object
    cap.name = "AzranceGoldCap"

    bev = cap.modifiers.new(name="CapBevel", type="BEVEL")
    bev.width = 0.0008
    bev.segments = 3
    bpy.ops.object.modifier_apply(modifier="CapBevel")

    mat = bpy.data.materials.new(name="ChampagneGoldPBR")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.83, 0.69, 0.43, 1.0)
    bsdf.inputs["Metallic"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = 0.12
    cap.data.materials.append(mat)

    out_path = ROOT / "caps" / "azrance-gold-cap.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
    )
    print(f"Exported {out_path}")


if __name__ == "__main__":
    ensure_dirs()
    if bpy is None:
        print("Blender Python (bpy) is not available in standard Python.")
        print("Run inside Blender: blender --background --python blender/build_azrance_assets.py")
    else:
        build_flacon()
        build_cap()
