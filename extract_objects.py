"""
SMARTLIFE — Dream Object Extractor
====================================
Step 2: Use Qwen3-235B-A22B-Instruct-2507 to extract structured 3D-world
objects from a dream.json chat session.

Input:  data/dream.json
Output: data/extracted_objects.json

Usage:
    # Using Hugging Face Transformers (local model):
    python extract_objects.py

    # Using OpenAI-compatible API (vLLM / SGLang backend):
    python extract_objects.py --api http://localhost:8000

Requirements:
    pip install transformers accelerate torch openai

Qwen3 recommended params:
    temperature=0.7, top_p=0.8, top_k=20, min_p=0, max_new_tokens=16384
"""

import json
import argparse
import sys
from pathlib import Path


# ─── Schema ───────────────────────────────────────────────────────────────────

EXTRACTION_SCHEMA = {
    "world_name": "string — the world's name",
    "environment": "string — biome/environment type (forest, ocean, city, desert, sky, underground…)",
    "mood": "string — emotional tone (mysterious, epic, serene, dramatic, ethereal, desolate…)",
    "lighting": {
        "primary_light_source": "string — sun, twin moons, bioluminescence, artificial…",
        "sky_color": "string — hex or descriptive color",
        "time_of_day": "string — dawn, day, dusk, night, eternal twilight…",
        "ambient_glow": "string — descriptive color or 'none'"
    },
    "objects": [
        {
            "id": "string — unique snake_case identifier",
            "name": "string — plain English name",
            "category": "string — vegetation / structure / creature / natural_feature / celestial / artifact",
            "description": "string — 1–2 sentence vivid description",
            "scale": "string — tiny / small / medium / large / massive / colossal",
            "quantity": "string — singular / few / many / countless",
            "colors": ["list of color descriptors"],
            "special_property": "string — any magical, physical, or narrative special trait (or null)",
            "placement": "string — where in the world this object appears"
        }
    ],
    "characters": [
        {
            "id": "string",
            "name": "string",
            "type": "string — humanoid / creature / spirit / construct…",
            "description": "string",
            "role": "string — role in the world (mount, trader, guardian…)"
        }
    ],
    "spatial_relationships": [
        "string — plain-English description of how objects relate spatially"
    ],
    "color_palette": {
        "dominant": ["list of dominant world colors"],
        "accent": ["list of accent colors"],
        "atmosphere": "string — overall visual mood description"
    }
}

# ─── System prompt ─────────────────────────────────────────────────────────────

SYSTEM_PROMPT = f"""You are SMARTLIFE's world-parsing engine. Your job is to analyze AI-generated world descriptions from chat conversations and extract ALL visual, spatial, and atmospheric elements into a precise JSON structure.

Extract every named object, creature, feature, and element mentioned. Be thorough — include subtle elements, lighting details, colors, and relationships.

Return ONLY valid JSON matching this schema exactly:
{json.dumps(EXTRACTION_SCHEMA, indent=2)}

Rules:
- Extract EVERY distinct object (don't summarize groups — list each type separately).
- Infer colors from context if not stated explicitly.
- Use snake_case for all IDs.
- Scale: tiny(<1m), small(1–3m), medium(3–10m), large(10–50m), massive(50–200m), colossal(>200m).
- Quantity: singular(1), few(2–5), many(6–20), countless(20+).
- If a value is unknown, use null — never invent facts not in the description.
- Respond with ONLY the JSON object. No explanation, no markdown, no extra text.
"""


def build_user_prompt(dream: dict) -> str:
    """Build the extraction prompt from the dream session."""
    lines = []
    lines.append(f"World Name: {dream.get('world_name', 'Unknown')}")
    lines.append(f"Settings: {json.dumps(dream.get('world_settings', {}))}")
    lines.append("")

    lines.append("=== CONVERSATION ===")
    for turn in dream.get("conversation", []):
        role = turn["role"].upper()
        lines.append(f"[{role}]: {turn['content']}")
        lines.append("")

    if "final_description" in dream:
        lines.append("=== FINAL DESCRIPTION ===")
        lines.append(dream["final_description"])

    return "\n".join(lines)


# ─── Backends ─────────────────────────────────────────────────────────────────

