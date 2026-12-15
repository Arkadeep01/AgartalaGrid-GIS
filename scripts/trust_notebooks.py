#!/usr/bin/env python3
"""Trust every Jupyter notebook in this project so Folium HTML maps render.

Uses Jupyter's official notebook-signing/trust mechanism (``jupyter trust``).
Each notebook is signed with the local user's key and the signature is stored
in the user's Jupyter trust cache. No Jupyter security protection is disabled.

Run this once after cloning the project, and again for each new notebook you
create (or whenever a notebook's content changes). Trust is cached per
notebook content, so a notebook only needs to be trusted once until it is
edited.
"""
from __future__ import annotations

import json
import subprocess
import sys
import uuid
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
NOTEBOOKS_DIR = PROJECT_ROOT / "notebooks"


def find_jupyter() -> str:
    """Return the project venv jupyter executable, or fall back to PATH."""
    candidates = [
        PROJECT_ROOT / ".h3venv" / "Scripts" / "jupyter.exe",
        PROJECT_ROOT / ".h3venv" / "bin" / "jupyter",
    ]
    for candidate in candidates:
        if candidate.exists():
            return str(candidate)
    return "jupyter"


def iter_notebooks():
    if not NOTEBOOKS_DIR.exists():
        return []
    return sorted(
        p
        for p in NOTEBOOKS_DIR.rglob("*.ipynb")
        if ".ipynb_checkpoints" not in p.parts and p.is_file()
    )


def ensure_cell_ids(nb_path: Path) -> int:
    """Add missing cell ids (required by nbformat >=4.5). Returns count added."""
    try:
        nb = json.loads(nb_path.read_text(encoding="utf-8"))
    except Exception:
        return 0
    if not isinstance(nb.get("cells"), list):
        return 0
    changed = 0
    for cell in nb["cells"]:
        if isinstance(cell, dict) and "id" not in cell:
            cell["id"] = uuid.uuid4().hex[:8]
            changed += 1
    if changed:
        nb_path.write_text(
            json.dumps(nb, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
        )
    return changed


def main() -> int:
    jupyter = find_jupyter()
    notebooks = iter_notebooks()

    if not notebooks:
        print("No notebooks found to trust.")
        return 0

    print(f"Trusting {len(notebooks)} notebook(s) using {jupyter} ...")
    failed = 0
    skipped = 0
    for nb in notebooks:
        rel = nb.relative_to(PROJECT_ROOT)
        # Empty / invalid notebooks have nothing to render; skip gracefully.
        if nb.stat().st_size == 0:
            print(f"  SKIP {rel}  (empty notebook, nothing to trust)")
            skipped += 1
            continue
        try:
            added = ensure_cell_ids(nb)
            result = subprocess.run(
                [jupyter, "trust", str(nb)],
                capture_output=True,
                text=True,
            )
            if result.returncode == 0:
                note = f" (added {added} missing cell id(s))" if added else ""
                print(f"  OK   {rel}{note}")
            else:
                failed += 1
                print(f"  FAIL {rel}")
                err = (result.stderr or result.stdout).strip()
                if err:
                    print(err)
        except Exception as exc:  # noqa: BLE001 - report and continue
            failed += 1
            print(f"  ERROR {rel}: {exc}")

    print()
    if failed:
        print(f"Completed: {len(notebooks) - failed - skipped} trusted, "
              f"{skipped} skipped, {failed} failure(s).", file=sys.stderr)
        return 1
    print(f"Done: {len(notebooks) - failed - skipped} trusted, {skipped} skipped.")
    print("Folium maps should now render in Jupyter / VS Code for the trusted notebooks.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
