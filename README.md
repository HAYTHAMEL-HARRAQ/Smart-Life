<img src="docs/animation.svg" width="100%" alt="A sentence about a dream is written word by word while the floating island it describes builds itself.">

# SMARTLIFE

SMARTLIFE turns a written dream into a 3D scene using the local asset catalogue.
It uses a prompt-aware procedural planner by default, so scene generation works
without downloading a large model. The current catalogue is limited, so objects
that are not available are represented by approximate stand-ins.

The planner understands environment, mood, scale, and common furniture
relationships. Outdoor scenes can include procedural terrain and sky particles;
underwater scenes use bubbles. Extra procedural fantasy assets include crystals,
portals, glowing mushrooms, clouds, and floating islands.

Use the scene card or full workspace to request a surreal variation, a more
literal interpretation, or a new layout. Layouts are seeded and reproducible;
favorites are stored in this browser and can be restored later.

## Run locally

Install the frontend dependencies, then start Vite:

```powershell
npm install
npm run dev -- --host 127.0.0.1
```

In another terminal, install the Python requirements and start the API:

```powershell
python -m pip install -r requirements.txt
python -m uvicorn server:app --reload --port 8000
```

## Optional language-model planner

To use a local Hugging Face model for scene planning, set the model ID before
starting the API:

```powershell
$env:SMARTLIFE_HF_MODEL = "Qwen/Qwen2.5-0.5B-Instruct"
python -m uvicorn server:app --reload --port 8000
```

The model downloads from Hugging Face the first time a scene is generated, then
is cached on this computer. This small model is intended for CPU testing; a
larger model needs more memory. Clear `SMARTLIFE_HF_MODEL` to use the procedural
planner instead.

Alternatively, an OpenAI-compatible chat-completions server can be used:

```powershell
$env:SMARTLIFE_LLM_BASE_URL = "http://localhost:11434/v1"
$env:SMARTLIFE_LLM_MODEL = "your-model-name"
# Set only if your model server requires authentication:
$env:SMARTLIFE_LLM_API_KEY = "your-api-key"
```

The base URL must point to the model server, not SMARTLIFE's API. If a configured
model is unavailable or returns an invalid plan, generation reports an error
instead of silently showing a different scene. Chat responses and object
extraction still use demo behavior.

Generated plans are checked for valid geometry, known asset IDs, bounds, and
overlaps before rendering. GLB models are cached while the app is running.

## Optional Wan dream-video generation

The Wan2.2-TI2V-5B checkpoint can be used as an additional text-to-video stage.
The backend exposes:

- `GET /api/dream-video/status` to check model weights and CUDA availability
- `POST /api/dream-video` to generate an MP4 from a dream prompt

Wan TI2V generation is GPU-only. It requires a CUDA-enabled NVIDIA GPU and the
Wan Python dependencies; it is not expected to run on a CPU-only installation.
For a GPU on another computer, set `SMARTLIFE_WAN_REMOTE_URL` to the URL of the
Wan GPU worker before starting this API. The remote worker contract is provided
in `Wan2.2/wan_gpu_worker.py`.

## Checks

```powershell
python -m unittest discover -s tests
npm run build
npm run lint
```