def extract_via_api(prompt: str, api_base: str) -> str:
    """Call a vLLM / SGLang OpenAI-compatible endpoint."""
    try:
        from openai import OpenAI
    except ImportError:
        print("ERROR: openai package not found. Run: pip install openai")
        sys.exit(1)

    client = OpenAI(api_key="EMPTY", base_url=f"{api_base.rstrip('/')}/v1")

    print(f"  → Sending request to {api_base} ...")
    response = client.chat.completions.create(
        model="Qwen/Qwen3-235B-A22B-Instruct-2507",
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        temperature=0.7,
        top_p=0.8,
        max_tokens=16384,
        extra_body={
            "top_k": 20,
            "min_p": 0,
        },
    )
    return response.choices[0].message.content


def extract_via_transformers(prompt: str) -> str:
    """Load Qwen3 locally via Hugging Face Transformers."""
    try:
        from transformers import AutoModelForCausalLM, AutoTokenizer
    except ImportError:
        print("ERROR: transformers not found. Run: pip install transformers accelerate torch")
        sys.exit(1)

    model_name = "Qwen/Qwen3-235B-A22B-Instruct-2507"
    print(f"  → Loading tokenizer from {model_name} ...")
    tokenizer = AutoTokenizer.from_pretrained(model_name)

    print("  → Loading model (this may take several minutes on first run) ...")
    model = AutoModelForCausalLM.from_pretrained(
        model_name,
        torch_dtype="auto",
        device_map="auto",
    )

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": prompt},
    ]
    text = tokenizer.apply_chat_template(
        messages,
        tokenize=False,
        add_generation_prompt=True,
    )
    model_inputs = tokenizer([text], return_tensors="pt").to(model.device)

    print("  → Generating extraction ...")
    generated_ids = model.generate(
        **model_inputs,
        max_new_tokens=16384,
        temperature=0.7,
        top_p=0.8,
        top_k=20,
        do_sample=True,
    )
    output_ids = generated_ids[0][len(model_inputs.input_ids[0]):].tolist()
    return tokenizer.decode(output_ids, skip_special_tokens=True)


