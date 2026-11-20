"""
SMARTLIFE — FastAPI Server
===========================
Backend API for dynamic dream-to-3D scene generation.

Endpoints:
- POST /api/chat: Send chat message and get AI response
- POST /api/generate-scene: Generate 3D scene from dream description
- GET /api/scene-plan: Get the latest scene plan
- GET /api/asset-catalogue: Get the asset catalogue

Usage:
    pip install fastapi uvicorn
    uvicorn server:app --reload --port 8000
"""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from typing import List, Literal, Optional
import json
import os
import subprocess
import sys
import urllib.request
import urllib.error
import urllib.parse
import uuid
from pathlib import Path
from pydantic import Field

# Import existing pipeline modules
from extract_objects import extract_demo, build_user_prompt
from scene_planner import plan_demo, plan_scene, validate_scene_plan

app = FastAPI(title="SMARTLIFE API", version="1.0.0")

ROOT_DIR = Path(__file__).resolve().parent
WAN_DIR = ROOT_DIR / "Wan2.2"
WAN_CHECKPOINT_DIR = WAN_DIR / "Wan2.2-TI2V-5B"
WAN_REMOTE_URL = os.getenv("SMARTLIFE_WAN_REMOTE_URL", "").strip().rstrip("/")
GENERATED_VIDEO_DIR = ROOT_DIR / "data" / "generated_videos"
GENERATED_VIDEO_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/generated-videos", StaticFiles(directory=str(GENERATED_VIDEO_DIR)), name="generated-videos")

# CORS middleware for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Data paths
DATA_DIR = Path("data")
DREAM_FILE = DATA_DIR / "dream.json"
EXTRACTED_OBJECTS_FILE = DATA_DIR / "extracted_objects.json"
SCENE_PLAN_FILE = DATA_DIR / "scene_plan.json"
ASSET_CATALOGUE_FILE = DATA_DIR / "asset_catalogue.json"
SCENE_DATASET_FILE = DATA_DIR / "scene_dataset.json"


# ─── Request/Response Models ────────────────────────────────────────────────

class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    message: str
    history: List[ChatMessage] = []
    world_settings: dict = {}


class ChatResponse(BaseModel):
    response: str


class GenerateSceneRequest(BaseModel):
    description: str = Field(min_length=1, max_length=5000)
    world_name: Optional[str] = Field(default="Generated World", max_length=80)
    style: Literal["standard", "surreal", "faithful", "layout"] = "standard"
    seed: Optional[int] = Field(default=None, ge=0, le=4294967295)


class ScenePlanResponse(BaseModel):
    scene_plan: dict
    extracted_objects: Optional[dict] = None


class DreamVideoRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=5000)
    size: Literal["704*1280", "1280*704"] = "1280*704"
    seed: Optional[int] = Field(default=-1, ge=-1, le=4294967295)


class DreamVideoResponse(BaseModel):
    status: Literal["ready", "unavailable", "generated"]
    message: str
    video_url: Optional[str] = None


# ─── Demo AI Responses ───────────────────────────────────────────────────────

DEMO_RESPONSES = [
    "I can envision your world taking shape... A realm where ancient forests merge with crystalline spires reaching into a violet sky. The air carries the scent of starlight and old magic.",
    "Fascinating concept. I picture towering obsidian cliffs overlooking a sea of liquid silver, where bioluminescent creatures drift like living lanterns through the eternal twilight.",
    "Your world feels alive already. Imagine sprawling neon cityscapes suspended between floating islands, connected by bridges of light — a civilization that never sleeps, pulsing with quantum energy.",
    "I see emerald valleys untouched by time, where colossal trees house entire civilizations in their canopies. The wind whispers in frequencies only those attuned to nature can understand.",
    "A remarkable vision. This world breathes with ancient machinery — gears the size of mountains turning beneath a brass-colored sky, powering a civilization built on dreams made tangible.",
    "The atmosphere you describe suggests dual suns casting twin shadows, where day never fully yields to night. The landscape shimmers with heat mirages that sometimes show glimpses of parallel worlds.",
]

