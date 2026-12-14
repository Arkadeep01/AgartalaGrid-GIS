# Project Setup & Run Instructions (`AgartalaGrid-GIS` / `Agartala-H3-Access`)

This guide walks through setting up the virtual environment, structuring `src/`, installing dependencies (including editable package registration via `-e .`), generating `.egg-info`, and running the notebooks and Streamlit dashboard across **PowerShell**, **Command Prompt (CMD)**, and **Bash**.

---

## 1. Expected Project Structure

```text
AgartalaGrid-GIS/
├── src/
│   ├── __init__.py
│   ├── crs_h3.py                # H3 Res 9 grid & EPSG:4326 / EPSG:32646 helpers
│   ├── spatial_db.py            # DuckDB spatial joins & GeoParquet I/O
│   └── routing.py               # OSMnx / NetworkX walk times, isochrones & scoring
├── data/
│   ├── raw/                     # Cached OSM GraphML (.graphml) & raw extracts
│   └── processed/               # Clean GeoParquet layers & final scored H3 grid
├── notebooks/
│   ├── 01_extract_agartala_osm.ipynb
│   ├── 02_duckdb_h3_pipeline.ipynb
│   └── 03_network_routing_and_scoring.ipynb
├── app.py                       # Interactive Streamlit + PyDeck/Folium dashboard
├── setup.py                     # Package configuration for src/ modules
├── requirements.txt             # Dependencies + editable install (-e .)
├── .gitignore
├── instructions.md
└── README.md
```

---

## 2. Create & Activate the Virtual Environment

Run these commands from the project root (`D:\AgartalaGrid-GIS`):

### PowerShell
```powershell
python -m venv .h3venv
.\.h3venv\Scripts\Activate.ps1
```

### Command Prompt (CMD)
```cmd
python -m venv .h3venv
.h3venv\Scripts\activate.bat
```

### Bash (Git Bash / WSL / Linux / macOS)
```bash
python -m venv .h3venv
# On Windows Git Bash:
source .h3venv/Scripts/activate
# On Linux / macOS:
# source .h3venv/bin/activate
```

---

## 3. Create Folders & Starter Files (If Starting Fresh)

### PowerShell
```powershell
New-Item -ItemType Directory -Force -Path .\src, .\data\raw, .\data\processed, .\notebooks
New-Item -ItemType File -Force -Path .\src\__init__.py, .\src\crs_h3.py, .\src\spatial_db.py, .\src\routing.py
```

### Command Prompt (CMD)
```cmd
mkdir src data\raw data\processed notebooks
type nul > src\__init__.py
type nul > src\crs_h3.py
type nul > src\spatial_db.py
type nul > src\routing.py
```

### Bash
```bash
mkdir -p src data/raw data/processed notebooks
touch src/__init__.py src/crs_h3.py src/spatial_db.py src/routing.py
```

---

## 4. Verify `setup.py` and `requirements.txt`

Since your module files sit directly inside `src/`, ensure `setup.py` exposes them via `py_modules`:

```python
from setuptools import find_packages, setup

setup(
    name="agartala_h3_access",
    version="0.1.0",
    description="H3 hexagonal spatial accessibility and walkability analysis for Agartala",
    author="Arkadeep Baidya",
    packages=find_packages(),
    python_requires=">=3.10",
    install_requires=[
        "geopandas>=1.0.0",
        "shapely>=2.0.0",
        "pyproj>=3.6.0",
        "osmnx>=2.0.0",
        "networkx>=3.2.0",
        "duckdb>=1.1.0",
        "pyarrow>=17.0.0",
        "h3>=4.0.0",
        "scikit-learn>=1.5.0",
        "pandas>=2.2.0",
        "numpy>=2.0.0",
    ],
)
```

And end `requirements.txt` with `-e .`:

```text
geopandas>=1.0.0
shapely>=2.0.0
pyproj>=3.6.0
osmnx>=2.0.0
networkx>=3.2.0
duckdb>=1.1.0
pyarrow>=17.0.0
h3>=4.0.0
scikit-learn>=1.5.0
pandas>=2.2.0
numpy>=2.0.0
streamlit>=1.38.0
pydeck>=0.9.0
folium>=0.17.0
streamlit-folium>=0.22.0

-e .
```

---

## 5. Install Dependencies & Generate `.egg-info`

With `(.h3venv)` active in the project root:

### PowerShell
```powershell
python -m pip install --upgrade pip
pip install -r requirements.txt
python setup.py egg_info
```

### Command Prompt (CMD)
```cmd
python -m pip install --upgrade pip
pip install -r requirements.txt
python setup.py egg_info
```

### Bash
```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
python setup.py egg_info
```

*(Optional)* If you also want a standalone `.egg` archive generated in the project root:

### PowerShell / CMD / Bash
```bash
python setup.py bdist_egg --dist-dir .
```

---

## 6. Verify Installation & `.egg-info`

### PowerShell
```powershell
Get-ChildItem -Recurse -Filter "*.egg-info"
pip show agartala_h3_access
python -c "import crs_h3, spatial_db, routing; print('Modules imported successfully!')"
```

### Command Prompt (CMD)
```cmd
dir /s /b *.egg-info
pip show agartala_h3_access
python -c "import crs_h3, spatial_db, routing; print('Modules imported successfully!')"
```

### Bash
```bash
ls -la *.egg-info src/*.egg-info 2>/dev/null
pip show agartala_h3_access
python -c "import crs_h3, spatial_db, routing; print('Modules imported successfully!')"
```

---

## 7. Run the Data Pipeline & Streamlit Dashboard

### Step A: Launch Jupyter to run notebooks (`01` → `02` → `03`)
Run in **PowerShell / CMD / Bash**:
```bash
jupyter lab
```
*(Or open `notebooks/01_extract_agartala_osm.ipynb`, `02_duckdb_h3_pipeline.ipynb`, and `03_network_routing_and_scoring.ipynb` directly in VS Code using the `.h3venv` kernel.)*

### Step B: Start the Streamlit App
Run in **PowerShell / CMD / Bash**:
```bash
streamlit run app.py
```

---

## 8. Recommended `.gitignore` Entries

Ensure build and environment artifacts are not committed to Git:

```gitignore
.h3venv/
.venv/
__pycache__/
*.py[cod]
.ipynb_checkpoints/
build/
dist/
*.egg
*.egg-info/
data/raw/*.graphml
```