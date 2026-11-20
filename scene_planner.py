"""
SMARTLIFE — Scene Planner
=========================================
Builds a prompt-aware scene plan from the asset catalogue. An optional
OpenAI-compatible model can provide richer scene layouts.

Stage 1: Asset retrieval    — choose catalogue assets relevant to the prompt
Stage 2: Spatial arrangement — place assets and validate scene bounds
Stage 3: Mood & lighting    — translate atmosphere into renderer parameters

Input:  User prompt (e.g. "Create a cozy bedroom at sunset")
        data/asset_catalogue.json
Output: data/scene_plan.json  (consumed by the Three.js renderer)

Usage:
    python scene_planner.py --demo                           # test without Qwen
    python scene_planner.py --prompt "cozy bedroom at sunset"  --api http://localhost:8000
    python scene_planner.py --prompt "cozy bedroom at sunset"  # local Transformers
"""

import json
import argparse
import hashlib
import sys
import math
import os
import random
import re
import threading
import urllib.error
import urllib.request
from pathlib import Path
from datetime import datetime, timezone


# ─── Scene Plan Schema ────────────────────────────────────────────────────────

SCENE_SCHEMA_DESCRIPTION = """{
  "world_name": "string",
  "environment_type": "interior | outdoor | underwater",
  "environment_effects": { "terrain": boolean, "stars": boolean, "bubbles": boolean, "motes": boolean },
  "room": {
    "width": number,      // meters, X axis
    "depth": number,      // meters, Z axis
    "height": number,     // meters, Y axis
    "floor_color": "#hex",
    "wall_color": "#hex",
    "ceiling_color": "#hex"
  },
  "placed_assets": [
    {
      "asset_id": "string — must exist in the asset catalogue",
      "instance_id": "string — unique per placement (e.g. bed_double_01_1)",
      "position": [x, y, z],        // meters, Y-up, origin at room center floor
      "rotation": [rx, ry, rz],     // degrees
      "scale": [sx, sy, sz],        // multipliers (1=original)
      "placement_reason": "string — why this asset is here"
    }
  ],
  "lighting": {
    "ambient": { "color": "#hex", "intensity": number 0-1 },
    "directional": {
      "color": "#hex",
      "intensity": number 0-2,
      "position": [x, y, z],
      "cast_shadows": boolean
    },
    "point_lights": [
      { "color": "#hex", "intensity": number, "position": [x,y,z], "distance": number }
    ],
    "background_color": "#hex"
  },
  "mood": {
    "name": "string",
    "fog": { "color": "#hex", "near": number, "far": number } | null,
    "tone_mapping_exposure": number 0.5-2.0
  },
  "camera": {
    "position": [x, y, z],
    "target": [x, y, z],
    "fov": number
  }
}"""


# ─── System Prompt ────────────────────────────────────────────────────────────

def build_system_prompt(catalogue_json: str) -> str:
    return f"""You are SMARTLIFE's scene planner. Given a user's description of a space they want, you:

1. Select the most relevant assets from the provided catalogue (by exact `id`). Only use IDs that exist in the catalogue. The catalogue may not contain every requested object; choose the closest visual stand-ins and do not claim they are exact matches.

2. Arrange them in an environment that fits the prompt. Use an indoor room for indoor requests and an open-air setting for outdoor, underwater, space, and fantasy-landscape requests:
   - Beds go against walls
   - Desks near windows
   - Chairs face desks
   - Nightstands beside beds
   - Lamps on surfaces or in corners
   - Rugs under/in-front-of furniture
   - Leave walkable paths (minimum 0.6m clearance)
   - No overlapping objects
   - Keep objects within the environment boundaries

3. SET mood and lighting based on the description:
   - "cozy sunset" → warm orange tones, low ambient, directional warm light from window angle
   - "bright morning" → white/blue tones, high ambient, strong directional
   - "night" → very low ambient, cool blue tones, point lights from lamps
   - Map the description to concrete color hex values and intensity numbers

Room coordinates: Y-up, origin at floor center. Room boundaries = ±width/2 on X, 0 to height on Y, ±depth/2 on Z.
Set `environment_type` to `interior` for enclosed rooms, `outdoor` for open-air scenes, or `underwater` for submerged scenes.

AVAILABLE ASSET CATALOGUE:
{catalogue_json}

Return ONLY valid JSON matching this schema:
{SCENE_SCHEMA_DESCRIPTION}

Rules:
- Use ONLY asset IDs from the catalogue above
- All positions in meters, Y-up coordinate system
- Rotation in degrees
- Include at least one light source asset (lamp/candle) for cozy/evening scenes
- Place the camera to give a good overview of the room
- Return ONLY JSON, no explanation or markdown
"""


# ─── Stage 2: Spatial Validation ─────────────────────────────────────────────

