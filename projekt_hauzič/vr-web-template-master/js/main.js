/*
 * Ovčí louka AAA – WebXR VR/AR Engine (Meta Quest 2 + Mobil + PC)
 * - Přirozené realistické barvy (Louka, Hory, Noční les, Měsíc, AR Reálná zem)
 * - Přesná bilineární interpolace sítě terénu + Box3 zarovnání (ovce nikdy nechodí pod zemí)
 * - VR gesta rukama: 2 ruce = Techtle mechtle, 1 otevřená ruka = Hladit, rychlá pěst = Zabít
 * - Vyskakovací VR/AR menu okno (gesto levé dlaně k očím / klávesa M / tlačítko Menu)
 * - Adaptivní spawnování stáda (4–8 ovcí, nikdy se nepřemnoží)
 * - AR Reálná zem s kontaktními stíny na fyzické podlaze (y = -0.4 vůči posunu #hrac)
 */

// ============================================================================
// 1. AAA PROCEDURÁLNÍ TERÉN (fBm + Ridged + Domain Warping) + PŘESNÝ SAMPLING
// ============================================================================
var TEREN_SEED = 1337;
var AR_ZEM_Y = -0.4; // #hrac je v NEMĚNIT na y = -0.4 -> fyzická podlaha v WebXR AR leží v y = -0.4
var TEREN_SIT = { velikost: 74, seg: 58, vysky: null, biom: 'louka' };

function hash2D(ix, iz) {
  var h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + TEREN_SEED;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) {
  var t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function noise2D(x, z) {
  var ix = Math.floor(x), iz = Math.floor(z);
  var u = fade(x - ix), v = fade(z - iz);
  var a = hash2D(ix, iz) * 2 - 1;
  var b = hash2D(ix + 1, iz) * 2 - 1;
  var c = hash2D(ix, iz + 1) * 2 - 1;
  var d = hash2D(ix + 1, iz + 1) * 2 - 1;
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

function fbm(x, z, oktavy) {
  var suma = 0, amp = 0.5, freq = 1.0, norm = 0;
  for (var i = 0; i < oktavy; i++) {
    suma += noise2D(x * freq, z * freq) * amp;
    norm += amp; amp *= 0.5; freq *= 2.02;
  }
  return suma / norm;
}

function ridged(x, z, oktavy) {
  var suma = 0, amp = 0.5, freq = 1.0, vaha = 1.0, norm = 0;
  for (var i = 0; i < oktavy; i++) {
    var n = 1.0 - Math.abs(noise2D(x * freq, z * freq));
    n = n * n * vaha;
    vaha = Math.max(0.2, Math.min(1.0, n * 1.8));
    suma += n * amp; norm += amp; amp *= 0.5; freq *= 2.1;
  }
  return suma / norm;
}

function domainWarped(x, z) {
  var wx = fbm(x * 0.06 + 5.2, z * 0.06 + 1.3, 3) * 3.6;
  var wz = fbm(x * 0.06 + 1.7, z * 0.06 + 9.2, 3) * 3.6;
  return fbm((x + wx) * 0.075, (z + wz) * 0.075, 4);
}

var KRATERY = [
  { x: -6, z: -7, r: 3.2, h: 0.9 },
  { x: 7, z: -9, r: 4.0, h: 1.1 },
  { x: -11, z: -15, r: 5.5, h: 1.4 },
  { x: 10, z: 5, r: 3.6, h: 0.85 },
  { x: 0, z: -16, r: 6.0, h: 1.5 }
];

function vypoctiVyskuTerenu(x, z, biom) {
  if (biom === 'ar') { return AR_ZEM_Y; }
  var dist = Math.sqrt(x * x + z * z);
  var prechod = smoothstep(3.2, 8.0, dist);
  if (prechod <= 0.0001) { return 0; }

  var y = 0;
  if (biom === 'hory') {
    var hreben = ridged(x * 0.055, z * 0.055, 4);
    var zaklad = domainWarped(x, z) * 2.0;
    var okraj = smoothstep(7.0, 26.0, dist);
    y = (hreben * 14.5 * okraj + zaklad) * prechod;
  } else if (biom === 'les') {
    var val = smoothstep(8.5, 22.0, dist) * 4.2;
    y = (domainWarped(x * 1.15, z * 1.15) * 3.8 + val) * prechod;
  } else if (biom === 'vesmir') {
    y = fbm(x * 0.08, z * 0.08, 3) * 2.0;
    for (var i = 0; i < KRATERY.length; i++) {
      var kr = KRATERY[i];
      var d = Math.sqrt((x - kr.x) * (x - kr.x) + (z - kr.z) * (z - kr.z)) / kr.r;
      if (d < 1.35) {
        if (d < 0.85) { y -= (1.0 - (d / 0.85) * (d / 0.85)) * kr.h; }
        else { y += Math.max(0, 1.0 - Math.abs(d - 1.05) / 0.30) * kr.h * 0.45; }
      }
    }
    y *= prechod;
  } else {
    var kopce = domainWarped(x, z) * 3.0;
    var horizont = smoothstep(14.0, 34.0, dist) * ridged(x * 0.045, z * 0.045, 3) * 7.5;
    y = (kopce + horizont) * prechod;
  }
  return y;
}

// Přesná bilineární interpolace aktuální vygenerované sítě terénu (ovce nikdy neprojdou pod zem)
function ziskejVyskuSite(x, z, biom) {
  if (biom === 'ar') { return AR_ZEM_Y; }
  var sit = TEREN_SIT;
  if (!sit.vysky || sit.biom !== biom) { return vypoctiVyskuTerenu(x, z, biom); }

  var half = sit.velikost * 0.5;
  var gx = ((x + half) / sit.velikost) * sit.seg;
  var gz = ((z + half) / sit.velikost) * sit.seg;
  var ix = Math.max(0, Math.min(sit.seg - 1, Math.floor(gx)));
  var iz = Math.max(0, Math.min(sit.seg - 1, Math.floor(gz)));
  var fx = Math.max(0, Math.min(1, gx - ix));
  var fz = Math.max(0, Math.min(1, gz - iz));
  var cols = sit.seg + 1;

  var h00 = sit.vysky[iz * cols + ix];
  var h10 = sit.vysky[iz * cols + ix + 1];
  var h01 = sit.vysky[(iz + 1) * cols + ix];
  var h11 = sit.vysky[(iz + 1) * cols + ix + 1];
  return lerp(lerp(h00, h10, fx), lerp(h01, h11, fx), fz);
}

// Přirozené, realistické barevné palety biomů
var BIOM_STYL = {
  louka:  { horni: '#2b6cb0', dolni: '#b8e2ff', trava: [0.42, 0.72, 0.28], skala: [0.52, 0.49, 0.45], snih: [0.92, 0.94, 0.96], pbr: 'trava' },
  hory:   { horni: '#1e4e79', dolni: '#c5e0f5', trava: [0.35, 0.56, 0.28], skala: [0.48, 0.47, 0.46], snih: [0.95, 0.97, 1.00], pbr: 'skala' },
  les:    { horni: '#0b1528', dolni: '#1e3554', trava: [0.18, 0.34, 0.20], skala: [0.28, 0.30, 0.34], snih: [0.45, 0.52, 0.62], pbr: 'trava' },
  vesmir: { horni: '#05070e', dolni: '#141b2d', trava: [0.52, 0.53, 0.56], skala: [0.38, 0.39, 0.42], snih: [0.72, 0.74, 0.78], pbr: 'skala' },
  ar:     { horni: '#2b6cb0', dolni: '#b8e2ff', trava: [0.42, 0.72, 0.28], skala: [0.52, 0.49, 0.45], snih: [0.92, 0.94, 0.96], pbr: 'trava' }
};

// ============================================================================
// 2. OBLOHA, PROCEDURÁLNÍ TERÉN A PŘÍRODNÍ 3D GLB DEKORACE
// ============================================================================
AFRAME.registerComponent('gradient-obloha', {
  schema: { horni: { default: '#2b6cb0' }, dolni: { default: '#b8e2ff' }, hvezdy: { default: false } },
  update: function () {
    var c = document.createElement('canvas');
    c.width = 256; c.height = 512;
    var ctx = c.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.0, this.data.horni);
    g.addColorStop(0.52, this.data.dolni);
    g.addColorStop(1.0, this.data.horni);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 512);

    if (this.data.hvezdy) {
      ctx.fillStyle = '#ffffff';
      for (var i = 0; i < 180; i++) {
        ctx.fillRect((i * 73) % 256, (i * 41) % 240, (i % 4 === 0) ? 1.8 : 1.0, (i % 4 === 0) ? 1.8 : 1.0);
      }
    }

    var tex = new THREE.CanvasTexture(c);
    var self = this;
    function prirad() {
      var m = self.el.getObject3D('mesh');
      if (m && m.material) { m.material.map = tex; m.material.color.set('#ffffff'); m.material.needsUpdate = true; }
    }
    if (this.el.getObject3D('mesh')) { prirad(); } else { this.el.addEventListener('object3dset', prirad); }
  }
});

