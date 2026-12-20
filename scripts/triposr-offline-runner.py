"""Offline-only TripoSR launcher. Network access is not a supported fallback."""
import os
import runpy
import sys

if len(sys.argv) < 3:
    raise SystemExit("usage: triposr-offline-runner.py RUN_PY [TRIPOSR_ARGS...]")

run_script = os.path.abspath(sys.argv[1])
sys.argv = [run_script, *sys.argv[2:]]
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_DATASETS_OFFLINE"] = "1"

import huggingface_hub

dino_config = os.environ.get("PAKACHI_DINO_CONFIG", "")

def offline_hf_hub_download(repo_id, filename, *args, **kwargs):
    if repo_id == "facebook/dino-vitb16" and filename == "config.json" and dino_config and os.path.isfile(dino_config):
        return dino_config
    raise RuntimeError("PaKaChi offline policy blocked an uncached Hugging Face asset")

huggingface_hub.hf_hub_download = offline_hf_hub_download
runpy.run_path(run_script, run_name="__main__")