def validate_scene_plan(plan: dict, catalogue: dict) -> list:
    """Validate the scene plan. Returns a list of warning strings."""
    warnings = []
    catalogue_ids = {a["id"] for a in catalogue.get("assets", [])}
    catalogue_lookup = {a["id"]: a for a in catalogue.get("assets", [])}

    room = plan.get("room", {})
    rw = room.get("width", 5) / 2
    rd = room.get("depth", 5) / 2
    rh = room.get("height", 3)

    placed = plan.get("placed_assets", [])

    for i, asset in enumerate(placed):
        aid = asset.get("asset_id")
        iid = asset.get("instance_id", f"unknown_{i}")

        # Check asset exists in catalogue
        if aid not in catalogue_ids:
            warnings.append(f"[INVALID ASSET] '{aid}' (instance {iid}) not found in catalogue")
            continue

        # Check position within room bounds
        pos = asset.get("position", [0, 0, 0])
        cat_asset = catalogue_lookup.get(aid, {})
        dims = cat_asset.get("dimensions", {})
        scale = asset.get("scale", [1, 1, 1])
        rotation = asset.get("rotation", [0, 0, 0])
        width = dims.get("width", 0.5) * abs(scale[0])
        depth = dims.get("depth", 0.5) * abs(scale[2])
        yaw = math.radians(rotation[1])
        hw = (abs(width * math.cos(yaw)) + abs(depth * math.sin(yaw))) / 2
        hd = (abs(depth * math.cos(yaw)) + abs(width * math.sin(yaw))) / 2
        object_height = dims.get("height", 1) * abs(scale[1])

        if abs(pos[0]) + hw > rw + 0.1:
            warnings.append(f"[OUT OF BOUNDS] {iid} exceeds room X boundary (pos={pos[0]:.2f}, half_w={hw:.2f}, room_hw={rw:.2f})")
        if abs(pos[2]) + hd > rd + 0.1:
            warnings.append(f"[OUT OF BOUNDS] {iid} exceeds room Z boundary (pos={pos[2]:.2f}, half_d={hd:.2f}, room_hd={rd:.2f})")
        if pos[1] < -0.05:
            warnings.append(f"[BELOW FLOOR] {iid} is below floor level (y={pos[1]:.2f})")
        if pos[1] + object_height > rh + 0.1:
            warnings.append(f"[ABOVE CEILING] {iid} exceeds ceiling (y={pos[1]:.2f}, h={object_height:.2f}, room_h={rh:.2f})")

    # Check for overlapping objects (simple AABB check)
    for i in range(len(placed)):
        for j in range(i + 1, len(placed)):
            a = placed[i]
            b = placed[j]
            a_id = a.get("asset_id")
            b_id = b.get("asset_id")
            if a_id not in catalogue_ids or b_id not in catalogue_ids:
                continue

            a_dims = catalogue_lookup[a_id].get("dimensions", {})
            b_dims = catalogue_lookup[b_id].get("dimensions", {})
            a_pos = a.get("position", [0, 0, 0])
            b_pos = b.get("position", [0, 0, 0])
            a_scale = a.get("scale", [1, 1, 1])
            b_scale = b.get("scale", [1, 1, 1])
            a_rotation = math.radians(a.get("rotation", [0, 0, 0])[1])
            b_rotation = math.radians(b.get("rotation", [0, 0, 0])[1])
            a_width = a_dims.get("width", 0.5) * abs(a_scale[0])
            a_depth = a_dims.get("depth", 0.5) * abs(a_scale[2])
            b_width = b_dims.get("width", 0.5) * abs(b_scale[0])
            b_depth = b_dims.get("depth", 0.5) * abs(b_scale[2])

            # Rotation-aware axis-aligned footprint check on X and Z.
            overlap_x = (abs(a_pos[0] - b_pos[0]) <
                        ((abs(a_width * math.cos(a_rotation)) + abs(a_depth * math.sin(a_rotation))) +
                         (abs(b_width * math.cos(b_rotation)) + abs(b_depth * math.sin(b_rotation)))) / 2 - 0.05)
            overlap_z = (abs(a_pos[2] - b_pos[2]) <
                        ((abs(a_depth * math.cos(a_rotation)) + abs(a_width * math.sin(a_rotation))) +
                         (abs(b_depth * math.cos(b_rotation)) + abs(b_width * math.sin(b_rotation)))) / 2 - 0.05)

            # Only flag if both on the same Y level (within 0.3m)
            same_level = abs(a_pos[1] - b_pos[1]) < 0.3

            if overlap_x and overlap_z and same_level:
                warnings.append(
                    f"[OVERLAP] {a.get('instance_id','?')} and {b.get('instance_id','?')} may overlap"
                )

    return warnings


def validate_scene_plan_shape(plan: dict) -> None:
    """Reject malformed geometry before it reaches the Three.js renderer."""
    if not isinstance(plan, dict):
        raise ValueError("Scene plan must be a JSON object")
    room = plan.get("room")
    if not isinstance(room, dict):
        raise ValueError("Scene plan is missing room dimensions")
    for key in ("width", "depth", "height"):
        value = room.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not 0 < value <= 100:
            raise ValueError(f"Scene room {key} must be a finite number between 0 and 100")
    placements = plan.get("placed_assets")
    if not isinstance(placements, list) or len(placements) > 64:
        raise ValueError("Scene plan must contain at most 64 placed assets")

    instance_ids = set()
    for index, asset in enumerate(placements):
        if not isinstance(asset, dict) or not isinstance(asset.get("asset_id"), str):
            raise ValueError(f"Placed asset {index} is missing a valid asset_id")
        asset.setdefault("instance_id", f"{asset['asset_id']}_{index + 1}")
        if asset["instance_id"] in instance_ids:
            raise ValueError(f"Duplicate placed asset instance_id: {asset['instance_id']}")
        instance_ids.add(asset["instance_id"])
        asset.setdefault("rotation", [0, 0, 0])
        asset.setdefault("scale", [1, 1, 1])
        for field in ("position", "rotation", "scale"):
            vector = asset.get(field)
            if not isinstance(vector, list) or len(vector) != 3:
                raise ValueError(f"{asset['instance_id']} {field} must contain three numbers")
            if any(
                isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value)
                for value in vector
            ):
                raise ValueError(f"{asset['instance_id']} {field} contains a non-finite value")
        if any(value <= 0 or value > 20 for value in asset["scale"]):
            raise ValueError(f"{asset['instance_id']} scale values must be between 0 and 20")