AFRAME.registerComponent('teren', {
  schema: { biom: { default: 'louka' }, kvalita: { default: 'stredni' } },
  init: function () {
    this.textury = {};
    this.loader = new THREE.TextureLoader();
    this.vygeneruj();
  },
  update: function () { this.vygeneruj(); },
  nactiPbr: function (cesta, opakovani) {
    if (this.textury[cesta]) { return this.textury[cesta]; }
    var tex = this.loader.load(cesta);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opakovani, opakovani);
    this.textury[cesta] = tex;
    return tex;
  },
  vygeneruj: function () {
    var biom = this.data.biom || 'louka';
    if (biom === 'ar') {
      TEREN_SIT.biom = 'ar';
      this.el.object3D.visible = false;
      return;
    }
    this.el.object3D.visible = true;

    var styl = BIOM_STYL[biom] || BIOM_STYL.louka;
    var seg = this.data.kvalita === 'vysoka' ? 88 : (this.data.kvalita === 'nizka' ? 36 : 58);
    var velikost = 74;

    var geo = new THREE.PlaneGeometry(velikost, velikost, seg, seg);
    geo.rotateX(-Math.PI / 2);

    var pos = geo.attributes.position;
    var vysky = new Float32Array(pos.count);
    for (var i = 0; i < pos.count; i++) {
      var y = vypoctiVyskuTerenu(pos.getX(i), pos.getZ(i), biom);
      pos.setY(i, y);
      vysky[i] = y;
    }
    TEREN_SIT = { velikost: velikost, seg: seg, vysky: vysky, biom: biom };
    geo.computeVertexNormals();

    var norm = geo.attributes.normal;
    var barvy = new Float32Array(pos.count * 3);
    for (var j = 0; j < pos.count; j++) {
      var vy = pos.getY(j);
      var ny = norm.getY(j);
      var skalaVaha = smoothstep(0.86, 0.62, ny);
      var snihVaha = smoothstep(4.0, 7.6, vy);
      var r = lerp(lerp(styl.trava[0], styl.skala[0], skalaVaha), styl.snih[0], snihVaha);
      var g = lerp(lerp(styl.trava[1], styl.skala[1], skalaVaha), styl.snih[1], snihVaha);
      var b = lerp(lerp(styl.trava[2], styl.skala[2], skalaVaha), styl.snih[2], snihVaha);
      barvy[j * 3] = r; barvy[j * 3 + 1] = g; barvy[j * 3 + 2] = b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(barvy, 3));

    var diffCesta = styl.pbr === 'skala' ? 'textury/skala_diff.jpg' : 'textury/trava_diff.jpg';
    var norCesta = styl.pbr === 'skala' ? 'textury/skala_nor.jpg' : 'textury/trava_nor.jpg';
    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.nactiPbr(diffCesta, 18),
      normalMap: this.nactiPbr(norCesta, 18),
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: styl.pbr === 'trava' ? this.nactiPbr('textury/trava_rough.jpg', 18) : null,
      roughness: 0.92,
      metalness: 0.04
    });

    var stary = this.el.getObject3D('mesh');
    if (stary) {
      if (stary.geometry) { stary.geometry.dispose(); }
      if (stary.material) { stary.material.dispose(); }
    }
    this.el.setObject3D('mesh', new THREE.Mesh(geo, mat));
  }
});

AFRAME.registerComponent('svet-dekorace', {
  init: function () {
    var self = this;
    this.kvalita = 'stredni';
    this.biom = 'louka';
    this.vygeneruj('louka', 'stredni');

    this.el.sceneEl.addEventListener('lokace-zmenena', function (evt) {
      self.biom = (evt.detail && evt.detail.lokace) || 'louka';
      self.vygeneruj(self.biom, self.kvalita);
    });
    this.el.sceneEl.addEventListener('kvalita-zmenena', function (evt) {
      self.kvalita = (evt.detail && evt.detail.kvalita) || 'stredni';
      self.vygeneruj(self.biom, self.kvalita);
    });
  },
  pridejGlb: function (modelId, x, z, skala, rotY, biom) {
    var el = document.createElement('a-entity');
    var y = ziskejVyskuSite(x, z, biom);
    el.setAttribute('gltf-model', modelId);
    el.setAttribute('position', x.toFixed(2) + ' ' + (y - 0.05).toFixed(2) + ' ' + z.toFixed(2));
    el.setAttribute('scale', skala + ' ' + skala + ' ' + skala);
    el.setAttribute('rotation', '0 ' + Math.round(rotY) + ' 0');
    this.el.appendChild(el);
  },
  vygeneruj: function (biom, kvalita) {
    while (this.el.firstChild) { this.el.removeChild(this.el.firstChild); }
    // V AR módu na reálné zemi zobrazujeme čistě ovce na skutečné podlaze bez umělé krajiny
    if (biom === 'ar') { return; }

    var pocetStromu = kvalita === 'vysoka' ? 18 : (kvalita === 'nizka' ? 8 : 13);
    var pocetSkal = kvalita === 'vysoka' ? 10 : (kvalita === 'nizka' ? 4 : 7);

    if (biom !== 'vesmir') {
      for (var i = 0; i < pocetStromu; i++) {
        var uhel = (i / pocetStromu) * Math.PI * 2 + (hash2D(i, 11) - 0.5) * 0.35;
        var r = 6.5 + hash2D(i, 23) * 11.0;
        var model = (biom === 'hory' || (biom === 'les' && i % 2 === 0)) ? '#m-borovice' : '#m-briza';
        var skala = (biom === 'hory' ? 1.55 : 1.3) + hash2D(i, 37) * 0.65;
        this.pridejGlb(model, Math.cos(uhel) * r, Math.sin(uhel) * r, skala, hash2D(i, 51) * 360, biom);
      }
    }

    for (var j = 0; j < pocetSkal; j++) {
      var ru = (j / pocetSkal) * Math.PI * 2 + 0.4;
      var rr = 5.0 + hash2D(j, 71) * 8.5;
      var rSkala = (biom === 'hory' || biom === 'vesmir') ? (0.85 + hash2D(j, 83) * 0.85) : (0.45 + hash2D(j, 83) * 0.45);
      this.pridejGlb('#m-skala', Math.cos(ru) * rr, Math.sin(ru) * rr, rSkala, hash2D(j, 97) * 360, biom);
    }

    if (biom === 'louka') {
      for (var p = -2; p <= 2; p++) { this.pridejGlb('#m-plot', p * 1.45, -4.6, 0.72, 0, biom); }
      for (var k = 0; k < 6; k++) {
        this.pridejGlb('#m-kvetina', -2.4 + hash2D(k, 101) * 4.8, -1.4 - hash2D(k, 109) * 2.8, 0.45, k * 60, biom);
      }
    } else if (biom === 'les') {
      for (var h = 0; h < 7; h++) {
        var hu = (h / 7) * Math.PI * 2 + 0.2;
        var hr = 3.6 + hash2D(h, 131) * 3.8;
        this.pridejGlb('#m-houba', Math.cos(hu) * hr, Math.sin(hu) * hr, 0.45 + (h % 3) * 0.15, h * 50, biom);
      }
    } else if (biom === 'vesmir') {
      var zeme = document.createElement('a-sphere');
      zeme.setAttribute('position', '-8 9 -18');
      zeme.setAttribute('radius', '2.5');
      zeme.setAttribute('color', '#3b82f6');
      this.el.appendChild(zeme);
    }
  }
});

// ============================================================================
// 3. PROFESIONÁLNÍ HiDPI CANVAS UI (tlačítka, ikony, vyskakovací okno, HUD)
// ============================================================================
function zaoblenyObdelnik(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}

