# AgartalaGrid-GIS Frontend

React 19 + Vite + MapLibre GL + Tailwind CSS frontend for the AgartalaGrid-GIS FastAPI backend.

## Run Locally

**Prerequisites:** Node.js, Python FastAPI backend running on `http://localhost:8000`.

1. Install dependencies:
   ```powershell
   npm install --legacy-peer-deps
   ```
2. Run the app:
   ```powershell
   npm run dev    # http://localhost:3000
   ```

Vite proxies `/api`, `/live`, `/health` to `http://localhost:8000`.

## Architecture

- MapLibre GL replaces the previous HTML5 canvas renderer
- All geometry (boundary, H3 hexagons, amenities) comes from the FastAPI backend
- Zero mock data — every shape on screen is derived from `data/processed/*.parquet`
- Client-side walkability recomputation via `evaluateBlocks()` when parameters change

## Environment

| Variable | Default | Purpose |
|----------|---------|---------|
| `VITE_API_BASE_URL` | `` (same-origin) | API base URL |