def _words(text: str) -> set:
    return {
        word for word in re.findall(r"[a-z0-9]+", text.lower())
        if len(word) > 2 and word not in {
            "the", "and", "for", "with", "from", "that", "this", "you",
            "your", "into", "where", "there", "create", "make", "dream",
            "world", "scene", "some", "very", "have", "has",
        }
    }


def _environment(prompt: str) -> str:
    text = prompt.lower()
    words = _words(prompt)
    if "underwater" in words or "ocean" in words or "sea" in words or "aquatic" in words:
        return "underwater"
    if words & {"bedroom", "kitchen", "living", "office", "laboratory", "indoors", "room"}:
        return "interior"
    if any(word in words for word in (
        "forest", "garden", "jungle", "mountain", "desert", "beach", "island",
        "valley", "outdoors", "outside", "sky", "space", "galaxy", "nebula",
        "cosmic", "floating", "kingdom", "landscape", "planet", "city", "town",
        "metropolis", "village", "urban", "street", "cyberpunk", "fantasy",
        "dreamscape", "surreal", "star", "stars", "celestial", "astral", "moon",
        "castle", "ruins", "temple", "tower",
    )) or "under the water" in text:
        return "outdoor"
    return "interior"


def _palette(prompt: str) -> dict:
    words = _words(prompt)
    if any(word in words for word in ("underwater", "ocean", "sea", "aquatic")):
        return {"floor": "#123b50", "wall": "#12506a", "ceiling": "#09283b",
                "ambient": "#74cfe5", "key": "#47b9d1", "background": "#061925"}
    if any(word in words for word in ("forest", "garden", "jungle", "nature", "tree")):
        return {"floor": "#294832", "wall": "#1c3424", "ceiling": "#122219",
                "ambient": "#9cc78a", "key": "#b7d98b", "background": "#102018"}
    if any(word in words for word in ("space", "galaxy", "cosmic", "star", "nebula", "moon")):
        return {"floor": "#15152d", "wall": "#17172d", "ceiling": "#090918",
                "ambient": "#a7a4ef", "key": "#b087ff", "background": "#050510"}
    if any(word in words for word in ("night", "dark", "midnight", "shadow")):
        return {"floor": "#252b3b", "wall": "#202536", "ceiling": "#151a28",
                "ambient": "#8fa9dc", "key": "#91baff", "background": "#101522"}
    if any(word in words for word in ("sunset", "dusk", "warm", "cozy", "fire")):
        return {"floor": "#5c3a2a", "wall": "#705044", "ceiling": "#49352e",
                "ambient": "#ffd19a", "key": "#ff9c5c", "background": "#20120e"}
    if any(word in words for word in ("snow", "ice", "winter", "frozen")):
        return {"floor": "#a8c4d2", "wall": "#b6d2e0", "ceiling": "#d4e5e9",
                "ambient": "#d9efff", "key": "#a6ddff", "background": "#7897aa"}
    if any(word in words for word in ("neon", "cyberpunk", "futuristic", "metropolis")):
        return {"floor": "#1d203b", "wall": "#14182d", "ceiling": "#101226",
                "ambient": "#9b8cff", "key": "#ff55d5", "background": "#080a18"}
    if any(word in words for word in ("ethereal", "mystical", "mysterious", "surreal")):
        return {"floor": "#302545", "wall": "#29213f", "ceiling": "#1a1830",
                "ambient": "#c0a8ec", "key": "#9e87ff", "background": "#100d20"}
    if "serene" in words:
        return {"floor": "#486e73", "wall": "#5c8583", "ceiling": "#a1c5bb",
                "ambient": "#c2ebe0", "key": "#7ed6d0", "background": "#1a353d"}
    if "dramatic" in words:
        return {"floor": "#332d39", "wall": "#241f30", "ceiling": "#111321",
                "ambient": "#a38ea9", "key": "#ff704f", "background": "#090a12"}
    return {"floor": "#6b665b", "wall": "#b4b1a8", "ceiling": "#d1cec6",
            "ambient": "#e6e1d5", "key": "#e6c98a", "background": "#25282b"}


def _world_scale(prompt: str) -> float:
    words = _words(prompt)
    if words & {"miniature", "mini", "tiny", "diorama", "pocket"}:
        return 0.55
    if words & {"colossal", "gigantic", "enormous", "massive", "titanic"}:
        return 1.5
    return 1.0