function nakresliIkonu(ctx, typ, cx, cy, r) {
  ctx.save();
  ctx.strokeStyle = '#ffffff'; ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (typ === 'srdce') {
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.7);
    ctx.bezierCurveTo(cx - r * 1.2, cy - r * 0.1, cx - r * 0.7, cy - r * 1.0, cx, cy - r * 0.25);
    ctx.bezierCurveTo(cx + r * 0.7, cy - r * 1.0, cx + r * 1.2, cy - r * 0.1, cx, cy + r * 0.7);
    ctx.fill();
  } else if (typ === 'ruka') {
    ctx.beginPath(); ctx.arc(cx, cy + r * 0.15, r * 0.48, 0, Math.PI * 2); ctx.stroke();
    for (var i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(cx + i * r * 0.35, cy - r * 0.2); ctx.lineTo(cx + i * r * 0.38, cy - r * 0.8); ctx.stroke(); }
  } else if (typ === 'lebka') {
    ctx.beginPath(); ctx.moveTo(cx - r * 0.55, cy - r * 0.55); ctx.lineTo(cx + r * 0.55, cy + r * 0.55);
    ctx.moveTo(cx + r * 0.55, cy - r * 0.55); ctx.lineTo(cx - r * 0.55, cy + r * 0.55); ctx.stroke();
  } else if (typ === 'hory') {
    ctx.beginPath(); ctx.moveTo(cx - r, cy + r * 0.6); ctx.lineTo(cx - r * 0.2, cy - r * 0.7);
    ctx.lineTo(cx + r * 0.3, cy + r * 0.1); ctx.lineTo(cx + r * 0.6, cy - r * 0.35); ctx.lineTo(cx + r, cy + r * 0.6); ctx.closePath(); ctx.stroke();
  } else if (typ === 'louka' || typ === 'les') {
    ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.85); ctx.lineTo(cx - r * 0.7, cy + r * 0.35); ctx.lineTo(cx + r * 0.7, cy + r * 0.35); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy + r * 0.35); ctx.lineTo(cx, cy + r * 0.8); ctx.stroke();
  } else if (typ === 'vesmir') {
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.95, r * 0.28, -0.35, 0, Math.PI * 2); ctx.stroke();
  } else if (typ === 'ar') {
    ctx.strokeRect(cx - r * 0.7, cy - r * 0.5, r * 1.4, r * 1.0);
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.25, 0, Math.PI * 2); ctx.fill();
  } else if (typ === 'zavrit') {
    ctx.beginPath(); ctx.moveTo(cx - r * 0.4, cy - r * 0.55); ctx.lineTo(cx + r * 0.6, cy); ctx.lineTo(cx - r * 0.4, cy + r * 0.55); ctx.closePath(); ctx.fill();
  } else if (typ === 'zvuk') {
    ctx.beginPath(); ctx.moveTo(cx - r * 0.6, cy - r * 0.25); ctx.lineTo(cx - r * 0.2, cy - r * 0.25);
    ctx.lineTo(cx + r * 0.2, cy - r * 0.65); ctx.lineTo(cx + r * 0.2, cy + r * 0.65);
    ctx.lineTo(cx - r * 0.2, cy + r * 0.25); ctx.lineTo(cx - r * 0.6, cy + r * 0.25); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + r * 0.3, cy, r * 0.42, -0.7, 0.7); ctx.stroke();
  } else if (typ === 'tres') {
    ctx.beginPath();
    for (var t = -1; t <= 1; t += 0.25) {
      var px = cx + t * r * 0.85, py = cy + Math.sin(t * Math.PI * 2) * r * 0.45;
      if (t === -1) { ctx.moveTo(px, py); } else { ctx.lineTo(px, py); }
    }
    ctx.stroke();
  } else if (typ === 'mesh') {
    ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.75); ctx.lineTo(cx + r * 0.75, cy);
    ctx.lineTo(cx, cy + r * 0.75); ctx.lineTo(cx - r * 0.75, cy); ctx.closePath(); ctx.stroke();
  } else if (typ === 'fps') {
    ctx.beginPath(); ctx.arc(cx, cy + r * 0.2, r * 0.65, Math.PI, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy + r * 0.2); ctx.lineTo(cx + r * 0.4, cy - r * 0.35); ctx.stroke();
  } else {
    for (var m = -1; m <= 1; m++) { ctx.beginPath(); ctx.moveTo(cx - r * 0.65, cy + m * r * 0.42); ctx.lineTo(cx + r * 0.65, cy + m * r * 0.42); ctx.stroke(); }
  }
  ctx.restore();
}

AFRAME.registerComponent('profi-tlacitko', {
  schema: { ikona: { default: 'menu' }, nadpis: { default: 'Tlačítko' }, podnadpis: { default: '' }, barva: { default: '#2a3346' }, aktivni: { default: false } },
  init: function () {
    var self = this;
    this.najeto = false;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512; this.canvas.height = 256;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.anisotropy = 4;

    this.el.addEventListener('mouseenter', function () { self.najeto = true; self.prekresli(); });
    this.el.addEventListener('mouseleave', function () { self.najeto = false; self.prekresli(); });

    function nastavMat() {
      var mesh = self.el.getObject3D('mesh');
      if (!mesh) { return; }
      var bok = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.4, metalness: 0.25 });
      var celo = new THREE.MeshBasicMaterial({ map: self.tex });
      mesh.material = [bok, bok, celo, bok, celo, bok];
      self.prekresli();
    }
    if (this.el.getObject3D('mesh')) { nastavMat(); } else { this.el.addEventListener('object3dset', nastavMat); }
  },
  update: function () { if (this.canvas) { this.prekresli(); } },
  prekresli: function () {
    var ctx = this.canvas.getContext('2d');
    var w = 512, h = 256;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0b101b'; ctx.fillRect(0, 0, w, h);

    var grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, this.data.barva); grad.addColorStop(1, '#111827');
    zaoblenyObdelnik(ctx, 12, 12, w - 24, h - 24, 28);
    ctx.fillStyle = grad; ctx.fill();
    ctx.lineWidth = this.najeto ? 10 : (this.data.aktivni ? 8 : 4);
    ctx.strokeStyle = this.najeto ? '#ffffff' : (this.data.aktivni ? '#7ef9ff' : 'rgba(255,255,255,0.28)');
    ctx.stroke();

    ctx.beginPath(); ctx.arc(w - 42, 42, 11, 0, Math.PI * 2);
    ctx.fillStyle = this.data.aktivni ? '#39ff88' : 'rgba(255,255,255,0.2)'; ctx.fill();

    nakresliIkonu(ctx, this.data.ikona, 82, h / 2, 40);

    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 50px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(this.data.nadpis, 146, this.data.podnadpis ? 100 : 128);
    if (this.data.podnadpis) {
      ctx.fillStyle = 'rgba(235, 245, 255, 0.85)';
      ctx.font = '600 30px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText(this.data.podnadpis, 146, 166);
    }
    this.tex.needsUpdate = true;
  }
});

AFRAME.registerComponent('profi-menu-pozadi', {
  init: function () {
    var self = this;
    var c = document.createElement('canvas');
    c.width = 1024; c.height = 730;
    var ctx = c.getContext('2d');
    var grad = ctx.createLinearGradient(0, 0, 1024, 730);
    grad.addColorStop(0, 'rgba(13, 18, 30, 0.94)');
    grad.addColorStop(1, 'rgba(22, 32, 52, 0.94)');
    zaoblenyObdelnik(ctx, 14, 14, 996, 702, 42);
    ctx.fillStyle = grad; ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = '#38bdf8'; ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 54px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('OVČÍ LOUKA  •  VR / AR MENU', 512, 84);

    ctx.fillStyle = '#93c5fd';
    ctx.font = '600 26px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('VR gesta: 2 ruce = Techtle mechtle  |  1 otevřená ruka = Hladit  |  Rychlá pěst = Zabít', 512, 134);

    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.font = '600 24px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('Otevření / zavření menu ve VR: otoč levou dlaň směrem k obličeji (na PC klávesa M)', 512, 684);

    var tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    function prirad() {
      var m = self.el.getObject3D('mesh');
      if (m && m.material) { m.material.map = tex; m.material.transparent = true; m.material.needsUpdate = true; }
    }
    if (this.el.getObject3D('mesh')) { prirad(); } else { this.el.addEventListener('object3dset', prirad); }
  }
});

