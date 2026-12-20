"""Persistent, offline-only TripoSR JSONL worker; stdout is protocol-only."""
import argparse, contextlib, json, os, sys
from pathlib import Path

def emit(stream, kind, **data):
    stream.write(json.dumps({"type": kind, **data}, separators=(",", ":")) + "\n")
    stream.flush()

def inside(path, root):
    resolved = Path(path).resolve()
    try: resolved.relative_to(root)
    except ValueError: raise ValueError("Worker path is outside the approved workspace")
    return resolved

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", required=True); parser.add_argument("--assets", required=True)
    parser.add_argument("--workspace", required=True); parser.add_argument("--device", choices=["cpu", "cuda:0"], default="cpu")
    args = parser.parse_args()
    protocol = sys.stdout; workspace = Path(args.workspace).resolve(); assets = Path(args.assets).resolve(); repo = Path(args.repo).resolve()
    sys.path.insert(0, str(repo))
    os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_DATASETS_OFFLINE="1")
    dino = assets / "facebook" / "dino-vitb16" / "config.json"\n    rembg_home = assets / "rembg"\n    u2net_model = rembg_home / "u2net.onnx"\n    if not u2net_model.is_file(): raise RuntimeError("Pinned local rembg U2Net asset is missing; worker refuses network download")\n    os.environ["U2NET_HOME"] = str(rembg_home)
    import huggingface_hub
    def offline_download(repo_id, filename, *unused, **kwargs):
        if repo_id == "facebook/dino-vitb16" and filename == "config.json" and dino.is_file(): return str(dino)
        raise RuntimeError("PaKaChi offline policy blocked an uncached Hugging Face asset")
    huggingface_hub.hf_hub_download = offline_download
    with contextlib.redirect_stdout(sys.stderr):
        import numpy as np, rembg, torch
        from PIL import Image
        from tsr.system import TSR
        from tsr.utils import remove_background, resize_foreground
        device = args.device if torch.cuda.is_available() else "cpu"
        model = TSR.from_pretrained(str(assets), config_name="config.yaml", weight_name="model.ckpt")
        model.renderer.set_chunk_size(8192); model.to(device); rembg_session = rembg.new_session()
    emit(protocol, "ready", device=device, modelLoaded=True)
    for line in sys.stdin:
        request = {}
        try:
            request = json.loads(line)
            if request.get("type") == "stop": emit(protocol, "stopped"); return
            if request.get("type") != "generate": raise ValueError("Unsupported worker message")
            job_id = request.get("id")
            if not isinstance(job_id, str) or not job_id or len(job_id) > 80: raise ValueError("Invalid job id")
            image_path = inside(request.get("image", ""), workspace); output_dir = inside(request.get("outputDir", ""), workspace)
            resolution = request.get("resolution", 256)
            if not isinstance(resolution, int) or not 64 <= resolution <= 512: raise ValueError("Invalid resolution")
            if not image_path.is_file() or image_path.stat().st_size > 20 * 1024 * 1024: raise ValueError("Input image missing or over 20 MiB")
            output_dir.mkdir(parents=True, exist_ok=True)
            with contextlib.redirect_stdout(sys.stderr), torch.no_grad():
                image = remove_background(Image.open(image_path), rembg_session)
                image = resize_foreground(image, 0.85)
                image = np.array(image).astype(np.float32) / 255.0
                image = image[:, :, :3] * image[:, :, 3:4] + (1 - image[:, :, 3:4]) * 0.5
                image = Image.fromarray((image * 255.0).astype(np.uint8))
                scene_codes = model([image], device=device)
                meshes = model.extract_mesh(scene_codes, True, resolution=resolution)
                target = output_dir / "0"; target.mkdir(parents=True, exist_ok=True)
                image.save(target / "input.png"); meshes[0].export(target / "mesh.glb")
            emit(protocol, "completed", id=job_id, output=str(target / "mesh.glb"))
        except Exception as error:
            emit(protocol, "failed", id=request.get("id"), error=str(error)[:2000])
    emit(protocol, "stopped")

if __name__ == "__main__":
    try: main()
    except Exception as error:
        print("TripoSR worker startup failed: " + str(error), file=sys.stderr, flush=True)
        raise
