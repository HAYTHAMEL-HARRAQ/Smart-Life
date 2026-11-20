import json
import os
import unittest
from pathlib import Path
from unittest import mock

from scene_planner import build_procedural_scene, plan_scene, validate_scene_plan


ROOT = Path(__file__).resolve().parents[1]


class ProceduralSceneTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with (ROOT / "data" / "asset_catalogue.json").open(encoding="utf-8") as file:
            cls.catalogue = json.load(file)
        cls.asset_ids = {asset["id"] for asset in cls.catalogue["assets"]}

    def test_prompts_create_different_indoor_and_open_air_scenes(self):
        bedroom = build_procedural_scene(
            "A cozy bedroom with warm sunset light", self.catalogue
        )
        forest = build_procedural_scene(
            "An ancient forest under a moonlit sky", self.catalogue
        )

        self.assertEqual(bedroom["environment_type"], "interior")
        self.assertEqual(forest["environment_type"], "outdoor")
        self.assertNotEqual(bedroom["lighting"]["background_color"],
                            forest["lighting"]["background_color"])
        self.assertNotEqual(
            {item["asset_id"] for item in bedroom["placed_assets"]},
            {item["asset_id"] for item in forest["placed_assets"]},
        )

    def test_fallback_only_uses_catalogue_assets_and_reports_missing_matches(self):
        scene = build_procedural_scene(
            "A dragon made of glass above a lavender moon", self.catalogue
        )

        self.assertTrue(scene["placed_assets"])
        self.assertTrue(
            all(item["asset_id"] in self.asset_ids for item in scene["placed_assets"])
        )
        self.assertTrue(scene["_meta"]["limitations"])

    def test_underwater_prompt_uses_open_air_scene_type(self):
        scene = build_procedural_scene(
            "A glowing underwater coral garden", self.catalogue
        )

        self.assertEqual(scene["environment_type"], "underwater")
        self.assertTrue(scene["placed_assets"])

    def test_seed_repeats_a_layout_and_new_seed_changes_it(self):
        first = build_procedural_scene(
            "A fantasy forest", self.catalogue, style="layout", seed=17
        )
        repeated = build_procedural_scene(
            "A fantasy forest", self.catalogue, style="layout", seed=17
        )
        varied = build_procedural_scene(
            "A fantasy forest", self.catalogue, style="layout", seed=18
        )

        self.assertEqual(first["placed_assets"], repeated["placed_assets"])
        self.assertNotEqual(first["placed_assets"], varied["placed_assets"])
        self.assertEqual(first["_meta"]["seed"], 17)

    def test_surreal_variation_adds_procedural_assets_and_atmosphere(self):
        scene = build_procedural_scene(
            "A quiet forest clearing", self.catalogue, style="surreal", seed=9
        )
        asset_ids = {asset["asset_id"] for asset in scene["placed_assets"]}

        self.assertTrue(scene["environment_effects"]["stars"])
        self.assertTrue(scene["environment_effects"]["motes"])
        self.assertTrue(asset_ids & {"crystal_cluster_01", "portal_ring_01", "mushroom_glowing_01"})

    def test_prompt_scale_and_object_relationships_affect_placement(self):
        scene = build_procedural_scene(
            "A colossal cozy bedroom with a bed, nightstand, and lamp",
            self.catalogue,
        )
        placements = {asset["asset_id"]: asset for asset in scene["placed_assets"]}

        self.assertGreater(scene["room"]["width"], 8)
        self.assertIn("bed_double_01", placements)
        self.assertIn("nightstand_01", placements)
        self.assertLess(
            placements["nightstand_01"]["position"][0],
            placements["bed_double_01"]["position"][0],
        )

    def test_validation_accounts_for_scale_and_rotated_footprints(self):
        warnings = validate_scene_plan({
            "room": {"width": 4, "depth": 4, "height": 3},
            "placed_assets": [{
                "asset_id": "bed_double_01",
                "instance_id": "oversized_bed",
                "position": [0, 0, 0],
                "rotation": [0, 45, 0],
                "scale": [2, 1, 2],
            }],
        }, self.catalogue)

        self.assertTrue(any("OUT OF BOUNDS" in warning for warning in warnings))

    def test_configured_model_is_used_and_world_name_is_preserved(self):
        response_plan = {
            "world_name": "Model title",
            "environment_type": "outdoor",
            "room": {"width": 10, "depth": 10, "height": 8},
            "placed_assets": [
                {"asset_id": "missing_asset", "position": [0, 0, 0]},
                {"asset_id": "bed_double_01", "position": [0, 0, 0]},
            ],
        }

        class FakeResponse:
            def __enter__(self):
                return self

            def __exit__(self, *_):
                return False

            def read(self):
                content = json.dumps(response_plan)
                return json.dumps({
                    "choices": [{"message": {"content": content}}],
                }).encode("utf-8")

        with mock.patch.dict(os.environ, {
            "SMARTLIFE_LLM_BASE_URL": "http://model.test/v1",
            "SMARTLIFE_LLM_MODEL": "test-model",
        }):
            with mock.patch("scene_planner.urllib.request.urlopen", return_value=FakeResponse()) as urlopen:
                scene = plan_scene("An island at dawn", self.catalogue, "Custom name")

        self.assertEqual(scene["_meta"]["mode"], "model")
        self.assertEqual(scene["world_name"], "Custom name")
        self.assertEqual([item["asset_id"] for item in scene["placed_assets"]], ["bed_double_01"])
        self.assertTrue(scene["_meta"]["limitations"])
        self.assertEqual(urlopen.call_args.args[0].full_url,
                         "http://model.test/v1/chat/completions")

    def test_configured_hugging_face_model_is_used(self):
        response_plan = {
            "world_name": "Model title",
            "environment_type": "outdoor",
            "room": {"width": 10, "depth": 10, "height": 8},
            "placed_assets": [
                {"asset_id": "tree_large_01", "position": [0, 0, 0]},
            ],
        }

        with mock.patch.dict(os.environ, {
            "SMARTLIFE_LLM_BASE_URL": "",
            "SMARTLIFE_HF_MODEL": "Qwen/Qwen2.5-0.5B-Instruct",
        }):
            with mock.patch(
                "scene_planner._generate_hf_scene_content",
                return_value=json.dumps(response_plan),
            ) as generate:
                scene = plan_scene("A forest clearing", self.catalogue)

        self.assertEqual(scene["_meta"]["mode"], "huggingface")
        self.assertEqual(scene["_meta"]["model"], "Qwen/Qwen2.5-0.5B-Instruct")
        self.assertEqual(scene["placed_assets"][0]["asset_id"], "tree_large_01")
        generate.assert_called_once()


if __name__ == "__main__":
    unittest.main()