// ============================================================================
// 4. VYSKAKOVACÍ VR/AR MENU OKNO (gesto levé dlaně + klávesa M + tlačítko Menu)
// ============================================================================
AFRAME.registerComponent('vyskakovaci-menu', {
  init: function () {
    var self = this;
    var scena = this.el.sceneEl;
    this.otevreno = true;
    this.dlanCas = 0;
    this.posledniPrepnuti = 0;
    this.vZapesti = new THREE.Vector3();
    this.vIndex = new THREE.Vector3();
    this.vMalik = new THREE.Vector3();
    this.vA = new THREE.Vector3();
    this.vB = new THREE.Vector3();
    this.vNorm = new THREE.Vector3();
    this.vKam = new THREE.Vector3();
    this.vSmer = new THREE.Vector3();
    this.indikator = document.getElementById('zapesti-indikator');
    this.btnOtevrit = document.getElementById('btn-otevrit-menu');

    scena.dataset.hraBezi = '1';

    var btnZavrit = document.getElementById('btn-zavrit');
    if (btnZavrit) { btnZavrit.addEventListener('dotyk', function () { self.nastavStav(false); }); }
    if (this.btnOtevrit) { this.btnOtevrit.addEventListener('dotyk', function () { self.nastavStav(!self.otevreno); }); }

    window.addEventListener('keydown', function (e) {
      if (e.key === 'm' || e.key === 'M' || e.key === 'Escape') {
        self.nastavStav(!self.otevreno);
      }
    });

    scena.addEventListener('zavri-menu', function () { self.nastavStav(false); });
  },
  nastavStav: function (otevrit) {
    this.otevreno = otevrit;
    var obj = this.el.object3D;
    if (otevrit) {
      // Umístí plovoucí okno přesně 1.15 m před aktuální směr pohledu hráče
      var kam = document.getElementById('kamera');
      if (kam) {
        kam.object3D.getWorldPosition(this.vKam);
        kam.object3D.getWorldDirection(this.vSmer);
        // A-Frame kamera míří po -Z, getWorldDirection vrací +Z -> proto odečítáme vSmer
        this.vSmer.y = 0;
        if (this.vSmer.lengthSq() < 0.001) { this.vSmer.set(0, 0, 1); }
        this.vSmer.normalize();
        obj.position.set(
          this.vKam.x - this.vSmer.x * 1.15,
          Math.max(0.85, this.vKam.y - 0.05),
          this.vKam.z - this.vSmer.z * 1.15
        );
        obj.rotation.set(0, Math.atan2(this.vSmer.x, this.vSmer.z), 0);
      } else {
        obj.position.set(0, 1.24, -1.15);
        obj.rotation.set(0, 0, 0);
      }
      this.el.setAttribute('visible', true);
    } else {
      this.el.setAttribute('visible', false);
      obj.position.set(0, -50, 0);
    }
    this.el.sceneEl.emit('zvuk-efekt', { typ: 'ui' });
  },
  tick: function (t, dt) {
    var scena = this.el.sceneEl;
    var vBr = veBrylich(scena);

    // Tlačítko Menu v rohu ukazujeme jen na PC/Mobilu (ve VR se menu otevírá gestem levé dlaně)
    if (this.btnOtevrit) {
      this.btnOtevrit.object3D.visible = !vBr;
      if (vBr) { this.btnOtevrit.object3D.position.y = -50; }
      else { this.btnOtevrit.object3D.position.y = 2.22; }
    }

    if (!vBr) {
      if (this.indikator) { this.indikator.object3D.visible = false; }
      return;
    }

    // Detekce gesta: otočení levé dlaně směrem k obličeji (0.45 s) přepne vyskakovací menu
    var leva = document.getElementById('leva-ruka');
    var ovl = leva && leva.components['hand-tracking-controls'];
    var kam = document.getElementById('kamera');
    if (!ovl || !ovl.hasPoses || !kam) {
      if (this.indikator) { this.indikator.object3D.visible = false; }
      return;
    }

    var k = ovl.jointPoses;
    this.vZapesti.set(k[12], k[13], k[14]);
    this.vIndex.set(k[5 * 16 + 12], k[5 * 16 + 13], k[5 * 16 + 14]);
    this.vMalik.set(k[17 * 16 + 12], k[17 * 16 + 13], k[17 * 16 + 14]);
    leva.object3D.localToWorld(this.vZapesti);
    leva.object3D.localToWorld(this.vIndex);
    leva.object3D.localToWorld(this.vMalik);

    if (this.indikator) {
      this.indikator.object3D.visible = true;
      this.indikator.object3D.position.copy(this.vZapesti);
      this.indikator.object3D.position.y += 0.04;
    }

    this.vA.subVectors(this.vIndex, this.vZapesti);
    this.vB.subVectors(this.vMalik, this.vZapesti);
    this.vNorm.crossVectors(this.vB, this.vA).normalize();

    kam.object3D.getWorldPosition(this.vKam);
    this.vSmer.subVectors(this.vKam, this.vZapesti);
    var vzdal = this.vSmer.length();
    this.vSmer.normalize();

    var miriNaHlavu = (Math.abs(this.vNorm.dot(this.vSmer)) > 0.78) && vzdal > 0.20 && vzdal < 0.65;
    if (miriNaHlavu) {
      this.dlanCas += Math.min(dt, 100);
      if (this.indikator) { this.indikator.setAttribute('color', '#39ff88'); }
      if (this.dlanCas > 450 && Date.now() - this.posledniPrepnuti > 1400) {
        this.posledniPrepnuti = Date.now();
        this.dlanCas = 0;
        this.nastavStav(!this.otevreno);
      }
    } else {
      this.dlanCas = 0;
      if (this.indikator) { this.indikator.setAttribute('color', '#38bdf8'); }
    }
  }
});

// ============================================================================
// 5. VÝBĚR LOKACE (včetně AR Reálná zem)
// ============================================================================
AFRAME.registerComponent('vyber-lokace', {
  schema: { lokace: { default: 'louka' } },
  init: function () {
    var self = this;
    var scena = this.el.sceneEl;
    this.el.addEventListener('dotyk', function () {
      var lok = self.data.lokace;
      var styl = BIOM_STYL[lok] || BIOM_STYL.louka;
      scena.dataset.lokace = lok;

      // Zvýraznit aktivní tlačítko lokace v menu
      var mapa = { louka: 'btn-louka', hory: 'btn-hory', les: 'btn-les', vesmir: 'btn-vesmir', ar: 'btn-ar' };
      for (var k in mapa) {
        var b = document.getElementById(mapa[k]);
        if (b) { b.setAttribute('profi-tlacitko', 'aktivni', k === lok); }
      }

      var obloha = document.getElementById('obloha');
      if (obloha) {
        obloha.object3D.visible = (lok !== 'ar');
        if (lok !== 'ar') {
          obloha.setAttribute('gradient-obloha', { horni: styl.horni, dolni: styl.dolni, hvezdy: lok === 'les' || lok === 'vesmir' });
        }
      }

      var teren = document.getElementById('teren');
      if (teren) { teren.setAttribute('teren', 'biom', lok); }

      scena.emit('lokace-zmenena', { lokace: lok });
      scena.emit('zavri-menu');
    });
  }
});

// ============================================================================
// 6. VR DETEKCE GEST RUKAMA NA OVCÍCH (2 ruce = Techtle, 1 dlaň = Pet, rychlá pěst = Zabít)
// ============================================================================
AFRAME.registerComponent('vr-ruce', {
  init: function () {
    this.stavRukou = {
      left: { prev: new THREE.Vector3(), maPrev: false, pos: new THREE.Vector3(), pest: false, rychlost: 0, aktivni: false },
      right: { prev: new THREE.Vector3(), maPrev: false, pos: new THREE.Vector3(), pest: false, rychlost: 0, aktivni: false }
    };
    this.box = new THREE.Box3();
    this.bod = new THREE.Vector3();
    this.zapesti = new THREE.Vector3();
  },
  analyzujRuku: function (elId, stav, dtSec) {
    var el = document.getElementById(elId);
    var ovl = el && el.components['hand-tracking-controls'];
    if (!ovl || !ovl.hasPoses) { stav.aktivni = false; stav.maPrev = false; return; }

    var k = ovl.jointPoses;
    // Střed dlaně (kloub 10 = middle-metacarpal) a zápěstí (kloub 0)
    this.zapesti.set(k[12], k[13], k[14]);
    stav.pos.set(k[10 * 16 + 12], k[10 * 16 + 13], k[10 * 16 + 14]);
    el.object3D.localToWorld(this.zapesti);
    el.object3D.localToWorld(stav.pos);

    // Průměrná vzdálenost 4 špiček prstů (9, 14, 19, 24) od zápěstí: < 0.105 m = zavřená pěst
    var spicky = [9, 14, 19, 24];
    var suma = 0;
    for (var i = 0; i < spicky.length; i++) {
      var o = spicky[i] * 16 + 12;
      this.bod.set(k[o], k[o + 1], k[o + 2]);
      el.object3D.localToWorld(this.bod);
      suma += this.bod.distanceTo(this.zapesti);
    }
    stav.pest = (suma / 4) < 0.108;

    if (stav.maPrev && dtSec > 0.001) {
      stav.rychlost = stav.pos.distanceTo(stav.prev) / dtSec;
    } else {
      stav.rychlost = 0;
    }
    stav.prev.copy(stav.pos);
    stav.maPrev = true;
    stav.aktivni = true;
  },
  tick: function (t, dt) {
    var scena = this.el.sceneEl;
    if (!veBrylich(scena)) { return; }
    var dtSec = Math.min(dt, 100) / 1000;

    var L = this.stavRukou.left;
    var R = this.stavRukou.right;
    this.analyzujRuku('leva-ruka', L, dtSec);
    this.analyzujRuku('prava-ruka', R, dtSec);
    if (!L.aktivni && !R.aktivni) { return; }

    var ovceEls = this.el.children;
    for (var i = 0; i < ovceEls.length; i++) {
      var comp = ovceEls[i].components && ovceEls[i].components.ovce;
      if (!comp || comp.mrtva) { continue; }

      this.box.setFromObject(ovceEls[i].object3D).expandByScalar(0.08);
      var dotykL = L.aktivni && this.box.containsPoint(L.pos);
      var dotykR = R.aktivni && this.box.containsPoint(R.pos);

      if (dotykL && dotykR) {
        // OBĚ RUCE SOUČASNĚ NA OVCI -> Techtle mechtle!
        comp.jednaRukaCas = 0;
        comp.provedTechtle();
      } else if (dotykL || dotykR) {
        var ruka = dotykL ? L : R;
        if (ruka.pest && ruka.rychlost > 0.70) {
          // RYCHLÝ ÚDER ZAVŘENOU PĚSTÍ -> Zabít!
          comp.jednaRukaCas = 0;
          comp.provedZabiti();
        } else if (!ruka.pest) {
          // JEDNA OTEVŘENÁ RUKA -> krátká prodleva 160 ms pro případ přiložení 2. ruky, pak Pohlazení (Pet)
          comp.jednaRukaCas = (comp.jednaRukaCas || 0) + Math.min(dt, 100);
          if (comp.jednaRukaCas >= 160) {
            comp.jednaRukaCas = 0;
            comp.provedHlazeni();
          }
        }
      } else {
        comp.jednaRukaCas = 0;
      }
    }
  }
});

