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

  // Digitised from the 914 by 653 canopy crop of the February 8 basil photo.
  // Each record stores base x/y, tip x/y, half-width, midrib bend and RGB.
  const basilTraces = [
    [158,31,85,53,12,3,147,174,95], [142,35,161,10,7,-6,161,186,87], [163,29,123,31,5,3,149,176,82],
    [161,40,141,17,4,-2,184,203,151], [167,63,131,77,7,3,151,181,85], [161,65,201,70,8,-6,132,159,82],
    [166,64,196,42,7,0,149,177,103], [164,64,130,65,8,3,143,170,79], [144,115,64,117,10,6,148,184,31],
    [135,112,105,96,7,3,135,175,16], [142,112,204,97,17,-3,156,197,86], [175,116,219,122,11,-3,139,176,21],
    [173,117,157,152,15,-3,136,174,86], [186,130,225,145,14,-3,130,171,16], [161,135,66,147,5,0,160,184,117],
    [139,163,106,189,7,3,138,158,106], [228,160,255,117,7,-6,131,159,54], [246,136,281,153,12,0,145,170,102],
    [252,122,291,120,8,4,143,177,68], [236,151,280,166,12,0,130,165,56], [230,158,270,186,6,6,154,179,94],
    [274,152,339,195,10,0,129,165,29], [290,143,356,88,9,-6,110,138,33], [303,111,350,82,8,-3,139,162,111],
    [310,200,375,166,9,0,141,177,58], [271,182,315,197,7,6,138,168,84], [277,194,302,220,15,3,129,166,51],
    [248,187,280,211,8,-3,122,158,18], [242,195,206,207,7,-3,145,174,106], [210,178,146,262,11,3,120,155,21],
    [153,201,121,259,17,3,150,184,110], [166,202,124,216,7,0,143,178,77], [185,218,209,259,9,0,119,152,22],
    [225,233,161,257,12,3,123,160,36], [174,250,146,326,21,3,143,174,99], [176,254,201,340,27,-3,136,171,102],
    [151,268,100,284,7,3,117,143,65], [229,255,209,279,7,-6,143,170,77], [246,270,229,227,10,-3,131,160,58],
    [242,253,260,209,15,-3,135,166,62], [249,249,291,246,7,-4,131,164,58], [256,215,310,311,12,-6,128,163,33],
    [278,266,306,296,12,3,122,160,58], [282,298,339,326,18,3,134,171,28], [260,290,287,351,19,3,139,173,89],
    [244,303,201,337,15,3,122,161,34], [230,287,257,345,12,3,131,167,50], [229,292,211,289,9,3,169,190,120],
    [300,213,337,207,12,3,141,172,81], [311,225,326,240,9,0,173,195,131], [350,186,390,163,6,-3,111,140,53],
    [385,153,372,216,13,0,118,149,64], [400,157,367,131,15,3,155,192,104], [388,86,436,46,16,-3,145,176,80],
    [395,44,431,44,7,6,177,202,140], [454,43,385,0,7,6,139,170,72], [448,40,468,15,8,-3,146,175,73],
    [445,37,457,92,15,-3,167,204,155], [459,39,509,82,8,-4,138,162,85], [407,118,427,88,7,3,132,168,53],
    [415,118,389,96,5,-3,145,162,87], [403,114,449,150,15,3,121,151,58], [431,133,491,182,14,-3,118,149,41],
    [428,164,401,208,20,3,155,185,98], [412,194,415,298,13,-3,126,157,37], [414,158,465,216,22,-3,131,168,91],
    [395,296,348,231,13,2,138,169,98], [390,303,419,262,8,3,90,125,6], [347,338,401,308,11,4,129,162,58],
    [394,310,428,365,15,-3,119,154,25], [413,320,438,292,12,-3,130,165,64], [455,223,502,191,9,0,128,164,65],
    [445,217,478,225,8,3,139,175,102], [469,209,488,184,10,-3,146,182,84], [490,212,529,191,12,0,127,159,62],
    [506,216,467,242,12,3,139,174,76], [507,225,533,228,13,-3,120,158,32], [513,238,557,181,10,6,118,152,22],
    [545,205,574,189,14,-3,129,166,33], [583,181,540,135,6,6,128,158,57], [575,162,595,146,5,-4,154,186,89],
    [579,162,631,149,8,0,151,184,80], [572,160,633,185,9,-6,156,192,95], [578,171,556,173,5,2,146,167,107],
    [574,210,624,190,8,-3,144,171,89], [567,210,547,229,5,3,160,179,98], [454,246,397,278,19,-3,139,168,39],
    [452,242,524,264,23,3,138,172,49], [474,230,545,280,8,-6,151,179,108], [510,244,538,226,13,3,138,175,50],
    [532,249,568,292,12,3,140,177,75], [550,284,588,253,13,-3,137,175,51], [563,283,615,277,13,3,136,169,56],
    [566,291,585,310,12,3,125,156,55], [566,292,514,314,7,3,111,148,27], [545,283,504,342,21,3,122,156,34],
    [600,263,609,228,10,2,151,177,91], [616,232,649,285,8,-6,120,153,31], [608,240,696,232,8,3,143,175,45],
    [647,272,678,260,6,6,148,170,81], [663,273,618,326,19,-3,125,154,51], [636,291,583,314,19,0,142,178,70],
    [675,246,723,186,12,3,113,149,19], [711,164,666,190,9,4,149,181,69], [683,162,729,133,11,-3,118,147,56],
    [701,142,746,136,10,0,151,176,109], [708,148,738,168,5,-6,172,198,130], [741,164,715,162,4,-6,194,216,150],
    [736,164,762,183,12,0,159,189,99], [763,111,818,83,7,-6,130,164,40], [773,137,740,130,4,-2,181,194,157],
    [795,132,850,191,11,-6,138,169,15], [767,170,820,264,12,0,134,169,96], [745,209,763,248,8,-6,150,178,73],
    [742,219,713,256,10,-3,163,190,128], [734,250,793,245,7,6,131,159,63], [776,248,821,279,12,-3,119,147,51],
    [746,244,715,269,5,6,154,184,84], [736,288,686,242,12,-6,164,185,117], [720,302,687,374,24,3,147,182,120],
    [754,288,718,313,13,3,143,175,87], [771,285,724,325,12,-3,103,134,27], [758,304,756,349,15,-3,115,144,44],
    [801,285,851,257,8,3,132,163,72], [809,289,845,286,8,0,152,183,80], [813,296,845,351,17,-3,125,156,24],
    [848,313,889,359,14,3,125,156,32], [813,299,791,278,7,-6,154,179,92], [785,327,801,340,5,2,157,179,101],
    [56,331,31,337,4,4,135,163,96], [50,339,79,309,4,-4,150,176,103], [86,341,123,307,14,-3,96,128,7],
    [69,343,105,341,8,3,122,151,73], [33,365,2,410,8,3,123,146,43], [98,360,36,397,7,2,127,149,79],
    [104,351,130,344,11,0,119,147,61], [125,338,151,320,5,3,134,153,92], [145,342,190,334,15,-3,139,171,88],
    [123,361,193,349,14,3,121,157,39], [127,387,177,353,17,3,112,149,18], [109,401,152,380,13,3,106,142,8],
    [117,401,46,420,8,4,125,155,50], [113,403,143,432,14,0,98,128,16], [137,411,180,384,12,3,87,121,11],
    [148,410,174,449,19,-3,63,89,6], [152,432,132,452,12,0,103,131,40], [146,440,165,423,6,0,87,116,28],
    [74,413,63,480,10,6,108,136,72], [124,449,72,522,14,3,106,134,36], [130,429,112,539,14,6,112,142,83],
    [166,457,248,519,31,3,93,121,56], [179,366,216,337,13,-3,132,169,74], [230,346,187,374,10,0,138,166,63],
    [221,363,206,423,14,3,107,139,76], [230,360,270,351,13,-3,143,168,92], [242,367,190,392,7,6,114,146,71],
    [254,371,276,362,5,0,139,167,60], [244,365,288,405,7,-6,127,151,68], [262,376,230,417,7,6,106,128,50],
    [263,344,299,476,30,3,117,146,60], [292,407,318,494,22,-3,105,134,41], [267,430,245,468,19,3,96,123,15],
    [277,438,251,488,22,-3,101,128,30], [321,359,297,321,19,-3,122,158,32], [320,353,345,337,12,-3,131,162,45],
    [335,347,352,364,5,0,132,172,61], [335,322,355,344,8,-3,145,167,102], [346,343,375,391,22,3,140,175,114],
    [304,364,350,410,19,3,99,135,4], [310,381,332,369,6,-3,118,146,14], [308,400,333,451,14,-3,125,158,41],
    [346,403,381,378,9,0,121,151,57], [357,402,335,423,13,-3,94,127,11], [379,391,409,380,9,-3,144,170,91],
    [383,367,431,358,8,0,116,143,30], [397,376,433,367,12,3,102,135,18], [421,315,453,401,21,-3,125,157,68],
    [386,400,352,460,10,-3,101,129,26], [418,385,387,485,15,0,94,123,43], [444,391,415,402,10,3,113,145,34],
    [420,403,443,454,18,0,109,139,53], [463,412,426,475,11,-3,86,117,18], [407,475,459,464,25,-3,131,156,68],
    [387,480,466,483,18,3,114,140,50], [348,481,317,526,15,3,103,131,24], [343,505,381,494,12,0,98,129,37],
    [357,527,405,499,15,0,84,110,17], [376,528,406,553,15,0,86,111,35], [355,517,303,553,18,3,110,137,42],
    [324,547,292,584,20,-3,70,92,25], [301,548,262,570,8,3,74,93,35], [280,535,219,592,15,3,58,83,20],
    [265,573,238,597,13,-3,63,79,32], [154,574,164,630,8,6,120,129,55], [199,535,162,563,12,0,73,90,30],
    [405,553,370,590,17,4,53,75,13], [442,500,422,583,15,3,74,96,12], [444,487,447,582,15,-3,91,116,25],
    [467,562,442,620,18,3,78,103,38], [473,311,500,293,7,6,125,154,47], [458,306,515,337,11,0,131,159,69],
    [459,326,504,341,7,3,122,157,25], [482,345,447,360,10,3,145,170,90], [489,341,523,355,6,3,108,140,21],
    [498,354,530,381,18,3,123,160,19], [495,348,459,363,10,-3,117,144,43], [502,350,534,335,8,0,110,142,27],
    [515,353,559,363,13,0,107,136,23], [526,341,548,319,13,3,133,160,93], [550,322,573,337,13,-3,132,165,96],
    [547,350,593,371,18,3,122,157,14], [547,328,586,342,6,3,111,147,75], [568,313,614,371,17,-3,118,149,42],
    [583,348,609,383,13,4,148,177,100], [609,323,627,357,15,-3,122,144,79], [618,341,641,354,7,-3,135,156,90],
    [637,346,654,368,10,0,91,118,13], [669,343,697,369,7,3,124,151,50], [718,342,746,387,21,3,134,168,76],
    [791,348,826,365,6,-3,155,179,94], [830,355,865,375,12,0,141,167,81], [867,357,891,374,5,-6,143,170,74],
    [876,361,913,412,7,-4,135,152,100], [851,373,892,431,21,-3,135,162,108], [807,361,845,408,15,-3,138,172,93],
    [794,394,856,377,7,-3,139,168,95], [828,397,851,421,6,3,150,180,102], [813,388,897,483,18,-3,124,152,81],
    [815,414,871,501,11,-3,117,138,59], [819,444,857,507,8,-3,117,138,52], [768,386,802,365,15,-3,126,157,48],
    [756,392,806,380,8,3,118,153,14], [763,394,788,423,15,3,117,147,10], [780,398,823,410,12,3,117,146,34],
    [750,401,719,393,5,0,129,158,70], [757,398,711,419,12,-3,112,142,27], [728,410,702,425,13,0,96,128,9],
    [718,412,664,373,20,3,133,161,52], [663,393,722,404,7,3,124,153,47], [674,387,643,370,15,-3,131,161,49],
    [648,382,617,390,14,3,121,154,7], [626,382,585,396,12,-3,125,159,11], [597,390,561,412,10,-3,136,162,82],
    [544,380,538,460,34,0,121,151,89], [552,368,515,397,7,3,96,125,23], [522,385,502,417,9,-3,130,155,82],
    [490,371,455,390,15,0,100,133,27], [507,419,448,447,13,3,98,128,27], [490,448,449,461,15,-3,88,121,19],
    [487,465,516,510,23,3,96,126,32], [523,455,483,466,12,3,112,144,16], [534,476,588,448,15,-3,103,130,38],
    [539,494,579,471,9,3,77,105,12], [548,502,624,493,22,0,95,121,11], [574,519,613,544,17,-3,90,114,22],
    [553,537,608,549,15,3,80,100,10], [514,498,553,538,15,6,95,118,20], [542,575,580,577,12,0,68,97,20],
    [543,584,518,618,19,-3,58,83,25], [486,581,521,607,16,3,100,130,66], [457,595,486,601,13,-3,71,93,32],
    [587,455,622,439,12,3,107,140,49], [595,458,583,484,11,0,90,116,14], [590,449,635,420,15,-3,103,133,8],
    [616,409,658,439,15,-3,116,146,34], [620,443,663,454,12,3,112,140,37], [656,453,687,438,15,-3,114,142,57],
    [657,470,691,464,12,0,91,120,32], [658,457,613,514,15,4,93,119,17], [655,478,691,523,21,3,102,131,25],
    [679,477,708,509,18,-3,86,113,19], [688,466,714,470,8,-3,76,104,18], [673,449,723,430,13,-3,120,150,52],
    [685,457,750,443,9,-3,114,140,63], [729,448,766,445,12,3,129,158,65], [740,441,787,430,15,0,122,152,56],
    [780,426,810,435,12,-3,104,128,31], [774,438,811,478,12,3,102,128,52], [758,456,831,481,12,0,94,119,37],
    [787,479,846,532,21,-3,109,133,53], [754,469,838,549,17,0,111,132,55], [781,510,792,555,8,-3,137,153,70],
    [734,507,789,519,15,3,106,129,13], [749,525,709,543,12,0,107,131,24], [720,515,675,549,17,3,102,130,25],
    [717,539,674,575,15,-3,67,87,14], [684,539,639,558,18,-3,79,104,25], [667,521,622,563,15,3,85,106,26],
    [625,562,589,583,15,-3,63,84,14], [634,560,674,652,20,-3,81,98,42], [782,553,804,620,12,-3,135,141,65],
    [791,551,827,594,8,-3,118,136,48], [801,536,854,624,19,-3,114,130,55],
  ];

  function tracedOutlines(record) {
    const {width_px: w, height_px: h} = record.canopy || {};
    if (w !== 914 || h !== 653 ||
        record.capture_identity !== '3a04c26554c376fbd28ce0d372d6af01d797e0663bf71136a0427d417421ef81') return null;
    const scale = Math.max(w, h);
    return basilTraces.map(([x, y, tipX, tipY, half, bend, r, g, b]) => {
      const dx = tipX - x, dy = tipY - y, length = Math.hypot(dx, dy);
      return {
        center: [(x + tipX - w) / (2 * scale), (y + tipY - h) / (2 * scale)],
        axis: [dx / length, dy / length], length: length / scale,
        traceHalf: half / scale, bend: bend / scale, rgb: [r, g, b]
      };
    });
  }

  function makeModel(record) {
    const cam = record.camera || {}, rim = cam.rim || {};
    const usable = (record.leaves || []).filter(s => s && pair(s.center) && pair(s.axis) &&
      Math.hypot(...s.axis) > 0 && Number.isFinite(s.length) && s.length > 0 &&
      Array.isArray(s.profile) && s.profile.length >= 3 && s.profile.every(pair));

    const traced = tracedOutlines(record);
    const rows = traced || usable;
    countLabel = traced || record.count_estimated ? 'Estimated visible leaves' : 'Model leaves';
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
      const half = s.traceHalf ?? Math.max(...s.profile.map(([lo, hi]) => hi - lo)) / 2;
      return {
        len, half, bend: s.bend,
        at: [px - origin[0], origin[1] - py], dir: [dx, -dy],
        rgb: s.rgb?.length === 3 ? s.rgb : [76, 119, 54]
      };
    });

    const grown = buildPlant(record.capture_identity || record.file_name || 'basil', regions, {centerX, halfWidth, cp, sp});
    blades = grown.blades;
    shoots = grown.shoots;

    const points = blades.flatMap(l => l.ribs.flat()).concat(shoots.flatMap(s => s.pts));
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

  // Cartoon colours: a little more saturated than the photo, never grey.
  function richer(rgb, amount = 1.35) {
    const lum = .3 * rgb[0] + .59 * rgb[1] + .11 * rgb[2];
    return rgb.map(v => clamp(lum + (v - lum) * amount, 0, 255));
  }

  const median = values => {
    const s = [...values].sort((a, b) => a - b);
    return s.length ? s[s.length >> 1] : 0;
  };

  // Rebuilds the captured plant as a growing basil. Every measured leaf keeps
  // its position, direction and length in the photo; only the depth is not in
  // the photo, so it is spread to give a rounded bush. Stems are grown from the
  // soil towards the leaf stalks (space colonisation), so they rise, branch and
  // curve like real shoots and carry each leaf on a short stalk.
  function buildPlant(seed, regions, frame) {
    const {centerX, halfWidth, cp, sp} = frame;
    const rand = seeded(seed), jitter = k => (rand() - .5) * 2 * k;
    const halfDepth = halfWidth * .92;
    const tops = regions.map(l => l.at[1]), low = Math.min(0, ...tops), high = Math.max(...tops);
    const fromCamera = ([right, up, front]) => [right, up * cp + front * sp, -up * sp + front * cp];
    const toward = fromCamera([0, 0, 1]), sky = [0, 1, 0];
    const typical = median(regions.map(l => l.len)) || .05;
    const palette = [0, 1, 2].map(k => median(regions.map(l => l.rgb[k])));

    const blades = [];
    for (const [i, m] of regions.entries()) {
      const dir = m.dir, at = m.at;
      const faceOn = clamp(m.half / Math.max(1e-6, .23 * m.len), .25, 1);
      // Depth: deepest in the middle of the canopy, layered front to back.
      const nx = (at[0] - centerX) / halfWidth, ny = 2 * (at[1] - low) / Math.max(.01, high - low) - 1;
      const shell = Math.sqrt(Math.max(.05, 1 - nx * nx)) * Math.sqrt(Math.max(.2, 1 - .6 * ny * ny));
      const layer = 2 * (((i + .5) * .61803398875) % 1) - 1;
      const front = halfDepth * shell * layer;

      // Leaves lean outwards into depth as they do around a real bush; the
      // length seen from the capture camera stays as measured.
      const lean = clamp(1.05 * front / halfDepth + jitter(.35), -1, 1);
      const forward = unit(fromCamera([dir[0], dir[1], lean]));
      const len = m.len * Math.hypot(1, lean);
      const centre = fromCamera([at[0], at[1], front]);
      const outward = unit([centre[0], 0, centre[2]]);
      const facing = unit(plus(plus(times(toward, .12 + .38 * faceOn), times(sky, .8)), times(outward, .6)));
      const height = clamp((at[1] - low) / Math.max(.01, high - low), 0, 1);
      const leaf = blade(plus(centre, times(forward, -.5 * len)), {
        forward, len, facing, rand, young: .35 * height * height,
        half: m.bend === undefined ? clamp(m.half, .17 * len, .24 * len) : m.half,
        trace: m.bend === undefined ? null : {
          side: fromCamera([dir[1], -dir[0], 0]), toward, bend: m.bend
        }
      });
      leaf.tint = richer(between(m.rgb, palette, .45), 1.18);
      leaf.height = height;
      blades.push(leaf);
    }

    const shoots = growStems(blades, {low, high, rand});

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
    if (!s.trace) return plus(centre, curvature);
    // Keep the measured silhouette from the camera and the original blade's curvature in depth.
    const offset = across + s.trace.bend * Math.sin(pi * u);
    return plus(centre, plus(times(s.trace.side, offset), times(s.trace.toward, dot(curvature, s.trace.toward))));
  }

  // One basil leaf starting at `start` along `forward`; its upper side turns
  // towards `facing`.
  function blade(start, {forward, len, half, facing, rand, young = 0, trace = null}) {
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
    const ribs = Array.from({length: 13}, (_, j) => [-1, 0, 1].map(k => leafPoint(shape, j / 12, k)));
    const node = plus(start, plus(times(forward, -.24 * len), times(up, -.05 * len)));
    return {
      ribs, len, shape, petiole: [node, between(node, start, .5), start],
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
    uniform vec3 uSun, uEye; uniform sampler2DShadow uShadow; uniform float uTexel, uRim, uGround;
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
      outColor = vec4(pow(colour, vec3(1. / 2.2)), 1.);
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