def build_procedural_scene(
    prompt: str,
    catalogue: dict,
    world_name: str = "",
    style: str = "standard",
    seed: int = None,
) -> dict:
    """Build a distinct, catalogue-backed scene when no language model is configured."""
    assets = catalogue.get("assets", [])
    if not assets:
        raise ValueError("The asset catalogue is empty")

    if style not in {"standard", "surreal", "faithful", "layout"}:
        raise ValueError(f"Unknown scene style: {style}")
    if seed is None:
        seed = int.from_bytes(hashlib.sha256(f"{style}:{prompt}".encode("utf-8")).digest()[:4], "big")
    rng = random.Random(seed)
    prompt_words = _words(prompt)
    synonyms = {
        "woods": {"forest", "tree", "plant"},
        "woodland": {"forest", "tree", "plant"},
        "trees": {"tree", "forest", "plant"},
        "plants": {"plant", "nature", "green"},
        "flowers": {"plant", "garden", "nature"},
        "garden": {"plant", "tree", "nature"},
        "reef": {"ocean", "underwater", "rock", "plant"},
        "coral": {"ocean", "underwater", "plant", "rock"},
        "fish": {"ocean", "underwater"},
        "castle": {"architecture", "structure", "large"},
        "city": {"city", "building", "architecture", "light"},
        "bed": {"bedroom", "sleep", "furniture"},
        "living": {"sofa", "couch", "table", "furniture"},
        "snow": {"winter", "ice", "outdoor"},
        "beach": {"sea", "sand", "rock", "outdoor"},
        "stars": {"star", "space", "cosmic"},
        "dragon": {"fantasy", "creature", "magic"},
        "magic": {"glow", "fantasy", "portal", "crystal"},
        "aurora": {"sky", "glow", "colorful"},
        "dream": {"surreal", "magic", "glow"},
        "moonlit": {"moon", "night", "stars"},
        "cityscape": {"city", "building", "urban"},
        "ruins": {"stone", "ancient", "portal"},
        "firefly": {"forest", "glow", "motes"},
        "bioluminescent": {"glowing", "mushroom", "underwater"},
    }
    search_words = set(prompt_words)
    for word in prompt_words:
        search_words.update(synonyms.get(word, set()))
    if style == "surreal":
        search_words.update({"crystal", "portal", "mushroom", "glowing", "floating"})

    scored_assets = []
    for asset in assets:
        name_words = _words(asset.get("name", ""))
        tag_words = _words(" ".join(asset.get("tags", [])))
        category_words = _words(asset.get("category", ""))
        description_words = _words(asset.get("description", ""))
        score = (
            4 * len(search_words & tag_words)
            + 3 * len(search_words & name_words)
            + len(search_words & category_words)
            + 0.25 * len(search_words & description_words)
        )
        if score:
            scored_assets.append((score, asset))
    scored_assets.sort(key=lambda item: (-item[0], item[1].get("id", "")))

    environment = _environment(prompt)
    fallback_ids = {
        "interior": ("sofa_two_seat_01", "coffee_table_01", "plant_potted_01",
                     "lamp_floor_01", "rug_rectangle_01", "bookshelf_tall_01"),
        "underwater": ("crystal_cluster_01", "mushroom_glowing_01", "rock_cluster_01",
                       "plant_potted_01", "lamp_table_01"),
        "outdoor": ("tree_large_01", "rock_cluster_01", "crystal_cluster_01",
                    "mushroom_glowing_01", "portal_ring_01", "plant_potted_01"),
    }[environment]
    if style == "surreal":
        fallback_ids = ("portal_ring_01", "crystal_cluster_01", "mushroom_glowing_01",
                        "floating_island_01", "tree_large_01", "rock_cluster_01")
    asset_by_id = {asset.get("id"): asset for asset in assets}
    selected = []
    selected_ids = set()
    for _, asset in scored_assets:
        asset_id = asset.get("id")
        if asset_id not in selected_ids:
            selected.append(asset)
            selected_ids.add(asset_id)
        if len(selected) == 6:
            break
    if style != "faithful" or not selected:
        for asset_id in fallback_ids:
            if len(selected) >= 6:
                break
            asset = asset_by_id.get(asset_id)
            if asset and asset_id not in selected_ids:
                selected.append(asset)
                selected_ids.add(asset_id)

    width = depth = 14.0 if environment != "interior" else 8.0
    height = 10.0 if environment != "interior" else 3.5
    world_scale = _world_scale(prompt)
    width *= world_scale
    depth *= world_scale
    height *= world_scale
    palette = _palette(prompt)
    positions = [
        [-4.0, 0, -3.0], [0, 0, -3.0], [4.0, 0, -3.0],
        [-4.0, 0, 2.0], [0, 0, 2.0], [4.0, 0, 2.0],
    ] if environment != "interior" else [
        [-2.4, 0, -1.5], [0, 0, -1.5], [2.4, 0, -1.5],
        [-2.4, 0, 1.2], [0, 0, 1.2], [2.4, 0, 1.2],
    ]
    if style == "layout":
        rng.shuffle(positions)
        for position in positions:
            position[0] += rng.uniform(-0.45, 0.45)
            position[2] += rng.uniform(-0.45, 0.45)
    placed = []
    interior_positions = {
        "bed_double_01": (0, 0, -1.6),
        "nightstand_01": (-1.2, 0, -1.6),
        "desk_wooden_01": (2.1, 0, 0.45),
        "chair_desk_01": (1.15, 0, 0.45),
        "sofa_two_seat_01": (0, 0, -1.35),
        "coffee_table_01": (0, 0, -0.15),
        "rug_rectangle_01": (0, 0, -0.25),
        "lamp_table_01": (-1.2, 0.58, -1.6),
        "lamp_floor_01": (3.0, 0, 1.3),
        "candle_01": (2.1, 0.78, 0.45),
        "mug_ceramic_01": (2.1, 0.78, 0.3),
        "pillow_decorative_01": (-0.4, 0.53, -1.7),
        "curtain_pair_01": (0, 0, -3.75),
        "window_arched_01": (0, 0.75, -3.8),
        "picture_frame_01": (0, 1.5, -3.8),
    }
    for index, asset in enumerate(selected):
        x, y, z = positions[index]
        asset_id = asset["id"]
        if environment == "interior" and asset_id in interior_positions:
            x, y, z = interior_positions[asset_id]
            if asset_id == "nightstand_01" and any(item["asset_id"] == asset_id for item in placed):
                x = 1.2
            if asset_id == "lamp_table_01" and any(item["asset_id"] == asset_id for item in placed):
                x = 1.2
        dims = asset.get("dimensions", {})
        asset_height = dims.get("height", 0.5)
        if asset.get("pivot") == "center":
            y = asset_height / 2
        scale = 1.0
        max_height = (height / world_scale) * (0.72 if environment == "interior" else 0.8)
        if asset_height > max_height:
            scale = max_height / asset_height
        scale *= world_scale
        if style in {"surreal", "layout"}:
            x += rng.uniform(-0.2, 0.2)
            z += rng.uniform(-0.2, 0.2)
        placed.append({
            "asset_id": asset_id,
            "instance_id": f"{asset_id}_{index + 1}",
            "position": [x * world_scale, y * world_scale, z * world_scale],
            "rotation": [0, rng.randrange(360) if style in {"surreal", "layout"} else 0, 0],
            "scale": [scale, scale, scale],
            "placement_reason": f"Selected to match: {prompt[:100]}",
        })

    title = (world_name or "").strip()
    if not title or title.lower() == "generated world":
        title = prompt.strip().splitlines()[0][:48].strip(" .,!?:;-") or "Dream World"
    title = title[:80]
    catalogue_words = set()
    for asset in assets:
        catalogue_words.update(_words(" ".join((
            asset.get("id", ""), asset.get("name", ""), asset.get("category", ""),
            " ".join(asset.get("tags", [])),
        ))))
    unsupported_ratio = (
        len(prompt_words - catalogue_words) / len(prompt_words)
        if prompt_words else 0
    )
    limitations = []
    if not scored_assets or (len(prompt_words) >= 3 and unsupported_ratio >= 0.65):
        limitations.append(
            "The asset library has limited matches for this description; some objects are approximate stand-ins."
        )
    elif scored_assets[0][0] < 2:
        limitations.append(
            "Some requested details are not in the asset library; shown objects are approximate stand-ins."
        )

    words = _words(prompt)
    effects = {
        "terrain": environment == "outdoor",
        "stars": bool(words & {"space", "star", "stars", "galaxy", "nebula", "cosmic", "moon", "night"})
                 or style == "surreal",
        "bubbles": environment == "underwater",
        "motes": style == "surreal" or bool(words & {"magic", "magical", "glow", "glowing", "fairy", "dream"}),
    }
    if style == "surreal":
        palette = {
            "floor": "#20183e", "wall": "#211a3c", "ceiling": "#100d26",
            "ambient": "#c5a5ff", "key": "#62f2e8", "background": "#08091d",
        }

    plan = {
        "world_name": title,
        "environment_type": environment,
        "environment_effects": effects,
        "room": {
            "width": width, "depth": depth, "height": height,
            "floor_color": palette["floor"], "wall_color": palette["wall"],
            "ceiling_color": palette["ceiling"],
        },
        "placed_assets": placed,
        "lighting": {
            "ambient": {"color": palette["ambient"], "intensity": 0.48},
            "directional": {
                "color": palette["key"], "intensity": 1.0,
                "position": [3, height * 0.8, 2], "cast_shadows": True,
            },
            "point_lights": [],
            "background_color": palette["background"],
        },
        "mood": {
            "name": prompt[:60],
            "fog": {"color": palette["background"], "near": 14, "far": 36},
            "tone_mapping_exposure": 1.0,
        },
        "camera": {
            "position": [width * 0.45, height * 0.42, depth * 0.55],
            "target": [0, height * 0.2, 0], "fov": 55,
        },
    }
    validate_scene_plan_shape(plan)
    warnings = validate_scene_plan(plan, catalogue)
    if warnings:
        limitations.append("Some placements may overlap or fall outside the scene bounds.")
    plan["_meta"] = {
        "mode": "procedural",
        "style": style,
        "seed": seed,
        "prompt": prompt,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "validation_warnings": warnings,
        "limitations": limitations,
    }
    return plan