demo_response_index = 0


# ─── Helper Functions ────────────────────────────────────────────────────────

def get_wan_runtime_status() -> dict:
    """Report whether the downloaded Wan checkpoint can be executed here."""
    if WAN_REMOTE_URL:
        try:
            with urllib.request.urlopen(f"{WAN_REMOTE_URL}/status", timeout=15) as response:
                remote_status = json.loads(response.read().decode("utf-8"))
            remote_status["mode"] = "remote"
            remote_status["remote_url"] = WAN_REMOTE_URL
            return remote_status
        except Exception as exc:
            return {
                "weights_ready": False,
                "checkpoint_dir": None,
                "cuda_available": False,
                "gpu_name": None,
                "generate_supported": False,
                "mode": "remote",
                "remote_url": WAN_REMOTE_URL,
                "error": f"Remote GPU worker unreachable: {exc}",
            }

    required_files = [
        WAN_CHECKPOINT_DIR / "models_t5_umt5-xxl-enc-bf16.pth",
        WAN_CHECKPOINT_DIR / "Wan2.2_VAE.pth",
        WAN_CHECKPOINT_DIR / "diffusion_pytorch_model-00001-of-00003.safetensors",
        WAN_CHECKPOINT_DIR / "diffusion_pytorch_model-00002-of-00003.safetensors",
        WAN_CHECKPOINT_DIR / "diffusion_pytorch_model-00003-of-00003.safetensors",
    ]
    weights_ready = all(path.is_file() and path.stat().st_size > 0 for path in required_files)

    cuda_available = False
    gpu_name = None
    try:
        import torch
        cuda_available = torch.cuda.is_available()
        if cuda_available:
            gpu_name = torch.cuda.get_device_name(0)
    except Exception:
        pass

    return {
        "weights_ready": weights_ready,
        "checkpoint_dir": str(WAN_CHECKPOINT_DIR),
        "cuda_available": cuda_available,
        "gpu_name": gpu_name,
        "generate_supported": weights_ready and cuda_available,
    }

def get_demo_ai_response(message: str) -> str:
    """Get a demo AI response based on the message content."""
    global demo_response_index
    lower = message.lower()
    
    if "bedroom" in lower or "cozy" in lower or "sunset" in lower:
        return "A cozy sanctuary at sunset... Warm amber light streams through the window, casting long golden shadows across rich wooden floorboards. The double bed is layered with soft linen, beside handcrafted nightstands glowing with warm lamplight. A tall bookshelf and mahogany wardrobe anchor the room with quiet warmth. I've generated a 3D scene for you — switch to the 3D World Workspace to view it!"
    
    response = DEMO_RESPONSES[demo_response_index % len(DEMO_RESPONSES)]
    demo_response_index += 1
    return response


def save_dream_session(description: str, world_name: str = "Generated World"):
    """Save a dream session for the extraction pipeline."""
    dream = {
        "world_name": world_name,
        "world_settings": {
            "environment": "auto-detected",
            "mood": "auto-detected"
        },
        "conversation": [
            {"role": "user", "content": description},
            {"role": "assistant", "content": "I've generated a 3D scene based on your description."}
        ],
        "final_description": description,
        "session_id": f"session_{int(__import__('time').time())}"
    }
    
    DATA_DIR.mkdir(exist_ok=True)
    with open(DREAM_FILE, "w", encoding="utf-8") as f:
        json.dump(dream, f, indent=2, ensure_ascii=False)
    
    return dream


