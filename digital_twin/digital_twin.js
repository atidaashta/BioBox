'use strict';

(() => {
  const id = name => document.getElementById(name);
  const canvas = id('plant'), stage = canvas?.parentElement;
  if (!stage) return;

  const ctx = canvas.getContext('2d'), slider = id('days'), tray = id('leaf-tray');
  const toggle = id('leaves-button'), list = id('leaf-list'), status = id('twin-empty');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const between = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  const pair = a => Array.isArray(a) && a.length === 2 && a.every(Number.isFinite);
  const color = (rgb, light = 1) => 'rgb(' + rgb.map(v => Math.round(clamp(v * light, 0, 255))).join(',') + ')';
  const pi = Math.PI, rad = pi / 180;

  // Small 3D vector helpers.
  const plus = (a, b) => a.map((v, i) => v + b[i]);
  const times = (a, k) => a.map(v => v * k);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => times(a, 1 / (Math.hypot(...a) || 1));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  const reset = id('reset-view') || document.createElement('button');
  reset.id = 'reset-view';
  reset.type = 'button';
  reset.textContent = 'Reset view';
  if (!reset.parentElement) stage.append(reset);
  reset.hidden = true;

  let blades = [], shoots = [], viewer, countLabel, snapshot;
  let homePitch = 0, roll = 0, pitch = 0, yaw = 0;
  let radius, potHeight, potColor, midY, span, drag, zoom = 1, queued = false;
  let size = 1, startSize = 1, goal = 1, started = 0;

  let capturePhoto, captureBasis;

  // Map unscaled world positions back into the camera crop, including its roll.
  function setCaptureFrame(canopy, origin, cp, sp, cr, sr) {
    capturePhoto = null;
    captureBasis = null;
    if (!canopy?.masked_png || !(canopy.width_px > 0 && canopy.height_px > 0)) return;
    const w = canopy.width_px, h = canopy.height_px, scale = Math.max(w, h);
    const basis = {
      x: [cr, cp * sr, -sp * sr, cr * origin[0] - sr * origin[1]],
      y: [sr, -cp * cr, sp * cr, sr * origin[0] + cr * origin[1]]
    };
    for (const [axis, dimension] of [['x', w], ['y', h]]) {
      basis[axis] = times(basis[axis], scale / dimension);
      basis[axis][3] += .5;
    }
    captureBasis = basis;
    if (typeof Image === 'undefined') return;
    const photo = new Image();
    photo.onload = () => {
      if (captureBasis !== basis || photo.naturalWidth !== w || photo.naturalHeight !== h) return;
      capturePhoto = photo;
      redraw();
    };
    photo.src = 'data:image/png;base64,' + canopy.masked_png;
  }

  function makeModel(record) {
    const cam = record.camera || {}, rim = cam.rim || {};
    const rows = (record.leaves || []).filter(s => s && pair(s.center) && pair(s.axis) &&
      Math.hypot(...s.axis) > 0 && Number.isFinite(s.length) && s.length > 0 &&
      Array.isArray(s.profile) && s.profile.length >= 3 && s.profile.every(pair));

    countLabel = record.count_estimated ? 'Detected regions' : 'Model leaves';
    if (!rows.length) throw Error('No usable leaf outlines were found in this capture.');

    homePitch = clamp(cam.elevation_deg ?? (record.view === 'top' ? 85 : 0), -90, 90) * rad;
    roll = (cam.roll_deg || 0) * rad;
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const cp = Math.cos(homePitch), sp = Math.sin(homePitch);
    const level = ([x, y]) => [x * cr + y * sr, -x * sr + y * cr];

    const projectEnds = rows.flatMap(s => [-0.5, 0.5].map(k =>
      level(s.center.map((v, i) => v + k * s.axis[i] * s.length))));
    const xs = projectEnds.map(p => p[0]), ys = projectEnds.map(p => p[1]);
    const low = Math.max(...ys), high = Math.min(...ys);
    const width = Math.max(...xs) - Math.min(...xs);

    const origin = pair(rim.center) ? level(rim.center) :
      [(Math.min(...xs) + Math.max(...xs)) / 2, mix(low + .035, (low + high) / 2, sp * sp)];

    radius = rim.diameter > 0 ? rim.diameter / 2 : clamp(width * .30, .12, .43);
    potHeight = rim.drop > 0 && cp > .35 ? clamp(rim.drop / cp, .35 * radius, 3 * radius) : 1.4 * radius;
    potColor = rim.rgb?.length === 3 ? rim.rgb : [63, 65, 61];

    const halfWidth = Math.max(.025, width / 2);
    const centerX = (Math.min(...xs) + Math.max(...xs)) / 2 - origin[0];

    // Image regions provide the measurements used to build the model leaves.
    const regions = rows.map(s => {
      const len = s.length, axisNorm = Math.hypot(...s.axis);
      const [ax, ay] = s.axis.map(v => v / axisNorm);
      const [px, py] = level(s.center), [dx, dy] = level([ax, ay]);
      const half = Math.max(...s.profile.map(([lo, hi]) => hi - lo)) / 2;
      return {
        len, half, profile: s.profile,
        at: [px - origin[0], origin[1] - py], dir: [dx, -dy],
        rgb: s.rgb?.length === 3 ? s.rgb : [76, 119, 54]
      };
    });

    setCaptureFrame(record.canopy, origin, cp, sp, cr, sr);
    const grown = buildPlant(record.capture_identity || record.file_name || 'plant', regions, {centerX, halfWidth, cp, sp});
    blades = grown.blades;
    shoots = grown.shoots;

    let bottom = -potHeight, top = 0;
    for (const leaf of blades) for (const rib of leaf.ribs) for (const p of rib) {
      bottom = Math.min(bottom, p[1]);
      top = Math.max(top, p[1]);
    }
    for (const shoot of shoots) for (const p of shoot.pts) {
      bottom = Math.min(bottom, p[1]);
      top = Math.max(top, p[1]);
    }
    midY = (top + bottom) / 2;
    span = Math.max(.1, Math.hypot(radius * 1.17, midY + potHeight), Math.hypot(radius, midY));
    const fit = p => { span = Math.max(span, Math.hypot(p[0], p[1] - midY, p[2])); };
    for (const leaf of blades) for (const rib of leaf.ribs) rib.forEach(fit);
    for (const shoot of shoots) shoot.pts.forEach(fit);
  }

  // Repeatable random numbers: the same capture always grows the same plant.
  function seeded(text) {
    let h = 2166136261;
    for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return () => {
      h = h + 0x6D2B79F5 | 0;
      let t = Math.imul(h ^ h >>> 15, 1 | h);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // Cartoon colours: a little more saturated than the photo, never grey.
  function richer(rgb, amount = 1.35) {
    const lum = .3 * rgb[0] + .59 * rgb[1] + .11 * rgb[2];
    return rgb.map(v => clamp(lum + (v - lum) * amount, 0, 255));
  }

  const median = values => {
    const s = [...values].sort((a, b) => a - b);
    return s.length ? s[s.length >> 1] : 0;
  };

  // Infer a common insertion point only for nearby, opposite-facing outlines.
  // An image axis has two possible ends. Reversing its profile preserves every
  // measured edge while putting its stalk on the end closest to the junction.
  function leafNodes(regions) {
    const ends = regions.map(m => [-1, 1].map(sign => {
      const row = sign < 0 ? m.profile[0] : m.profile.at(-1);
      const offset = (row[0] + row[1]) / 2;
      return plus(m.at, plus(times(m.dir, .5 * sign * m.len), times([m.dir[1], -m.dir[0]], offset)));
    }));
    const matches = [];
    for (let i = 0; i < regions.length; i++) {
      const a = regions[i];
      for (let j = 0; j < i; j++) {
        const b = regions[j];
        const alignment = a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1];
        if (Math.abs(alignment) < .48) continue;
        const limit = .52 * Math.min(a.len, b.len);
        if (Math.hypot(a.at[0]-b.at[0], a.at[1]-b.at[1]) > .65*(a.len+b.len)+limit) continue;
        for (const endA of [0, 1]) {
          const endB = alignment > 0 ? 1 - endA : endA;
          const p = ends[i][endA], q = ends[j][endB];
          const dx = q[0] - p[0], dy = q[1] - p[1];
          const gap = Math.hypot(dx, dy);
          if (gap > limit) continue;
          // Reject tips that pass each other while pointing away from the gap.
          const signed = endA === 0 ? 1 : -1;
          if ((dx*a.dir[0] + dy*a.dir[1])*signed > .16 * limit) continue;
          const score = gap / limit + .35 * (1 - Math.abs(alignment)) +
            .13 * Math.abs(Math.log(a.len / b.len)) + .07 * (endA + endB);
          matches.push({i, j, endA, endB, score});
        }
      }
    }
    const nodes = [], assigned = new Set();
    function add(indices, bases) {
      const at = indices.length === 2 ? between(ends[indices[0]][bases[0]], ends[indices[1]][bases[1]], .5)
        : plus(ends[indices[0]][0], times(regions[indices[0]].dir, -.13 * regions[indices[0]].len));
      const node = {at, members: indices, layer: 0};
      indices.forEach((index, k) => {
        assigned.add(index);
        const m = regions[index];
        m.node = node;
        if (bases[k]) {
          m.dir = times(m.dir, -1);
          m.profile = m.profile.slice().reverse().map(([lo, hi]) => [-hi, -lo]);
        }
      });
      nodes.push(node);
    }
    for (const m of matches.sort((a,b) => a.score-b.score)) {
      if (!assigned.has(m.i) && !assigned.has(m.j)) add([m.i,m.j], [m.endA,m.endB]);
    }
    regions.forEach((m, i) => { if (!assigned.has(i)) add([i], [0]); });
    return nodes;
  }

  function buildPlant(seed, regions, frame) {
    const {centerX, halfWidth, cp, sp} = frame;
    const rand = seeded(seed), jitter = k => (rand() - .5) * 2 * k;
    const heights = regions.map(l => l.at[1]);
    const low = Math.min(0, ...heights), high = Math.max(...heights);
    const fromCamera = ([right, up, front]) => [right, up * cp + front * sp, -up * sp + front * cp];
    const toward = fromCamera([0, 0, 1]), sky = [0, 1, 0];
    const typical = median(regions.map(l => l.len)) || .05;
    const palette = [0, 1, 2].map(k => median(regions.map(l => l.rgb[k])));
    // Estimate a circular cross-section at each height. A weighted local
    // span follows narrow shoots and widens in the crowded part of the crown.
    const band = Math.max(typical, (high - low) * .1, .001);
    const bands = Math.max(2, Math.ceil((high - low) / band * 4) + 1);
    const envelope = Array.from({length: bands}, (_, i) => {
      const y = mix(low, high, i / (bands - 1));
      let left = Infinity, right = -Infinity;
      for (const leaf of regions) {
        const extent = Math.abs(leaf.dir[0]) * leaf.len / 2 + Math.abs(leaf.dir[1]) * leaf.half;
        // Nearby foliage bounds the slice; distant shoots have diminishing influence.
        const cost = halfWidth * ((leaf.at[1] - y) / band) ** 2 * .3;
        left = Math.min(left, leaf.at[0] - extent + cost);
        right = Math.max(right, leaf.at[0] + extent - cost);
      }
      return [left, right];
    });
    function depthAt([x, y]) {
      const row = clamp((y - low) / Math.max(1e-8, high - low), 0, 1) * (bands - 1);
      const i = Math.min(bands - 2, Math.floor(row));
      const [left, right] = between(envelope[i], envelope[i + 1], row - i);
      return Math.sqrt(Math.max(0, x - left) * Math.max(0, right - x));
    }

    const nodes = leafNodes(regions);
    // Link successive heights to compatible lower nodes. Neighbouring nodes on a
    // shoot share depth; overlapping shoots can still pass behind each other.
    nodes.sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
    nodes.forEach((node, i) => {
      const [x, y] = node.at;
      const prior = 2 * (((i + .5) * .61803398875) % 1) - 1;
      let parent, best = 1;
      if (Math.abs(sp) < .8) for (let j = i - 1; j >= 0; j--) {
        const lower = nodes[j], dy = y - lower.at[1];
        if (dy > 2.4 * typical) break;
        if (dy < .28 * typical || lower.children >= 2) continue;
        const dx = Math.abs(x - lower.at[0]);
        const cost = dx / (typical * .6 + .25 * dy) +
          .24 * Math.abs(dy / typical - 1) + .58 * Math.abs(lower.layer - prior);
        if (cost < best) { best = cost; parent = lower; }
      }
      node.layer = parent ? mix(parent.layer, prior, .2) : prior;
      node.children = 0;
      if (parent) parent.children++;
      const nx = clamp((x - centerX) / halfWidth, -1, 1), nz = clamp(y / halfWidth, -1, 1);
      const crown = Math.sqrt(Math.max(.04, 1 - nx * nx - nz * nz));
      const overhead = Math.sign(sp) * halfWidth * (.18 + .95 * crown * (.5 + .5 * node.layer));
      node.depth = mix(node.layer * depthAt(node.at), overhead, sp * sp);
      node.world = fromCamera([x, y, node.depth]);
    });

    const aspects = regions.map(m => 2 * m.half / m.len).sort((a,b) => a-b);
    const bladeAspect = clamp(aspects[Math.floor(aspects.length * .25)], .32, .68);
    const blades = [];
    for (const [i, m] of regions.entries()) {
      const dir = m.dir, at = m.at, node = m.node, layer = node.layer;
      const faceOn = clamp(m.half / Math.max(1e-6, .23 * m.len), .25, 1);
      const height = clamp((at[1] - low) / Math.max(.01, high - low), 0, 1);
      // The two blades fan out to different sides of the same stem.
      const polarity = node.members.length === 1 ? (layer >= 0 ? 1 : -1)
        : (node.members[0] === i ? 1 : -1);
      // A wide, short image region can be a blade pointing into the camera.
      // Estimate missing length from the slimmer outlines in this capture.
      const elongation = 2 * m.half / (m.len * bladeAspect);
      const foreshortening = Math.sqrt(Math.max(0, elongation * elongation - 1));
      const tilt = Math.max(.32 + .55 * (1 - Math.abs(dir[0])), foreshortening);
      const lean = clamp(.35 * layer + polarity * tilt + jitter(.12), -1.65, 1.65);
      const front = node.depth + .58 * m.len * lean;
      const forward = unit(fromCamera([dir[0], dir[1], lean]));
      const len = m.len * Math.hypot(1, lean);
      const centre = fromCamera([at[0], at[1], front]);
      const outward = unit([centre[0], 0, centre[2]]);
      const facing = unit(plus(plus(times(toward, .12 + .38 * faceOn), times(sky, .8)), times(outward, .6)));
      const leaf = blade(plus(centre, times(forward, -.5 * len)), {
        forward, len, facing, rand, young: .35 * height * height,
        half: m.half,
        trace: {
          profile: m.profile, side: fromCamera([dir[1], -dir[0], 0]), toward,
          // A narrow projected blade can still have width along the sightline.
          edgeDepth: Math.hypot(m.half * (.35 + .55 * Math.abs(layer)),
            Math.sqrt(Math.max(0, (.21 * len) ** 2 - m.half ** 2))) *
            (dot(cross(forward, facing), toward) >= 0 ? 1 : -1)
        }
      });
      leaf.tint = richer(between(m.rgb, palette, .12), 1.18);
      leaf.height = height;
      blades.push(leaf);
    }

    const shoots = growStems(blades, nodes, {low, high, rand});

    // Colour and soft shading: tips light and fresh, older leaves deeper green,
    // leaves inside the bush darker because less light reaches them.
    const centres = blades.map(l => plus(l.shape.start, times(l.shape.forward, .5 * l.len)));
    const reach = 2.2 * typical;
    const cover = centres.map((p, i) => {
      let sum = 0;
      for (let j = 0; j < centres.length; j++) {
        if (j === i) continue;
        const d = plus(centres[j], times(p, -1)), r2 = dot(d, d);
        if (r2 > reach * reach) continue;
        const above = d[1] / Math.sqrt(r2 + 1e-9);
        sum += (blades[j].len / typical) ** 2 * (.45 + .55 * Math.max(0, above)) * Math.exp(-r2 / (reach * reach * .35));
      }
      return sum;
    });
    const quiet = median(cover), busy = Math.max(quiet + 1e-6, [...cover].sort((a, b) => a - b)[Math.floor(cover.length * .95)]);
    blades.forEach((leaf, i) => {
      const young = leaf.shape.young;
      leaf.rgb = between(between(leaf.tint, [150, 184, 92], .3 * young), [96, 132, 66], .22 * (1 - leaf.height))
        .map(v => clamp(v * (.94 + .12 * rand()), 0, 255));
      leaf.under = between(leaf.rgb, [196, 210, 176], .38);
      leaf.ao = clamp(1 - .5 * (cover[i] - quiet * .6) / (busy - quiet * .6), .45, 1);
    });
    return {blades, shoots};
  }

  // Space colonisation: stems start in the soil and repeatedly grow one short
  // step towards the leaf stalks closest to them, bending upwards and keeping
  // some of their previous direction. A stalk is reached when a stem passes
  // close by; the leaf is then hung on that point of the stem.
  function growStems(blades, groups, {low, high, rand}) {
    const targets = groups.map(group => group.world);
    const T = targets.length;
    const step = clamp((high - low) / 48, .006, .02);
    const near = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

    // Where the shoots leave the soil: one per group of leaves, inside the pot.
    const count = clamp(Math.round(T / 26), 5, 16);
    let centres = [targets[0]];
    while (centres.length < Math.min(count, T)) {
      const gap = targets.map(p => Math.min(...centres.map(c => (p[0] - c[0]) ** 2 + (p[2] - c[2]) ** 2)));
      centres.push(targets[gap.indexOf(Math.max(...gap))]);
    }
    for (let pass = 0; pass < 6; pass++) {
      const sums = centres.map(() => [0, 0, 0]);
      targets.forEach(p => {
        const d = centres.map(c => (p[0] - c[0]) ** 2 + (p[2] - c[2]) ** 2);
        const s = sums[d.indexOf(Math.min(...d))];
        s[0] += p[0]; s[1] += p[2]; s[2]++;
      });
      centres = centres.map((c, i) => sums[i][2] ? [sums[i][0] / sums[i][2], 0, sums[i][1] / sums[i][2]] : c);
    }
    const nodes = centres.map((c, i) => {
      let x = c[0] * .42 + (rand() - .5) * .08 * radius, z = c[2] * .42 + (rand() - .5) * .08 * radius;
      const r = Math.hypot(x, z), cap = .72 * radius;
      if (r > cap) [x, z] = [x * cap / r, z * cap / r];
      return {p: [x, -.012, z], parent: -1, dir: [0, 1, 0], kids: []};
    });

    const nearest = new Int32Array(T), best = new Float64Array(T).fill(Infinity), reached = new Int32Array(T).fill(-1);
    const measure = from => {
      for (let t = 0; t < T; t++) {
        if (reached[t] >= 0) continue;
        for (let n = from; n < nodes.length; n++) {
          const d = near(nodes[n].p, targets[t]);
          if (d < best[t]) { best[t] = d; nearest[t] = n; }
        }
      }
    };
    measure(0);
    const kill = (2.4 * step) ** 2;
    for (let round = 0; round < 320; round++) {
      const pull = new Map();
      for (let t = 0; t < T; t++) {
        if (reached[t] >= 0) continue;
        if (best[t] < kill) { reached[t] = nearest[t]; continue; }
        const n = nearest[t], v = unit(plus(targets[t], times(nodes[n].p, -1)));
        const sum = pull.get(n);
        if (sum) for (let k = 0; k < 3; k++) sum[k] += v[k];
        else pull.set(n, v.slice());
      }
      if (!pull.size) break;
      const from = nodes.length;
      for (const [n, sum] of pull) {
        const node = nodes[n];
        const dir = unit(plus(plus(unit(sum), times(node.dir, .6)), [0, .25, 0]));
        const p = plus(node.p, times(dir, step));
        // Inside the pot the stems stay above the soil.
        if (Math.hypot(p[0], p[2]) < 1.06 * radius) p[1] = Math.max(p[1], Math.min(node.p[1] + .7 * step, .004));
        if (node.kids.some(k => near(nodes[k].p, p) < (.35 * step) ** 2)) continue;
        node.kids.push(nodes.length);
        nodes.push({p, parent: n, dir: unit(plus(p, times(node.p, -1))), kids: []});
      }
      if (nodes.length === from) break;
      measure(from);
    }
    for (let t = 0; t < T; t++) if (reached[t] < 0) reached[t] = nearest[t];

    // Pipe model: a stem is as thick as the foliage it carries.
    const load = new Float64Array(nodes.length);
    reached.forEach((n, i) => { load[n] += groups[i].members.length; });
    for (let n = nodes.length - 1; n >= 0; n--) if (nodes[n].parent >= 0) load[nodes[n].parent] += load[n];
    const live = n => load[n] > 0;
    for (const node of nodes) node.kids = node.kids.filter(live);

    // Smooth the stems into flowing curves; the points in the soil stay put.
    for (let pass = 0; pass < 4; pass++) {
      const moved = nodes.map((node, n) => {
        if (node.parent < 0 || node.kids.length !== 1) return node.p;
        return plus(times(node.p, .5), times(plus(nodes[node.parent].p, nodes[node.kids[0]].p), .25));
      });
      nodes.forEach((node, n) => { node.p = moved[n]; });
    }

    // Carry a common node out to each pair, then give each blade its own
    // curved petiole. End the stalk at the actual base of the measured outline.
    const list = [];
    groups.forEach((group, i) => {
      const trunk = nodes[reached[i]].p, joint = group.world;
      const gap = Math.sqrt(near(trunk, joint));
      if (gap > 1e-6) {
        const bend = plus(between(trunk, joint, .5), [0, .13 * gap, 0]);
        list.push({pts: [trunk, bend, joint], radii: [.0016,.0014,.0011], r: .0014});
      }
      for (const index of group.members) {
        const leaf = blades[index], base = leaf.ribs[0][1];
        const distance = Math.sqrt(near(joint, base));
        const control = plus(between(joint, base, .5), [0, .32 * distance, 0]);
        leaf.petiole = [0, .25, .5, .75, 1].map(t =>
          between(between(joint, control, t), between(control, base, t), t));
      }
    });

    // Chains of nodes become stems; at a fork the heavier branch continues.
    const thickness = n => clamp(.001 + .00062 * Math.sqrt(load[n]), .001, .0058);
    const walk = (n, chain) => {
      for (;;) {
        chain.push(n);
        const kids = nodes[n].kids.sort((a, b) => load[b] - load[a]);
        if (!kids.length) break;
        for (const other of kids.slice(1)) walk(other, [n]);
        n = kids[0];
      }
      if (chain.length > 1) {
        const radii = chain.map(thickness);
        list.push({pts: chain.map(k => nodes[k].p), radii, r: radii.reduce((a, b) => a + b, 0) / radii.length});
      }
    };
    nodes.forEach((node, n) => { if (node.parent < 0 && live(n)) walk(n, []); });
    return list;
  }

  // The surface of one leaf. u runs from the base (0) to the tip (1), k across
  // from one edge (-1) over the midrib (0) to the other edge (1). Basil leaves
  // are ovate with a pointed tip, folded along the midrib, with edges rolled
  // slightly down, a gentle arch that droops towards the tip and a little twist.
  function leafPoint(s, u, k) {
    const w = s.half * Math.max(0, Math.sin(pi * u ** .62)) ** .9;
    const across = k * w;
    const lift = s.fold * Math.abs(across) * (1 - .45 * u) - s.curl * w * k ** 4;
    const spine = s.arch * s.len * Math.sin(pi * u) - s.droop * s.len * u * u;
    const ripple = .012 * s.len * Math.sin(u * 11 + k * 2.5 + s.wave) * Math.abs(k);
    const a = s.twist * u, c = Math.cos(a), sn = Math.sin(a);
    const centre = plus(s.start, times(s.forward, u * s.len));
    const curvature = plus(times(s.side, across * c - lift * sn),
      times(s.up, spine + across * sn + lift * c + ripple));
    const trace = s.trace;
    const pos = u * (trace.profile.length - 1);
    const j = Math.min(Math.floor(pos), trace.profile.length - 2);
    const lo = mix(trace.profile[j][0], trace.profile[j + 1][0], pos - j);
    const hi = mix(trace.profile[j][1], trace.profile[j + 1][1], pos - j);
    const offset = mix(lo, hi, (k + 1) / 2);
    const depth = trace.edgeDepth * k * Math.sin(pi * u) + dot(curvature, trace.toward);
    return plus(centre, plus(times(trace.side, offset), times(trace.toward, depth)));
  }

  // One basil leaf starting at `start` along `forward`; its upper side turns
  // towards `facing`.
  function blade(start, {forward, len, half, facing, rand, young = 0, trace}) {
    let up = plus(facing, times(forward, -dot(facing, forward)));
    if (Math.hypot(...up) < 1e-3) up = cross(forward, Math.abs(forward[0]) < .9 ? [1, 0, 0] : [0, 0, 1]);
    up = unit(up);
    const roll = (rand() - .5) * .5;
    let side = cross(forward, up);
    [side, up] = [plus(times(side, Math.cos(roll)), times(up, Math.sin(roll))),
      plus(times(up, Math.cos(roll)), times(side, -Math.sin(roll)))];

    const shape = {
      start, forward, side, up, len, half, young, trace,
      fold: (.2 + .22 * rand()) * (1 + .8 * young),
      curl: (.08 + .12 * rand()) * (1 - .6 * young),
      arch: .04 + .06 * rand(),
      droop: (.08 + .24 * rand()) * (1 - .7 * young),
      twist: (rand() - .5) * .7,
      wave: rand() * 6
    };
    const rows = trace.profile.length;
    const ribs = Array.from({length: rows}, (_, j) => [-1, 0, 1].map(k => leafPoint(shape, j / (rows - 1), k)));
    const base = ribs[0][1];
    const node = plus(base, plus(times(forward, -.24 * len), times(up, -.05 * len)));
    return {
      ribs, len, shape, petiole: [node, between(node, base, .5), base],
      normals: [unit(plus(up, times(side, shape.fold))), unit(plus(up, times(side, -shape.fold)))]
    };
  }

  function stroke(g, pts, ink, thickness) {
    g.beginPath();
    g.moveTo(...pts[0].slice(0, 2));
    for (const p of pts.slice(1)) g.lineTo(p[0], p[1]);
    g.strokeStyle = ink;
    g.lineWidth = thickness;
    g.stroke();
  }

  // Draws a projected leaf. Each half is shaded from the midrib (where light
  // catches the fold) to the edge (curling away), with a faint darker rim.
  function drawLeaf(g, ribs, look) {
    const last = ribs.length - 1, mid = last >> 1, vein = ribs.map(r => r[1]);

    function edge(points) {
      for (let k = 1; k < points.length - 1; k++) {
        const p = points[k], q = points[k + 1];
        g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      }
      const p = points.at(-1);
      g.lineTo(p[0], p[1]);
    }

    for (const [side, tone] of [[0, look.left], [2, look.right]]) {
      const from = vein[mid], to = ribs[mid][side];
      const shade = g.createLinearGradient(from[0], from[1], to[0] + .01, to[1]);
      shade.addColorStop(0, tone[0]);
      shade.addColorStop(.4, tone[1]);
      shade.addColorStop(1, tone[2]);
      g.beginPath();
      g.moveTo(vein[0][0], vein[0][1]);
      edge(ribs.map(r => r[side]));
      edge(vein.slice().reverse());
      g.closePath();
      g.fillStyle = shade;
      g.fill();
    }

    const length = Math.hypot(vein[last][0] - vein[0][0], vein[last][1] - vein[0][1]);
    g.globalAlpha = .55;
    if (length > 22) {
      for (const u of [.25, .45, .65]) {
        const j = Math.round(u * last), k = Math.min(last, j + 2);
        for (const side of [0, 2]) {
          stroke(g, [vein[j], between(ribs[k][1], ribs[k][side], .65)], look.vein, look.width * .35);
        }
      }
    }
    if (length > 8) stroke(g, vein.slice(0, last), look.vein, look.width * .6);

    g.globalAlpha = .35;
    g.beginPath();
    g.moveTo(vein[0][0], vein[0][1]);
    edge(ribs.map(r => r[0]));
    edge(ribs.map(r => r[2]).reverse());
    g.closePath();
    g.strokeStyle = look.ink;
    g.lineWidth = look.width * .6;
    g.stroke();
    g.globalAlpha = 1;
  }

  // Three gradient stops for one leaf half: gloss at the midrib, body, darker edge.
  function tones(rgb, light, gloss = 0) {
    return [
      color(between(rgb, [236, 244, 206], gloss), light * 1.04),
      color(rgb, light),
      color(rgb, light * .8)
    ];
  }

  // Pot shape traced from the capture: tapered body, three grooves, a tall rim
  // band and a saucer. Each entry is [radius, height, light] in rim units.
  function potShapes() {
    const body = y => mix(.68, .935, (y + .93) / .685);
    const pot = [[body(-.965), -.965, 1]];
    for (const g of [-.47, -.44, -.41]) {
      pot.push([body(g - .012), g - .012, 1], [body(g) - .012, g, .55], [body(g + .012), g + .012, 1.25]);
    }
    pot.push([.935, -.245, 1], [.98, -.24, .8], [1, 0, 1.08], [.95, 0, 1.35]);
    const saucer = [[1.08, -1, 1], [1.17, -.875, 1.05], [1.13, -.87, 1.3], [1.07, -.965, .7], [body(-.965), -.965, .8]];
    return [pot, saucer];
  }

  // ---------------------------------------------------------------------------
  // WebGL renderer: real 3D meshes with lighting, leaf-on-leaf shadows, gloss,
  // light shining through leaves and fine veins. Drawn into an offscreen canvas
  // and copied onto #plant, so the page itself does not change. Browsers
  // without WebGL2 keep the canvas drawing further below.
  const GL = {failed: false, dirty: true};
  const LAYOUT = ['aPos', 'aNormal', 'aColor', 'aUv', 'aKind', 'aAo'], SIZES = [3, 3, 3, 2, 1, 1], STRIDE = 13;

  const VERTEX = `#version 300 es
    in vec3 aPos; in vec3 aNormal; in vec3 aColor; in vec2 aUv; in float aKind; in float aAo;
    uniform mat4 uView, uLight; uniform float uGrowth; uniform vec3 uSun;
    uniform vec4 uPhotoX, uPhotoY; out vec2 vPhoto;
    out vec3 vPos, vNormal, vColor; out vec2 vUv; out float vKind, vAo; out vec4 vLight;
    void main() {
      vec3 p = aKind < 1.5 ? aPos * uGrowth : aPos;   // the plant grows, the pot does not
      vPhoto = vec2(dot(uPhotoX, vec4(aPos,1.)), dot(uPhotoY,vec4(aPos,1.)));
      vPos = p; vNormal = aNormal; vColor = aColor; vUv = aUv; vKind = aKind; vAo = aAo;
      // Shift the shadow lookup off the surface, towards the light (leaves are two-sided).
      vec3 n = dot(aNormal, uSun) < 0. ? -aNormal : aNormal;
      vLight = uLight * vec4(p + n * .0025, 1.0);
      gl_Position = uView * vec4(p, 1.0);
    }`;

  const FRAGMENT = `#version 300 es
    precision highp float; precision highp sampler2DShadow;
    in vec3 vPos, vNormal, vColor; in vec2 vUv; in float vKind, vAo; in vec4 vLight;
    uniform vec3 uSun, uEye; uniform sampler2DShadow uShadow; uniform float uTexel, uRim, uGround;
    in vec2 vPhoto; uniform sampler2D uPhoto; uniform float uHasPhoto; uniform vec3 uCaptureEye;
    out vec4 outColor;
    const vec2 DISK[12] = vec2[](vec2(-.326,-.406), vec2(-.840,-.074), vec2(-.696,.457), vec2(-.203,.621),
      vec2(.962,-.195), vec2(.473,-.480), vec2(.519,.767), vec2(.185,-.893), vec2(.507,.064),
      vec2(.896,.412), vec2(-.322,-.933), vec2(-.792,-.598));
    vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    float shadow(float soft) {
      vec3 c = vLight.xyz / vLight.w * .5 + .5;
      if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return 1.;
      float s = 0.;
      for (int i = 0; i < 12; i++) s += texture(uShadow, vec3(c.xy + DISK[i] * uTexel * soft, c.z - .0008));
      return s / 12.;
    }
    // The room the plant stands in: a bright wall, a ceiling lamp, a wooden table.
    vec3 room(vec3 r) {
      vec3 c = mix(vec3(.26, .17, .10), vec3(.74, .75, .72), smoothstep(-.22, .12, r.y));
      c = mix(c, vec3(.95, .95, .92), smoothstep(.45, .92, r.y));
      return c + vec3(2.2, 2.15, 2.) * pow(max(dot(r, normalize(vec3(-.35, .62, .7))), 0.), 24.);
    }
    // Basil leaves bulge between their side veins.
    float quilt(vec2 uv) {
      float u = uv.x, v = abs(uv.y), t = u * 6.5 - v * 2.4;
      return sin(fract(t) * 3.14159) * smoothstep(.05, .22, v) * smoothstep(1., .7, v) * smoothstep(.02, .12, u) * smoothstep(1., .85, u);
    }
    vec3 aces(vec3 x) { return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }

    void main() {
      if (vKind > 3.5) {
        if (uGround <= 0.) discard;
        // The table only receives the plant's shadow and a soft contact shadow.
        float r = length(vPos.xz);
        float a = .32 * (1. - shadow(5.)) + .42 * smoothstep(1.55 * uRim, 1.05 * uRim, r);
        a *= smoothstep(uGround, .55 * uGround, r);
        outColor = vec4(vec3(.06, .07, .05) * a, a);
        return;
      }
      vec3 N = normalize(vNormal), V = normalize(uEye), L = normalize(uSun);
      bool under = dot(N, V) < 0.;
      if (under) N = -N;
      vec3 base = linear(vColor) * (vKind < 1.5 ? .78 : 1.);
      float ao = vAo, sh = shadow(2.5);
      vec3 colour;
      if (vKind < .5) {
        float u = vUv.x, v = abs(vUv.y);
        // Fine bumps between the veins, from the surface gradient of the quilt pattern.
        float detail = 1. - smoothstep(.18, .42, fwidth(vUv.x * 6.5 - abs(vUv.y) * 2.4));
        float h = quilt(vUv) * detail;
        vec3 dx = dFdx(vPos), dy = dFdy(vPos), r1 = cross(dy, N), r2 = cross(N, dx);
        float det = dot(dx, r1);
        vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
        N = normalize(abs(det) * N - .0009 * grad);
        // Colour: mottled, pale midrib and veins, slightly darker towards the rim.
        base *= .93 + .14 * noise(vUv * vec2(7., 3.) + vColor.rg * 61.);
        float midrib = smoothstep(.07, .0, v) * (1. - .55 * u);
        float vein = detail * smoothstep(.8, .97, 1. - abs(fract(u * 6.5 - v * 2.4) - .5) * 2.) * smoothstep(.06, .16, v) * smoothstep(.85, .5, v);
        base = mix(base, base * vec3(1.28, 1.24, 1.05) + .01, max(midrib, .3 * vein) * (under ? .9 : .55));
        base *= mix(1., .86, smoothstep(.72, 1., v)) * (1. - .12 * h);
        if (under) base = mix(base, linear(vec3(.62, .69, .55)), .32);
        float NL = dot(N, L), NV = max(dot(N, V), 0.);
        vec3 H = normalize(L + V);
        float fresnel = .04 + .96 * pow(1. - NV, 5.);
        vec3 sky = mix(vec3(.30, .25, .18), vec3(.62, .66, .64), N.y * .5 + .5);
        vec3 lit = base * (sky * ao * .9 + vec3(1.05, 1.02, .95) * max(NL, 0.) * sh * 1.55);
        vec3 through = base * vec3(1.15, 1.3, .55) * max(-NL, 0.) * (.25 + .75 * sh) * .85;
        float gloss = under ? .05 : 1.;
        vec3 spec = vec3(1., .99, .95) * (pow(max(dot(N, H), 0.), 70.) * .3 + pow(max(dot(N, H), 0.), 12.) * .03) * sh * gloss;
        vec3 sheen = room(reflect(-V, N)) * fresnel * .2 * ao * gloss;
        colour = lit + through + spec + sheen;
      } else if (vKind < 1.5) {
        // Stems: matte green with a soft highlight along them.
        base *= .9 + .15 * noise(vPos.xy * 700.);
        float NL = max(dot(N, L), 0.);
        vec3 sky = mix(vec3(.30, .25, .18), vec3(.62, .66, .64), N.y * .5 + .5);
        colour = base * (sky * .95 + vec3(1.05, 1.02, .95) * NL * sh * 1.4 + vec3(.25, .3, .1) * max(-dot(N, L), 0.))
               + vec3(.9) * pow(max(dot(N, normalize(L + V)), 0.), 24.) * .12 * sh;
      } else if (vKind < 2.5) {
        // Black plastic pot: little diffuse light, the room reflected in it.
        float NV = max(dot(N, V), 0.);
        float fresnel = .045 + .955 * pow(1. - NV, 5.);
        vec3 r = reflect(-V, N);
        vec3 env = mix(room(r), vec3(dot(room(r), vec3(.33))), .75);
        vec3 sky = mix(vec3(.2, .16, .12), vec3(.5, .52, .5), N.y * .5 + .5);
        colour = base * (sky + max(dot(N, L), 0.) * sh * 1.2) + env * mix(.05, .55, fresnel) * mix(.55, 1., sh)
               + vec3(1.) * pow(max(dot(N, normalize(L + V)), 0.), 90.) * .5 * sh;
        colour *= .82 + .18 * ao;
      } else {
        base *= .5 + .8 * noise(vPos.xz * 260.) * noise(vPos.zx * 61.);
        colour = base * (.45 + .8 * max(dot(N, L), 0.) * sh);
      }
      colour = aces(colour * 1.05);
      vec3 display = pow(colour, vec3(1. / 2.2));
      if (vKind < .5 && uHasPhoto > .5) {
        vec4 photo = texture(uPhoto, vPhoto);
        float front = clamp(dot(uEye,uCaptureEye), 0., 1.);
        float weight = (.26 + .69 * front * front) * smoothstep(.55, .97, photo.a);
        display = mix(display, photo.rgb, weight);
      }
      outColor = vec4(display, 1.);
    }`;

  const DEPTH_VERTEX = `#version 300 es
    in vec3 aPos; in float aKind; uniform mat4 uLight; uniform float uGrowth;
    void main() {
      gl_Position = aKind > 3.5 ? vec4(2., 2., 2., 1.) : uLight * vec4(aKind < 1.5 ? aPos * uGrowth : aPos, 1.0);
    }`;
  const DEPTH_FRAGMENT = `#version 300 es
    precision mediump float; void main() {}`;

  function setupGL() {
    const surface = document.createElement('canvas');
    const gl = surface.getContext('webgl2', {antialias: true, premultipliedAlpha: true, alpha: true});
    if (!gl) throw Error('WebGL2 unavailable');
    const program = (vs, fs) => {
      const p = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, source);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      }
      LAYOUT.forEach((name, i) => gl.bindAttribLocation(p, i, name));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      return p;
    };
    const size = 2048, depth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) {
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    Object.assign(GL, {surface, gl, size, depth, frame,
      main: program(VERTEX, FRAGMENT), shadow: program(DEPTH_VERTEX, DEPTH_FRAGMENT),
      vao: gl.createVertexArray(), vertices: gl.createBuffer(), indices: gl.createBuffer()});
  }

  // One interleaved vertex list: position, normal, sRGB colour, uv, kind, ambient.
  // Kinds: 0 leaf, 1 stem, 2 pot, 3 soil, 4 table (shadow only).
  function buildMeshes() {
    const data = [], index = [];
    const vertex = (p, n, c, uv, kind, ao) => {
      data.push(...p, ...n, ...c, ...uv, kind, ao);
      return data.length / STRIDE - 1;
    };
    const grid = (rows, cols, at) => {
      const first = data.length / STRIDE;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) at(j, i);
      for (let j = 0; j + 1 < rows; j++) for (let i = 0; i + 1 < cols; i++) {
        const a = first + j * cols + i;
        index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
      }
    };

    // Leaves: the curved, folded blade from leafPoint, darker near the stalk.
    for (const leaf of blades) {
      const s = leaf.shape, rows = s.trace.profile.length, cols = 9;
      const rgb = leaf.rgb.map(v => clamp(v / 255, 0, 1));
      const surface = Array.from({length: rows}, (_, j) => Array.from({length: cols},
        (_, i) => leafPoint(s, j / (rows - 1), 2 * i / (cols - 1) - 1)));
      grid(rows, cols, (j, i) => {
        const u = j / (rows - 1), k = 2 * i / (cols - 1) - 1;
        const du = plus(surface[Math.min(j + 1, rows - 1)][i], times(surface[Math.max(0, j - 1)][i], -1));
        const dk = plus(surface[j][Math.min(i + 1, cols - 1)], times(surface[j][Math.max(0, i - 1)], -1));
        let n = cross(du, dk);
        n = Math.hypot(...n) < 1e-12 ? s.up : unit(n);
        if (dot(n, s.up) < 0) n = times(n, -1);
        vertex(surface[j][i], n, rgb, [u, k], 0, leaf.ao * (.8 + .2 * Math.min(1, u * 1.6)));
      });
    }

    // Stems and leaf stalks: round tubes that taper with the load they carry.
    const tubeMesh = (pts, radii, colour, ao = 1) => {
      const sides = 7;
      grid(pts.length, sides + 1, (j, i) => {
        const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)];
        const along = unit(plus(b, times(a, -1)));
        const across = unit(cross(along, Math.abs(along[1]) < .9 ? [0, 1, 0] : [1, 0, 0]));
        const other = cross(along, across), angle = i / sides * 2 * pi;
        const n = plus(times(across, Math.cos(angle)), times(other, Math.sin(angle)));
        vertex(plus(pts[j], times(n, radii[j])), n, colour, [j / pts.length, i / sides], 1, ao);
      });
    };
    for (const shoot of shoots) tubeMesh(shoot.pts, shoot.radii || shoot.pts.map(() => shoot.r), [.56, .66, .37]);
    for (const leaf of blades) {
      const r = clamp(.022 * leaf.len, .0005, .0013);
      tubeMesh(leaf.petiole, leaf.petiole.map((_, j, all) => r * (1 - .3 * j / (all.length - 1))),
        leaf.rgb.map(v => clamp(v / 255 * 1.12, 0, 1)), leaf.ao);
    }

    // Pot, saucer and soil: surfaces of revolution from the traced profile.
    const sides = 96, potRgb = potColor.map(v => clamp(v / 255, 0, 1));
    for (const shape of potShapes()) {
      for (let j = 1; j < shape.length; j++) {
        const [r0, y0] = shape[j - 1], [r1, y1, light] = shape[j];
        const a = [r0 * radius, y0 * potHeight], b = [r1 * radius, y1 * potHeight];
        const slope = unit([b[1] - a[1], -(b[0] - a[0])]);
        const tint = potRgb.map(v => v * (.85 + .15 * light));
        grid(2, sides + 1, (row, i) => {
          const [r, y] = row ? b : a, angle = i / sides * 2 * pi;
          const c = Math.cos(angle), s = Math.sin(angle);
          vertex([r * c, y, r * s], [slope[0] * c, slope[1], slope[0] * s], tint, [0, 0], 2, clamp(light, .5, 1));
        });
      }
    }
    const disc = (y, r, colour, kind) => {
      const centre = vertex([0, y, 0], [0, 1, 0], colour, [0, 0], kind, 1);
      for (let i = 0; i <= sides; i++) {
        const angle = i / sides * 2 * pi;
        vertex([r * Math.cos(angle), y, r * Math.sin(angle)], [0, 1, 0], colour, [0, 0], kind, 1);
        if (i) index.push(centre, centre + i, centre + i + 1);
      }
    };
    disc(-.012, .94 * radius, [.30, .23, .17], 3);

    const gl = GL.gl;
    gl.bindVertexArray(GL.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, GL.vertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    let offset = 0;
    SIZES.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, offset * 4);
      offset += n;
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, GL.indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    GL.count = index.length;
    GL.dirty = false;
  }

  // Draws the scene with the same camera as the canvas renderer. Returns false
  // when WebGL2 is unavailable, so the caller can fall back.
  function renderGL(view) {
    if (GL.failed) return false;
    try {
      if (!GL.gl) setupGL();
      if (GL.dirty) buildMeshes();
    } catch (error) {
      GL.failed = true;
      console.warn('BioBox: 3D rendering unavailable, using the drawing view.', error);
      return false;
    }
    const {w, h, dpr, scale, cy, sy, cp, sp, cr, sr} = view, gl = GL.gl;
    const depthRange = span * 3;
    const clip = ([x, y, z]) => {
      const right = x * cy + z * sy, depth = z * cy - x * sy, up = y - midY;
      const down = depth * sp - up * cp, toward = up * sp + depth * cp;
      return [(right * cr - down * sr) * scale / (w / 2), -(right * sr + down * cr) * scale / (h / 2), -toward / depthRange];
    };
    const matrix = map => {
      const o = map([0, 0, 0]), cols = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(e => map(e).map((v, i) => v - o[i]));
      return new Float32Array([...cols[0], 0, ...cols[1], 0, ...cols[2], 0, ...o, 1]);
    };
    // Grow light fixed above the plant, slightly to the front left.
    const sun = unit([-.32, 1, .62]);
    const lightRight = unit(cross([0, 0, 1], sun)), lightUp = cross(sun, lightRight);
    const reach = span * 2.1, centre = [0, midY, 0];
    const light = matrix(p => {
      const d = plus(p, times(centre, -1));
      return [dot(d, lightRight) / reach, dot(d, lightUp) / reach, -dot(d, sun) / reach];
    });

    const width = Math.round(w * dpr), height = Math.round(h * dpr);
    if (GL.surface.width !== width || GL.surface.height !== height) {
      GL.surface.width = width;
      GL.surface.height = height;
    }
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(GL.vao);

    gl.bindFramebuffer(gl.FRAMEBUFFER, GL.frame);
    gl.viewport(0, 0, GL.size, GL.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(GL.shadow);
    gl.uniformMatrix4fv(gl.getUniformLocation(GL.shadow, 'uLight'), false, light);
    gl.uniform1f(gl.getUniformLocation(GL.shadow, 'uGrowth'), size);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    gl.drawElements(gl.TRIANGLES, GL.count, gl.UNSIGNED_INT, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const p = GL.main, at = name => gl.getUniformLocation(p, name);
    gl.useProgram(p);
    gl.uniformMatrix4fv(at('uView'), false, matrix(clip));
    gl.uniformMatrix4fv(at('uLight'), false, light);
    gl.uniform1f(at('uGrowth'), size);
    gl.uniform3fv(at('uSun'), sun);
    gl.uniform3fv(at('uEye'), [-sy * cp, sp, cy * cp]);
    gl.uniform1f(at('uTexel'), 1 / GL.size);
    gl.uniform1f(at('uRim'), radius);
    gl.uniform1f(at('uGround'), pitch >= 0 ? 3.2 * radius : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, GL.depth);
    gl.uniform1i(at('uShadow'), 0);
    gl.activeTexture(gl.TEXTURE1);
    if (!GL.photoTexture) {
      GL.photoTexture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, GL.photoTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    } else gl.bindTexture(gl.TEXTURE_2D, GL.photoTexture);
    if (capturePhoto && GL.photoSource !== capturePhoto) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, capturePhoto);
      GL.photoSource = capturePhoto;
    }
    gl.uniform1i(at('uPhoto'), 1);
    gl.uniform1f(at('uHasPhoto'), capturePhoto ? 1 : 0);
    if (capturePhoto) {
      gl.uniform4fv(at('uPhotoX'), captureBasis.x);
      gl.uniform4fv(at('uPhotoY'), captureBasis.y);
      gl.uniform3fv(at('uCaptureEye'), [0, Math.sin(homePitch), Math.cos(homePitch)]);
    }
    gl.drawElements(gl.TRIANGLES, GL.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(GL.surface, 0, 0);
    ctx.restore();
    return true;
  }

  function currentCamera() {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    function view([x, y, z]) {
      const right = x * cy + z * sy, depth = z * cy - x * sy;
      return [right, y * cp - depth * sp, y * sp + depth * cp];
    }
    function project(point) {
      const [right, up, depth] = view(point);
      return [right * cr + up * sr, right * sr - up * cr, depth];
    }
    return {cy, sy, cp, sp, cr, sr, view, project};
  }

  const leafLight = unit([-.35, .8, .55]);

  function leafAppearance(leaf, view, line) {
    const [left, right] = leaf.normals.map(n => {
      let v = view(n);
      const under = v[2] < 0;
      if (under) v = times(v, -1);
      const d = Math.max(0, dot(v, leafLight));
      const light = (.8 + .34 * d) * leaf.ao;
      return tones(under ? leaf.under : leaf.rgb, light, under ? 0 : .35 * d ** 3);
    });
    return {
      left, right, width: line,
      ink: color(leaf.rgb, .55 * leaf.ao), vein: color(leaf.rgb, 1.15 * leaf.ao)
    };
  }

  // Fit each photographed half-blade to its projected base, tip and edge.
  // Clip before painting so colour never bridges the spaces between leaves.
  function paintPhoto(leaf, ribs, weight) {
    if (!capturePhoto || weight < .02) return;
    const last = ribs.length - 1;
    if (!leaf.photoRibs) {
      const uv = p => [captureBasis.x, captureBasis.y].map((row, i) =>
        (dot(row,p) + row[3]) * (i ? capturePhoto.naturalHeight : capturePhoto.naturalWidth));
      leaf.photoRibs = leaf.ribs.map(row => row.map(uv));
    }
    const source = leaf.photoRibs, mid = last >> 1;
    for (const side of [0, 2]) {
      const [a, b, c] = [source[0][1], source[last][1], source[mid][side]];
      const [p, q, r] = [ribs[0][1], ribs[last][1], ribs[mid][side]];
      const bx = b[0]-a[0], by = b[1]-a[1], cx = c[0]-a[0], cy = c[1]-a[1];
      const det = bx*cy-by*cx;
      if (Math.abs(det) < .01) continue;
      const dx = q[0]-p[0], dy = q[1]-p[1], ex = r[0]-p[0], ey = r[1]-p[1];
      const xx = (dx*cy-ex*by)/det, xy = (ex*bx-dx*cx)/det;
      const yx = (dy*cy-ey*by)/det, yy = (ey*bx-dy*cx)/det;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p[0],p[1]);
      for (const rib of ribs) ctx.lineTo(rib[side][0],rib[side][1]);
      for (let j=last;j>=0;j--) ctx.lineTo(ribs[j][1][0],ribs[j][1][1]);
      ctx.clip();
      ctx.transform(xx,yx,xy,yy,p[0]-xx*a[0]-xy*a[1],p[1]-yx*a[0]-yy*a[1]);
      ctx.globalAlpha = weight;
      ctx.drawImage(capturePhoto,0,0);
      ctx.restore();
    }
  }

  function paint() {
    queued = false;
    if (!blades.length || canvas.hidden) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = ctx.lineJoin = 'round';

    const t = clamp((performance.now() - started) / 380, 0, 1);
    size = mix(startSize, goal, t * t * (3 - 2 * t));
    const scale = Math.min(w * .47, h * .44) * zoom / span;
    const camera = currentCamera();

    function project([x, y, z], growth = 1) {
      const [right, down, depth] = camera.project([x * growth, y * growth - midY, z * growth]);
      return [w / 2 + right * scale, h / 2 + down * scale, depth];
    }

    const queue = [];
    const add = (pts, draw) => queue.push({
      z: pts.reduce((sum, p) => sum + p[2], 0) / pts.length, draw
    });
    const ring = (r, y, k) => project([r * Math.cos(k * pi / 24), y, r * Math.sin(k * pi / 24)]);

    function fill(pts, ink) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
      ctx.closePath();
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = .45;
      ctx.stroke();
    }

    if (pitch < 0) {
      const base = Array.from({length: 48}, (_, k) => ring(1.08 * radius, -potHeight, k));
      add(base, () => fill(base, color(potColor, .67)));
    }

    if (renderGL({w, h, dpr, scale, ...camera})) {
      if (t < 1 && size !== goal) redraw();
      return;
    }

    const [pot, saucer] = potShapes();
    const soil = project([0, -.012, 0]);

    for (let k = 0; k < 48; k++) {
      const surface = [soil, ring(.94 * radius, -.012, k), ring(.94 * radius, -.012, k + 1)];
      add(surface, () => fill(surface, '#514134'));
      const facing = Math.cos(k * pi / 24 + yaw + .8);
      const sheen = .2 * Math.max(0, facing) ** 6;

      for (const shape of [pot, saucer]) {
        for (let j = 1; j < shape.length; j++) {
          const [r, y] = shape[j - 1], [rr, yy, light] = shape[j];
          const pts = [
            ring(r * radius, y * potHeight, k), ring(r * radius, y * potHeight, k + 1),
            ring(rr * radius, yy * potHeight, k + 1), ring(rr * radius, yy * potHeight, k)
          ];
          const ink = between(potColor.map(v => v * (.82 + .3 * facing) * light), [150, 152, 158], sheen);
          add(pts, () => fill(pts, color(ink)));
        }
      }
    }

    const line = clamp(scale * .0016, .5, 1.5);

    // A stem: a body stroke with a thin light streak, so it reads as round.
    function tube(pts, width) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
      ctx.strokeStyle = '#86a35a';
      ctx.lineWidth = width;
      ctx.stroke();
      if (width > 2) {
        ctx.strokeStyle = 'rgba(214,232,170,.55)';
        ctx.lineWidth = width * .3;
        ctx.stroke();
      }
    }

    // Stems and leaf stalks sit just behind the foliage: they show through the
    // gaps between leaves, as in the photo, instead of crossing over them.
    const behind = (pts, draw) => queue.push({z: pts.reduce((sum, p) => sum + p[2], 0) / pts.length - .08 * span, draw});
    for (const shoot of shoots) {
      const pts = shoot.pts.map(p => project(p, size));
      behind(pts, () => tube(pts, Math.max(.9, 2 * shoot.r * scale * size)));
    }

    // Each leaf half is lit by a fixed light from the upper left; lit halves get
    // a soft gloss, leaves deep inside the bush are darker.
    const alignment = Math.max(0, camera.sp * Math.sin(homePitch) + camera.cp * camera.cy * Math.cos(homePitch));
    const photoWeight = .26 + .69 * alignment ** 2;
    for (const leaf of blades) {
      const ribs = leaf.ribs.map(r => r.map(p => project(p, size)));
      const stalk = leaf.petiole.map(p => project(p, size));
      const look = leafAppearance(leaf, camera.view, line);
      behind(stalk, () => tube(stalk, Math.max(.7, .0022 * scale * size)));
      add(ribs.map(r => r[1]), () => {
        drawLeaf(ctx, ribs, look);
        paintPhoto(leaf, ribs, photoWeight);
      });
    }

    queue.sort((a, b) => a.z - b.z).forEach(item => item.draw());
    if (t < 1 && size !== goal) redraw();
  }

  function redraw() {
    if (!queued) {
      queued = true;
      requestAnimationFrame(paint);
    }
  }

  function leafThumbnail(leaf, camera) {
    const tile = document.createElement('canvas');
    tile.width = 104;
    tile.height = 70;
    const ribs = leaf.ribs.map(row => row.map(camera.project));
    const points = ribs.flat();
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const scale = Math.min(88 / Math.max(.001, x1 - x0), 56 / Math.max(.001, y1 - y0));
    const framed = ribs.map(row => row.map(([x, y, z]) => [
      52 + (x - (x0 + x1) / 2) * scale, 35 + (y - (y0 + y1) / 2) * scale, z
    ]));
    const g = tile.getContext('2d');
    g.lineCap = g.lineJoin = 'round';
    drawLeaf(g, framed, leafAppearance(leaf, camera.view, 1.4));
    return tile;
  }

  let tileObserver;
  function setTray(open) {
    if (tray) tray.hidden = !open;
    canvas.hidden = open;
    toggle?.setAttribute('aria-pressed', String(open));
    if (id('count-text')) id('count-text').textContent = open ? 'Back to plant' : countLabel;

    tileObserver?.disconnect();
    list?.replaceChildren();
    if (open && list) {
      const camera = currentCamera();
      // Large captures can contain thousands of blades. Allocate a drawing
      // surface only for tiles near the visible part of the list.
      const drawTile = item => {
        if (item.firstElementChild?.tagName === 'CANVAS') return;
        const leaf = blades[Number(item.dataset.index)];
        item.prepend(leafThumbnail(leaf, camera));
      };
      tileObserver = typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(entries => {
            for (const entry of entries) {
              if (entry.target.parentElement !== list) continue;
              if (entry.isIntersecting) drawTile(entry.target);
              else entry.target.querySelector('canvas')?.remove();
            }
          }, {root: tray, rootMargin: '150px'})
        : null;
      const items = document.createDocumentFragment();
      for (const index of blades.keys()) {
        const item = document.createElement('li');
        item.dataset.index = String(index);
        // Keep the grid stable as canvases enter and leave the viewport.
        item.style.gridTemplateRows = '53px auto';
        item.style.alignItems = 'end';
        const number = document.createElement('span');
        number.textContent = String(index + 1);
        number.style.gridRow = '2';
        item.replaceChildren(number);
        items.append(item);
        if (tileObserver) tileObserver.observe(item);
        else drawTile(item);
      }
      list.append(items);
    }
    redraw();
  }

  // Dashboard values are derived from the same capture as the existing renderer.
  const numberFormat = new Intl.NumberFormat('en-GB', {maximumFractionDigits: 2});
  const pixelFormat = new Intl.NumberFormat('en-GB', {maximumFractionDigits: 0});
  const format = (value, formatter = numberFormat) => Number.isFinite(value) ? formatter.format(value) : '—';
  const signedPercent = value => Number.isFinite(value) ? (value > 0 ? '+' : '') + numberFormat.format(value) + '%' : '—';
  const write = (name, value) => { const el = id(name); if (el) el.textContent = value; };

  function updateOverview() {
    const state = snapshot?.state || {};
    const growth = viewer.growth || {};
    const history = snapshot?.training || {};
    write('metric-area', format(state.leaf_pixels, pixelFormat));
    write('metric-health', format(state.health_score));
    write('metric-leaves', format(blades.length, pixelFormat));
    write('metric-rate', signedPercent(viewer.rate));
    write('source-image', viewer.latest.file_name || state.file_name || '—');
    const points = growth.points ?? history.points;
    const spanDays = growth.span_days ?? (Number.isFinite(history.span_hours) ? history.span_hours / 24 : null);
    write('projection-history', Number.isFinite(points) ? format(points) + ' photos' + (Number.isFinite(spanDays) ? ' / ' + format(spanDays) + ' days' : '') : '—');
    const max = Number(slider?.max || 0);
    write('projection-horizon', max > 0 ? max + (max === 1 ? ' day' : ' days') : 'Unavailable');
    const captureStatus = id('capture-status');
    if (captureStatus) {
      captureStatus.hidden = typeof state.fresh !== 'boolean';
      captureStatus.textContent = state.fresh ? 'Fresh capture' : 'Historical capture';
      captureStatus.classList.toggle('fresh', state.fresh === true);
    }
    const marks = id('day-marks');
    if (marks) {
      const days = max > 0 ? [...new Set([0, ...[1, 2, 3].map(i => Math.round(i * max / 4)), max])] : [0];
      marks.replaceChildren(...days.map(day => {
        const mark = document.createElement('span');
        mark.textContent = day ? 'Day +' + day : 'Day 0';
        mark.style.left = (max ? day / max * 100 : 0) + '%';
        return mark;
      }));
    }
  }

  function updateProjection(day, areaRatio) {
    write('view-day', day ? 'Day +' + day : 'Capture day');
    write('projection-day', day ? 'Day +' + day + ' · Estimated' : 'Day 0 · Observed');
    const pixels = snapshot?.state?.leaf_pixels;
    write('projection-area', Number.isFinite(pixels) ? pixelFormat.format(pixels * areaRatio) + ' px' : '—');
  }

  function updateDay() {
    const day = slider?.disabled ? 0 : Number(slider?.value || 0);
    const rate = viewer.rate;
    // The pipeline computes the percent change divided by elapsed days.
    const areaRatio = day ? 1 + day * rate / 100 : 1;
    goal = Math.sqrt(areaRatio);
    updateProjection(day, areaRatio);
    startSize = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? goal : size;
    started = performance.now();
    const text = id('day-text');
    if (text) {
      const percent = value => (value > 0 ? '+' : '') + value.toFixed(2) + '%';
      text.textContent = day
        ? 'Day +' + day + ' · projected leaf area ' + percent(day * rate)
        : 'Capture day';
      if (Number.isFinite(rate)) text.textContent += ' · ' + percent(rate) + '/day';
      if (slider?.disabled) text.textContent += ' · forecast unavailable';
    }
    redraw();
  }

  function home() {
    yaw = 0;
    pitch = homePitch;
    zoom = 1;
    drag = null;
    if (slider) slider.value = '0';
    size = 1;
    setTray(false);
    updateDay();
  }

  reset.onclick = home;
  canvas.ondblclick = home;
  if (slider) slider.oninput = updateDay;
  if (toggle && tray) toggle.onclick = () => setTray(tray.hidden);

  canvas.onpointerdown = e => {
    if (e.button !== 0 || drag) return;
    drag = [e.pointerId, e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
  };

  canvas.onpointermove = e => {
    if (drag?.[0] !== e.pointerId) return;
    yaw += (e.clientX - drag[1]) * .01;
    pitch = clamp(pitch + (e.clientY - drag[2]) * .009, -pi / 2, pi / 2);
    drag = [e.pointerId, e.clientX, e.clientY];
    redraw();
  };

  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (drag?.[0] === e.pointerId) drag = null;
  };

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    zoom = clamp(zoom * Math.exp(-e.deltaY * .001), .55, 2.5);
    redraw();
  }, {passive: false});

  canvas.onkeydown = e => {
    if (e.key === 'Home') home();
    else if (e.key === 'ArrowLeft') yaw -= .12;
    else if (e.key === 'ArrowRight') yaw += .12;
    else if (e.key === 'ArrowUp') pitch = Math.min(pi / 2, pitch + .08);
    else if (e.key === 'ArrowDown') pitch = Math.max(-pi / 2, pitch - .08);
    else return;
    e.preventDefault();
    redraw();
  };

  new ResizeObserver(redraw).observe(stage);

  function show(data) {
    snapshot = data;
    viewer = data?.viewer || data;
    if (!ctx || !viewer?.latest) throw Error('No 3D data is available for this capture.');
    makeModel(viewer.latest);
    GL.dirty = true;

    if (status) status.hidden = true;
    if (id('data-load')) id('data-load').hidden = true;
    if (slider) {
      const rate = viewer.rate, days = viewer.growth?.max_days;
      const valid = Number.isFinite(rate) && Number.isInteger(days) && days > 0;
      // Stop where the extrapolated area would reach zero.
      const positiveDays = rate < 0 ? Math.ceil(-100 / rate) - 1 : days;
      slider.max = String(valid ? Math.max(0, Math.min(days, positiveDays)) : 0);
      slider.disabled = Number(slider.max) < 1;
    }
    if (toggle) toggle.hidden = !tray;
    if (id('count-badge')) {
      id('count-badge').textContent = String(blades.length);
    }
    list?.replaceChildren();

    const date = new Date(viewer.latest.captured_at || NaN), time = id('capture-time');
    if (time) {
      time.hidden = !Number.isFinite(+date);
      if (!time.hidden) {
        time.dateTime = date.toISOString();
        time.textContent = date.toLocaleString('en-GB', {
          dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin'
        });
      }
    }
    reset.hidden = false;
    updateOverview();
    home();
  }

  function error(message) {
    if (status) {
      status.textContent = message;
      status.hidden = false;
    }
    if (id('data-load')) id('data-load').hidden = false;
  }

  const input = id('data-file');
  if (input) input.onchange = async () => {
    if (!input.files[0]) return;
    try {
      show(JSON.parse(await input.files[0].text()));
    } catch (e) {
      error(e.message);
    }
    input.value = '';
  };

  (async () => {
    const embedded = (id('biobox-snapshot') || id('digital-twin-data'))?.textContent.trim();
    try {
      if (location.protocol === 'file:') {
        if (!embedded) {
          throw Error('Choose digital_twin.json to open the saved capture.');
        }
        show(JSON.parse(embedded));
      } else {
        const response = await fetch('digital_twin.json', {cache: 'no-store'});
        if (!response.ok) throw Error('Could not load digital_twin.json.');
        show(await response.json());
      }
    } catch (e) {
      error(e.message);
    }
  })();
})();