def extract_demo(prompt: str) -> str:
    """
    DEMO MODE — returns a hard-coded extraction for the sample dream.json.
    Used for testing the pipeline without Qwen running.
    Run with: python extract_objects.py --demo
    """
    demo_result = {
        "world_name": "The Verdant Spire",
        "environment": "fantasy forest",
        "mood": "mysterious",
        "lighting": {
            "primary_light_source": "twin moons (silver and amber)",
            "sky_color": "violet",
            "time_of_day": "eternal twilight",
            "ambient_glow": "electric blue (bioluminescent fungi)"
        },
        "objects": [
            {
                "id": "ancient_ironwood_tree",
                "name": "Ancient Ironwood Tree",
                "category": "vegetation",
                "description": "Colossal trees rising thousands of meters, their canopies forming a second sky. Roots create natural archways and bridges across the forest floor.",
                "scale": "colossal",
                "quantity": "many",
                "colors": ["dark brown", "deep grey bark", "emerald green canopy"],
                "special_property": "Hollow trunks large enough to house entire villages",
                "placement": "Throughout the entire world, forming the primary landscape"
            },
            {
                "id": "hollow_trunk_village",
                "name": "Hollow Trunk Village",
                "category": "structure",
                "description": "Communities built entirely inside the hollow trunks of ancient ironwood trees, with glowing windows visible from outside.",
                "scale": "large",
                "quantity": "many",
                "colors": ["warm amber light", "brown wood", "golden windows"],
                "special_property": "Entirely contained within living trees",
                "placement": "Inside the trunks of the largest ironwood trees"
            },
            {
                "id": "bioluminescent_fungi",
                "name": "Bioluminescent Fungi",
                "category": "vegetation",
                "description": "Carpets of electric-blue mushrooms and fungi that pulse softly with light across the entire forest floor.",
                "scale": "small",
                "quantity": "countless",
                "colors": ["electric blue", "cyan", "soft white glow"],
                "special_property": "Pulses rhythmically, reacting to air movement",
                "placement": "Forest floor throughout the world"
            },
            {
                "id": "silver_moon",
                "name": "Silver Moon",
                "category": "celestial",
                "description": "One of two moons hanging low in the violet sky, casting pale silver light and creating double shadows with its twin.",
                "scale": "colossal",
                "quantity": "singular",
                "colors": ["pale silver", "white"],
                "special_property": "Creates double shadows together with the amber moon",
                "placement": "Sky"
            },
            {
                "id": "amber_moon",
                "name": "Amber Moon",
                "category": "celestial",
                "description": "The second of two low-hanging moons, casting warm amber light that blends with the silver moon's glow throughout the twilight.",
                "scale": "colossal",
                "quantity": "singular",
                "colors": ["deep amber", "warm gold"],
                "special_property": "Creates double shadows together with the silver moon",
                "placement": "Sky"
            },
            {
                "id": "root_archway",
                "name": "Root Archway",
                "category": "natural_feature",
                "description": "Natural archways and bridges formed by the massive surface roots of the ironwood trees, used as paths between areas.",
                "scale": "large",
                "quantity": "many",
                "colors": ["dark brown", "moss green", "grey"],
                "special_property": "Naturally formed — no construction required",
                "placement": "Forest floor, connecting tree clusters"
            },
            {
                "id": "inverted_waterfall",
                "name": "Inverted Waterfall",
                "category": "natural_feature",
                "description": "Streams of water rising upward in slow spirals toward the canopy due to magnetic anomalies, evaporating into prismatic clouds.",
                "scale": "large",
                "quantity": "few",
                "colors": ["clear blue", "prismatic rainbow mist", "white vapour"],
                "special_property": "Flows upward against gravity due to magnetic field anomalies; creates prismatic clouds at the canopy",
                "placement": "Scattered across the forest, near magnetic anomaly zones"
            },
            {
                "id": "stoneweaver_ruins",
                "name": "Stoneweaver Ruins",
                "category": "structure",
                "description": "Ruins of an ancient civilization of sound-based builders, their carved stone halls now covered in moss and shadow among the tree roots.",
                "scale": "massive",
                "quantity": "many",
                "colors": ["grey stone", "dark moss green", "deep shadow"],
                "special_property": "Built using sound-based construction tools; still resonates faintly",
                "placement": "Buried and scattered among the ironwood tree roots"
            },
            {
                "id": "lumenstone",
                "name": "Lumenstone",
                "category": "artifact",
                "description": "Crystallized fragments of fallen moonlight used as currency, glowing brighter the older they are.",
                "scale": "tiny",
                "quantity": "countless",
                "colors": ["moonlight white", "soft gold", "silver glow"],
                "special_property": "Glow intensifies with age; crystallized moonlight",
                "placement": "Carried by inhabitants; traded in marketplace pavilions"
            },
            {
                "id": "marketplace_pavilion",
                "name": "Marketplace Pavilion",
                "category": "structure",
                "description": "Trading platforms suspended between tree trunks high above the forest floor, where merchants gather.",
                "scale": "medium",
                "quantity": "few",
                "colors": ["aged wood", "lantern orange", "canvas beige"],
                "special_property": "Suspended between trunks with no ground connection",
                "placement": "Mid-canopy level, strung between major ironwood trunks"
            }
        ],
        "characters": [
            {
                "id": "skyrider_eagle",
                "name": "Skyrider Eagle",
                "type": "creature",
                "description": "Giant eagles that serve as mounts, nesting in the uppermost canopy branches, bonded to families across generations.",
                "role": "mount and companion"
            },
            {
                "id": "villager_merchant",
                "name": "Villager / Merchant",
                "type": "humanoid",
                "description": "Inhabitants of the hollow trunk villages who trade using lumenstones and live in harmony with the forest.",
                "role": "trader and inhabitant"
            }
        ],
        "spatial_relationships": [
            "Ironwood trees form the vertical axis of the world — villages at mid-trunk, canopy nesting above, roots and ruins below",
            "The forest floor (fungi, roots, ruins) sits at the base; the marketplace pavilions are at mid-height; Skyrider nests at the very top",
            "Inverted waterfalls connect floor level to canopy level, rising through the spaces between trunks",
            "Root archways connect tree clusters at ground level, forming a web of natural paths",
            "Twin moons are visible through gaps in the canopy, framed by the highest branches"
        ],
        "color_palette": {
            "dominant": ["deep violet sky", "dark forest green", "warm amber light", "dark brown bark"],
            "accent": ["electric blue fungi glow", "silver moonlight", "amber moonlight", "prismatic waterfall mist"],
            "atmosphere": "A deeply layered world — dark and ancient below, warm and inhabited at mid-level, open and celestial above. The double moonlight creates shifting, overlapping shadows with a dreamlike quality."
        }
    }
    return json.dumps(demo_result, indent=2)


