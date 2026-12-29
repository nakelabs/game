# Studio `.glb` 3D Models Drop-In Folder

Agbero Express includes a built-in Three.js `GLTFLoader` + `DRACOLoader` pipeline (`src/modelLoader.ts`) that automatically scales, centers, grounds, and lights any `.glb` 3D model you place in this folder.

## How to Add Realistic `.glb` Models
1. Download or export a `.glb` model (uncompressed or Draco-compressed from Blender, Sketchfab, Poly Pizza, Meshy, or Tripo3D) and save it here with one of these filenames:
   - `bike.glb` — Player Okada motorcycle & rider
   - `danfo.glb` — Lagos Yellow VW T3 Danfo Bus
   - `keke.glb` — Lagos Keke Napep tricycle
   - `brt.glb` — Lagos Blue BRT Bus
   - `taxi.glb` — Lagos Yellow/Black Cab Sedan
   - `vip_suv.glb` — Armored VIP Convoy SUV
2. Open `public/models/models.json` and change `"enabled": false` to `"enabled": true` for that slot.
3. If a model faces backward, adjust `"rotationY"` between `0` and `3.14159` (`Math.PI`).

Any slot set to `"enabled": false` (or missing its `.glb` file) automatically uses the built-in photorealistic PBR fallback model.