_HF_MODEL_CACHE = {}
_HF_MODEL_LOCK = threading.Lock()


def _load_hf_model(model_id: str):
    with _HF_MODEL_LOCK:
        if model_id in _HF_MODEL_CACHE:
            return _HF_MODEL_CACHE[model_id]

        try:
            import torch
            from transformers import AutoModelForCausalLM, AutoTokenizer
        except ImportError as error:
            raise RuntimeError(
                "Hugging Face scene planning requires torch and transformers"
            ) from error

        tokenizer = AutoTokenizer.from_pretrained(model_id)
        model = AutoModelForCausalLM.from_pretrained(
            model_id,
            torch_dtype=torch.float16,
            low_cpu_mem_usage=True,
        )
        model.eval()
        _HF_MODEL_CACHE.clear()
        _HF_MODEL_CACHE[model_id] = (tokenizer, model)
        return tokenizer, model


def _generate_hf_scene_content(
    model_id: str,
    prompt: str,
    catalogue: dict,
    style: str,
    seed: int,
) -> str:
    import torch

    tokenizer, model = _load_hf_model(model_id)
    messages = [
        {
            "role": "system",
            "content": build_system_prompt(json.dumps(
                catalogue.get("assets", []), ensure_ascii=False
            )),
        },
        {
            "role": "user",
            "content": (
                f"Dream prompt: {prompt}\n"
                f"Variation style: {style}. Seed: {seed}. "
                "Return a valid scene plan as JSON only."
            ),
        },
    ]
    chat_text = tokenizer.apply_chat_template(
        messages, tokenize=False, add_generation_prompt=True
    )
    inputs = tokenizer(chat_text, return_tensors="pt")
    with torch.inference_mode():
        output = model.generate(
            **inputs,
            max_new_tokens=1024,
            do_sample=False,
            pad_token_id=tokenizer.eos_token_id,
        )
    new_tokens = output[0, inputs["input_ids"].shape[1]:]
    return tokenizer.decode(new_tokens, skip_special_tokens=True)


