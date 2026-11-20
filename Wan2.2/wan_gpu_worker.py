"""
GPU worker for SMARTLIFE dream-video generation.

Run on the GPU computer:
    python wan_gpu_worker.py --host 0.0.0.0 --port 8010

Then set this on the SMARTLIFE computer:
    $env:SMARTLIFE_WAN_REMOTE_URL = "http://GPU-IP:8010"
"""

import argparse
import os
import subprocess
import sys
import uuid
from pathlib import Path

import torch
import uvicorn
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field


WORKER_DIR = Path(__file__).resolve().parent
DEFAULT_CHECKPOINT_DIR = WORKER_DIR / "Wan2.2-TI2V-5B"
OUTPUT_DIR = WORKER_DIR / "generated_videos"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="SMARTLIFE Wan GPU Worker")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/videos", StaticFiles(directory=str(OUTPUT_DIR)), name="videos")


class GenerateRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=5000)
    size: str = "1280*704"
    seed: int = -1


def authorized(api_key: str | None) -> bool:
    required = os.getenv("SMARTLIFE_WAN_API_KEY", "").strip()
    return not required or api_key == required


@app.get("/status")
def status():
    cuda_available = torch.cuda.is_available()
    required_files = [
        DEFAULT_CHECKPOINT_DIR / "models_t5_umt5-xxl-enc-bf16.pth",
        DEFAULT_CHECKPOINT_DIR / "Wan2.2_VAE.pth",
        DEFAULT_CHECKPOINT_DIR / "diffusion_pytorch_model-00001-of-00003.safetensors",
        DEFAULT_CHECKPOINT_DIR / "diffusion_pytorch_model-00002-of-00003.safetensors",
        DEFAULT_CHECKPOINT_DIR / "diffusion_pytorch_model-00003-of-00003.safetensors",
    ]
    weights_ready = all(path.is_file() and path.stat().st_size > 0 for path in required_files)
    return {
        "weights_ready": weights_ready,
        "checkpoint_dir": str(DEFAULT_CHECKPOINT_DIR),
        "cuda_available": cuda_available,
        "gpu_name": torch.cuda.get_device_name(0) if cuda_available else None,
        "generate_supported": weights_ready and cuda_available,
        "mode": "remote",
    }


@app.post("/generate")
def generate(request: GenerateRequest, x_api_key: str | None = Header(default=None)):
    if not authorized(x_api_key):
        raise HTTPException(status_code=401, detail="Invalid WAN worker API key")
    if not torch.cuda.is_available():
        raise HTTPException(status_code=503, detail="Remote worker has no CUDA GPU")

    output_name = f"dream_{uuid.uuid4().hex}.mp4"
    output_path = OUTPUT_DIR / output_name
    command = [
        sys.executable,
        str(WORKER_DIR / "generate.py"),
        "--task",
        "ti2v-5B",
        "--size",
        request.size,
        "--ckpt_dir",
        str(DEFAULT_CHECKPOINT_DIR),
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

    completed = subprocess.run(
        command,
        cwd=str(WORKER_DIR),
        capture_output=True,
        text=True,
        timeout=60 * 60,
    )
    if completed.returncode != 0:
        detail = (completed.stderr or completed.stdout or "Wan generation failed").strip()
        raise HTTPException(status_code=500, detail=detail[-4000:])
    if not output_path.is_file():
        raise HTTPException(status_code=500, detail="Wan generation completed without an output video")

    return {
        "status": "generated",
        "video_url": f"/videos/{output_name}",
    }


@app.get("/download/{name}")
def download(name: str):
    path = OUTPUT_DIR / name
    if path.parent != OUTPUT_DIR or not path.is_file():
        raise HTTPException(status_code=404, detail="Video not found")
    return FileResponse(path, media_type="video/mp4", filename=name)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8010)
    args = parser.parse_args()
    uvicorn.run(app, host=args.host, port=args.port)


if __name__ == "__main__":
    main()
