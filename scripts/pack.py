"""Build Chrome and Firefox distribution zip bundles into dist/."""

import argparse
import copy
import json
import os
import re
import zipfile
from pathlib import Path


def build_manifest(base: dict, target: str, gecko_id: str = "") -> dict:
    manifest = copy.deepcopy(base)
    if target == "chrome":
        manifest.pop("browser_specific_settings", None)
        return manifest

    gecko = manifest.setdefault("browser_specific_settings", {}).setdefault("gecko", {})
    if gecko_id:
        gecko["id"] = gecko_id
    match = re.match(r"\d+(?:\.\d+)?", str(gecko.get("strict_min_version") or "0"))
    if (float(match.group(0)) if match else 0.0) < 140.0:
        gecko["strict_min_version"] = "140.0"
    gecko.setdefault("data_collection_permissions", {"required": ["none"]})
    return manifest


def pack_all(root_dir: Path, gecko_id: str = "") -> list[Path]:
    base = json.loads((root_dir / "manifest.json").read_text(encoding="utf-8"))
    dist_dir = root_dir / "dist"
    dist_dir.mkdir(parents=True, exist_ok=True)

    runtime_files = sorted(
        (
            p
            for folder in ("icons", "src")
            if (root_dir / folder).is_dir()
            for p in (root_dir / folder).rglob("*")
            if p.is_file()
        ),
        key=lambda p: p.relative_to(root_dir).as_posix(),
    )

    outputs = []
    for target in ("chrome", "firefox"):
        zip_path = dist_dir / f"vidspeed-{target}-v{base['version']}.zip"
        manifest_json = (
            json.dumps(build_manifest(base, target, gecko_id), indent=2) + "\n"
        )
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("manifest.json", manifest_json.encode("utf-8"))
            for file_path in runtime_files:
                zf.write(file_path, file_path.relative_to(root_dir).as_posix())
        outputs.append(zip_path)
    return outputs


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Pack vidspeed for Chrome and Firefox."
    )
    parser.add_argument("--gecko-id", default=os.environ.get("VIDSPEED_GECKO_ID", ""))
    parser.add_argument(
        "--root-dir", type=Path, default=Path(__file__).resolve().parent.parent
    )
    args = parser.parse_args()

    for zip_path in pack_all(args.root_dir, args.gecko_id):
        print(f"Built {zip_path}")


if __name__ == "__main__":
    main()