def _finalize_model_scene(
    content: str,
    prompt: str,
    catalogue: dict,
    world_name: str,
    style: str,
    seed: int,
    model: str,
    mode: str,
) -> dict:
    try:
        if content.strip().startswith("```"):
            lines = content.strip().splitlines()
            content = "\n".join(
                lines[1:-1] if lines[-1].strip() == "```" else lines[1:]
            )
        plan = json.loads(content)
    except (AttributeError, json.JSONDecodeError) as error:
        raise RuntimeError(
            f"Configured scene model returned an invalid scene plan: {error}"
        ) from error
    if not isinstance(plan, dict) or not isinstance(plan.get("room"), dict) or not isinstance(plan.get("placed_assets"), list):
        raise RuntimeError("Configured scene model returned a scene plan with an invalid shape")

    requested_name = world_name.strip()
    if requested_name and requested_name.lower() != "generated world":
        plan["world_name"] = requested_name[:80]
    else:
        plan["world_name"] = plan.get("world_name") or prompt.strip()[:48] or "Dream World"
    if plan.get("environment_type") not in {"interior", "outdoor", "underwater"}:
        plan["environment_type"] = _environment(prompt)
    validate_scene_plan_shape(plan)
    catalogue_ids = {asset["id"] for asset in catalogue.get("assets", [])}
    invalid_assets = [
        asset for asset in plan["placed_assets"] if asset.get("asset_id") not in catalogue_ids
    ]
    if invalid_assets:
        plan["placed_assets"] = [
            asset for asset in plan["placed_assets"] if asset.get("asset_id") in catalogue_ids
        ]
    model_warnings = validate_scene_plan(plan, catalogue)
    limitations = []
    if invalid_assets:
        limitations.append("Unsupported model-selected objects were omitted because they are not in the asset catalogue.")
    if model_warnings:
        limitations.append("Some placements may overlap or fall outside the scene bounds.")
    plan["_meta"] = {
        "mode": mode,
        "model": model,
        "style": style,
        "seed": seed,
        "prompt": prompt,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "validation_warnings": model_warnings,
        "limitations": limitations,
    }
    plan.setdefault("environment_effects", {
        "terrain": plan["environment_type"] == "outdoor",
        "stars": style == "surreal",
        "bubbles": plan["environment_type"] == "underwater",
        "motes": style == "surreal",
    })
    return plan


def plan_scene(
    prompt: str,
    catalogue: dict,
    world_name: str = "",
    style: str = "standard",
    seed: int = None,
) -> dict:
    """Use a configured OpenAI-compatible model, or a prompt-aware local fallback."""
    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError("A non-empty dream description is required")
    if style not in {"standard", "surreal", "faithful", "layout"}:
        raise ValueError(f"Unknown scene style: {style}")
    if seed is None:
        seed = int.from_bytes(hashlib.sha256(f"{style}:{prompt}".encode("utf-8")).digest()[:4], "big")
    base_url = os.getenv("SMARTLIFE_LLM_BASE_URL", "").strip()
    hf_model = os.getenv("SMARTLIFE_HF_MODEL", "").strip()

    if not base_url and not hf_model:
        return build_procedural_scene(prompt, catalogue, world_name, style, seed)

    if base_url:
        model = os.getenv("SMARTLIFE_LLM_MODEL", "Qwen/Qwen3-235B-A22B-Instruct-2507")
        endpoint = base_url.rstrip("/")
        if not endpoint.endswith("/chat/completions"):
            endpoint += "/chat/completions"
        request_body = json.dumps({
            "model": model,
            "messages": [
                {"role": "system", "content": build_system_prompt(json.dumps(catalogue.get("assets", []), ensure_ascii=False))},
                {
                    "role": "user",
                    "content": (
                        f"Dream prompt: {prompt}\n"
                        f"Variation style: {style}. "
                        f"Seed the layout with {seed}. "
                        "For surreal, be imaginative but preserve the dream's main subjects. "
                        "For faithful, prioritize literal prompt details and avoid unrelated filler assets. "
                        "For layout, keep the same concept but create a new arrangement."
                    ),
                },
            ],
            "temperature": 0.4,
        }).encode("utf-8")
        headers = {"Content-Type": "application/json"}
        api_key = os.getenv("SMARTLIFE_LLM_API_KEY")
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        request = urllib.request.Request(endpoint, data=request_body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                result = json.loads(response.read().decode("utf-8"))
            content = result["choices"][0]["message"]["content"]
            if not isinstance(content, str):
                raise TypeError("scene plan content must be a string")
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, KeyError, IndexError, TypeError) as error:
            raise RuntimeError(f"Configured scene model request failed: {error}") from error
        mode = "model"
    else:
        model = hf_model
        content = _generate_hf_scene_content(model, prompt, catalogue, style, seed)
        mode = "huggingface"

    return _finalize_model_scene(
        content, prompt, catalogue, world_name, style, seed, model, mode
    )


# ─── Backends ─────────────────────────────────────────────────────────────────

def plan_via_api(prompt: str, system_prompt: str, api_base: str) -> str:
    try:
        from openai import OpenAI
    except ImportError:
        print("ERROR: openai package not found. Run: pip install openai")
        sys.exit(1)

    client = OpenAI(api_key="EMPTY", base_url=f"{api_base.rstrip('/')}/v1")
    print("  → Sending request to Qwen API ...")
    response = client.chat.completions.create(
        model="Qwen/Qwen3-235B-A22B-Instruct-2507",
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": prompt},
        ],
        temperature=0.7,
        top_p=0.8,
        max_tokens=16384,
        extra_body={"top_k": 20, "min_p": 0},
    )
    return response.choices[0].message.content


