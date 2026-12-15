# Notebook Trust & Folium Map Rendering

## Problem

Folium maps did not render in project notebooks. Instead, the last cell
showed:

> Make this Notebook Trusted to load map: File → Trust Notebook

Jupyter (and VS Code's Jupyter integration) blocks HTML/JavaScript output
— which is how Folium renders its `leaflet` map inside an `<iframe>` — in any
notebook that has not been explicitly trusted. This is a security feature, not
a bug. It affects every notebook that contains a Folium `display(map)` output,
including `notebooks/02_duckdb_h3_pipeline.ipynb` and
`notebooks/01_extract_agartala_osm.ipynb`.

## Root cause

The notebook files already generate maps correctly:

* `m = folium.Map(...)`
* `folium.LayerControl(...).add_to(m)`
* `display(m)`  ← the supported IPython display mechanism

The map HTML is stored in the notebook's cell outputs, but Jupyter refuses to
render untrusted HTML. Until a notebook is trusted, you see the raw iframe
placeholder instead of the interactive map.

## Fix applied

No pipeline, DuckDB, H3, or map code was changed. The fix is purely about
notebook trust.

### 1. `scripts/trust_notebooks.py` (new)

Signs every `.ipynb` under `notebooks/` using Jupyter's official
`jupyter trust` command. This signs each notebook with the local user's key
and stores the signature in the user's Jupyter trust cache.

* Notebook files are **not modified**.
* No Jupyter security protection is disabled.
* Only project notebooks are signed — never arbitrary notebooks.

### 2. `.vscode/settings.json` (new)

Workspace settings documenting the trust workflow and safe notebook display
defaults (output line limit, toolbar placement). No security settings are
changed.

### 3. Existing notebooks trusted

`notebooks/01_extract_agartala_osm.ipynb` and
`notebooks/02_duckdb_h3_pipeline.ipynb` have been signed/trusted on this
machine.

## How to use

### After cloning / on a new machine

```powershell
# Activate the project environment, then:
.h3venv/Scripts/python.exe scripts/trust_notebooks.py
```

Expected output:

```
Trusting 3 notebook(s) using ...\jupyter.exe ...
  OK   notebooks\01_extract_agartala_osm.ipynb
  OK   notebooks\02_duckdb_h3_pipeline.ipynb
  SKIP notebooks\03_network_routing_and_scoring.ipynb  (empty notebook)

Done: 2 trusted, 1 skipped.
```

Then open the notebook in VS Code / Jupyter and run the map cell — the Folium
map renders with zoom, pan, layers, markers, and tooltips intact.

### For each new notebook you create

Create the notebook as usual, add your cells (use `display(m)` to render a
Folium map), then run the trust script once:

```powershell
.h3venv/Scripts/python.exe scripts/trust_notebooks.py
```

A notebook only needs to be trusted **once** until its content changes. If you
edit a notebook's cells/outputs, re-run the script to re-sign it.

## How it works (security)

* `jupyter trust` computes a cryptographic digest of the notebook contents
  and signs it with your local Jupyter key.
* The signature is stored in your user Jupyter data directory
  (e.g. `%APPDATA%\jupyter\nbsignatures.db` on Windows), **not** inside the
  notebook file.
* When a notebook is opened, Jupyter recomputes the digest and verifies the
  signature. Only matching, signed notebooks have their HTML output rendered.
* Untrusted or modified notebooks continue to show the trust warning —
  sanitization is fully intact.

This means trust is **per-user and per-machine**. Each collaborator must run
the trust script on their own machine. Signatures do not travel through git.

## Limitations

* **Trust does not travel with the repo.** Because signatures are stored in
  the user's local Jupyter cache, every collaborator/CI machine must run
  `scripts/trust_notebooks.py` once. There is no secure way to auto-trust
  arbitrary notebooks without disabling Jupyter's sanitization, which this
  project deliberately does not do.
* **Editing a notebook invalidates its trust.** If you add/remove cells or
  re-execute and change outputs, re-run the trust script.
* **VS Code prompt.** The first time you open a notebook VS Code may still show
  its own workspace-trust prompt; trusting the notebook via the script resolves
  the HTML-rendering warning.
* **Empty notebooks** (e.g. `03_network_routing_and_scoring.ipynb`) cannot be
  signed until they contain valid notebook JSON. The script skips them.

## Folium rendering standard

All project map cells use the supported IPython display mechanism:

```python
m = folium.Map(location=[lat, lon], zoom_start=12, tiles="OpenStreetMap")
# ... add layers ...
folium.LayerControl(collapsed=False).add_to(m)
display(m)
```

Continue using `display(m)` for new maps. Do not fall back to writing raw
HTML/iframe strings or calling `m.save(...)` for in-notebook display.
