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
  reset.style.cssText = 'position:absolute;top:12px;left:12px;z-index:2;padding:8px 10px;border:1px solid #cbd9ce;border-radius:10px;background:#fbfdf9;color:#203328;font:600 13px system-ui;cursor:pointer';
  stage.append(reset);
  reset.hidden = true;

  let blades = [], shoots = [], viewer;
  let homePitch = 0, roll = 0, pitch = 0, yaw = 0;
  let radius, potHeight, potColor, midY, span, drag, zoom = 1, queued = false;
  let size = 1, startSize = 1, goal = 1, started = 0;

  // Reviewed against the February 8 source photo. Indices refer to its saved contours.
  const reviewedCapture = "3a04c26554c376fbd28ce0d372d6af01d797e0663bf71136a0427d417421ef81";
  const reviewedIndices = [
    0, 1, 2, 5, 6, 7, 8, 9, 11, 12, 13, 14, 16, 19,
    20, 22, 23, 26, 28, 29, 31, 32, 33, 35, 36, 37, 40, 44,
    45, 49, 51, 56, 57, 58, 62, 66, 67, 71, 75, 76, 78, 79,
    80, 88, 93, 96, 101, 102, 106, 113, 114, 117, 120, 121, 123, 126,
    128, 129, 130, 138, 140, 143, 150, 153, 155, 159, 163, 169, 171, 185,
    189, 196, 199, 206, 207, 211, 221, 224, 229, 230, 231, 232, 240, 245,
    251, 252, 254, 255, 259, 261, 266, 267, 268, 270, 271, 280, 282, 283,
    293, 296, 298, 310, 314, 326, 327, 328, 340,
  ];
  let material, maskPosition, loadVersion = 0;
  let countLabel, frameImage, showPhoto = false;
  const photoButton = document.createElement('button');
  photoButton.type = 'button';
  photoButton.style.cssText = reset.style.cssText + ';top:auto;bottom:12px';
  photoButton.hidden = true;
  stage.append(photoButton);

  function makeModel(record) {
    const cam = record.camera || {}, rim = cam.rim || {};
    const source = Array.isArray(record.leaves) ? record.leaves : [];
    const reviewed = record.capture_identity === reviewedCapture && source.length === 341;
    countLabel = reviewed ? 'Reviewed leaves' : record.count_estimated ? 'Leaf candidates' : 'Labelled leaves';
    const rows = (reviewed ? reviewedIndices.map(i => source[i]) : source).filter(s => pair(s.center) && pair(s.axis) &&
      Math.hypot(...s.axis) > 0 && Number.isFinite(s.length) && s.length > 0 &&
      Array.isArray(s.profile) && s.profile.length >= 3 && s.profile.every(pair));

    if (!rows.length && !record.canopy?.masked_png) throw Error('No usable leaf outlines were found in this capture.');

    homePitch = clamp(cam.elevation_deg ?? (record.view === 'top' ? 85 : 0), -90, 90) * rad;
    roll = (cam.roll_deg || 0) * rad;
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const cp = Math.cos(homePitch), sp = Math.sin(homePitch);
    const level = ([x, y]) => [x * cr + y * sr, -x * sr + y * cr];

    const projectEnds = rows.flatMap(s => [-0.5, 0.5].map(k =>
      level(s.center.map((v, i) => v + k * s.axis[i] * s.length))));
    const canopy = record.canopy;
    if (canopy?.masked_png) {
      const extent = Math.max(canopy.width_px, canopy.height_px);
      for (const x of [-.5, .5]) for (const y of [-.5, .5])
        projectEnds.push(level([x * canopy.width_px / extent, y * canopy.height_px / extent]));
    }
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

    // Anchor each surface to its own measured centre, axis and cross-sections.
    // Only depth and stem paths have to be inferred from this camera view.
    const fromView = (right, up, front) => [right, up * cp + front * sp, -up * sp + front * cp];
    maskPosition = (x, y, depth) => {
      const p = level([x, y]);
      return fromView(p[0] - origin[0], origin[1] - p[1], depth);
    };
    const rand = seeded(record.capture_identity || record.file_name || 'basil');
    blades = rows.map((row, i) => {
      const [x, y] = level(row.center);
      const axis = unit(level(row.axis));
      const right = x - origin[0], up = origin[1] - y;
      const edge = clamp((right - centerX) / halfWidth, -1, 1);
      const layer = 2 * (((i + .5) * .61803398875) % 1) - 1;
      const depth = halfWidth * .72 * Math.sqrt(1 - edge * edge) * layer;
      const shape = {
        center: fromView(right, up, depth),
        along: fromView(axis[0], -axis[1], .28 * layer),
        across: fromView(-axis[1], -axis[0], 0),
        up: fromView(0, 0, 1),
        profile: row.profile, len: row.length
      };
      const ribs = row.profile.map((_, j) =>
        [-1, 0, 1].map(k => leafPoint(shape, j / (row.profile.length - 1), k)));
      shape.start = ribs[0][1];
      const node = plus(shape.start, times(shape.along, -.16 * row.length));
      const rgb = row.rgb?.length === 3 ? row.rgb : [76, 119, 54];
      return {shape, ribs, len: row.length, rgb, under: between(rgb, [182, 198, 155], .22),
        ao: 1, normals: [shape.up, shape.up], source: row,
        petiole: [node, between(node, shape.start, .5), shape.start]};
    });
    shoots = record.canopy?.masked_png ? [] : growStems(blades, {low: origin[1] - low, high: origin[1] - high, rand});

    const points = blades.flatMap(l => l.ribs.flat()).concat(shoots.flatMap(s => s.pts));
    if (canopy?.masked_png) {
      const extent = Math.max(canopy.width_px, canopy.height_px);
      for (const x of [-.5, .5]) for (const y of [-.5, .5])
        points.push(maskPosition(x * canopy.width_px / extent, y * canopy.height_px / extent, 0));
    }
    const bottom = Math.min(-potHeight, ...points.map(p => p[1]));
    const top = Math.max(0, ...points.map(p => p[1]));
    midY = (top + bottom) / 2;
    span = Math.max(.1, ...points.map(p => Math.hypot(p[0], p[1] - midY, p[2])),
      Math.hypot(radius * 1.17, midY + potHeight), Math.hypot(radius, midY));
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

  // Space colonisation: stems start in the soil and repeatedly grow one short
  // step towards the leaf stalks closest to them, bending upwards and keeping
  // some of their previous direction. A stalk is reached when a stem passes
  // close by; the leaf is then hung on that point of the stem.
  function growStems(blades, {low, high, rand}) {
    const targets = blades.map(l => l.petiole[0]);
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
    reached.forEach(n => { load[n] += 1; });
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

    // Hang every leaf on the point of the stem that reached its stalk.
    blades.forEach((leaf, t) => {
      const at = nodes[reached[t]].p, start = leaf.shape.start;
      const gap = Math.sqrt(near(at, start));
      if (gap > 1.25 * leaf.len) return;   // a leaf whose stem is hidden keeps its own stalk
      const bend = plus(between(at, start, .5), [0, .18 * gap, 0]);
      leaf.petiole = [at, bend, start];
    });

    // Chains of nodes become stems; at a fork the heavier branch continues.
    const list = [];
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

  // The measured left and right edges keep their positions in the capture view.
  function leafPoint(shape, u, k) {
    const index = u * (shape.profile.length - 1);
    const [left, right] = between(shape.profile[Math.floor(index)],
      shape.profile[Math.ceil(index)], index % 1);
    const offset = mix(left, right, (k + 1) / 2);
    const fold = .12 * (right - left) * (1 - Math.abs(k));
    return plus(shape.center, plus(times(shape.along, (u - .5) * shape.len),
      plus(times(shape.across, offset), times(shape.up, fold))));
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
    out vec3 vPos, vNormal, vColor; out vec2 vUv; out float vKind, vAo; out vec4 vLight;
    void main() {
      vec3 p = aKind < 1.5 ? aPos * uGrowth : aPos;   // the plant grows, the pot does not
      vPos = p; vNormal = aNormal; vColor = aColor; vUv = aUv; vKind = aKind; vAo = aAo;
      // Shift the shadow lookup off the surface, towards the light (leaves are two-sided).
      vec3 n = dot(aNormal, uSun) < 0. ? -aNormal : aNormal;
      vLight = uLight * vec4(p + n * .0025, 1.0);
      gl_Position = uView * vec4(p, 1.0);
    }`;

  const FRAGMENT = `#version 300 es
    precision highp float; precision highp sampler2DShadow;
    in vec3 vPos, vNormal, vColor; in vec2 vUv; in float vKind, vAo; in vec4 vLight;
    uniform vec3 uSun, uEye; uniform sampler2DShadow uShadow; uniform float uTexel, uRim, uGround; uniform sampler2D uPhoto; uniform bool uTextured, uCaptureView;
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
      if (uTextured && uCaptureView && vKind > .5 && vKind < 1.5) discard;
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
      if (vKind < .5 && uTextured) {
        vec4 sampleColor = texture(uPhoto, vUv);
        if (sampleColor.a < .5) discard;
        // Keep the captured colour, adding soft surface lighting as the view turns.
        float diffuse = max(dot(N, L), 0.);
        float highlight = pow(max(dot(N, normalize(L + V)), 0.), 24.);
        vec3 lit = sampleColor.rgb * (.76 + .23 * diffuse + .10 * sh) + .045 * highlight * sh;
        outColor = vec4(clamp(lit, 0., 1.), 1.);
        return;
      }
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
      outColor = vec4(pow(colour, vec3(1. / 2.2)), 1.);
    }`;

  const DEPTH_VERTEX = `#version 300 es
    in vec3 aPos; in float aKind; in vec2 aUv; uniform mat4 uLight; uniform float uGrowth;
    out vec2 vUv; out float vKind;
    void main() {
      vUv = aUv; vKind = aKind;
      gl_Position = aKind > 3.5 ? vec4(2., 2., 2., 1.) : uLight * vec4(aKind < 1.5 ? aPos * uGrowth : aPos, 1.0);
    }`;
  const DEPTH_FRAGMENT = `#version 300 es
    precision mediump float;
    in vec2 vUv; in float vKind; uniform sampler2D uPhoto; uniform bool uTextured;
    void main() { if (uTextured && vKind < .5 && texture(uPhoto, vUv).a < .5) discard; }`;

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
    const photo = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, photo);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.activeTexture(gl.TEXTURE0);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    Object.assign(GL, {surface, gl, size, depth, frame,
      main: program(VERTEX, FRAGMENT), shadow: program(DEPTH_VERTEX, DEPTH_FRAGMENT),
      vao: gl.createVertexArray(), vertices: gl.createBuffer(), indices: gl.createBuffer(), photo});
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

    // Each cut-out becomes its own curved mesh. A texture atlas preserves the
    // real leaf edges, holes, colours and the one-pixel/one-region ownership.
    if (material) {
      const max = GL.gl.getParameter(GL.gl.MAX_TEXTURE_SIZE);
      const atlasWidth = Math.min(max, 2048);
      let x = 1, y = 1, rowHeight = 0;
      for (const patch of material.pieces) {
        const {width, height} = patch.tile;
        if (width + 2 > atlasWidth) throw Error('Foliage texture exceeds GPU limit');
        if (x + width + 1 > atlasWidth) { y += rowHeight + 2; x = 1; rowHeight = 0; }
        patch.atlas = [x, y];
        x += width + 2;
        rowHeight = Math.max(rowHeight, height);
      }
      const atlasHeight = y + rowHeight + 1;
      if (atlasHeight > max) throw Error('Foliage texture exceeds GPU limit');
      const atlas = document.createElement('canvas');
      atlas.width = atlasWidth; atlas.height = atlasHeight;
      const g = atlas.getContext('2d');
      for (const patch of material.pieces) {
        const [x, y] = patch.atlas, {tile, point} = patch;
        g.drawImage(tile, x, y);
        const rows = 7, cols = 7;
        grid(rows, cols, (j, i) => {
          const u = i / (cols - 1), v = j / (rows - 1), e = .005;
          const du = plus(point(Math.min(1, u + e), v), times(point(Math.max(0, u - e), v), -1));
          const dv = plus(point(u, Math.min(1, v + e)), times(point(u, Math.max(0, v - e)), -1));
          vertex(point(u, v), unit(cross(dv, du)), [1, 1, 1],
            [(x + u * tile.width) / atlasWidth, (y + v * tile.height) / atlasHeight], 0, 1);
        });
      }
      const gl = GL.gl;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, GL.photo);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    } else {
      // Leaves: the curved, folded blade from leafPoint, darker near the stalk.
      for (const leaf of blades) {
        const s = leaf.shape, rows = 15, cols = 9, rgb = leaf.rgb.map(v => clamp(v / 255, 0, 1));
        grid(rows, cols, (j, i) => {
          const u = j / (rows - 1), k = i / (cols - 1) * 2 - 1, e = .02;
          const du = plus(leafPoint(s, Math.min(1, u + e), k), times(leafPoint(s, Math.max(0, u - e), k), -1));
          const dk = plus(leafPoint(s, u, Math.min(1, k + e)), times(leafPoint(s, u, Math.max(-1, k - e)), -1));
          let n = cross(du, dk);
          n = Math.hypot(...n) < 1e-12 ? s.up : unit(n);
          if (dot(n, s.up) < 0) n = times(n, -1);
          vertex(leafPoint(s, u, k), n, rgb, [u, k], 0, leaf.ao * (.8 + .2 * Math.min(1, u * 1.6)));
        });
      }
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
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, GL.photo);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(GL.vao);

    gl.bindFramebuffer(gl.FRAMEBUFFER, GL.frame);
    gl.viewport(0, 0, GL.size, GL.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(GL.shadow);
    gl.uniform1i(gl.getUniformLocation(GL.shadow, 'uPhoto'), 1);
    gl.uniform1i(gl.getUniformLocation(GL.shadow, 'uTextured'), Boolean(material));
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
    gl.uniform1i(at('uPhoto'), 1);
    gl.uniform1i(at('uTextured'), Boolean(material));
    gl.uniform1i(at('uCaptureView'), Math.abs(Math.sin(yaw / 2)) < 1e-8 && Math.abs(pitch - homePitch) < 1e-8);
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

  // Partition the actual foreground. Each source pixel is assigned once, even
  // where two reviewed outlines overlap. Unassigned foliage stays uncounted.
  function maskMaterial(image, canopy, leaves) {
    const w = image.naturalWidth || image.width, h = image.naturalHeight || image.height;
    const extent = Math.max(canopy.width_px, canopy.height_px);
    const dx = canopy.width_px / extent / w, dy = canopy.height_px / extent / h;
    const surface = (width, height) => {
      const tile = document.createElement('canvas');
      tile.width = width; tile.height = height;
      return tile;
    };
    const remainder = surface(w, h);
    const g = remainder.getContext('2d', {willReadFrequently: true});
    g.drawImage(image, 0, 0);
    const pixels = g.getImageData(0, 0, w, h);
    let alphaSum = 0;
    for (let i = 3; i < pixels.data.length; i += 4) alphaSum += pixels.data[i];
    const areaPx = alphaSum / 255 * canopy.width_px * canopy.height_px / (w * h);
    const pieces = [];
    const rand = seeded(viewer.latest.capture_identity || viewer.latest.file_name || 'plant');
    function piece(tile, x, y, row, neighbour) {
      const unitX = (x + tile.width / 2) / w * 2 - 1;
      const unitY = (y + tile.height / 2) / h;
      // The spread in depth is bounded by the observed canopy width and pot.
      // Position and shape in the camera plane always come from the photo.
      const envelope = Math.min(.48 * w * dx, 1.52 * radius);
      const shell = Math.sqrt(Math.max(.06, 1 - unitX * unitX)) * (.70 + .30 * Math.sin(pi * unitY));
      const centreDepth = (rand() * 2 - 1) * envelope * shell;
      const axis = row && pair(row.axis) ? unit(row.axis) : [Math.cos(unitY * 12), Math.sin(unitY * 12)];
      const slopeX = (rand() < .5 ? -1 : 1) * (1.20 + 2.00 * rand());
      const slopeY = (rand() - .5) * 1.35;
      const bend = Math.max(tile.width * dx, tile.height * dy) * (.09 + .12 * rand());
      function point(u, v) {
        if (neighbour) {
          // Unclassified pieces follow nearby photographed foliage instead of
          // floating as independent pieces at unrelated depths.
          return neighbour.point((x + u * tile.width - neighbour.x) / neighbour.tile.width,
            (y + v * tile.height - neighbour.y) / neighbour.tile.height);
        }
        const alongX = (u - .5) * tile.width * dx, alongY = (v - .5) * tile.height * dy;
        const leafAlong = alongX * axis[0] + alongY * axis[1];
        const across = -alongX * axis[1] + alongY * axis[0];
        const xx = (x + u * tile.width - w / 2) * dx, yy = (y + v * tile.height - h / 2) * dy;
        const cap = envelope * Math.sqrt(Math.max(.035, 1 - (xx / (w * dx / 2)) ** 2));
        const depth = clamp(centreDepth + slopeX * alongX + slopeY * alongY + .12 * (leafAlong - across)
          + bend * Math.sin(pi * u) * Math.sin(pi * v), -cap, cap);
        return maskPosition(xx, yy, depth);
      }
      const corners = [point(0, 0), point(1, 0), point(0, 1)];
      const patch = {tile, corners, point, x, y};
      pieces.push(patch);
      return patch;
    }

    const selected = new Set(leaves.map(leaf => leaf.source));
    const regions = leaves.concat((viewer.latest.leaves || []).filter(row => !selected.has(row)).map(source => ({source})));
    for (const leaf of regions) {
      const rings = (leaf.source.rings_q || []).filter(r => r.length >= 6 && r.length % 2 === 0);
      if (!rings.length || !(canopy.units > 0)) continue;
      const outline = rings.map(r => {
        const points = [];
        for (let j = 0; j < r.length; j += 2)
          points.push([w / 2 + r[j] / canopy.units / dx, h / 2 + r[j + 1] / canopy.units / dy]);
        return points;
      });
      const coords = outline.flat();
      const xx = coords.map(p => p[0]), yy = coords.map(p => p[1]);
      const x = Math.max(0, Math.floor(Math.min(...xx))), y = Math.max(0, Math.floor(Math.min(...yy)));
      const width = Math.min(w, Math.ceil(Math.max(...xx))) - x;
      const height = Math.min(h, Math.ceil(Math.max(...yy))) - y;
      if (width < 1 || height < 1) continue;
      const tile = surface(width, height), t = tile.getContext('2d', {willReadFrequently: true});
      t.beginPath();
      for (const ring of outline) {
        ring.forEach(([u, v], j) => { if (j) t.lineTo(u - x, v - y); else t.moveTo(u - x, v - y); });
        t.closePath();
      }
      t.fill('evenodd');
      const cut = t.getImageData(0, 0, width, height);
      let occupied = false;
      for (let v = 0; v < height; v++) for (let u = 0; u < width; u++) {
        const dst = 4 * (v * width + u), src = 4 * ((y + v) * w + x + u);
        if (cut.data[dst + 3] < 128 || !pixels.data[src + 3]) { cut.data[dst + 3] = 0; continue; }
        cut.data.set(pixels.data.subarray(src, src + 4), dst);
        pixels.data[src + 3] = 0;
        occupied = true;
      }
      if (!occupied) continue;
      t.putImageData(cut, 0, 0);
      leaf.patch = piece(tile, x, y, leaf.source);
    }
    g.putImageData(pixels, 0, 0);
    // Preserve the remaining photographed foreground in small patches. It is
    // part of the visible canopy, but is not assigned another leaf number.
    const contourPieces = pieces.slice();
    const step = Math.max(12, Math.round(w / 26));
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
      const width = Math.min(step, w - x), height = Math.min(step, h - y);
      let occupied = false;
      for (let v = y; v < y + height && !occupied; v++) for (let u = x; u < x + width; u++)
        if (pixels.data[(v * w + u) * 4 + 3]) { occupied = true; break; }
      if (!occupied) continue;
      const tile = surface(width, height);
      tile.getContext('2d').drawImage(remainder, x, y, width, height, 0, 0, width, height);
      let neighbour, best = (2 * step) ** 2;
      for (const patch of contourPieces) {
        const cx = clamp(x + width / 2, patch.x, patch.x + patch.tile.width);
        const cy = clamp(y + height / 2, patch.y, patch.y + patch.tile.height);
        const gap = (cx - x - width / 2) ** 2 + (cy - y - height / 2) ** 2;
        if (gap < best) { neighbour = patch; best = gap; }
      }
      piece(tile, x, y, undefined, neighbour);
    }
    const corners = [[0, 0], [w, 0], [0, h]].map(([x, y]) =>
      maskPosition((x - w / 2) * dx, (y - h / 2) * dy, 0));
    return {pieces, areaPx, front: {tile: image, corners}};
  }

  function queuePatch(patch, project, add, g) {
    const tile = patch.tile, divisions = clamp(Math.ceil(Math.max(tile.width, tile.height) / 30), 2, 5);
    const points = Array.from({length: divisions + 1}, (_, j) =>
      Array.from({length: divisions + 1}, (_, i) => project(patch.point(i / divisions, j / divisions))));
    const sw = tile.width / divisions, sh = tile.height / divisions;
    function triangle(a, b, c, x, y, flipped) {
      add([a, b, c], () => {
        const sx = flipped ? -sw : sw, sy = flipped ? -sh : sh;
        const ux = (b[0] - a[0]) / sx, uy = (b[1] - a[1]) / sx;
        const vx = (c[0] - a[0]) / sy, vy = (c[1] - a[1]) / sy;
        if (Math.abs(ux * vy - uy * vx) < 1e-10) return;
        g.save();
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.closePath(); g.clip();
        g.transform(ux, uy, vx, vy, a[0] - ux * x - vx * y, a[1] - uy * x - vy * y);
        g.drawImage(tile, 0, 0);
        g.restore();
      });
    }
    for (let j = 0; j < divisions; j++) for (let i = 0; i < divisions; i++) {
      const a = points[j][i], b = points[j][i+1], c = points[j+1][i], d = points[j+1][i+1];
      triangle(a, b, c, i * sw, j * sh, false);
      triangle(d, c, b, (i+1) * sw, (j+1) * sh, true);
    }
  }

  function paint() {
    queued = false;
    if ((!material && !blades.length) || canvas.hidden) return;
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

    if (showPhoto && frameImage) { drawPhoto(w, h); return; }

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

    if (material) {
      const frontView = Math.abs(Math.sin(yaw / 2)) < 1e-8 && Math.abs(pitch - homePitch) < 1e-8;
      if (frontView) {
        queue.sort((a, b) => a.z - b.z).forEach(item => item.draw());
        const [a,b,c] = material.front.corners.map(p => project(p, size));
        const image = material.front.tile;
        ctx.save();
        ctx.transform((b[0]-a[0])/image.width,(b[1]-a[1])/image.width,
          (c[0]-a[0])/image.height,(c[1]-a[1])/image.height,a[0],a[1]);
        ctx.drawImage(image,0,0);
        ctx.restore();
      } else {
        for (const shoot of shoots) {
          const pts = shoot.pts.map(p => project(p, size));
          add(pts, () => {
            ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
            for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
            ctx.strokeStyle = '#678943'; ctx.lineWidth = Math.max(.5, shoot.r * scale * size * 1.5); ctx.stroke();
          });
        }
        for (const leaf of blades) {
          const pts = leaf.petiole.map(p => project(p, size));
          add(pts, () => {
            ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(pts[1][0], pts[1][1]); ctx.lineTo(pts[2][0], pts[2][1]);
            ctx.strokeStyle = '#75944c'; ctx.lineWidth = Math.max(.4, .0015 * scale * size); ctx.stroke();
          });
        }
        for (const patch of material.pieces) queuePatch(patch, p => project(p, size), add, ctx);
        queue.sort((a, b) => a.z - b.z).forEach(item => item.draw());
      }
      if (t < 1 && size !== goal) redraw();
      return;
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
    for (const leaf of blades) {
      const ribs = leaf.ribs.map(r => r.map(p => project(p, size)));
      const stalk = leaf.petiole.map(p => project(p, size));
      const look = leafAppearance(leaf, camera.view, line);
      behind(stalk, () => tube(stalk, Math.max(.7, .0022 * scale * size)));
      add(ribs.map(r => r[1]), () => drawLeaf(ctx, ribs, look));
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
    if (leaf.patch) {
      const patch = leaf.patch;
      const pts = Array.from({length: 7}, (_, j) =>
        Array.from({length: 7}, (_, i) => camera.project(patch.point(i / 6, j / 6)))).flat();
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
      const scale = Math.min(88 / Math.max(.001, w), 56 / Math.max(.001, h));
      const project = p => {
        const [x, y, z] = camera.project(p);
        return [52 + (x - Math.min(...xs) - w / 2) * scale,
          35 + (y - Math.min(...ys) - h / 2) * scale, z];
      };
      const queue = [];
      queuePatch(patch, project, (pts, draw) => queue.push({z: pts.reduce((sum,p) => sum+p[2],0)/3,draw}), tile.getContext('2d'));
      queue.sort((a,b) => a.z-b.z).forEach(item => item.draw());
      return tile;
    }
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
    photoButton.hidden = open || !frameImage;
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

  function updateDay() {
    const day = slider?.disabled ? 0 : Number(slider?.value || 0);
    const rate = viewer.rate;
    // The pipeline computes the percent change divided by elapsed days.
    const areaRatio = day ? 1 + day * rate / 100 : 1;
    goal = Math.sqrt(areaRatio);
    startSize = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? goal : size;
    started = performance.now();
    const text = id('day-text');
    if (text) {
      const percent = value => (value > 0 ? '+' : '') + value.toFixed(2) + '%';
      text.textContent = day
        ? 'Day +' + day + ' · projected leaf area ' + percent(day * rate)
        : 'Capture day';
      if (material) {
        const area = Math.round(material.areaPx * areaRatio).toLocaleString('en-GB');
        text.textContent += ' · ' + (day ? '' : 'mask area ') + area + ' px';
      }
      if (Number.isFinite(rate)) text.textContent += ' · ' + percent(rate) + '/day';
      if (slider?.disabled) text.textContent += ' · forecast unavailable';
    }
    showPhoto = false;
    photoButton.textContent = 'Source photo';
    redraw();
  }

  function loadPhoto(record) {
    const frame = record.canopy?.frame;
    frameImage = null;
    photoButton.hidden = true;
    if (!frame?.data || !Array.isArray(frame.rect) || !(frame.rect[2] > 0 && frame.rect[3] > 0)) return;
    const img = new Image();
    img.onload = () => {
      if (viewer.latest !== record) return;
      frameImage = img;
      photoButton.hidden = !canvas || canvas.hidden;
      redraw();
    };
    img.src = 'data:' + frame.mime + ';base64,' + frame.data;
  }

  photoButton.onclick = () => {
    if (!frameImage) return;
    if (!showPhoto) {
      if (slider) slider.value = '0';
      updateDay();
      showPhoto = true;
    } else showPhoto = false;
    photoButton.textContent = showPhoto ? 'Back to model' : 'Source photo';
    redraw();
  };

  function drawPhoto(w, h) {
    const canopy = viewer.latest.canopy, [x, y, width, height] = canopy.frame.rect;
    const scale = Math.min(w / width, h / height);
    const left = (w - width * scale) / 2, top = (h - height * scale) / 2;
    ctx.drawImage(frameImage, left, top, width * scale, height * scale);
    const px = v => left + (v - x) * scale, py = v => top + (v - y) * scale;
    ctx.strokeStyle = '#008fa6';
    ctx.lineWidth = 1;
    for (const [i, leaf] of blades.entries()) {
      if (canopy.units > 0) for (const ring of leaf.source.rings_q || []) {
        ctx.beginPath();
        for (let j = 0; j + 1 < ring.length; j += 2) {
          const u = px(ring[j] / canopy.units), v = py(ring[j+1] / canopy.units);
          if (j === 0) ctx.moveTo(u, v); else ctx.lineTo(u, v);
        }
        ctx.closePath();
        ctx.stroke();
      }
      const [cx, cy] = leaf.source.center;
      ctx.save();
      ctx.font = 'bold 9px system-ui';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#12312e';
      ctx.lineWidth = 2;
      ctx.strokeText(String(i + 1), px(cx), py(cy));
      ctx.fillStyle = 'white';
      ctx.fillText(String(i + 1), px(cx), py(cy));
      ctx.restore();
    }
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
    if (showPhoto || e.button !== 0 || drag) return;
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
    if (showPhoto && e.key !== 'Home') return;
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

  async function show(data) {
    const version = ++loadVersion;
    canvas.hidden = true;
    if (tray) tray.hidden = true;
    if (toggle) toggle.hidden = true;
    if (slider) slider.disabled = true;
    reset.hidden = true;
    photoButton.hidden = true;
    frameImage = null;
    material = null;
    viewer = data?.viewer || data;
    if (!ctx || !viewer?.latest) throw Error('No 3D data is available for this capture.');
    makeModel(viewer.latest);
    const canopy = viewer.latest.canopy;
    if (canopy?.masked_png) {
      if (!(canopy.width_px > 0 && canopy.height_px > 0)) throw Error('The saved mask dimensions are missing.');
      const img = new Image();
      img.src = canopy.masked_png.startsWith('data:') ? canopy.masked_png : 'data:image/png;base64,' + canopy.masked_png;
      try { await img.decode(); }
      catch { if (version === loadVersion) throw Error('Could not read the mask for this capture.'); }
      if (version !== loadVersion) return;
      material = maskMaterial(img, canopy, blades);
      blades = blades.filter(leaf => leaf.patch);
      for (const leaf of blades) {
        const {point, tile} = leaf.patch, axis = unit(leaf.source.axis);
        // Choose the attachment at the end of the photographed major axis.
        const offset = Math.min(.45, leaf.len / (2 * Math.max(.001, tile.width / Math.max(canopy.width_px, canopy.height_px))));
        const u = clamp(.5 - axis[0] * offset, .05, .95);
        const v = clamp(.5 - axis[1] * offset, .05, .95);
        const tip = point(u, v), inside = point(.5, .5);
        leaf.shape.start = tip;
        const node = plus(tip, times(plus(tip, times(inside, -1)), .25));
        leaf.petiole = [node, between(node, tip, .5), tip];
      }
      if (blades.length) {
        const heights = blades.map(leaf => leaf.shape.start[1]);
        shoots = growStems(blades, {low:Math.min(...heights), high:Math.max(...heights),
          rand:seeded(viewer.latest.capture_identity || viewer.latest.file_name || 'plant')});
      }
      for (const patch of material.pieces) {
        for (const u of [0, .5, 1]) for (const v of [0, .5, 1]) {
          const [x, y, z] = patch.point(u, v);
          span = Math.max(span, Math.hypot(x, y - midY, z));
        }
      }
    } else countLabel += ' (outlines only)';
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
    loadPhoto(viewer.latest);
    if (toggle) toggle.hidden = !tray || !blades.length;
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
      await show(JSON.parse(await input.files[0].text()));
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
        await show(JSON.parse(embedded));
      } else {
        const response = await fetch('digital_twin.json', {cache: 'no-store'});
        if (!response.ok) throw Error('Could not load digital_twin.json.');
        await show(await response.json());
      }
    } catch (e) {
      error(e.message);
    }
  })();
})();