def load_scene_dataset() -> dict:
    """Load the SMARTLIFE dataset coverage metadata used for scene diversity checks."""
    if not SCENE_DATASET_FILE.exists():
        return {
            "dataset_version": "1.0.0",
            "coverage": {
                "simple_environments": [],
                "complex_environments": [],
                "multiple_objects": [],
                "spatial_relationships": [],
                "materials_and_colours": [],
                "ambiguous_descriptions": []
            },
            "examples": []
        }

    with open(SCENE_DATASET_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def run_extraction_pipeline(dream: dict, use_demo: bool = True):
    """Run the object extraction pipeline."""
    if use_demo:
        user_prompt = build_user_prompt(dream)
        raw_output = extract_demo(user_prompt)
        
        # Parse JSON
        clean = raw_output.strip()
        if clean.startswith("```"):
            lines = clean.split("\n")
            clean = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
        
        extracted = json.loads(clean)
        
        # Add metadata
        extracted["_meta"] = {
            "source_session": dream.get("session_id"),
            "source_file": str(DREAM_FILE),
            "world_name": dream.get("world_name"),
            "extracted_at": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(),
            "model": "demo",
            "mode": "demo",
        }

        dataset = load_scene_dataset()
        extracted["dataset_coverage"] = dataset.get("coverage", {})
        extracted["dataset_examples"] = dataset.get("examples", [])
        
        # Save extracted objects
        with open(EXTRACTED_OBJECTS_FILE, "w", encoding="utf-8") as f:
            json.dump(extracted, f, indent=2, ensure_ascii=False)
        
        return extracted
    
    return None


def run_scene_planner(
    description: str,
    use_demo: bool = False,
    world_name: str = "",
    style: str = "standard",
    seed: Optional[int] = None,
):
    """Run the scene planner pipeline."""
    # Load asset catalogue
    if not ASSET_CATALOGUE_FILE.exists():
        raise HTTPException(status_code=404, detail="Asset catalogue not found")
    
    with open(ASSET_CATALOGUE_FILE, "r", encoding="utf-8") as f:
        catalogue = json.load(f)

    if not use_demo:
        plan = plan_scene(description, catalogue, world_name, style, seed)
        dataset = load_scene_dataset()
        plan["dataset_coverage"] = dataset.get("coverage", {})
        plan["dataset_examples"] = dataset.get("examples", [])
        with open(SCENE_PLAN_FILE, "w", encoding="utf-8") as f:
            json.dump(plan, f, indent=2, ensure_ascii=False)
        return plan
    
    if use_demo:
        raw_output = plan_demo(description)
        
        # Parse JSON
        clean = raw_output.strip()
        if clean.startswith("```"):
            lines = clean.split("\n")
            clean = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
        
        plan = json.loads(clean)
        
        # Customize the scene based on description keywords
        lower_desc = description.lower()
        
        # Cosmic Dreamscape
        if any(kw in lower_desc for kw in ['cosmic', 'star', 'nebula', 'galaxy', 'space']):
            plan["world_name"] = "Cosmic Dreamscape"
            plan["room"] = {
                "width": 8.0,
                "depth": 8.0,
                "height": 5.0,
                "floor_color": "#0a0a1a",
                "wall_color": "#0f0f2a",
                "ceiling_color": "#050510"
            }
            plan["placed_assets"] = [
                {
                    "asset_id": "plant_potted_01",
                    "instance_id": "crystal_plant_1",
                    "position": [0, 0, 0],
                    "rotation": [0, 0, 0],
                    "scale": [2, 3, 2],
                    "placement_reason": "Central crystal formation"
                },
                {
                    "asset_id": "plant_potted_01",
                    "instance_id": "crystal_plant_2",
                    "position": [2.5, 0, 2.5],
                    "rotation": [0, 45, 0],
                    "scale": [1.5, 2, 1.5],
                    "placement_reason": "Secondary crystal cluster"
                },
                {
                    "asset_id": "plant_potted_01",
                    "instance_id": "crystal_plant_3",
                    "position": [-2.5, 0, -2.5],
                    "rotation": [0, -45, 0],
                    "scale": [1.5, 2, 1.5],
                    "placement_reason": "Tertiary crystal cluster"
                },
                {
                    "asset_id": "lamp_table_01",
                    "instance_id": "floating_orb_1",
                    "position": [1.5, 2, 1.5],
                    "rotation": [0, 0, 0],
                    "scale": [1, 1, 1],
                    "placement_reason": "Floating light orb"
                },
                {
                    "asset_id": "lamp_table_01",
                    "instance_id": "floating_orb_2",
                    "position": [-1.5, 2.5, -1.5],
                    "rotation": [0, 0, 0],
                    "scale": [1, 1, 1],
                    "placement_reason": "Floating light orb"
                },
                {
                    "asset_id": "candle_01",
                    "instance_id": "star_shard_1",
                    "position": [3, 1, 0],
                    "rotation": [0, 0, 0],
                    "scale": [2, 2, 2],
                    "placement_reason": "Star shard fragment"
                },
                {
                    "asset_id": "candle_01",
                    "instance_id": "star_shard_2",
                    "position": [-3, 1.5, 0],
                    "rotation": [0, 0, 0],
                    "scale": [2, 2, 2],
                    "placement_reason": "Star shard fragment"
                },
            ]
            plan["lighting"] = {
                "ambient": {"color": "#4a4a8a", "intensity": 0.3},
                "directional": {
                    "color": "#8866ff",
                    "intensity": 0.8,
                    "position": [0, 5, 0],
                    "cast_shadows": True
                },
                "point_lights": [
                    {"color": "#ff66aa", "intensity": 0.5, "position": [2, 2, 2], "distance": 5},
                    {"color": "#66aaff", "intensity": 0.5, "position": [-2, 3, -2], "distance": 5},
                ],
                "background_color": "#020205"
            }
            plan["mood"] = {
                "name": "ethereal cosmic",
                "fog": {"color": "#0a0a1a", "near": 5, "far": 20},
                "tone_mapping_exposure": 1.3
            }
            plan["camera"] = {"position": [5, 3, 5], "target": [0, 1, 0], "fov": 60}
        
        # Ancient Forest
        elif any(kw in lower_desc for kw in ['forest', 'tree', 'nature', 'ancient', 'wood']):
            plan["world_name"] = "Ancient Forest Sanctuary"
            plan["room"] = {
                "width": 10.0,
                "depth": 10.0,
                "height": 8.0,
                "floor_color": "#2d4a2d",
                "wall_color": "#1a2f1a",
                "ceiling_color": "#0f1f0f"
            }
            plan["placed_assets"] = [
                {
                    "asset_id": "plant_potted_01",
                    "instance_id": "ancient_tree_1",
                    "position": [0, 0, -3],
                    "rotation": [0, 0, 0],
                    "scale": [4, 6, 4],
                    "placement_reason": "Central ancient tree"
                },
                {
                    "asset_id": "plant_potted_01",
                    "instance_id": "ancient_tree_2",
                    "position": [-3.5, 0, 2],
                    "rotation": [0, 30, 0],
                    "scale": [3, 5, 3],
                    "placement_reason": "Left guardian tree"
                },
                {
                    "asset_id": "plant_potted_01",
                    "instance_id": "ancient_tree_3",
                    "position": [3.5, 0, 2],
                    "rotation": [0, -30, 0],
                    "scale": [3, 5, 3],
                    "placement_reason": "Right guardian tree"
                },
                {
                    "asset_id": "plant_potted_01",
                    "instance_id": "shrub_1",
                    "position": [-2, 0, -1],
                    "rotation": [0, 0, 0],
                    "scale": [1, 1.5, 1],
                    "placement_reason": "Forest shrub"
                },
                {
                    "asset_id": "plant_potted_01",
                    "instance_id": "shrub_2",
                    "position": [2, 0, -1],
                    "rotation": [0, 0, 0],
                    "scale": [1, 1.5, 1],
                    "placement_reason": "Forest shrub"
                },
                {
                    "asset_id": "rug_rectangle_01",
                    "instance_id": "moss_patch_1",
                    "position": [0, 0.01, 1],
                    "rotation": [0, 0, 0],
                    "scale": [3, 1, 3],
                    "placement_reason": "Mossy clearing"
                },
                {
                    "asset_id": "candle_01",
                    "instance_id": "forest_lantern_1",
                    "position": [1.5, 1.5, 0],
                    "rotation": [0, 0, 0],
                    "scale": [1.5, 1.5, 1.5],
                    "placement_reason": "Forest lantern"
                },
                {
                    "asset_id": "candle_01",
                    "instance_id": "forest_lantern_2",
                    "position": [-1.5, 1.5, 0],
                    "rotation": [0, 0, 0],
                    "scale": [1.5, 1.5, 1.5],
                    "placement_reason": "Forest lantern"
                },
            ]
            plan["lighting"] = {
                "ambient": {"color": "#4a6a4a", "intensity": 0.4},
                "directional": {
                    "color": "#88aa44",
                    "intensity": 0.6,
                    "position": [3, 6, 3],
                    "cast_shadows": True
                },
                "point_lights": [
                    {"color": "#66ff88", "intensity": 0.4, "position": [0, 1, 0], "distance": 4},
                ],
                "background_color": "#0a1a0a"
            }
            plan["mood"] = {
                "name": "mystical forest",
                "fog": {"color": "#1a3a1a", "near": 6, "far": 18},
                "tone_mapping_exposure": 1.0
            }
            plan["camera"] = {"position": [6, 4, 6], "target": [0, 2, 0], "fov": 55}
        
        # Cyber Metropolis
        elif any(kw in lower_desc for kw in ['cyber', 'neon', 'city', 'tech', 'futuristic']):
            plan["world_name"] = "Cyber Metropolis"
            plan["room"] = {
                "width": 6.0,
                "depth": 6.0,
                "height": 4.0,
                "floor_color": "#1a1a2a",
                "wall_color": "#0f0f1a",
                "ceiling_color": "#0a0a15"
            }
            plan["placed_assets"] = [
                {
                    "asset_id": "desk_wooden_01",
                    "instance_id": "hologram_console_1",
                    "position": [0, 0, -2],
                    "rotation": [0, 0, 0],
                    "scale": [2, 1, 1],
                    "placement_reason": "Holographic console"
                },
                {
                    "asset_id": "desk_wooden_01",
                    "instance_id": "server_rack_1",
                    "position": [-2, 0, 0],
                    "rotation": [0, 90, 0],
                    "scale": [0.8, 2.5, 0.8],
                    "placement_reason": "Server rack"
                },
                {
                    "asset_id": "desk_wooden_01",
                    "instance_id": "server_rack_2",
                    "position": [2, 0, 0],
                    "rotation": [0, 90, 0],
                    "scale": [0.8, 2.5, 0.8],
                    "placement_reason": "Server rack"
                },
                {
                    "asset_id": "lamp_table_01",
                    "instance_id": "neon_tower_1",
                    "position": [-1.5, 0, 1.5],
                    "rotation": [0, 0, 0],
                    "scale": [1, 3, 1],
                    "placement_reason": "Neon data tower"
                },
                {
                    "asset_id": "lamp_table_01",
                    "instance_id": "neon_tower_2",
                    "position": [1.5, 0, 1.5],
                    "rotation": [0, 0, 0],
                    "scale": [1, 3, 1],
                    "placement_reason": "Neon data tower"
                },
                {
                    "asset_id": "chair_desk_01",
                    "instance_id": "cyber_chair_1",
                    "position": [0, 0, 0],
                    "rotation": [0, 180, 0],
                    "scale": [1.2, 1.2, 1.2],
                    "placement_reason": "Control chair"
                },
                {
                    "asset_id": "candle_01",
                    "instance_id": "energy_core_1",
                    "position": [0, 1.5, -2],
                    "rotation": [0, 0, 0],
                    "scale": [3, 3, 3],
                    "placement_reason": "Central energy core"
                },
            ]
            plan["lighting"] = {
                "ambient": {"color": "#2a2a4a", "intensity": 0.2},
                "directional": {
                    "color": "#00ffff",
                    "intensity": 1.0,
                    "position": [2, 3, 2],
                    "cast_shadows": True
                },
                "point_lights": [
                    {"color": "#ff00ff", "intensity": 0.8, "position": [2, 1.5, 0], "distance": 4},
                    {"color": "#00ffff", "intensity": 0.8, "position": [-2, 1.5, 0], "distance": 4},
                    {"color": "#ffff00", "intensity": 0.6, "position": [0, 3, 2], "distance": 5},
                ],
                "background_color": "#050510"
            }
            plan["mood"] = {
                "name": "neon cyberpunk",
                "fog": {"color": "#0a0a2a", "near": 4, "far": 15},
                "tone_mapping_exposure": 1.4
            }
            plan["camera"] = {"position": [4, 2.5, 4], "target": [0, 1, 0], "fov": 50}
        
        # Ocean Realm
        elif any(kw in lower_desc for kw in ['ocean', 'water', 'sea', 'underwater', 'aquatic']):
            plan["world_name"] = "Ocean Realm"
            plan["room"] = {
                "width": 7.0,
                "depth": 7.0,
                "height": 4.5,
                "floor_color": "#0a2a3a",
                "wall_color": "#0a3a4a",
                "ceiling_color": "#051a2a"
            }
            plan["placed_assets"] = [
                {
                    "asset_id": "plant_potted_01",
                    "instance_id": "coral_formation_1",
                    "position": [0, 0, -2],
                    "rotation": [0, 0, 0],
                    "scale": [2, 1.5, 2],
                    "placement_reason": "Central coral reef"
                },
                {
                    "asset_id": "plant_potted_01",
                    "instance_id": "coral_formation_2",
                    "position": [-2.5, 0, 1],
                    "rotation": [0, 45, 0],
                    "scale": [1.5, 1, 1.5],
                    "placement_reason": "Left coral cluster"
                },
                {
                    "asset_id": "plant_potted_01",
                    "instance_id": "coral_formation_3",
                    "position": [2.5, 0, 1],
                    "rotation": [0, -45, 0],
                    "scale": [1.5, 1, 1.5],
                    "placement_reason": "Right coral cluster"
                },
                {
                    "asset_id": "lamp_table_01",
                    "instance_id": "bioluminescent_orb_1",
                    "position": [1.5, 2, 1.5],
                    "rotation": [0, 0, 0],
                    "scale": [1, 1, 1],
                    "placement_reason": "Glowing sea orb"
                },
                {
                    "asset_id": "lamp_table_01",
                    "instance_id": "bioluminescent_orb_2",
                    "position": [-1.5, 1.5, -1],
                    "rotation": [0, 0, 0],
                    "scale": [1, 1, 1],
                    "placement_reason": "Glowing sea orb"
                },
                {
                    "asset_id": "candle_01",
                    "instance_id": "sea_crystal_1",
                    "position": [0, 0.5, 0],
                    "rotation": [0, 0, 0],
                    "scale": [2, 2, 2],
                    "placement_reason": "Central sea crystal"
                },
                {
                    "asset_id": "rug_rectangle_01",
                    "instance_id": "sand_patch_1",
                    "position": [0, 0.01, 1.5],
                    "rotation": [0, 0, 0],
                    "scale": [2.5, 1, 2.5],
                    "placement_reason": "Sandy clearing"
                },
            ]
            plan["lighting"] = {
                "ambient": {"color": "#1a4a6a", "intensity": 0.5},
                "directional": {
                    "color": "#66ccff",
                    "intensity": 0.7,
                    "position": [0, 4, 0],
                    "cast_shadows": True
                },
                "point_lights": [
                    {"color": "#00ffff", "intensity": 0.6, "position": [2, 2, 2], "distance": 5},
                    {"color": "#66ffaa", "intensity": 0.4, "position": [-2, 1, -2], "distance": 4},
                ],
                "background_color": "#051525"
            }
            plan["mood"] = {
                "name": "serene underwater",
                "fog": {"color": "#0a2a4a", "near": 5, "far": 16},
                "tone_mapping_exposure": 1.2
            }
            plan["camera"] = {"position": [5, 2.5, 5], "target": [0, 1, 0], "fov": 55}
        
        # Default: Cozy Bedroom (unchanged for bedroom/cozy/sunset keywords)
        elif not any(kw in lower_desc for kw in ['bedroom', 'cozy', 'sunset']):
            # For generic descriptions, vary slightly
            plan["world_name"] = f"Generated World: {description[:30]}..."
            plan["room"]["floor_color"] = "#4a3a2a"
            plan["room"]["wall_color"] = "#e0d0c0"
            plan["lighting"]["ambient"]["color"] = "#ffffff"
            plan["lighting"]["ambient"]["intensity"] = 0.4
            plan["mood"]["name"] = "neutral"
        
        # Validate
        warnings = validate_scene_plan(plan, catalogue)
        
        # Add metadata
        dataset = load_scene_dataset()
        plan["_meta"] = {
            "prompt": description,
            "catalogue_path": str(ASSET_CATALOGUE_FILE),
            "mode": "demo",
            "model": "demo",
            "generated_at": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(),
            "validation_warnings": warnings,
        }
        plan["dataset_coverage"] = dataset.get("coverage", {})
        plan["dataset_examples"] = dataset.get("examples", [])
        
        # Save scene plan
        with open(SCENE_PLAN_FILE, "w", encoding="utf-8") as f:
            json.dump(plan, f, indent=2, ensure_ascii=False)
        
        return plan
    
    return None


# ─── API Endpoints ─────────────────────────────────────────────────────────

@app.get("/")
def root():
    return {"message": "SMARTLIFE API Server", "status": "running"}


@app.post("/api/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    """Send a chat message and get AI response."""
    response = get_demo_ai_response(request.message)
    return {"response": response}


@app.post("/api/generate-scene", response_model=ScenePlanResponse)
async def generate_scene(request: GenerateSceneRequest):
    """Generate a 3D scene from a dream description."""
    try:
        # Step 1: Save dream session
        dream = save_dream_session(request.description, request.world_name)
        
        # Step 2: Run extraction pipeline (demo mode)
        extracted = run_extraction_pipeline(dream, use_demo=True)
        
        # Step 3: Plan from the prompt using the configured model or adaptive fallback
        scene_plan = run_scene_planner(
            request.description,
            world_name=request.world_name or "",
            style=request.style,
            seed=request.seed,
        )
        
        return {
            "scene_plan": scene_plan,
            "extracted_objects": extracted
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Scene generation failed: {str(e)}")


@app.get("/api/scene-plan")
async def get_scene_plan():
    """Get the latest scene plan."""
    if not SCENE_PLAN_FILE.exists():
        raise HTTPException(status_code=404, detail="No scene plan found. Generate a scene first.")
    
    with open(SCENE_PLAN_FILE, "r", encoding="utf-8") as f:
        scene_plan = json.load(f)
    
    return {"scene_plan": scene_plan}


@app.get("/api/asset-catalogue")
async def get_asset_catalogue():
    """Get the asset catalogue."""
    if not ASSET_CATALOGUE_FILE.exists():
        raise HTTPException(status_code=404, detail="Asset catalogue not found")
    
    with open(ASSET_CATALOGUE_FILE, "r", encoding="utf-8") as f:
        catalogue = json.load(f)
    
    return {"catalogue": catalogue}


@app.get("/api/dream-video/status")
async def get_dream_video_status():
    """Report whether Wan TI2V dream-video generation is available."""
    return get_wan_runtime_status()


@app.post("/api/dream-video", response_model=DreamVideoResponse)
async def generate_dream_video(request: DreamVideoRequest):
    """Generate a Wan TI2V dream video from a text prompt."""
    if WAN_REMOTE_URL:
        payload = json.dumps({
            "prompt": request.prompt,
            "size": request.size,
            "seed": request.seed,
        }).encode("utf-8")
        remote_request = urllib.request.Request(
            f"{WAN_REMOTE_URL}/generate",
            data=payload,
            headers={
                "Content-Type": "application/json",
                "X-API-Key": os.getenv("SMARTLIFE_WAN_API_KEY", ""),
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(remote_request, timeout=60 * 60) as response:
                remote_result = json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise HTTPException(status_code=exc.code, detail=detail)
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Remote GPU worker failed: {exc}")

        video_path = remote_result.get("video_url")
        if not video_path:
            raise HTTPException(status_code=502, detail="Remote GPU worker did not return a video")
        remote_video_url = video_path if video_path.startswith("http") else f"{WAN_REMOTE_URL}{video_path}"
        local_name = f"dream_{uuid.uuid4().hex}.mp4"
        local_path = GENERATED_VIDEO_DIR / local_name
        try:
            urllib.request.urlretrieve(remote_video_url, local_path)
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Could not download generated video: {exc}")

        return {
            "status": "generated",
            "message": "Dream video generated on the remote GPU.",
            "video_url": f"/generated-videos/{local_name}",
        }

    runtime = get_wan_runtime_status()
    if not runtime["weights_ready"]:
        raise HTTPException(status_code=503, detail="Wan2.2 TI2V weights are incomplete")
    if not runtime["cuda_available"]:
        raise HTTPException(
            status_code=503,
            detail="Wan2.2 TI2V generation requires an NVIDIA CUDA GPU. This computer currently has no CUDA GPU.",
        )

    generated_name = f"dream_{abs(hash(request.prompt))}_{request.seed if request.seed >= 0 else 'random'}.mp4"
    output_path = GENERATED_VIDEO_DIR / generated_name

    command = [
        sys.executable,
        str(WAN_DIR / "generate.py"),
        "--task",
        "ti2v-5B",
        "--size",
        request.size,
        "--ckpt_dir",
        str(WAN_CHECKPOINT_DIR),
        "--offload_model",
        "True",
        "--t5_cpu",
        "--convert_model_dtype",
        "--prompt",
        request.prompt,
        "--base_seed",
        str(request.seed),
        "--save_file",
        str(output_path),
    ]

    try:
        completed = subprocess.run(
            command,
            cwd=str(WAN_DIR),
            capture_output=True,
            text=True,
            timeout=60 * 60,
            env=os.environ.copy(),
        )
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=504, detail="Dream-video generation timed out")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not start Wan generation: {exc}")

    if completed.returncode != 0 or not output_path.is_file():
        detail = (completed.stderr or completed.stdout or "Wan generation failed").strip()
        raise HTTPException(status_code=500, detail=f"Wan generation failed: {detail[-4000:]}")

    return {
        "status": "generated",
        "message": "Dream video generated successfully.",
        "video_url": f"/generated-videos/{output_path.name}",
    }


@app.get("/api/scene-dataset")
async def get_scene_dataset():
    """Get the diversity dataset used for scene coverage and ambiguous prompt training."""
    dataset = load_scene_dataset()
    return {"dataset": dataset}


@app.get("/api/extracted-objects")
async def get_extracted_objects():
    """Get the latest extracted objects."""
    if not EXTRACTED_OBJECTS_FILE.exists():
        raise HTTPException(status_code=404, detail="No extracted objects found. Generate a scene first.")
    
    with open(EXTRACTED_OBJECTS_FILE, "r", encoding="utf-8") as f:
        extracted = json.load(f)
    
    return {"extracted_objects": extracted}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