def plan_via_transformers(prompt: str, system_prompt: str) -> str:
    try:
        from transformers import AutoModelForCausalLM, AutoTokenizer
    except ImportError:
        print("ERROR: transformers not found. Run: pip install transformers accelerate torch")
        sys.exit(1)

    model_name = "Qwen/Qwen3-235B-A22B-Instruct-2507"
    print("  → Loading Qwen3 model ...")
    tokenizer = AutoTokenizer.from_pretrained(model_name)
    model = AutoModelForCausalLM.from_pretrained(model_name, torch_dtype="auto", device_map="auto")

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": prompt},
    ]
    text = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
    model_inputs = tokenizer([text], return_tensors="pt").to(model.device)

    print("  → Generating scene plan ...")
    generated_ids = model.generate(**model_inputs, max_new_tokens=16384, temperature=0.7, top_p=0.8, top_k=20, do_sample=True)
    output_ids = generated_ids[0][len(model_inputs.input_ids[0]):].tolist()
    return tokenizer.decode(output_ids, skip_special_tokens=True)


def plan_demo(prompt: str) -> str:
    """
    DEMO MODE — Returns a handcrafted scene plan for "cozy bedroom at sunset".
    Every asset_id is verified against the catalogue.
    """
    return json.dumps({
        "world_name": "Cozy Bedroom at Sunset",
        "room": {
            "width": 5.0,
            "depth": 4.5,
            "height": 2.8,
            "floor_color": "#5c3a1e",
            "wall_color": "#e8ddd0",
            "ceiling_color": "#f0ebe4"
        },
        "placed_assets": [
            {
                "asset_id": "bed_double_01",
                "instance_id": "bed_double_01_1",
                "position": [0.0, 0.0, -1.5],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "placement_reason": "Centered against the back wall as the room's focal point"
            },
            {
                "asset_id": "nightstand_01",
                "instance_id": "nightstand_01_L",
                "position": [-1.3, 0.0, -1.5],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "placement_reason": "Left side of the bed"
            },
            {
                "asset_id": "nightstand_01",
                "instance_id": "nightstand_01_R",
                "position": [1.3, 0.0, -1.5],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "placement_reason": "Right side of the bed"
            },
            {
                "asset_id": "lamp_table_01",
                "instance_id": "lamp_table_01_L",
                "position": [-1.3, 0.55, -1.5],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "placement_reason": "On the left nightstand for warm reading light"
            },
            {
                "asset_id": "lamp_table_01",
                "instance_id": "lamp_table_01_R",
                "position": [1.3, 0.55, -1.5],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "placement_reason": "On the right nightstand, symmetric with the left"
            },
            {
                "asset_id": "desk_wooden_01",
                "instance_id": "desk_wooden_01_1",
                "position": [1.9, 0.0, 0.5],
                "rotation": [0, -90, 0],
                "scale": [1, 1, 1],
                "placement_reason": "Against the right wall, near the window for natural light"
            },
            {
                "asset_id": "chair_desk_01",
                "instance_id": "chair_desk_01_1",
                "position": [1.2, 0.0, 0.5],
                "rotation": [0, 90, 0],
                "scale": [1, 1, 1],
                "placement_reason": "Facing the desk"
            },
            {
                "asset_id": "bookshelf_tall_01",
                "instance_id": "bookshelf_tall_01_1",
                "position": [-2.1, 0.0, 0.8],
                "rotation": [0, 90, 0],
                "scale": [1, 1, 1],
                "placement_reason": "Against the left wall for storage and personality"
            },
            {
                "asset_id": "rug_rectangle_01",
                "instance_id": "rug_rectangle_01_1",
                "position": [0.0, 0.0, -0.3],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "placement_reason": "In front of the bed for a cozy feel underfoot"
            },
            {
                "asset_id": "plant_potted_01",
                "instance_id": "plant_potted_01_1",
                "position": [-2.1, 0.0, -1.7],
                "rotation": [0, 30, 0],
                "scale": [1.2, 1.2, 1.2],
                "placement_reason": "Corner behind the bed for a touch of greenery"
            },
            {
                "asset_id": "candle_01",
                "instance_id": "candle_01_1",
                "position": [1.9, 0.76, 0.5],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "placement_reason": "On the desk, adding warm candlelight for the sunset mood"
            },
            {
                "asset_id": "mug_ceramic_01",
                "instance_id": "mug_ceramic_01_1",
                "position": [1.7, 0.76, 0.3],
                "rotation": [0, 15, 0],
                "scale": [1, 1, 1],
                "placement_reason": "On the desk beside the candle — a cozy lived-in detail"
            },
            {
                "asset_id": "wardrobe_01",
                "instance_id": "wardrobe_01_1",
                "position": [-2.0, 0.0, -0.4],
                "rotation": [0, 90, 0],
                "scale": [1, 1, 1],
                "placement_reason": "Along the left wall for clothing storage"
            },
            {
                "asset_id": "picture_frame_01",
                "instance_id": "picture_frame_01_1",
                "position": [0.0, 1.5, -2.22],
                "rotation": [0, 0, 0],
                "scale": [1.3, 1.3, 1.3],
                "placement_reason": "Centered on the back wall above the bed headboard"
            }
        ],
        "lighting": {
            "ambient": {
                "color": "#ffddaa",
                "intensity": 0.25
            },
            "directional": {
                "color": "#ff8844",
                "intensity": 1.2,
                "position": [4, 3, -1],
                "cast_shadows": True
            },
            "point_lights": [
                {
                    "color": "#ffc570",
                    "intensity": 0.6,
                    "position": [-1.3, 1.0, -1.5],
                    "distance": 3.0
                },
                {
                    "color": "#ffc570",
                    "intensity": 0.6,
                    "position": [1.3, 1.0, -1.5],
                    "distance": 3.0
                },
                {
                    "color": "#ffaa44",
                    "intensity": 0.4,
                    "position": [1.9, 1.2, 0.5],
                    "distance": 2.0
                }
            ],
            "background_color": "#1a0e06"
        },
        "mood": {
            "name": "cozy sunset",
            "fog": {
                "color": "#1a0e06",
                "near": 6,
                "far": 15
            },
            "tone_mapping_exposure": 1.1
        },
        "camera": {
            "position": [3.5, 2.2, 3.0],
            "target": [0.0, 0.5, -0.5],
            "fov": 50
        }
    }, indent=2)