// ============================================================================
// 7. ADAPTIVNÍ SPAWNOVÁNÍ OVCÍ (4–8 ovcí, nikdy se nepřemnoží!)
// ============================================================================
AFRAME.registerComponent('stado-spravce', {
  init: function () {
    var self = this;
    this.MIN_OVCI = 4;
    this.CIL_OVCI = 5;
    this.MAX_OVCI = 8;
    this.casovac = 0;

    // Startovní stádo (1 blízko v dosahu rukou, 3 běžné, 1 královská)
    this.spawnOvci('bezna', true, 0.55, -0.70);
    this.spawnOvci('bezna', false, -1.2, -1.6);
    this.spawnOvci('bezna', false, 1.3, -1.9);
    this.spawnOvci('kralovska', false, -0.5, -2.6);
    this.spawnOvci('zlata', false, 1.5, -2.9);

    // Při změně lokace přemísti ovce přesně na nový terén (nebo AR reálnou podlahu)
    this.el.sceneEl.addEventListener('lokace-zmenena', function (evt) {
      var biom = (evt.detail && evt.detail.lokace) || 'louka';
      var deti = self.el.children;
      for (var i = 0; i < deti.length; i++) {
        var c = deti[i].components && deti[i].components.ovce;
        if (c && !c.mrtva) { c.aktualizujNaBiom(biom); }
      }
    });
  },
  spawnOvci: function (druh, blizko, x, z) {
    var zive = this.spocitejZive();
    if (zive.celkem >= this.MAX_OVCI) { return; }

    var biom = this.el.sceneEl.dataset.lokace || 'louka';
    var px = (x !== undefined) ? x : (-2.8 + Math.random() * 5.6);
    var pz = (z !== undefined) ? z : (-1.1 - Math.random() * 3.0);
    var py = ziskejVyskuSite(px, pz, biom);
    var rychlost = druh === 'zlata' ? 0.58 : (druh === 'kralovska' ? 0.30 : (blizko ? 0.25 : 0.36));

    var el = document.createElement('a-entity');
    el.setAttribute('class', 'ovce clickable');
    el.setAttribute('gltf-model', '#m-ovce');
    el.setAttribute('grabbable', '');
    el.setAttribute('ovce', { blizko: !!blizko, rychlost: rychlost, druh: druh });
    el.setAttribute('position', px.toFixed(2) + ' ' + py.toFixed(2) + ' ' + pz.toFixed(2));

    // Kontaktní stín pod kopyty (zvlášť důležitý pro AR na reálné podlaze!)
    var stin = document.createElement('a-circle');
    stin.setAttribute('class', 'ar-stin');
    stin.setAttribute('rotation', '-90 0 0');
    stin.setAttribute('position', '0 0.015 0');
    stin.setAttribute('radius', druh === 'kralovska' ? '0.42' : '0.34');
    stin.setAttribute('material', 'color: #000000; opacity: 0.38; transparent: true; shader: flat');
    el.appendChild(stin);

    if (druh === 'kralovska') {
      var koruna = document.createElement('a-cylinder');
      koruna.setAttribute('position', '0 0.96 0.22');
      koruna.setAttribute('radius', '0.08');
      koruna.setAttribute('height', '0.07');
      koruna.setAttribute('segments-radial', '6');
      koruna.setAttribute('color', '#ffd700');
      koruna.setAttribute('material', 'emissive: #cc9900; emissiveIntensity: 0.5');
      el.appendChild(koruna);
    }

    var srdce = document.createElement('a-octahedron');
    srdce.setAttribute('class', 'srdce');
    srdce.setAttribute('position', '0 1.05 0');
    srdce.setAttribute('radius', '0.09');
    srdce.setAttribute('color', druh === 'bezna' ? '#ff2e93' : '#ffd700');
    srdce.setAttribute('material', 'emissive: ' + (druh === 'bezna' ? '#ff2e93' : '#ffd700') + '; emissiveIntensity: 0.6');
    srdce.setAttribute('visible', 'false');
    el.appendChild(srdce);

    this.el.appendChild(el);
  },
  spocitejZive: function () {
    var celkem = 0, zlate = 0, kralovske = 0, blizke = 0;
    var deti = this.el.children;
    for (var i = 0; i < deti.length; i++) {
      var c = deti[i].components && deti[i].components.ovce;
      if (!c || c.mrtva) { continue; }
      celkem++;
      if (c.data.druh === 'zlata') { zlate++; }
      if (c.data.druh === 'kralovska') { kralovske++; }
      if (c.data.blizko) { blizke++; }
    }
    return { celkem: celkem, zlate: zlate, kralovske: kralovske, blizke: blizke };
  },
  tick: function (t, dt) {
    this.casovac += Math.min(dt, 100);
    if (this.casovac < 2500) { return; }
    this.casovac = 0;

    var s = this.spocitejZive();
    var combo = parseInt(this.el.sceneEl.dataset.combo || '1', 10) || 1;
    // Adaptivní cílová populace: roste s combem, ale nepřekročí MAX_OVCI (8)
    var cil = Math.min(this.MAX_OVCI, this.CIL_OVCI + (combo >= 3 ? 2 : 0) + (combo >= 5 ? 1 : 0));

    if (s.celkem < this.MIN_OVCI || s.celkem < cil) {
      var druh = 'bezna';
      if (s.zlate === 0 && (combo >= 3 || Math.random() < 0.25)) { druh = 'zlata'; }
      else if (s.kralovske === 0 && Math.random() < 0.30) { druh = 'kralovska'; }
      var blizko = s.blizke === 0;
      this.spawnOvci(druh, blizko);
    }
  }
});

// ============================================================================
// 8. RECYKLOVANÝ POOL ČÁSTIC
// ============================================================================
AFRAME.registerComponent('castice-pool', {
  init: function () {
    var self = this;
    var prvky = this.el.querySelectorAll('.castice-item');
    this.pool = [];
    for (var i = 0; i < prvky.length; i++) {
      this.pool.push({ el: prvky[i], aktivni: false, cas: 0, vx: 0, vy: 0, vz: 0 });
    }
    this.index = 0;

    this.el.sceneEl.addEventListener('vystrel-castice', function (evt) {
      var d = evt.detail || {};
      var poz = d.pozice || { x: 0, y: 1, z: -1 };
      var barva = d.barva || '#ff2e93';
      var pocet = Math.min(d.pocet || 7, self.pool.length);
      for (var k = 0; k < pocet; k++) {
        var item = self.pool[self.index];
        self.index = (self.index + 1) % self.pool.length;
        item.aktivni = true; item.cas = 750;
        item.vx = (Math.random() - 0.5) * 1.8;
        item.vy = 1.1 + Math.random() * 1.3;
        item.vz = (Math.random() - 0.5) * 1.8;
        item.el.setAttribute('color', barva);
        item.el.object3D.position.set(poz.x, poz.y + 0.55, poz.z);
        item.el.object3D.scale.set(1, 1, 1);
        item.el.setAttribute('visible', true);
      }
    });
  },
  tick: function (t, dt) {
    var krok = Math.min(dt, 100), s = krok / 1000;
    for (var i = 0; i < this.pool.length; i++) {
      var item = this.pool[i];
      if (!item.aktivni) { continue; }
      item.cas -= krok;
      if (item.cas <= 0) { item.aktivni = false; item.el.setAttribute('visible', false); continue; }
      var pos = item.el.object3D.position;
      pos.x += item.vx * s; pos.y += item.vy * s; pos.z += item.vz * s;
      item.vy -= 2.4 * s;
      var sc = Math.max(0.1, item.cas / 750);
      item.el.object3D.scale.set(sc, sc, sc);
    }
  }
});

