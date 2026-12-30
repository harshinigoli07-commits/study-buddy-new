// Study Buddy Frontend Controller — Multimodal, Multilingual, Adaptive & Offline-Ready.
(() => {
  const $ = (id) => document.getElementById(id);
  const OFF = window.STUDY_BUDDY_OFFLINE;

  // Persistent student identity & preferences
  let studentId = localStorage.getItem('sb_student_id');
  if (!studentId) {
    studentId = 'stu-' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('sb_student_id', studentId);
  }
  let state = {
    name: localStorage.getItem('sb_name') || 'Student',
    grade: Number(localStorage.getItem('sb_grade') || 9),
    langCode: localStorage.getItem('sb_lang') || 'en-IN',
    subject: 'Auto',
    pedagogy: 'socratic',
    model: localStorage.getItem('sb_model') || 'gemini-3.5-flash-lite',
    lowBw: localStorage.getItem('sb_low_bw') === '1',
    dyslexia: localStorage.getItem('sb_dyslexia') === '1',
    theme: localStorage.getItem('sb_theme') || 'light',
    history: [],
    pendingImageBlob: null,
    pendingImageUrl: null,
    pendingImageName: '',
    curriculum: [],
    profile: null,
    deferredPrompt: null,
    lastBotText: ''
  };

  let camStream = null;
  let recognition = null;
  let isRecording = false;

  const BADGE_ICONS = {
    spark: '✦', camera: '📷', trophy: '🏆', globe: '🌐', atom: '⚛',
    sigma: '∑', bolt: '⚡', flask: '⚗', flame: '🔥', crown: '♛'
  };

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => t.classList.remove('show'), 2800);
  }

  function langName() {
    return (OFF.i18n[state.langCode] || OFF.i18n['en-IN']).langName;
  }

  function applyI18n() {
    const dict = OFF.i18n[state.langCode] || OFF.i18n['en-IN'];
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n');
      if (dict[k]) el.textContent = dict[k];
    });
    if ($('chat-input')) $('chat-input').placeholder = dict.placeholder;
  }

  function applyPrefs() {
    document.documentElement.setAttribute('data-theme', state.theme);
    document.body.classList.toggle('low-bw', state.lowBw);
    document.body.classList.toggle('dyslexia', state.dyslexia);
    $('btn-low-bw').classList.toggle('active', state.lowBw);
    $('btn-dyslexia').classList.toggle('active', state.dyslexia);
    $('student-name').value = state.name;
    $('avatar-initial').textContent = (state.name || 'S')[0].toUpperCase();
    $('grade-select').value = String(state.grade);
    $('lang-select').value = state.langCode;
    applyI18n();
  }

  function updateConnectivityUI() {
    const online = navigator.onLine;
    $('conn-pill').classList.toggle('offline', !online);
    $('conn-text').textContent = online ? 'Online' : 'Offline Mode';
    const queue = getOfflineQueue();
    const diag = $('offline-diag');
    if (diag) {
      diag.textContent = `Network: ${online ? 'Online' : 'Offline'}  •  Pending sync items: ${queue.length}  •  PWA Service Worker: ${'serviceWorker' in navigator ? 'Active' : 'Unavailable'}  •  Image mode: ${state.lowBw ? 'Ultra-light (800px, q=0.65)' : 'Standard (1280px, q=0.8)'}`;
    }
  }

  function getOfflineQueue() {
    try { return JSON.parse(localStorage.getItem('sb_offline_queue') || '[]'); } catch { return []; }
  }
  function pushOfflineQueue(item) {
    const q = getOfflineQueue();
    q.push(item);
    localStorage.setItem('sb_offline_queue', JSON.stringify(q.slice(-40)));
    updateConnectivityUI();
  }

  async function syncOfflineQueue(silent = false) {
    const q = getOfflineQueue();
    if (!q.length) {
      if (!silent) toast('All progress is already synced!');
      return;
    }
    try {
      const r = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ student_id: studentId, items: q })
      });
      if (!r.ok) throw Error('Sync failed');
      const d = await r.json();
      localStorage.removeItem('sb_offline_queue');
      if (d.profile) renderProfile(d.profile);
      updateConnectivityUI();
      toast(`Synced ${d.synced} offline item(s)!`);
    } catch {
      if (!silent) toast('Still offline — will sync when reconnected.');
    }
  }

  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function cleanForSpeech(text) {
    return (text || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[`*_#>~]/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function speakText(text) {
    if (!('speechSynthesis' in window)) return toast('Text-to-speech not supported in this browser.');
    const cleaned = cleanForSpeech(text);
    if (!cleaned) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(cleaned);
    u.lang = state.langCode;
    u.rate = Number($('voice-rate').value || 1);
    window.speechSynthesis.speak(u);
  }

  // Client-side image compression for low-bandwidth accessibility
  async function compressImage(fileOrBlob) {
    const maxDim = state.lowBw ? 800 : 1280;
    const quality = state.lowBw ? 0.65 : 0.8;
    const origKB = Math.max(1, Math.round(fileOrBlob.size / 1024));
    const bmp = await createImageBitmap(fileOrBlob);
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * scale));
    c.height = Math.max(1, Math.round(bmp.height * scale));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
    const newKB = Math.max(1, Math.round(blob.size / 1024));
    return { blob, origKB, newKB, width: c.width, height: c.height };
  }

  async function attachImageFile(file, label) {
    try {
      const comp = await compressImage(file);
      state.pendingImageBlob = comp.blob;
      if (state.pendingImageUrl) URL.revokeObjectURL(state.pendingImageUrl);
      state.pendingImageUrl = URL.createObjectURL(comp.blob);
      state.pendingImageName = label || file.name || 'problem.jpg';
      $('attach-preview').src = state.pendingImageUrl;
      $('attach-name').textContent = state.pendingImageName;
      $('attach-info').textContent = `Compressed ${comp.origKB} KB → ${comp.newKB} KB (${comp.width}×${comp.height})`;
      $('attach-bar').classList.add('show');
    } catch {
      toast('Could not read that image. Try JPG or PNG.');
    }
  }

  function clearAttachment() {
    state.pendingImageBlob = null;
    if (state.pendingImageUrl) URL.revokeObjectURL(state.pendingImageUrl);
    state.pendingImageUrl = null;
    $('attach-bar').classList.remove('show');
    $('file-input').value = '';
  }

  // View switching
  function switchView(name) {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    $('sidebar').classList.remove('open');
    if (name === 'labs') window.StudyLabs.redraw();
    if (name === 'progress') { loadProfile(); loadLeaderboard(); }
    if (name === 'guide') renderGuide();
  }

  // Render profile stats, mastery, badges & recommended next topics
  function renderProfile(p) {
    state.profile = p;
    $('level-title').textContent = p.level?.title || 'Curious Explorer';
    $('xp-text').textContent = `${p.xp || 0} XP`;
    $('xp-fill').style.width = `${p.level?.progress_pct || 0}%`;
    $('stat-streak').textContent = p.streak || 1;
    $('stat-badges').textContent = (p.badges || []).length;
    $('stat-asked').textContent = p.questions_asked || 0;

    // Subject XP bars
    const sxp = p.subject_xp || { Mathematics: 0, Physics: 0, Chemistry: 0 };
    const maxSxp = Math.max(50, ...Object.values(sxp));
    const barsEl = $('subject-xp-bars');
    if (barsEl) {
      barsEl.innerHTML = '';
      const colors = { Mathematics: 'var(--math)', Physics: 'var(--phys)', Chemistry: 'var(--chem)' };
      ['Mathematics', 'Physics', 'Chemistry'].forEach((s) => {
        const val = sxp[s] || 0;
        const row = el('div', '', 'progress-row');
        const head = el('div', '', 'progress-head');
        head.append(el('span', s), el('span', `${val} XP`));
        const bar = el('div', '', 'xp-bar');
        const fill = el('span');
        fill.style.width = `${Math.round((val / maxSxp) * 100)}%`;
        fill.style.background = colors[s];
        bar.append(fill);
        row.append(head, bar);
        barsEl.append(row);
      });
    }

    // Recommended topics
    const recEl = $('recommended-list');
    if (recEl) {
      recEl.innerHTML = '';
      (p.recommended_topics || []).forEach((r) => {
        const btn = el('button', '', 'sample-card');
        btn.style.padding = '9px 12px';
        btn.append(el('span', r.subject, `sample-tag tag-${r.subject}`), el('strong', r.topic), el('span', r.reason));
        btn.onclick = () => {
          $('quiz-topic').value = r.topic;
          $('quiz-subject').value = r.subject;
          switchView('quiz');
        };
        recEl.append(btn);
      });
    }

    // Badges
    const bgEl = $('badge-grid');
    if (bgEl && p.badge_catalog) {
      bgEl.innerHTML = '';
      const owned = new Set(p.badges || []);
      p.badge_catalog.forEach((b) => {
        const card = el('div', '', 'badge-card' + (owned.has(b.id) ? ' earned' : ''));
        card.append(el('div', BADGE_ICONS[b.icon] || '★', 'badge-ico'), el('strong', b.name), el('span', b.desc));
        bgEl.append(card);
      });
    }

    // Mastery list
    const mEl = $('mastery-list');
    if (mEl) {
      const mList = p.mastery || [];
      if (!mList.length) {
        mEl.textContent = 'Take a practice quiz to start tracking topic mastery!';
      } else {
        mEl.innerHTML = '';
        mList.forEach((m) => {
          const row = el('div', '', 'progress-row');
          const head = el('div', '', 'progress-head');
          head.append(el('span', `${m.topic} (${m.level})`), el('span', `${m.accuracy}% (${m.correct}/${m.attempts})`));
          const bar = el('div', '', 'xp-bar');
          const fill = el('span');
          fill.style.width = `${m.accuracy}%`;
          fill.style.background = m.accuracy >= 80 ? 'var(--success)' : m.accuracy >= 55 ? 'var(--chem)' : 'var(--danger)';
          bar.append(fill);
          row.append(head, bar);
          mEl.append(row);
        });
      }
    }
  }

  async function loadHealthAndModels() {
    try {
      const r = await fetch('/api/health');
      const d = await r.json();
      const sel = $('model-select');
      sel.innerHTML = '';
      (d.models || []).forEach((m) => sel.add(new Option(m.label, m.id)));
      sel.value = [...sel.options].some((o) => o.value === state.model) ? state.model : d.default_model;
      state.model = sel.value;
    } catch { /* offline fallback keeps default option */ }
  }

  async function loadProfile() {
    try {
      const r = await fetch(`/api/profile/${encodeURIComponent(studentId)}`);
      if (r.ok) renderProfile(await r.json());
    } catch { /* offline safe */ }
  }

  async function saveProfile() {
    localStorage.setItem('sb_name', state.name);
    localStorage.setItem('sb_grade', String(state.grade));
    localStorage.setItem('sb_lang', state.langCode);
    $('avatar-initial').textContent = (state.name || 'S')[0].toUpperCase();
    try {
      const r = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ student_id: studentId, name: state.name, grade: state.grade, language: langName() })
      });
      if (r.ok) renderProfile(await r.json());
    } catch { /* offline */ }
  }

  async function loadLeaderboard() {
    const tbody = $('leaderboard-body');
    if (!tbody) return;
    try {
      const r = await fetch('/api/leaderboard');
      const d = await r.json();
      tbody.innerHTML = '';
      (d.entries || []).forEach((e) => {
        const tr = document.createElement('tr');
        if (e.id === studentId) tr.className = 'board-row-me';
        const nm = e.is_demo ? `${e.name} *` : e.name;
        tr.append(
          el('td', String(e.rank)),
          el('td', nm),
          el('td', `G${e.grade}`),
          el('td', `🔥 ${e.streak}`),
          el('td', `${e.xp}`)
        );
        tbody.append(tr);
      });
    } catch {
      tbody.innerHTML = '<tr><td colspan="5">Connect online to view live leaderboard.</td></tr>';
    }
  }

  async function loadCurriculum() {
    try {
      const r = await fetch('/api/curriculum');
      const d = await r.json();
      state.curriculum = d.cards || [];
      localStorage.setItem('sb_curriculum', JSON.stringify(state.curriculum));
    } catch {
      try { state.curriculum = JSON.parse(localStorage.getItem('sb_curriculum') || '[]'); } catch { state.curriculum = []; }
    }
    renderGuide();
  }

  function renderGuide() {
    const grid = $('guide-grid');
    if (!grid) return;
    const q = ($('guide-search').value || '').toLowerCase();
    const subj = $('guide-subject').value;
    grid.innerHTML = '';
    const cards = state.curriculum.filter((c) => {
      if (subj !== 'All' && c.subject !== subj) return false;
      if (!q) return true;
      return [c.topic, c.summary, c.formula, (c.keywords || []).join(' ')].join(' ').toLowerCase().includes(q);
    });
    if (!cards.length) {
      grid.append(el('p', 'No matching formula cards found. Connect online once to cache the full curriculum.'));
      return;
    }
    cards.forEach((c) => {
      const card = el('div', '', 'card formula-card');
      const top = el('div', '', 'chip-bar');
      top.append(el('span', c.subject, `sample-tag tag-${c.subject}`), el('span', `Grades ${(c.grades || []).join(', ')}`, 'meta-pill'));
      const askBtn = el('button', 'Ask Tutor →', 'btn btn-sm');
      askBtn.style.alignSelf = 'flex-start';
      askBtn.style.marginTop = '4px';
      askBtn.onclick = () => {
        switchView('tutor');
        sendChat(`Explain ${c.topic} with a worked example and a real-world analogy.`);
      };
      card.append(
        top,
        el('h3', c.topic),
        el('div', c.formula, 'formula-pill'),
        el('p', c.summary, ''),
        el('div', `Example: ${c.example}`, 'ocr-box'),
        el('div', `Real world: ${c.real_world}`, 'realworld-box'),
        askBtn
      );
      grid.append(card);
    });
  }

  // Chat UI helpers
  function hideWelcome() {
    const w = $('welcome-state');
    if (w) w.style.display = 'none';
  }

  function appendUserMessage(text, imgUrl) {
    hideWelcome();
    const box = el('div', '', 'msg msg-user');
    if (imgUrl) {
      const img = document.createElement('img');
      img.src = imgUrl;
      img.alt = 'Uploaded problem';
      box.append(img);
    }
    box.append(el('div', text || '(Photo problem)', 'msg-text'));
    $('chat-log').append(box);
    $('chat-log').scrollTop = $('chat-log').scrollHeight;
  }

  function appendBotMessage(data) {
    hideWelcome();
    const box = el('div', '', 'msg msg-bot');

    // Meta pills
    const meta = el('div', '', 'msg-meta');
    if (data.subject) meta.append(el('span', data.subject, `sample-tag tag-${data.subject}`));
    if (data.topic && data.topic !== data.subject) meta.append(el('span', data.topic, 'meta-pill'));
    if (data.provider === 'offline-rag') {
      meta.append(el('span', 'Offline RAG + SymPy', 'meta-pill offline'));
    } else {
      meta.append(el('span', data.model_used || data.provider, 'meta-pill'));
    }
    if (data.verification) meta.append(el('span', '✓ Verified', 'meta-pill verified'));
    if (data.xp_gained) meta.append(el('span', `+${data.xp_gained} XP`, 'meta-pill'));
    box.append(meta);

    // OCR Transcription panel
    if (data.transcription) {
      const ocr = el('div', '', 'ocr-box');
      ocr.append(el('strong', 'Handwriting / Image Read: '), el('span', data.transcription));
      box.append(ocr);
    }

    // SymPy verification box
    if (data.verification) {
      const v = data.verification;
      const vb = el('div', '', 'verify-box');
      vb.textContent = `✓ ${v.engine} (${v.kind}): ${v.input} ⇒ ${v.result}`;
      box.append(vb);
    }

    // Main reply text
    const body = el('div', data.reply, 'msg-text');
    box.append(body);

    // Real-world example
    if (data.real_world) {
      const rw = el('div', '', 'realworld-box');
      rw.append(el('strong', 'Real-World Connection: '), el('span', data.real_world));
      box.append(rw);
    }

    // Follow-up
    if (data.follow_up) {
      const fu = el('p', data.follow_up, '');
      fu.style.cssText = 'margin:8px 0 0;font-weight:600;color:var(--accent);font-size:0.88rem';
      box.append(fu);
    }

    // RAG Citations
    if (data.citations && data.citations.length) {
      const cb = el('div', '', 'cite-box');
      cb.textContent = 'Curriculum Grounding: ' + data.citations.map((c) => `${c.subject} • ${c.topic} (score ${c.score})`).join('  |  ');
      box.append(cb);
    }

    // Quick follow-up actions
    const actions = el('div', '', 'msg-actions');
    const mk = (label, fn) => {
      const b = el('button', label, 'btn btn-sm');
      b.onclick = fn;
      return b;
    };
    actions.append(
      mk('🔊 Listen', () => speakText(data.reply)),
      mk('Next Hint', () => sendChat('Give me the next hint without revealing the full answer.')),
      mk('Full Solution', () => sendChat('Please show the complete step-by-step solution now.', { forceMode: 'step_by_step' })),
      mk('Simpler Please', () => sendChat('Explain that even more simply with an everyday analogy.')),
      mk('Quiz Me', () => {
        $('quiz-topic').value = data.topic || data.subject || 'Algebra';
        $('quiz-subject').value = data.subject || 'Auto';
        switchView('quiz');
        startQuiz();
      })
    );
    box.append(actions);

    $('chat-log').append(box);
    $('chat-log').scrollTop = $('chat-log').scrollHeight;
    state.lastBotText = data.reply;
    if ($('chk-auto-speak').checked) speakText(data.reply);
  }

  async function sendChat(overrideText, opts = {}) {
    const input = $('chat-input');
    const text = (overrideText !== undefined ? overrideText : input.value).trim();
    const imgBlob = opts.fromLab ? null : state.pendingImageBlob;
    const imgPreviewCopy = imgBlob ? state.pendingImageUrl : null;
    if (!text && !imgBlob) return;

    $('btn-send').disabled = true;
    appendUserMessage(text, imgPreviewCopy);
    if (overrideText === undefined) input.value = '';

    const thinking = el('div', 'Thinking through your question…', 'msg msg-bot');
    thinking.style.color = 'var(--ink-soft)';
    $('chat-log').append(thinking);
    $('chat-log').scrollTop = $('chat-log').scrollHeight;

    try {
      const fd = new FormData();
      fd.append('message', text);
      fd.append('history', JSON.stringify(state.history.slice(-10)));
      fd.append('grade', String(state.grade));
      fd.append('language', langName());
      fd.append('subject', opts.subject || state.subject);
      fd.append('pedagogy', opts.forceMode || state.pedagogy);
      fd.append('model', state.model);
      fd.append('student_id', studentId);
      fd.append('student_name', state.name);
      fd.append('from_lab', opts.fromLab ? '1' : '0');
      if (imgBlob) fd.append('image', imgBlob, state.pendingImageName || 'problem.jpg');

      const r = await fetch('/api/chat', { method: 'POST', body: fd });
      const data = await r.json();
      if (!r.ok) throw Error(data.detail || 'Tutor request failed');

      thinking.remove();
      state.history.push({ role: 'user', text: text || '(photo)' }, { role: 'model', text: data.reply });
      appendBotMessage(data);
      if (data.profile) renderProfile(data.profile);
      if (data.new_badges && data.new_badges.length) {
        toast(`Badge Unlocked! (${data.new_badges.length} new badge${data.new_badges.length > 1 ? 's' : ''})`);
      }
      if (!opts.fromLab) clearAttachment();
    } catch {
      thinking.remove();
      // Local browser-only offline fallback if server unreachable
      const fallback = {
        subject: opts.subject || (state.subject === 'Auto' ? 'Mathematics' : state.subject),
        topic: 'Offline Helper',
        reply: 'You appear to be offline right now. Try our Interactive Labs, Study Guide formulas, or Practice Quiz tab — all three work 100% offline!',
        provider: 'offline-rag',
        citations: []
      };
      appendBotMessage(fallback);
    } finally {
      $('btn-send').disabled = false;
    }
  }

  // Quizzes
  async function startQuiz() {
    const topic = ($('quiz-topic').value || '').trim() || 'Quadratic Equations';
    const subject = $('quiz-subject').value;
    const count = Number($('quiz-count').value || 3);
    const area = $('quiz-area');
    area.innerHTML = '<div class="card">Crafting adaptive questions for Grade ' + state.grade + '…</div>';

    let payload = null;
    try {
      const r = await fetch('/api/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, subject, grade: state.grade, language: langName(), count, model: state.model })
      });
      if (!r.ok) throw Error('offline');
      payload = await r.json();
    } catch {
      const pickSubj = subject === 'Auto' ? 'Mathematics' : subject;
      payload = {
        subject: pickSubj,
        topic,
        provider: 'offline-bank',
        questions: (OFF.quizzes[pickSubj] || OFF.quizzes.Mathematics).slice(0, count)
      };
    }

    renderQuiz(payload);
  }

  function renderQuiz(payload) {
    const area = $('quiz-area');
    area.innerHTML = '';
    const qs = payload.questions || [];
    const header = el('div', '', 'chip-bar');
    header.style.marginBottom = '10px';
    header.append(
      el('span', payload.subject, `sample-tag tag-${payload.subject}`),
      el('span', `${qs.length} Questions • ${payload.provider === 'gemini' ? 'AI Adaptive' : 'Offline Bank'}`, 'meta-pill')
    );
    area.append(header);

    let answered = 0, correct = 0;
    const scoreBanner = el('div', '', 'card');
    scoreBanner.style.display = 'none';

    qs.forEach((q, idx) => {
      const card = el('div', '', 'quiz-card');
      card.append(el('p', `${idx + 1}. ${q.question}`, 'quiz-q'));
      const optWrap = el('div', '', 'quiz-options');
      const why = el('div', '', 'quiz-why');
      why.style.display = 'none';
      let done = false;
      (q.options || []).forEach((optText, oi) => {
        const b = el('button', optText, 'opt-btn');
        b.onclick = async () => {
          if (done) return;
          done = true;
          answered++;
          const isOk = oi === q.answer;
          if (isOk) correct++;
          [...optWrap.children].forEach((child, ci) => {
            child.disabled = true;
            if (ci === q.answer) child.classList.add('correct');
            else if (ci === oi) child.classList.add('wrong');
          });
          why.style.display = 'block';
          why.textContent = (isOk ? 'Correct! ' : `Not quite — answer is "${q.options[q.answer]}". `) + (q.why || '');

          if (answered === qs.length) {
            scoreBanner.style.display = 'block';
            scoreBanner.innerHTML = `<h3>Quiz Complete: ${correct} / ${qs.length} (${Math.round((correct / qs.length) * 100)}%)</h3><p style="margin:4px 0 0;color:var(--ink-muted)">Mastery updated & XP awarded!</p>`;
            const submission = {
              student_id: studentId,
              student_name: state.name,
              grade: state.grade,
              language: langName(),
              topic: payload.topic,
              subject: payload.subject,
              score: correct,
              total: qs.length
            };
            try {
              const r = await fetch('/api/quiz/submit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(submission)
              });
              if (!r.ok) throw Error('offline');
              const res = await r.json();
              if (res.profile) renderProfile(res.profile);
              toast(`+${res.xp_gained} XP earned!` + (res.new_badges?.length ? ` Unlocked ${res.new_badges.length} badge(s)!` : ''));
            } catch {
              pushOfflineQueue({ kind: 'quiz', payload: submission });
              toast('Score saved offline — will sync automatically!');
            }
          }
        };
        optWrap.append(b);
      });
      card.append(optWrap, why);
      area.append(card);
    });
    area.append(scoreBanner);
  }

  // Camera modal
  async function openCamera() {
    if (!navigator.mediaDevices?.getUserMedia) return toast('Camera access not supported in this browser.');
    try {
      camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      $('camera-video').srcObject = camStream;
      $('camera-modal').classList.add('show');
    } catch {
      toast('Camera permission denied or no webcam found.');
    }
  }
  function closeCamera() {
    if (camStream) camStream.getTracks().forEach((t) => t.stop());
    camStream = null;
    $('camera-modal').classList.remove('show');
  }
  async function snapCamera() {
    const v = $('camera-video');
    if (!v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
    closeCamera();
    await attachImageFile(blob, 'webcam-capture.jpg');
    toast('Photo captured! Ask a question or hit Ask Tutor.');
  }

  // Speech-to-Text
  function toggleMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return toast('Voice input needs Chrome or Edge.');
    if (isRecording && recognition) {
      recognition.stop();
      return;
    }
    recognition = new SR();
    recognition.lang = state.langCode;
    recognition.interimResults = false;
    isRecording = true;
    $('btn-mic').classList.add('mic-recording');
    recognition.onresult = (e) => {
      const transcript = e.results[0][0].transcript;
      $('chat-input').value = ($('chat-input').value + ' ' + transcript).trim();
    };
    recognition.onerror = () => toast('Could not capture voice. Try again.');
    recognition.onend = () => {
      isRecording = false;
      $('btn-mic').classList.remove('mic-recording');
    };
    recognition.start();
  }

  function init() {
    // Populate grade dropdown
    for (let g = 6; g <= 12; g++) $('grade-select').add(new Option(`Grade ${g}`, String(g)));

    // Render sample starter cards
    const sGrid = $('sample-grid');
    OFF.sampleProblems.forEach((p) => {
      const c = el('button', '', 'sample-card');
      c.append(el('span', p.subject, `sample-tag tag-${p.subject}`), el('strong', p.label), el('span', p.prompt));
      c.onclick = () => sendChat(p.prompt, { subject: p.subject });
      sGrid.append(c);
    });

    // Bind navigation
    document.querySelectorAll('.nav-btn').forEach((b) => b.onclick = () => switchView(b.dataset.view));
    $('menu-toggle').onclick = () => $('sidebar').classList.toggle('open');

    // Subject & pedagogy chips
    document.querySelectorAll('[data-subject]').forEach((b) => {
      b.onclick = () => {
        state.subject = b.dataset.subject;
        document.querySelectorAll('[data-subject]').forEach((x) => x.classList.toggle('active', x === b));
      };
    });
    document.querySelectorAll('[data-mode]').forEach((b) => {
      b.onclick = () => {
        state.pedagogy = b.dataset.mode;
        document.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('active', x === b));
      };
    });

    // Composer & tools
    $('btn-send').onclick = () => sendChat();
    $('chat-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
    });
    $('btn-clear-chat').onclick = () => {
      state.history = [];
      clearAttachment();
      $('chat-log').querySelectorAll('.msg').forEach((m) => m.remove());
      $('welcome-state').style.display = 'block';
    };
    $('btn-upload').onclick = () => $('file-input').click();
    $('file-input').onchange = (e) => e.target.files[0] && attachImageFile(e.target.files[0]);
    $('btn-remove-img').onclick = clearAttachment;
    $('btn-camera').onclick = openCamera;
    $('btn-close-cam').onclick = closeCamera;
    $('btn-snap-cam').onclick = snapCamera;
    $('btn-mic').onclick = toggleMic;
    $('btn-read-last').onclick = () => state.lastBotText && speakText(state.lastBotText);

    // Profile & settings
    $('student-name').onchange = () => { state.name = $('student-name').value.trim() || 'Student'; saveProfile(); };
    $('grade-select').onchange = () => { state.grade = Number($('grade-select').value); saveProfile(); };
    $('lang-select').onchange = () => { state.langCode = $('lang-select').value; applyI18n(); saveProfile(); };
    $('model-select').onchange = () => { state.model = $('model-select').value; localStorage.setItem('sb_model', state.model); };

    $('btn-theme').onclick = () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem('sb_theme', state.theme);
      applyPrefs();
      window.StudyLabs.redraw();
    };
    $('btn-low-bw').onclick = () => {
      state.lowBw = !state.lowBw;
      localStorage.setItem('sb_low_bw', state.lowBw ? '1' : '0');
      applyPrefs();
      updateConnectivityUI();
      toast(state.lowBw ? 'Low-Bandwidth Lite Mode enabled' : 'Standard Mode enabled');
    };
    $('btn-dyslexia').onclick = () => {
      state.dyslexia = !state.dyslexia;
      localStorage.setItem('sb_dyslexia', state.dyslexia ? '1' : '0');
      applyPrefs();
    };

    // Quiz
    $('btn-start-quiz').onclick = startQuiz;
    document.querySelectorAll('[data-qt]').forEach((b) => {
      b.onclick = () => {
        $('quiz-topic').value = b.dataset.qt;
        $('quiz-subject').value = b.dataset.qs;
        startQuiz();
      };
    });

    // Labs -> Tutor bridge
    $('btn-ask-lab').onclick = () => {
      const info = window.StudyLabs.getTutorPrompt();
      switchView('tutor');
      sendChat(info.prompt, { subject: info.subject, fromLab: true });
    };

    // Study Guide
    $('guide-search').oninput = renderGuide;
    $('guide-subject').onchange = renderGuide;
    $('btn-sync-now').onclick = () => syncOfflineQueue(false);

    // Online/offline listeners
    window.addEventListener('online', () => { updateConnectivityUI(); syncOfflineQueue(true); });
    window.addEventListener('offline', updateConnectivityUI);

    // PWA install & Service Worker
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredPrompt = e;
      $('btn-install-pwa').style.display = 'inline-flex';
    });
    $('btn-install-pwa').onclick = async () => {
      if (!state.deferredPrompt) return;
      state.deferredPrompt.prompt();
      await state.deferredPrompt.userChoice;
      state.deferredPrompt = null;
      $('btn-install-pwa').style.display = 'none';
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    applyPrefs();
    updateConnectivityUI();
    window.StudyLabs.init();
    loadHealthAndModels();
    loadProfile();
    loadLeaderboard();
    loadCurriculum();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