# ─── Main ──────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="SMARTLIFE — Scene Planner (Stages 1–3)")
    parser.add_argument("--prompt", default="Create a cozy bedroom at sunset.",
                        help="The user's scene description")
    parser.add_argument("--catalogue", default="data/asset_catalogue.json",
                        help="Path to the asset catalogue")
    parser.add_argument("--output", default="data/scene_plan.json",
                        help="Output path for the scene plan")
    parser.add_argument("--api", default=None,
                        help="Qwen API base URL (e.g. http://localhost:8000)")
    parser.add_argument("--demo", action="store_true",
                        help="Run in demo mode without Qwen")
    args = parser.parse_args()

    # ── Load catalogue ──
    cat_path = Path(args.catalogue)
    if not cat_path.exists():
        print(f"ERROR: Asset catalogue not found: {cat_path}")
        sys.exit(1)

    with open(cat_path, "r", encoding="utf-8") as f:
        catalogue = json.load(f)

    asset_count = len(catalogue.get("assets", []))

    print(f"\n{'='*60}")
    print("  SMARTLIFE — Scene Planner")
    print(f"{'='*60}")
    print(f"  Prompt:    \"{args.prompt}\"")
    print(f"  Catalogue: {cat_path} ({asset_count} assets)")
    print(f"  Mode:      {'DEMO' if args.demo else ('API — ' + args.api) if args.api else 'Local Transformers'}")
    print(f"{'='*60}\n")

    # ── Stage 1-3: Call Qwen ──
    print("  [Stage 1] Asset retrieval — selecting assets from catalogue ...")
    print("  [Stage 2] Spatial arrangement — computing positions ...")
    print("  [Stage 3] Mood & lighting — translating mood to parameters ...")
    print()

    catalogue_json = json.dumps(catalogue["assets"], indent=2)
    system_prompt = build_system_prompt(catalogue_json)

    if args.demo:
        raw_output = plan_demo(args.prompt)
    elif args.api:
        raw_output = plan_via_api(args.prompt, system_prompt, args.api)
    else:
        raw_output = plan_via_transformers(args.prompt, system_prompt)

    # ── Parse output ──
    clean = raw_output.strip()
    if clean.startswith("```"):
        lines = clean.split("\n")
        clean = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])

    try:
        plan = json.loads(clean)
    except json.JSONDecodeError as e:
        print(f"ERROR: Failed to parse scene plan JSON: {e}")
        print("Raw output saved for inspection.")
        plan = {"raw_output": raw_output, "parse_error": str(e)}

    # ── Validate ──
    print("  [Validation] Checking asset IDs, room bounds, and collisions ...")
    warnings = validate_scene_plan(plan, catalogue) if "placed_assets" in plan else []

    if warnings:
        print(f"\n  [!] {len(warnings)} warning(s) found:")
        for w in warnings:
            print(f"     {w}")
    else:
        print("  [OK] All checks passed - no warnings")

    # ── Metadata ──
    plan["_meta"] = {
        "prompt": args.prompt,
        "catalogue_path": str(cat_path),
        "mode": "demo" if args.demo else ("api" if args.api else "transformers"),
        "model": "Qwen/Qwen3-235B-A22B-Instruct-2507",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "validation_warnings": warnings,
    }

    # ── Save ──
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(plan, f, indent=2, ensure_ascii=False)

    asset_count_placed = len(plan.get("placed_assets", []))
    light_count = len(plan.get("lighting", {}).get("point_lights", []))

    print(f"\n{'='*60}")
    print("  Scene plan complete!")
    print(f"{'='*60}")
    print(f"  World:       {plan.get('world_name', '?')}")
    print(f"  Room:        {plan.get('room', {}).get('width', '?')}m x {plan.get('room', {}).get('depth', '?')}m x {plan.get('room', {}).get('height', '?')}m")
    print(f"  Assets:      {asset_count_placed}")
    print(f"  Point lights:{light_count}")
    print(f"  Mood:        {plan.get('mood', {}).get('name', '?')}")
    print(f"  Output:      {output_path}")
    print(f"{'='*60}\n")

    if asset_count_placed > 0:
        print("  Placed assets:")
        for a in plan.get("placed_assets", []):
            pos = a.get("position", [0, 0, 0])
            print(f"    - {a.get('instance_id','?'):25s}  pos=({pos[0]:+.1f}, {pos[1]:+.1f}, {pos[2]:+.1f})  {a.get('placement_reason','')[:50]}")
    print()


if __name__ == "__main__":
    main()