// ============================================================================
// 9. KOMPONENTA OVCE (Box3 zarovnání nad terén, skeletální animace, přirozené barvy)
// ============================================================================
AFRAME.registerComponent('ovce', {
  schema: { rychlost: { default: 0.35 }, blizko: { default: false }, druh: { default: 'bezna' } },
  init: function () {
    var self = this;
    var el = this.el;
    var scena = el.sceneEl;

    this.mrtva = false;
    this.chycena = false;
    this.tancuje = 0;
    this.hlazena = 0;
    this.spawnProgres = 0.05; // Plynulý spawn-in efekt
    this.posledniAkce = 0;
    this.posledniKlik = 0;
    this.jednaRukaCas = 0;
    this.zakladniSkala = this.data.druh === 'kralovska' ? 0.86 : (this.data.druh === 'zlata' ? 0.66 : 0.70);
    this.mixer = null;
    this.srdce = el.querySelector('.srdce');
    this.casovacSmazani = null;

    el.object3D.scale.set(0.05, 0.05, 0.05);
    this.vyberCil();

    // Po načtení sheep.glb: zarovnáme spodek modelu na y = 0 přes Box3 a zachováme přirozené barvy
    el.addEventListener('model-loaded', function (evt) {
      var model = evt.detail.model;
      if (!model) { return; }

      // Přesné vyrovnání spodku kopyt nad y = 0 (řeší propadávání pod zem!)
      model.updateMatrixWorld(true);
      var box = new THREE.Box3().setFromObject(model);
      if (isFinite(box.min.y)) {
        model.position.y -= box.min.y;
      }

      model.traverse(function (node) {
        if (node.isMesh && node.material) {
          node.material = node.material.clone();
          if (self.data.druh === 'zlata') {
            node.material.color.set('#ffd54f');
            node.material.emissive = new THREE.Color('#a67c00');
            node.material.emissiveIntensity = 0.35;
            node.material.metalness = 0.5;
            node.material.roughness = 0.35;
          } else if (self.data.druh === 'kralovska') {
            node.material.color.set('#fff5e6');
            node.material.emissive = new THREE.Color('#3b1d5e');
            node.material.emissiveIntensity = 0.15;
          } else {
            // Přirozená bílá ovce – zachovává originální texturu sheep.glb!
            node.material.color.set('#ffffff');
            node.material.roughness = 0.85;
          }
        }
      });

      if (model.animations && model.animations.length > 0) {
        self.mixer = new THREE.AnimationMixer(model);
        self.mixer.clipAction(model.animations[0]).play();
      }
      self.aktualizujNaBiom(scena.dataset.lokace || 'louka');
    });

    el.addEventListener('mouseenter', function () {
      if (self.mrtva || self.spawnProgres < 1) { return; }
      var s = self.zakladniSkala * 1.06;
      el.object3D.scale.set(s, s, s);
    });
    el.addEventListener('mouseleave', function () {
      if (self.spawnProgres < 1) { return; }
      el.object3D.scale.set(self.zakladniSkala, self.zakladniSkala, self.zakladniSkala);
    });

    el.addEventListener('uchopeno', function () {
      if (self.mrtva) { return; }
      self.chycena = true;
    });
    el.addEventListener('pusteno', function () {
      self.chycena = false;
      if (self.mrtva) { return; }
      var pos = el.object3D.position;
      pos.x = Math.max(-3.0, Math.min(3.0, pos.x));
      pos.z = Math.max(-4.5, Math.min(-0.45, pos.z));
      pos.y = self.vyskaPodOvci(pos.x, pos.z);
      el.object3D.rotation.x = 0; el.object3D.rotation.z = 0;
    });

    // PC / Mobil kliknutí (dvojklik = vždy Techtle mechtle, 1 klik = zvolená akce v menu)
    el.addEventListener('click', function () {
      if (self.mrtva || veBrylich(scena)) { return; }
      var ted = Date.now();
      if (ted - self.posledniKlik < 380) {
        self.posledniKlik = 0;
        self.provedTechtle();
        return;
      }
      self.posledniKlik = ted;
      var rezim = scena.dataset.rezim || 'techtle';
      if (rezim === 'hladit') { self.provedHlazeni(); }
      else if (rezim === 'zabit') { self.provedZabiti(); }
      else { self.provedTechtle(); }
    });
  },
  vyskaPodOvci: function (x, z) {
    var biom = this.el.sceneEl.dataset.lokace || 'louka';
    if (biom === 'ar') { return AR_ZEM_Y; }
    // Maximum ze středu a 4 bodů pod kopyty + 1.5 cm rezerva -> ovce se NIKDY nepropadne do svahu
    var r = 0.28;
    var h0 = ziskejVyskuSite(x, z, biom);
    var h1 = ziskejVyskuSite(x + r, z, biom);
    var h2 = ziskejVyskuSite(x - r, z, biom);
    var h3 = ziskejVyskuSite(x, z + r, biom);
    var h4 = ziskejVyskuSite(x, z - r, biom);
    return Math.max(h0, h1, h2, h3, h4) + 0.015;
  },
  aktualizujNaBiom: function (biom) {
    var pos = this.el.object3D.position;
    pos.y = this.vyskaPodOvci(pos.x, pos.z);
    var stin = this.el.querySelector('.ar-stin');
    if (stin) { stin.setAttribute('material', 'opacity', biom === 'ar' ? 0.45 : 0.25); }
  },
  vyberCil: function () {
    if (this.data.blizko) {
      this.cilX = -0.75 + Math.random() * 1.50;
      this.cilZ = -0.55 - Math.random() * 0.65;
    } else {
      this.cilX = -2.8 + Math.random() * 5.6;
      this.cilZ = -1.0 - Math.random() * 3.4;
    }
  },
  provedHlazeni: function () {
    if (this.mrtva || this.tancuje > 0 || this.hlazena > 400) { return; }
    this.hlazena = 1000;
    if (this.srdce) { this.srdce.setAttribute('visible', true); }
    var p = this.el.object3D.position;
    this.el.sceneEl.emit('vystrel-castice', { pozice: { x: p.x, y: p.y, z: p.z }, barva: '#7ef9ff', pocet: 5 });
    this.el.sceneEl.emit('zvuk-efekt', { typ: 'hladit' });
  },
  provedTechtle: function () {
    if (this.mrtva) { return; }
    var ted = Date.now();
    if (ted - this.posledniAkce < 500) { return; }
    this.posledniAkce = ted;

    this.tancuje = 2000; this.hlazena = 0;
    if (this.srdce) { this.srdce.setAttribute('visible', true); }
    var body = this.data.druh === 'zlata' ? 5 : (this.data.druh === 'kralovska' ? 3 : 1);
    var barva = this.data.druh === 'bezna' ? '#ff2e93' : '#ffd700';
    var p = this.el.object3D.position;
    this.el.sceneEl.emit('vystrel-castice', { pozice: { x: p.x, y: p.y, z: p.z }, barva: barva, pocet: 8 });
    this.el.sceneEl.emit('zmena-skore', { delta: body });
    this.el.sceneEl.emit('zvuk-efekt', { typ: this.data.druh === 'bezna' ? 'techtle' : 'vzacna' });
  },
  provedZabiti: function () {
    var self = this;
    if (this.mrtva) { return; }
    this.mrtva = true; this.chycena = false; this.tancuje = 0; this.hlazena = 0;
    if (this.srdce) { this.srdce.setAttribute('visible', false); }

    var p = this.el.object3D.position;
    this.el.sceneEl.emit('vystrel-castice', { pozice: { x: p.x, y: p.y, z: p.z }, barva: '#9ca3af', pocet: 7 });
    this.el.sceneEl.emit('zmena-skore', { delta: -1, resetCombo: true });
    this.el.sceneEl.emit('zvuk-efekt', { typ: 'zabit' });

    this.el.object3D.rotation.z = Math.PI / 2;
    this.casovacSmazani = setTimeout(function () {
      if (self.el.parentNode) { self.el.parentNode.removeChild(self.el); }
    }, 450);
  },
  tick: function (t, dt) {
    if (this.mrtva) { return; }
    var krokMs = Math.min(dt, 100);
    var obj = this.el.object3D;
    var biom = this.el.sceneEl.dataset.lokace || 'louka';

    if (this.spawnProgres < 1) {
      this.spawnProgres = Math.min(1, this.spawnProgres + krokMs / 450);
      var sp = this.zakladniSkala * this.spawnProgres;
      obj.scale.set(sp, sp, sp);
    }

    if (this.mixer) { this.mixer.update((krokMs / 1000) * (this.tancuje > 0 ? 2.2 : 1.0)); }

    var zemeY = this.vyskaPodOvci(obj.position.x, obj.position.z);

    if (this.tancuje > 0) {
      this.tancuje -= krokMs;
      obj.rotation.y += krokMs * 0.013;
      if (!this.chycena) {
        var vyska = biom === 'vesmir' ? 0.55 : 0.25;
        obj.position.y = zemeY + Math.abs(Math.sin(t * (biom === 'vesmir' ? 0.009 : 0.015))) * vyska;
      }
      if (this.tancuje <= 0) {
        this.tancuje = 0;
        if (!this.chycena) { obj.position.y = zemeY; }
        if (this.srdce) { this.srdce.setAttribute('visible', false); }
      }
      return;
    }

    if (this.hlazena > 0) {
      this.hlazena -= krokMs;
      obj.rotation.x = Math.sin(t * 0.02) * 0.12;
      if (this.hlazena <= 0) {
        this.hlazena = 0; obj.rotation.x = 0;
        if (this.srdce) { this.srdce.setAttribute('visible', false); }
      }
      return;
    }

    if (this.chycena) { return; }
    var dx = this.cilX - obj.position.x;
    var dz = this.cilZ - obj.position.z;
    var dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < 0.16) { this.vyberCil(); return; }

    var krok = Math.min(dist, this.data.rychlost * (krokMs / 1000));
    obj.position.x += (dx / dist) * krok;
    obj.position.z += (dz / dist) * krok;
    obj.position.y = this.vyskaPodOvci(obj.position.x, obj.position.z);
    obj.rotation.y = Math.atan2(dx, dz);

    // Jemné naklonění podle sklonu kopce
    var hPred = ziskejVyskuSite(obj.position.x + (dx / dist) * 0.35, obj.position.z + (dz / dist) * 0.35, biom);
    obj.rotation.x = Math.max(-0.35, Math.min(0.35, -(hPred - obj.position.y)));
  },
  remove: function () { clearTimeout(this.casovacSmazani); }
});