# ─── Main ──────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description="SMARTLIFE — Extract 3D world objects from dream.json using Qwen"
    )
    parser.add_argument(
        "--input", default="data/dream.json",
        help="Path to the input dream.json file (default: data/dream.json)"
    )
    parser.add_argument(
        "--output", default="data/extracted_objects.json",
        help="Path for the output extracted_objects.json (default: data/extracted_objects.json)"
    )
    parser.add_argument(
        "--api", default=None,
        help="Base URL of OpenAI-compatible API (e.g. http://localhost:8000). If omitted, uses local Transformers."
    )
    parser.add_argument(
        "--demo", action="store_true",
        help="Run in demo mode (no Qwen required — uses hardcoded extraction for testing)"
    )
    args = parser.parse_args()

    # ── Load dream.json ──
    input_path = Path(args.input)
    if not input_path.exists():
        print(f"ERROR: Input file not found: {input_path}")
        print("       Create a dream.json file or run the chat first to generate one.")
        sys.exit(1)

    print(f"\n{'='*60}")
    print("  SMARTLIFE — Dream Object Extractor")
    print(f"{'='*60}")
    print(f"  Input:  {input_path}")
    print(f"  Output: {args.output}")
    print(f"  Mode:   {'DEMO' if args.demo else ('API — ' + args.api) if args.api else 'Local Transformers'}")
    print(f"{'='*60}\n")

    with open(input_path, "r", encoding="utf-8") as f:
        dream = json.load(f)

    print(f"  World: \"{dream.get('world_name', 'Unknown')}\"")
    print(f"  Turns: {len(dream.get('conversation', []))}")
    print()

    user_prompt = build_user_prompt(dream)

    # ── Call Qwen ──
    print("  [1/3] Building extraction prompt ...")
    print("  [2/3] Calling Qwen3 ...")

    if args.demo:
        raw_output = extract_demo(user_prompt)
    elif args.api:
        raw_output = extract_via_api(user_prompt, args.api)
    else:
        raw_output = extract_via_transformers(user_prompt)

    # ── Parse JSON output ──
    print("  [3/3] Parsing response ...")

    # Strip any accidental markdown code fences Qwen might add
    clean = raw_output.strip()
    if clean.startswith("```"):
        lines = clean.split("\n")
        clean = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])

    try:
        extracted = json.loads(clean)
    except json.JSONDecodeError as e:
        print(f"\nWARNING: Could not parse Qwen output as JSON: {e}")
        print("Saving raw output as a string for inspection...")
        extracted = {"raw_output": raw_output, "parse_error": str(e)}

    # ── Add metadata ──
    extracted["_meta"] = {
        "source_session": dream.get("session_id"),
        "source_file": str(input_path),
        "world_name": dream.get("world_name"),
        "extracted_at": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(),
        "model": "Qwen/Qwen3-235B-A22B-Instruct-2507",
        "mode": "demo" if args.demo else ("api" if args.api else "transformers"),
    }

    # ── Save output ──
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(extracted, f, indent=2, ensure_ascii=False)

    # ── Summary ──
    obj_count = len(extracted.get("objects", []))
    char_count = len(extracted.get("characters", []))
    rel_count = len(extracted.get("spatial_relationships", []))

    print(f"\n{'='*60}")
    print("  Extraction complete!")
    print(f"{'='*60}")
    print(f"  Objects extracted:         {obj_count}")
    print(f"  Characters extracted:      {char_count}")
    print(f"  Spatial relationships:     {rel_count}")
    print(f"  Output saved to:           {output_path}")
    print(f"{'='*60}\n")

    if obj_count > 0:
        print("  Objects found:")
        for obj in extracted.get("objects", []):
            print(f"    - [{obj.get('category','?')}] {obj.get('name','?')} - {obj.get('scale','?')}, {obj.get('quantity','?')}")
    print()


if __name__ == "__main__":
    main()
