// Zero-dependency Interactive Science Labs for Study Buddy (works 100% offline).
// 1) Physics: Projectile Motion Simulator
// 2) Math:    Interactive Quadratic & Function Grapher
// 3) Chem:    Bohr Atom & Molecule Explorer

window.StudyLabs = (() => {
  let activeLab = 'projectile';
  let projRaf = null;
  let atomRaf = null;
  let projTime = 0;
  let atomAngle = 0;

  const ELEMENTS = [
    { z: 1, sym: 'H', name: 'Hydrogen', mass: 1, shells: [1], valency: 1, bond: 'Forms H₂, H₂O, CH₄ (covalent)' },
    { z: 2, sym: 'He', name: 'Helium', mass: 4, shells: [2], valency: 0, bond: 'Noble gas — full K shell (inert)' },
    { z: 3, sym: 'Li', name: 'Lithium', mass: 7, shells: [2, 1], valency: 1, bond: 'Alkali metal — forms ionic LiCl' },
    { z: 6, sym: 'C', name: 'Carbon', mass: 12, shells: [2, 4], valency: 4, bond: 'Forms 4 covalent bonds (CH₄, CO₂, DNA)' },
    { z: 7, sym: 'N', name: 'Nitrogen', mass: 14, shells: [2, 5], valency: 3, bond: 'Forms NH₃ and triple-bonded N₂' },
    { z: 8, sym: 'O', name: 'Oxygen', mass: 16, shells: [2, 6], valency: 2, bond: 'Forms H₂O, CO₂, and metal oxides' },
    { z: 10, sym: 'Ne', name: 'Neon', mass: 20, shells: [2, 8], valency: 0, bond: 'Noble gas — full octet (inert)' },
    { z: 11, sym: 'Na', name: 'Sodium', mass: 23, shells: [2, 8, 1], valency: 1, bond: 'Loses 1 e⁻ → Na⁺ (ionic NaCl)' },
    { z: 12, sym: 'Mg', name: 'Magnesium', mass: 24, shells: [2, 8, 2], valency: 2, bond: 'Forms ionic MgO & MgCl₂' },
    { z: 17, sym: 'Cl', name: 'Chlorine', mass: 35, shells: [2, 8, 7], valency: 1, bond: 'Gains 1 e⁻ → Cl⁻ (ionic NaCl, HCl)' }
  ];

  const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';

  function getColors() {
    return isDark()
      ? { bg: '#131c31', grid: '#223050', axis: '#64748b', text: '#e2e8f0', muted: '#94a3b8' }
      : { bg: '#f8fafc', grid: '#e2e8f0', axis: '#475569', text: '#0f172a', muted: '#64748b' };
  }

  // ---------- 1. PROJECTILE MOTION ----------
  function getProjParams() {
    const v0 = Number(document.getElementById('lab-v0')?.value || 24);
    const angle = Number(document.getElementById('lab-angle')?.value || 45);
    const g = Number(document.getElementById('lab-g')?.value || 9.8);
    const rad = (angle * Math.PI) / 180;
    const vx = v0 * Math.cos(rad);
    const vy = v0 * Math.sin(rad);
    const tFlight = (2 * vy) / g;
    const hMax = (vy * vy) / (2 * g);
    const range = (v0 * v0 * Math.sin(2 * rad)) / g;
    return { v0, angle, g, vx, vy, tFlight, hMax, range };
  }

  function drawProjectile(tNow) {
    const canvas = document.getElementById('canvas-projectile');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const p = getProjParams();
    const c = getColors();

    // Update readouts
    document.getElementById('val-v0').textContent = `${p.v0} m/s`;
    document.getElementById('val-angle').textContent = `${p.angle}°`;
    document.getElementById('metric-range').textContent = `${p.range.toFixed(1)} m`;
    document.getElementById('metric-height').textContent = `${p.hMax.toFixed(1)} m`;
    document.getElementById('metric-time').textContent = `${p.tFlight.toFixed(2)} s`;
    document.getElementById('metric-g').textContent = `${p.g.toFixed(1)} m/s²`;

    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, W, H);

    const padL = 46, padB = 36, padT = 26, padR = 24;
    const maxRangeScale = Math.max(60, Math.ceil(p.range / 20) * 20 + 10);
    const maxHScale = Math.max(25, Math.ceil(p.hMax / 10) * 10 + 5);
    const sx = (W - padL - padR) / maxRangeScale;
    const sy = (H - padT - padB) / maxHScale;

    // Grid
    ctx.strokeStyle = c.grid;
    ctx.lineWidth = 1;
    for (let x = 0; x <= maxRangeScale; x += maxRangeScale / 6) {
      const px = padL + x * sx;
      ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, H - padB); ctx.stroke();
      ctx.fillStyle = c.muted; ctx.font = '11px system-ui'; ctx.fillText(`${Math.round(x)}m`, px - 10, H - padB + 16);
    }
    for (let y = 0; y <= maxHScale; y += maxHScale / 5) {
      const py = H - padB - y * sy;
      ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(W - padR, py); ctx.stroke();
      ctx.fillStyle = c.muted; ctx.font = '11px system-ui'; ctx.fillText(`${Math.round(y)}m`, 8, py + 4);
    }

    // Ground & axes
    ctx.strokeStyle = c.axis; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(padL, padT); ctx.lineTo(padL, H - padB); ctx.lineTo(W - padR, H - padB); ctx.stroke();

    // Full predicted parabola (dashed)
    ctx.save();
    ctx.strokeStyle = '#0d9488';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const t = (p.tFlight * i) / 80;
      const x = p.vx * t;
      const y = p.vy * t - 0.5 * p.g * t * t;
      const px = padL + x * sx;
      const py = H - padB - Math.max(0, y) * sy;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // Peak marker
    const peakX = padL + (p.range / 2) * sx;
    const peakY = H - padB - p.hMax * sy;
    ctx.fillStyle = '#d97706';
    ctx.beginPath(); ctx.arc(peakX, peakY, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.text; ctx.font = 'bold 11px system-ui';
    ctx.fillText(`Peak ${p.hMax.toFixed(1)}m`, peakX - 28, peakY - 10);

    // Animated ball
    const tCur = Math.min(p.tFlight, tNow);
    const bx = p.vx * tCur;
    const by = Math.max(0, p.vy * tCur - 0.5 * p.g * tCur * tCur);
    const px = padL + bx * sx;
    const py = H - padB - by * sy;

    // Velocity vector arrow
    const vNowY = p.vy - p.g * tCur;
    ctx.strokeStyle = '#4f46e5'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + p.vx * 1.4, py - vNowY * 1.4); ctx.stroke();

    ctx.fillStyle = '#4f46e5';
    ctx.beginPath(); ctx.arc(px, py, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(px - 2.5, py - 2.5, 2.5, 0, Math.PI * 2); ctx.fill();
  }

  function launchProjectile() {
    cancelAnimationFrame(projRaf);
    projTime = 0;
    const p = getProjParams();
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      projTime += dt;
      drawProjectile(projTime);
      if (projTime < p.tFlight && activeLab === 'projectile') {
        projRaf = requestAnimationFrame(step);
      }
    };
    projRaf = requestAnimationFrame(step);
  }

  // ---------- 2. QUADRATIC GRAPHER ----------
  function getQuadParams() {
    const a = Number(document.getElementById('lab-qa')?.value || 1);
    const b = Number(document.getElementById('lab-qb')?.value || -5);
    const cVal = Number(document.getElementById('lab-qc')?.value || 6);
    const disc = b * b - 4 * a * cVal;
    let rootsText = 'Complex (none real)';
    const roots = [];
    if (Math.abs(a) < 1e-9) {
      if (Math.abs(b) > 1e-9) {
        const r = -cVal / b;
        roots.push(r);
        rootsText = `x = ${r.toFixed(2)}`;
      } else {
        rootsText = 'Constant line';
      }
    } else if (disc > 0) {
      const r1 = (-b - Math.sqrt(disc)) / (2 * a);
      const r2 = (-b + Math.sqrt(disc)) / (2 * a);
      roots.push(r1, r2);
      rootsText = `${r1.toFixed(2)}, ${r2.toFixed(2)}`;
    } else if (Math.abs(disc) < 1e-6) {
      const r = -b / (2 * a);
      roots.push(r);
      rootsText = `${r.toFixed(2)} (double)`;
    }
    const vx = Math.abs(a) > 1e-9 ? -b / (2 * a) : 0;
    const vy = a * vx * vx + b * vx + cVal;
    return { a, b, cVal, disc, roots, rootsText, vx, vy };
  }

  function drawQuadratic() {
    const canvas = document.getElementById('canvas-quadratic');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const q = getQuadParams();
    const col = getColors();

    const sign = (v) => (v >= 0 ? `+ ${v}` : `− ${Math.abs(v)}`);
    document.getElementById('val-qa').textContent = q.a;
    document.getElementById('val-qb').textContent = q.b;
    document.getElementById('val-qc').textContent = q.cVal;
    document.getElementById('metric-eq').textContent = `y = ${q.a}x² ${sign(q.b)}x ${sign(q.cVal)}`;
    document.getElementById('metric-disc').textContent = q.disc.toFixed(1);
    document.getElementById('metric-roots').textContent = q.rootsText;
    document.getElementById('metric-vertex').textContent = `(${q.vx.toFixed(1)}, ${q.vy.toFixed(1)})`;

    ctx.fillStyle = col.bg;
    ctx.fillRect(0, 0, W, H);

    const xMin = -8, xMax = 8, yMin = -10, yMax = 14;
    const sx = W / (xMax - xMin);
    const sy = H / (yMax - yMin);
    const tx = (x) => (x - xMin) * sx;
    const ty = (y) => H - (y - yMin) * sy;

    // Grid
    ctx.strokeStyle = col.grid; ctx.lineWidth = 1;
    for (let x = xMin; x <= xMax; x++) {
      ctx.beginPath(); ctx.moveTo(tx(x), 0); ctx.lineTo(tx(x), H); ctx.stroke();
    }
    for (let y = yMin; y <= yMax; y += 2) {
      ctx.beginPath(); ctx.moveTo(0, ty(y)); ctx.lineTo(W, ty(y)); ctx.stroke();
    }

    // Axes
    ctx.strokeStyle = col.axis; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(0, ty(0)); ctx.lineTo(W, ty(0)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(tx(0), 0); ctx.lineTo(tx(0), H); ctx.stroke();

    // Curve
    ctx.strokeStyle = '#4f46e5'; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 240; i++) {
      const x = xMin + ((xMax - xMin) * i) / 240;
      const y = q.a * x * x + q.b * x + q.cVal;
      if (i === 0) ctx.moveTo(tx(x), ty(y)); else ctx.lineTo(tx(x), ty(y));
    }
    ctx.stroke();

    // Roots
    q.roots.forEach((r) => {
      if (r >= xMin && r <= xMax) {
        ctx.fillStyle = '#059669';
        ctx.beginPath(); ctx.arc(tx(r), ty(0), 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = col.text; ctx.font = 'bold 11px system-ui';
        ctx.fillText(`(${r.toFixed(1)}, 0)`, tx(r) - 18, ty(0) - 10);
      }
    });

    // Vertex
    if (Math.abs(q.a) > 1e-9 && q.vy >= yMin && q.vy <= yMax) {
      ctx.fillStyle = '#d97706';
      ctx.beginPath(); ctx.arc(tx(q.vx), ty(q.vy), 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col.text; ctx.font = 'bold 11px system-ui';
      const labelY = q.a > 0 ? ty(q.vy) + 18 : ty(q.vy) - 10;
      ctx.textAlign = 'center';
      ctx.fillText(`V(${q.vx.toFixed(1)}, ${q.vy.toFixed(1)})`, tx(q.vx), labelY);
      ctx.textAlign = 'start';
    }
  }

  // ---------- 3. BOHR ATOM ----------
  function getSelectedElement() {
    const z = Number(document.getElementById('lab-element')?.value || 6);
    return ELEMENTS.find((e) => e.z === z) || ELEMENTS[3];
  }

  function drawAtomFrame() {
    const canvas = document.getElementById('canvas-atom');
    if (!canvas || activeLab !== 'atom') return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const cx = W / 2, cy = H / 2;
    const el = getSelectedElement();
    const col = getColors();

    document.getElementById('metric-atom-z').textContent = `${el.z} protons`;
    document.getElementById('metric-atom-mass').textContent = `${el.mass} u (${el.mass - el.z} n⁰)`;
    document.getElementById('metric-atom-cfg').textContent = el.shells.join(', ');
    document.getElementById('metric-atom-valency').textContent = `${el.valency}`;
    document.getElementById('atom-bond-note').textContent = el.bond;

    ctx.fillStyle = col.bg;
    ctx.fillRect(0, 0, W, H);

    // Electron shells
    const shellNames = ['K', 'L', 'M', 'N'];
    const baseR = 46;
    const stepR = 38;
    el.shells.forEach((count, si) => {
      const r = baseR + si * stepR;
      ctx.strokeStyle = col.axis;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.fillStyle = col.muted;
      ctx.font = 'bold 11px system-ui';
      ctx.fillText(shellNames[si], cx + r + 6, cy + 4);

      const dir = si % 2 === 0 ? 1 : -1;
      const speed = 1 / (1 + si * 0.45);
      for (let e = 0; e < count; e++) {
        const theta = atomAngle * dir * speed + (e * Math.PI * 2) / count;
        const ex = cx + Math.cos(theta) * r;
        const ey = cy + Math.sin(theta) * r;
        ctx.fillStyle = si === el.shells.length - 1 ? '#d97706' : '#0d9488';
        ctx.beginPath(); ctx.arc(ex, ey, 6.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      }
    });

    // Nucleus
    const grad = ctx.createRadialGradient(cx - 5, cy - 5, 4, cx, cy, 24);
    grad.addColorStop(0, '#818cf8');
    grad.addColorStop(1, '#4f46e5');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(el.sym, cx, cy - 3);
    ctx.font = '10px system-ui';
    ctx.fillText(`Z=${el.z}`, cx, cy + 11);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';

    atomAngle += 0.014;
    if (!document.body.classList.contains('low-bw')) {
      atomRaf = requestAnimationFrame(drawAtomFrame);
    }
  }

  function showLab(name) {
    activeLab = name;
    cancelAnimationFrame(projRaf);
    cancelAnimationFrame(atomRaf);
    document.querySelectorAll('.lab-panel').forEach((p) => p.style.display = p.dataset.lab === name ? 'block' : 'none');
    document.querySelectorAll('.lab-tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.lab === name));
    if (name === 'projectile') drawProjectile(0);
    if (name === 'quadratic') drawQuadratic();
    if (name === 'atom') drawAtomFrame();
  }

  function getTutorPrompt() {
    if (activeLab === 'projectile') {
      const p = getProjParams();
      return {
        subject: 'Physics',
        prompt: `In the Projectile Motion Lab, I launched at v₀ = ${p.v0} m/s, angle = ${p.angle}°, gravity = ${p.g} m/s². The simulator shows Range = ${p.range.toFixed(1)} m, Max Height = ${p.hMax.toFixed(1)} m, Flight Time = ${p.tFlight.toFixed(2)} s. Explain how changing the angle or gravity affects these numbers!`
      };
    }
    if (activeLab === 'quadratic') {
      const q = getQuadParams();
      return {
        subject: 'Mathematics',
        prompt: `In the Quadratic Grapher Lab, I plotted y = ${q.a}x² + (${q.b})x + (${q.cVal}). The discriminant is Δ = ${q.disc.toFixed(1)}, vertex is (${q.vx.toFixed(1)}, ${q.vy.toFixed(1)}), and roots are: ${q.rootsText}. Explain how the discriminant connects to the graph!`
      };
    }
    const el = getSelectedElement();
    return {
      subject: 'Chemistry',
      prompt: `In the Bohr Atom Lab, I am exploring ${el.name} (${el.sym}, Z = ${el.z}, Mass = ${el.mass} u) with shell configuration ${el.shells.join(', ')} and valency ${el.valency}. Explain why it forms those chemical bonds!`
    };
  }

  function init() {
    const sel = document.getElementById('lab-element');
    if (sel && sel.options.length === 0) {
      ELEMENTS.forEach((e) => sel.add(new Option(`${e.z}. ${e.name} (${e.sym})`, e.z)));
      sel.value = '6';
    }
    document.querySelectorAll('.lab-tab-btn').forEach((b) => {
      b.addEventListener('click', () => showLab(b.dataset.lab));
    });
    ['lab-v0', 'lab-angle', 'lab-g'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', () => drawProjectile(0));
    });
    document.getElementById('btn-launch-proj')?.addEventListener('click', launchProjectile);
    ['lab-qa', 'lab-qb', 'lab-qc'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', drawQuadratic);
    });
    document.getElementById('lab-element')?.addEventListener('change', () => {
      cancelAnimationFrame(atomRaf);
      drawAtomFrame();
    });
    showLab('projectile');
  }

  return { init, showLab, getTutorPrompt, redraw: () => showLab(activeLab) };
})();