// ============================================================================
// 10. HUD KARTA (Skóre, Combo, Rekord, FPS)
// ============================================================================
AFRAME.registerComponent('skore', {
  init: function () {
    var self = this;
    var scena = this.el.sceneEl;
    this.body = 0; this.combo = 1; this.posledniZasah = 0; this.fpsHodnota = null;
    this.rekord = 0;
    try { this.rekord = parseInt(localStorage.getItem('ovci_louka_rekord') || '0', 10) || 0; } catch (e) {}

    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024; this.canvas.height = 280;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.anisotropy = 4;

    function prirad() {
      var m = self.el.getObject3D('mesh');
      if (m && m.material) { m.material.map = self.tex; m.material.transparent = true; m.material.needsUpdate = true; }
      self.vykresli();
    }
    if (this.el.getObject3D('mesh')) { prirad(); } else { this.el.addEventListener('object3dset', prirad); }

    scena.addEventListener('zmena-skore', function (evt) {
      var d = evt.detail || {}, delta = d.delta || 0, ted = Date.now();
      if (d.resetCombo || delta < 0) { self.combo = 1; self.body += delta; }
      else {
        self.combo = (ted - self.posledniZasah < 3500) ? Math.min(5, self.combo + 1) : 1;
        self.posledniZasah = ted;
        self.body += delta * self.combo;
      }
      scena.dataset.combo = String(self.combo);
      if (self.body > self.rekord) {
        self.rekord = self.body;
        try { localStorage.setItem('ovci_louka_rekord', String(self.rekord)); } catch (e) {}
      }
      self.vykresli();
    });

    scena.addEventListener('hud-aktualizace', function (evt) {
      if (evt.detail && evt.detail.fps !== undefined) { self.fpsHodnota = evt.detail.fps; self.vykresli(); }
    });
  },
  vykresli: function () {
    var ctx = this.canvas.getContext('2d');
    var w = 1024, h = 280;
    ctx.clearRect(0, 0, w, h);

    var grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, 'rgba(12, 18, 30, 0.86)'); grad.addColorStop(1, 'rgba(20, 30, 48, 0.86)');
    zaoblenyObdelnik(ctx, 12, 12, w - 24, h - 24, 32);
    ctx.fillStyle = grad; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = this.combo >= 5 ? '#ffd700' : '#38bdf8'; ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#93c5fd'; ctx.font = '600 30px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('TECHTLE MECHTLE', 54, 82);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 104px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(String(this.body), 54, 196);

    ctx.textAlign = 'right';
    ctx.fillStyle = this.combo >= 5 ? '#ffd700' : '#ff6ec7';
    ctx.font = '800 50px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('COMBO ×' + this.combo + (this.combo >= 5 ? ' FEVER!' : ''), w - 54, 102);

    ctx.fillStyle = '#ffd700'; ctx.font = '600 34px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('Rekord: ' + this.rekord, w - 54, 174);

    if (this.fpsHodnota !== null) {
      ctx.fillStyle = '#39ff88'; ctx.font = '700 30px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('FPS: ' + this.fpsHodnota, w - 54, 232);
    }
    this.tex.needsUpdate = true;
  }
});

