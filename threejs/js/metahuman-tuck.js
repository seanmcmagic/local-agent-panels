// Keeps skin from poking through a MetaHuman's clothes: Unreal hides it with masks that a GLB does not carry. Skin that sits
// outside the cloth is moved just under it, once per outfit, on the body's bind pose, so it holds in every pose and costs
// nothing per frame. Bare skin, forearms and hands never move. Positions are in metres.
import * as THREE from 'three';

// spatial hash over points (array of [x,y,z]); returns indices within r of p
function grid(pts, cell) {
  const m = new Map(), key = (x, y, z) => x + ',' + y + ',' + z;
  for (let i = 0; i < pts.length / 3; i++) {
    const k = key(Math.floor(pts[i * 3] / cell), Math.floor(pts[i * 3 + 1] / cell), Math.floor(pts[i * 3 + 2] / cell));
    let b = m.get(k); if (!b) m.set(k, (b = [])); b.push(i);
  }
  return (x, y, z, r, fn) => {
    const c = Math.ceil(r / cell), cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    for (let a = -c; a <= c; a++) for (let b = -c; b <= c; b++) for (let d = -c; d <= c; d++) {
      const l = m.get(key(cx + a, cy + b, cz + d)); if (l) for (const i of l) fn(i);
    }
  };
}

// v2 : v1 pushed every point within 1.2 cm of the
// cloth by up to 5 cm, treated the UV-seam copies of a point separately (so the skin tore at the cuffs) and included shoes
// (feet are already cut by footClip). Now: only skin that is out or within 4 mm of the cloth moves, by at most 2.5 cm; every
// copy of a point moves the same; the push fades over neighbours so there is no step at a cuff; nothing below 15 cm moves.
const NEAR = -0.001, MARGIN = 0.004,  // v4: only skin that is actually outside the cloth moves (NEAR<0), by its overshoot + 4 mm
      REACH = 0.03, SIDE = 0.012, MAXPUSH = 0.02, FLOOR = 0.15, EDGE = 0.04;  // v3: bare skin never moves; push eases to 0 within 4 cm of a cuff/hem
