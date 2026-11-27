"""Adaptador web: valida arquivos e acompanha o pipeline existente sem alterá-lo."""
import json
import sys
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))


def validate(files):
    from PIL import Image, ImageOps
    Image.MAX_IMAGE_PIXELS = 32_000_000
    sizes = []
    for file in files:
        with Image.open(file) as image:
            if image.format not in {"JPEG", "PNG"}:
                raise ValueError(f"Formato não aceito: {Path(file).name}. Use PNG ou JPEG.")
            if image.width * image.height > 32_000_000:
                raise ValueError("A imagem excede 32 megapixels.")
            image.verify()
        with Image.open(file) as image:
            image = ImageOps.exif_transpose(image)
            image.load()
            sizes.append({"width": image.width, "height": image.height})
    if sizes and any(size != sizes[0] for size in sizes):
        raise ValueError("As capturas devem ter as mesmas dimensões e enquadramento.")
    return sizes


def emit(stage, processed=0, total=0):
    print("PM_PROGRESS " + json.dumps(dict(stage=stage, processed=processed, total=total)), flush=True)


def run(config):
    import analyze_sequence as pipeline
    from src.configuration import sequence_defaults
    defaults = sequence_defaults(ROOT / "config.json")
    emit("validating", 0, config["total"])
    directory = Path(config["directory"]) if config.get("directory") else None
    manifest = Path(config["manifest"]) if config.get("manifest") else None
    rows, _ = pipeline.load_images_dir(directory) if directory else pipeline.load_manifest(manifest)
    validate([str(row["image"]) for row in rows])
    args = SimpleNamespace(
        images_dir=directory, manifest=manifest, output=Path(config["output"]),
        config=ROOT / "config.json", device=None, confidence=None,
        candidates_only=True, hide_labels=True, **defaults,
        rest_schedule=config.get("restSchedule"),
        flock_profile=config.get("flockProfile"),
        detection_exclusions=config.get("detectionExclusions"),
    )
    detect = pipeline.detect_birds
    analyze = pipeline.analyze_detections
    annotate = pipeline.annotate_frame
    processed = {"detect": 0, "annotate": 0}
    emit("loading_model", 0, len(rows))

    def tracked_detect(*a, **kw):
        result = detect(*a, **kw)
        processed["detect"] += 1
        emit("detecting", processed["detect"], len(rows))
        return result

    def tracked_analyze(*a, **kw):
        emit("tracking", 0, len(rows))
        return analyze(*a, **kw)

    def tracked_annotate(*a, **kw):
        result = annotate(*a, **kw)
        processed["annotate"] += 1
        emit("annotating", processed["annotate"], len(rows))
        return result

    pipeline.detect_birds = tracked_detect
    pipeline.analyze_detections = tracked_analyze
    pipeline.annotate_frame = tracked_annotate
    pipeline.run(args)


if __name__ == "__main__":
    try:
        if sys.argv[1] == "validate":
            print(json.dumps(validate(json.load(sys.stdin))))
        elif sys.argv[1] == "defaults":
            from src.configuration import sequence_defaults
            print(json.dumps(sequence_defaults(ROOT / "config.json")))
        else:
            run(json.loads(Path(sys.argv[2]).read_text()))
    except Exception as error:
        print(str(error), file=sys.stderr)
        raise SystemExit(1)