// ============================================================================
// 11. NASTAVENÍ, REÁLNÉ MP3 ZVUKY A AUTOMATICKÁ AR PODPORA
// ============================================================================
AFRAME.registerComponent('nastaveni', {
  init: function () {
    var self = this;
    var scena = this.el.sceneEl;

    scena.dataset.rezim = 'techtle';
    scena.dataset.combo = '1';
    this.tres = false; this.tresBylZapnut = false; this.ukazFps = false; this.zvuk = true;
    this.kvality = ['nizka', 'stredni', 'vysoka'];
    this.kvalitaPopisky = { nizka: 'Nízké', stredni: 'Střední', vysoka: 'Vysoké' };
    this.kvalitaIdx = 1;
    this.rezimy = ['techtle', 'hladit', 'zabit'];
    this.rezimIdx = 0;

    this.audioCtx = null; this.bufBeceni = null; this.bufAmbient = null;
    this.ambientZdroj = null; this.zvukyNacteny = false;
    this.arVideo = null; this.arStream = null;
    this.snimky = 0; this.fpsCas = 0;

    this.hrac = document.getElementById('hrac');
    this.vychoziHrac = { x: 0, y: -0.4, z: 0 };
    if (this.hrac) {
      this.vychoziHrac.x = this.hrac.object3D.position.x;
      this.vychoziHrac.y = this.hrac.object3D.position.y;
      this.vychoziHrac.z = this.hrac.object3D.position.z;
    }

    var btnTres = document.getElementById('btn-tres');
    var btnPolygony = document.getElementById('btn-polygony');
    var btnFps = document.getElementById('btn-fps');
    var btnZvuk = document.getElementById('btn-zvuk');
    var btnAkcePc = document.getElementById('btn-akce-pc');

    if (btnAkcePc) {
      btnAkcePc.addEventListener('dotyk', function () {
        self.rezimIdx = (self.rezimIdx + 1) % self.rezimy.length;
        var r = self.rezimy[self.rezimIdx];
        scena.dataset.rezim = r;
        var styly = {
          techtle: { ikona: 'srdce', pod: 'Techtle', barva: '#e61e7c' },
          hladit: { ikona: 'ruka', pod: 'Hladit', barva: '#1e874b' },
          zabit: { ikona: 'lebka', pod: 'Zabít', barva: '#d92626' }
        };
        btnAkcePc.setAttribute('profi-tlacitko', { ikona: styly[r].ikona, podnadpis: styly[r].pod, barva: styly[r].barva, aktivni: true });
        self.prehrajZvuk('ui');
      });
    }

    if (btnTres) {
      btnTres.addEventListener('dotyk', function () {
        self.tres = !self.tres;
        btnTres.setAttribute('profi-tlacitko', { barva: self.tres ? '#1e874b' : '#2a3346', podnadpis: self.tres ? 'ZAP' : 'VYP', aktivni: self.tres });
        if (!self.tres && self.hrac) {
          self.hrac.object3D.position.set(self.vychoziHrac.x, self.vychoziHrac.y, self.vychoziHrac.z);
          self.tresBylZapnut = false;
        }
        self.prehrajZvuk('ui');
      });
    }

    if (btnPolygony) {
      btnPolygony.addEventListener('dotyk', function () {
        self.kvalitaIdx = (self.kvalitaIdx + 1) % self.kvality.length;
        var kv = self.kvality[self.kvalitaIdx];
        btnPolygony.setAttribute('profi-tlacitko', {
          podnadpis: self.kvalitaPopisky[kv],
          barva: kv === 'vysoka' ? '#7c3aed' : (kv === 'stredni' ? '#2563eb' : '#475569'),
          aktivni: kv !== 'nizka'
        });
        var teren = document.getElementById('teren');
        if (teren) { teren.setAttribute('teren', 'kvalita', kv); }
        scena.emit('kvalita-zmenena', { kvalita: kv });
        self.prehrajZvuk('ui');
      });
    }

    if (btnFps) {
      btnFps.addEventListener('dotyk', function () {
        self.ukazFps = !self.ukazFps;
        btnFps.setAttribute('profi-tlacitko', { barva: self.ukazFps ? '#1e874b' : '#2a3346', podnadpis: self.ukazFps ? 'ZAP' : 'VYP', aktivni: self.ukazFps });
        self.snimky = 0; self.fpsCas = 0;
        scena.emit('hud-aktualizace', { fps: self.ukazFps ? '--' : null });
        self.prehrajZvuk('ui');
      });
    }

    if (btnZvuk) {
      btnZvuk.addEventListener('dotyk', function () {
        self.zvuk = !self.zvuk;
        btnZvuk.setAttribute('profi-tlacitko', { barva: self.zvuk ? '#1e874b' : '#2a3346', podnadpis: self.zvuk ? 'ZAP' : 'VYP', aktivni: self.zvuk });
        if (self.zvuk) { self.spustAmbient(); self.prehrajZvuk('ui'); } else { self.zastavAmbient(); }
      });
    }

    scena.addEventListener('zvuk-efekt', function (evt) {
      if (evt.detail && evt.detail.typ) { self.prehrajZvuk(evt.detail.typ); }
    });

    // Přepínání živého videa z kamery jako pozadí při aktivaci AR módu (mobil / PC)
    scena.addEventListener('lokace-zmenena', function (evt) {
      var lok = (evt.detail && evt.detail.lokace) || 'louka';
      if (lok === 'ar') {
        self.nastavPruhlednyCanvas(true);
        if (!veBrylich(scena)) {
          self.spustArKameru();
        }
      } else {
        self.zastavArKameru();
        self.nastavPruhlednyCanvas(false);
      }
    });

    // Automatické přepnutí do AR módu na reálnou podlahu při spuštění WebXR AR session
    scena.addEventListener('enter-vr', function () {
      // V nativním WebXR brýlích/AR vypneme HTML <video>, aby nekonkurovalo nativnímu passthrough
      self.zastavArKameru();
      var jeAr = scena.is('ar-mode') || (scena.xrSession && scena.xrSession.environmentBlendMode && scena.xrSession.environmentBlendMode !== 'opaque');
      if (jeAr) {
        self.nastavPruhlednyCanvas(true);
        scena.dataset.lokace = 'ar';
        var teren = document.getElementById('teren');
        var obloha = document.getElementById('obloha');
        if (teren) { teren.setAttribute('teren', 'biom', 'ar'); }
        if (obloha) { obloha.object3D.visible = false; }
        scena.emit('lokace-zmenena', { lokace: 'ar' });
      }
    });
    scena.addEventListener('exit-vr', function () {
      if (scena.dataset.lokace === 'ar') {
        // Při návratu z WebXR AR do 2D prohlížeče necháme AR kameru nebo vrátíme průhlednost
        self.nastavPruhlednyCanvas(true);
        self.spustArKameru();
      }
    });
  },
  nastavPruhlednyCanvas: function (pruhledny) {
    var scena = this.el.sceneEl;
    if (scena.renderer) {
      scena.renderer.setClearColor(0x000000, pruhledny ? 0 : 1);
    }
    if (pruhledny) {
      scena.object3D.background = null;
      document.documentElement.style.background = 'transparent';
      document.body.style.background = 'transparent';
      scena.style.background = 'transparent';
      if (scena.canvas) {
        scena.canvas.style.background = 'transparent';
        scena.canvas.style.position = 'relative';
        scena.canvas.style.zIndex = '1';
      }
    } else if (scena.canvas) {
      scena.canvas.style.zIndex = '';
    }
  },
  spustArKameru: function () {
    var self = this;
    if (this.arStream) {
      if (this.arVideo) { this.arVideo.style.display = 'block'; }
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { return; }

    if (!this.arVideo) {
      var v = document.createElement('video');
      v.id = 'ar-kamera';
      v.autoplay = true;
      v.muted = true;
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('muted', '');
      v.setAttribute('autoplay', '');
      v.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;object-fit:cover;z-index:0;pointer-events:none;';
      document.body.insertBefore(v, document.body.firstChild);
      this.arVideo = v;
    }
    this.arVideo.style.display = 'block';

    // Preferuje zadní kameru na mobilu, na PC automaticky spadne na webkameru
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false
    }).then(function (stream) {
      self.arStream = stream;
      self.arVideo.srcObject = stream;
      var p = self.arVideo.play();
      if (p && p.catch) { p.catch(function () {}); }
    }).catch(function () {
      // Záložní pokus bez omezení facingMode (např. starší webkamera)
      navigator.mediaDevices.getUserMedia({ video: true, audio: false })
        .then(function (stream) {
          self.arStream = stream;
          self.arVideo.srcObject = stream;
          var p = self.arVideo.play();
          if (p && p.catch) { p.catch(function () {}); }
        }).catch(function () {});
    });
  },
  zastavArKameru: function () {
    if (this.arStream) {
      var stopy = this.arStream.getTracks();
      for (var i = 0; i < stopy.length; i++) { stopy[i].stop(); }
      this.arStream = null;
    }
    if (this.arVideo) {
      this.arVideo.srcObject = null;
      this.arVideo.style.display = 'none';
    }
  },
  inicializujAudio: function () {
    var self = this;
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) { return null; }
    if (!this.audioCtx) { this.audioCtx = new AudioCtx(); }
    if (this.audioCtx.state === 'suspended') { this.audioCtx.resume(); }

    if (!this.zvukyNacteny) {
      this.zvukyNacteny = true;
      fetch('zvuky/beceni.mp3').then(function (r) { return r.arrayBuffer(); })
        .then(function (b) { return self.audioCtx.decodeAudioData(b); })
        .then(function (d) { self.bufBeceni = d; }).catch(function () {});
      fetch('zvuky/ambient_louka.mp3').then(function (r) { return r.arrayBuffer(); })
        .then(function (b) { return self.audioCtx.decodeAudioData(b); })
        .then(function (d) { self.bufAmbient = d; if (self.zvuk) { self.spustAmbient(); } }).catch(function () {});
    }
    return this.audioCtx;
  },
  spustAmbient: function () {
    if (!this.zvuk || !this.bufAmbient || !this.audioCtx || this.ambientZdroj) { return; }
    try {
      var src = this.audioCtx.createBufferSource();
      var g = this.audioCtx.createGain();
      src.buffer = this.bufAmbient; src.loop = true; g.gain.value = 0.25;
      src.connect(g); g.connect(this.audioCtx.destination); src.start(0);
      this.ambientZdroj = src;
    } catch (e) {}
  },
  zastavAmbient: function () {
    if (this.ambientZdroj) { try { this.ambientZdroj.stop(); } catch (e) {} this.ambientZdroj = null; }
  },
  prehrajZvuk: function (typ) {
    if (!this.zvuk) { return; }
    try {
      var ctx = this.inicializujAudio();
      if (!ctx) { return; }
      var ted = ctx.currentTime;
      var combo = parseInt(this.el.sceneEl.dataset.combo || '1', 10) || 1;

      if ((typ === 'hladit' || typ === 'techtle' || typ === 'vzacna') && this.bufBeceni) {
        var bSrc = ctx.createBufferSource();
        var bGain = ctx.createGain();
        bSrc.buffer = this.bufBeceni;
        bSrc.playbackRate.value = (typ === 'vzacna' ? 1.15 : 0.92) + Math.random() * 0.16;
        bGain.gain.value = typ === 'hladit' ? 0.55 : 0.42;
        bSrc.connect(bGain); bGain.connect(ctx.destination); bSrc.start(ted);
      }

      if (typ === 'techtle' || typ === 'vzacna') {
        var posun = 1 + (combo - 1) * 0.08;
        var tony = typ === 'vzacna' ? [523, 659, 784, 1046] : [440, 554, 659];
        for (var i = 0; i < tony.length; i++) {
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.type = typ === 'vzacna' ? 'sine' : 'triangle';
          o.frequency.setValueAtTime(tony[i] * posun, ted + i * 0.055);
          g.gain.setValueAtTime(0.09, ted + i * 0.055);
          g.gain.exponentialRampToValueAtTime(0.001, ted + i * 0.055 + 0.28);
          o.connect(g); g.connect(ctx.destination);
          o.start(ted + i * 0.055); o.stop(ted + i * 0.055 + 0.30);
        }
      } else if (typ === 'zabit') {
        var oz = ctx.createOscillator(), gz = ctx.createGain();
        oz.type = 'sawtooth';
        oz.frequency.setValueAtTime(200, ted);
        oz.frequency.exponentialRampToValueAtTime(60, ted + 0.28);
        gz.gain.setValueAtTime(0.08, ted);
        gz.gain.exponentialRampToValueAtTime(0.001, ted + 0.30);
        oz.connect(gz); gz.connect(ctx.destination); oz.start(ted); oz.stop(ted + 0.31);
      } else if (typ === 'ui') {
        var ou = ctx.createOscillator(), gu = ctx.createGain();
        ou.type = 'sine'; ou.frequency.setValueAtTime(720, ted);
        gu.gain.setValueAtTime(0.06, ted); gu.gain.exponentialRampToValueAtTime(0.001, ted + 0.055);
        ou.connect(gu); gu.connect(ctx.destination); ou.start(ted); ou.stop(ted + 0.06);
      }
    } catch (e) {}
  },
  tick: function (t, dt) {
    if (this.tres && this.hrac) {
      this.tresBylZapnut = true;
      var s = t * 0.025;
      this.hrac.object3D.position.set(
        this.vychoziHrac.x + Math.sin(s * 1.7) * 0.015,
        this.vychoziHrac.y + Math.cos(s * 2.3) * 0.012,
        this.vychoziHrac.z + Math.sin(s * 1.3) * 0.010
      );
    } else if (this.tresBylZapnut && this.hrac) {
      this.hrac.object3D.position.set(this.vychoziHrac.x, this.vychoziHrac.y, this.vychoziHrac.z);
      this.tresBylZapnut = false;
    }
    if (this.ukazFps) {
      this.snimky += 1; this.fpsCas += dt;
      if (this.fpsCas >= 500) {
        this.el.sceneEl.emit('hud-aktualizace', { fps: Math.round((this.snimky * 1000) / this.fpsCas) });
        this.snimky = 0; this.fpsCas = 0;
      }
    }
  },
  remove: function () { this.zastavAmbient(); this.zastavArKameru(); }
});
