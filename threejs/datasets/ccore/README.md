# ccore/ThreeJS-3D-Scenes (converted)

From [ccore/ThreeJS-3D-Scenes](https://huggingface.co/datasets/ccore/ThreeJS-3D-Scenes), Copyright (c) 2026 CCORE,
MIT License (LICENSE in this folder).

- `index.json`: one entry per scene (id, title, level, domain, voxel, split), with the prompt reworded for the
  panel's tools ("Build this scene: ...").
- `thumb/<domain>.webp.bin`: the dataset's previews (256 px WebP) back to back; each scene's `thumb_at` in index.json is
  its `[offset, length]` there (41 files instead of 4,125, so the app starts fast).
- `ref/<domain>.json.gz`: the dataset's own answers (one HTML page per scene), gzip-packed per domain.

Made by `harness/dataset/convert_ccore.py`, `harness/dataset/filter_leaks.mjs` and `harness/dataset/pack_thumbs.mjs`. Scenes that matched the release's
word filter (in their text or their answer) were dropped, so ids have gaps.