export function tuckBody(body, garments) {
  if (!body) return 0;
  const g = body.geometry, pos = g.attributes.position, nrm = g.attributes.normal;
  const orig = (g.userData.tuckOrig ||= Float32Array.from(pos.array));
  pos.array.set(orig); delete g.userData.under;
  const meshes = garments.filter((o) => o.isSkinnedMesh && !/shoe|sneaker|boot/i.test(o.userData.fab || o.name));
  let moved = 0;
  if (meshes.length && nrm) {
    // welded groups: UV seams split a point into copies with the same position
    if (!g.userData.tuckGroups) {
      const key = new Map(), grp = new Int32Array(pos.count); let n = 0;
      for (let i = 0; i < pos.count; i++) { const k = Math.round(orig[i * 3] * 1e4) + ',' + Math.round(orig[i * 3 + 1] * 1e4) + ',' + Math.round(orig[i * 3 + 2] * 1e4); let id = key.get(k); if (id === undefined) key.set(k, (id = n++)); grp[i] = id; }
      const nb = Array.from({ length: n }, () => new Set()), ix = g.index ? g.index.array : null;
      if (ix) for (let t = 0; t < ix.length; t += 3) { const a = grp[ix[t]], b = grp[ix[t + 1]], c = grp[ix[t + 2]]; nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); }
      g.userData.tuckGroups = { grp, n, nb: nb.map((x) => Int32Array.from(x)) };
    }
    const { grp, n, nb } = g.userData.tuckGroups;
    const gp = [];
    const gn = [];
    for (const o of meshes) { const a = o.geometry.attributes.position, an = o.geometry.attributes.normal; for (let i = 0; i < a.count; i++) if (a.getY(i) > FLOOR) { gp.push(a.getX(i), a.getY(i), a.getZ(i)); gn.push(an ? an.getX(i) : 0, an ? an.getY(i) : 0, an ? an.getZ(i) : 0); } }
    const G = Float32Array.from(gp), GN = Float32Array.from(gn), near = grid(G, REACH);
    // open edges of the cloth (cuffs, hems, collar): edges used by one triangle, welded by position
    const bp = [];
    for (const o of meshes) {
      const a = o.geometry.attributes.position, ix = o.geometry.index?.array; if (!ix) continue;
      const kk = (i) => Math.round(a.getX(i) * 1e4) + ',' + Math.round(a.getY(i) * 1e4) + ',' + Math.round(a.getZ(i) * 1e4);
      // an edge is a rim if only one triangle uses it (open cloth) or its two triangles fold back on each other
      // (Fab cloth has thickness: the cuff is a fold with no open edge; measured on Tshirt3QSlv 2026-12-11)
      const ec = new Map(), rep = new Map(), A = new THREE.Vector3(), Bv = new THREE.Vector3(), C = new THREE.Vector3();
      for (let t = 0; t < ix.length; t += 3) {
        A.fromBufferAttribute(a, ix[t]); Bv.fromBufferAttribute(a, ix[t + 1]); C.fromBufferAttribute(a, ix[t + 2]);
        const fn = C.sub(Bv).cross(A.sub(Bv)).normalize().clone();
        for (let e = 0; e < 3; e++) {
          const u = ix[t + e], w = ix[t + (e + 1) % 3], ku = kk(u), kw = kk(w); rep.set(ku, u); rep.set(kw, w);
          const k = ku < kw ? ku + '|' + kw : kw + '|' + ku, r = ec.get(k);
          if (!r) ec.set(k, { n: 1, fn, fold: false }); else { r.n++; if (r.fn.dot(fn) < -0.3) r.fold = true; }
        }
      }
      const seen = new Set();
      for (const [k, r] of ec) if (r.n === 1 || r.fold) for (const q of k.split('|')) if (!seen.has(q)) { seen.add(q); const i = rep.get(q); if (a.getY(i) > FLOOR) bp.push(a.getX(i), a.getY(i), a.getZ(i)); }
    }
    const B = Float32Array.from(bp), nearB = grid(B, EDGE);
    let push = new Float32Array(n), nsum = new Float32Array(n * 3);
    for (let i = 0; i < pos.count; i++) { const k = grp[i]; nsum[k * 3] += nrm.getX(i); nsum[k * 3 + 1] += nrm.getY(i); nsum[k * 3 + 2] += nrm.getZ(i); }
    for (let k = 0; k < n; k++) { const l = Math.hypot(nsum[k * 3], nsum[k * 3 + 1], nsum[k * 3 + 2]) || 1; nsum[k * 3] /= l; nsum[k * 3 + 1] /= l; nsum[k * 3 + 2] /= l; }
    const done = new Uint8Array(n), cov = new Uint8Array(n), ef = new Float32Array(n).fill(1);
    // v5 : never move skin from the elbow down (forearm, wrist, hand). Tucking the forearm squeezed it under the cuff and showed the cuff's dark inside as a notch; tucking hands bent the wrists. Upper arms and knees still tuck.
    // Pushing them up to 2 cm bent the wrists (wonky hands) and opened a gap that poked through the cuff. Measured:
    // 1,089 of the moved points were hand / wrist / lowerarm_twist_01 skin.
    const keep = new Uint8Array(n), sk = body.skeleton, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    if (sk && si && sw) {
      const HANDS = /^(lowerarm|hand|wrist|thumb|index|middle|ring|pinky)/i;
      const skipBone = sk.bones.map((b) => HANDS.test(b.name));
      for (let i = 0; i < pos.count; i++) { let bi = 0, bw = -1; for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > bw) { bw = w; bi = si.getComponent(i, c); } } if (skipBone[bi]) keep[grp[i]] = 1; }
    }
    for (let i = 0; i < pos.count; i++) {
      const k = grp[i]; if (done[k]) continue; done[k] = 1;
      const px = orig[i * 3], py = orig[i * 3 + 1], pz = orig[i * 3 + 2]; if (py < FLOOR) continue;
      const nx = nsum[k * 3], ny = nsum[k * 3 + 1], nz = nsum[k * 3 + 2];
      let best = 0, covered = false;
      near(px, py, pz, REACH, (j) => {
        // Fab cloth has an outside and a lining. Only the outside layer (normal facing the same way as the skin) counts:
        // pushing skin under the lining uncovered the lining at the cuff 
        if (GN[j * 3] * nx + GN[j * 3 + 1] * ny + GN[j * 3 + 2] * nz < 0.3) return;
        const dx = px - G[j * 3], dy = py - G[j * 3 + 1], dz = pz - G[j * 3 + 2];
        const along = dx * nx + dy * ny + dz * nz;                       // > 0: skin is outside the cloth here
        const side = Math.sqrt(Math.max(dx * dx + dy * dy + dz * dz - along * along, 0));
        if (side < SIDE && along < 0.02 && along > -0.03) covered = true;      // cloth lies over (or just under) this skin
        if (side < SIDE && along > -NEAR) best = Math.max(best, Math.min(along + MARGIN, MAXPUSH));
      });
      if (best > 0 || covered) {  // ease off near an open edge of the cloth, so the arm keeps its width where it leaves the sleeve
        let db = EDGE;
        nearB(px, py, pz, EDGE, (j) => { db = Math.min(db, Math.hypot(px - B[j * 3], py - B[j * 3 + 1], pz - B[j * 3 + 2])); });
        const t = db / EDGE; ef[k] = t * t * (3 - 2 * t);
      }
      push[k] = keep[k] ? 0 : best; cov[k] = covered && !keep[k] ? 1 : 0;
    }
    for (let it = 0; it < 4; it++) {  // fade the push into the neighbours: no step where tucked skin meets untouched skin
      const nx2 = Float32Array.from(push);
      for (let k = 0; k < n; k++) { const l = nb[k]; if (!l.length || !cov[k]) continue; let s2 = 0; for (const j of l) s2 += push[j]; nx2[k] = Math.max(push[k], 0.6 * s2 / l.length); }
      push = nx2;
    }
    for (let k = 0; k < n; k++) push[k] *= keep[k] ? 0 : ef[k];  // after the smoothing, or the smoothing re-adds the push at the cuff
    // skin well under the cloth (not near a hem) is not drawn at all: legs that bend push it through otherwise
    const under = (g.userData.under = new Uint8Array(pos.count)); for (let i = 0; i < pos.count; i++) under[i] = cov[grp[i]] && ef[grp[i]] > 0.6 ? 1 : 0;
    for (let i = 0; i < pos.count; i++) {
      const k = grp[i], p = push[k]; if (!(p > 0) || orig[i * 3 + 1] < FLOOR) continue;
      pos.array[i * 3] = orig[i * 3] - nsum[k * 3] * p; pos.array[i * 3 + 1] = orig[i * 3 + 1] - nsum[k * 3 + 1] * p; pos.array[i * 3 + 2] = orig[i * 3 + 2] - nsum[k * 3 + 2] * p; moved++;
    }
  }
  pos.needsUpdate = true; g.computeBoundingSphere();
  return moved;
}
