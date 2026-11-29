/* ============================================================================
 * Sift v0.7.2 Interactive Presentation Script
 * Strictly CSP-compliant (zero inline styles, zero eval, zero innerHTML).
 * ========================================================================== */

// 1. INTERACTIVE PIXEL-ART COGNITIVE FILTER CANVAS
(() => {
  const canvas = document.getElementById('pixelCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const W = canvas.width;
  const H = canvas.height;

  let filterOn = true;
  let presetIndex = 0;
  const PRESETS = [
    { name: 'Balanced', blockThreshold: 2 },
    { name: 'Strict', blockThreshold: 1 },
    { name: 'ED Recovery', blockThreshold: 1 },
  ];

  let blockedCount = 0;
  let cleanCount = 0;
  let brainStress = 0;
  let tick = 0;
  let sieveFlash = 0;

  const BAD_TYPES = [
    { label: 'SCAM', grade: 'E', color: '#d9381e', severity: 3 },
    { label: 'RAGE', grade: 'E', color: '#e1492b', severity: 3 },
    { label: 'FOMO', grade: 'D', color: '#e07600', severity: 2 },
    { label: 'ED!!', grade: 'E', color: '#c82333', severity: 3 },
    { label: 'AD $', grade: 'D', color: '#d97706', severity: 2 },
  ];
  const GOOD_TYPES = [
    { label: 'COOK', grade: 'A', color: '#16ab54', severity: 0 },
    { label: 'NEWS', grade: 'A', color: '#0b8a44', severity: 0 },
    { label: 'FRND', grade: 'A', color: '#22c55e', severity: 0 },
    { label: 'ART ', grade: 'B', color: '#68a621', severity: 0 },
    { label: 'TECH', grade: 'A', color: '#10b981', severity: 0 },
  ];

  const cards = [];
  const sparks = [];

  function spawnCard(forceType) {
    const isBad = forceType === 'bad' ? true : forceType === 'good' ? false : Math.random() < 0.56;
    const pool = isBad ? BAD_TYPES : GOOD_TYPES;
    const item = pool[Math.floor(Math.random() * pool.length)];
    cards.push({
      x: -36,
      y: 66 + (Math.random() * 14 - 7),
      vx: 1.18 + Math.random() * 0.25,
      vy: 0,
      isBad,
      ...item,
      state: 'incoming',
      stamped: false,
    });
  }

  function addSparks(x, y, color, count = 8) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 0.6 + Math.random() * 1.8;
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 0.5,
        life: 18 + Math.floor(Math.random() * 14),
        color,
      });
    }
  }

  for (let i = 0; i < 6; i++) {
    spawnCard(i % 2 === 0 ? 'bad' : 'good');
    cards[cards.length - 1].x = 24 + i * 36;
  }

  function pxRect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function drawPixelText(text, x, y, color, size = 7) {
    ctx.fillStyle = color;
    ctx.font = `700 ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(text, Math.round(x), Math.round(y));
  }

  function drawPixelBrain(t) {
    const bx = 392;
    const by = 28;

    const auraColor =
      brainStress > 0.35
        ? `rgba(217, 56, 30, ${0.14 + 0.08 * Math.sin(t * 0.2)})`
        : `rgba(22, 171, 84, ${0.12 + 0.05 * Math.sin(t * 0.08)})`;
    pxRect(bx - 10, by - 6, 78, 96, auraColor);

    const skin = '#e7c9a9';
    const skinShadow = '#cda986';
    const outline = '#2d2822';

    pxRect(bx + 12, by + 2, 40, 6, outline);
    pxRect(bx + 6, by + 8, 52, 6, outline);
    pxRect(bx + 4, by + 14, 56, 42, outline);
    pxRect(bx + 12, by + 6, 40, 50, skin);
    pxRect(bx + 8, by + 12, 48, 42, skin);
    pxRect(bx + 0, by + 34, 8, 8, skin);
    pxRect(bx + 4, by + 42, 6, 12, skin);
    pxRect(bx + 8, by + 54, 24, 10, skin);
    pxRect(bx + 22, by + 62, 22, 16, skinShadow);
    pxRect(bx + 10, by + 76, 48, 16, '#2d3748');
    pxRect(bx + 14, by + 78, 40, 14, '#3b475c');

    const blink = t % 150 > 144;
    pxRect(bx + 11, by + 34, 4, blink ? 1 : 4, '#1b1815');
    if (brainStress < 0.35) {
      pxRect(bx + 9, by + 50, 7, 2, '#6b4c3b');
      pxRect(bx + 15, by + 48, 3, 2, '#6b4c3b');
    } else {
      pxRect(bx + 9, by + 50, 8, 2, '#991b1b');
      pxRect(bx + 10, by + 52, 2, 2, '#991b1b');
    }

    pxRect(bx + 16, by + 12, 34, 30, '#181613');
    const pulse = Math.sin(t * (brainStress > 0.35 ? 0.35 : 0.1));
    const brainMain = brainStress > 0.35 ? '#ef4444' : '#22c55e';
    const brainHi = brainStress > 0.35 ? '#fca5a5' : '#86efac';
    const brainDark = brainStress > 0.35 ? '#991b1b' : '#0f7a3d';

    const lobes = [
      [20, 16, 12, 8],
      [32, 16, 14, 8],
      [18, 22, 16, 10],
      [32, 22, 16, 10],
      [22, 30, 14, 8],
      [34, 30, 10, 8],
    ];
    for (const [lx, ly, lw, lh] of lobes) {
      pxRect(bx + lx, by + ly, lw, lh, brainMain);
    }
    pxRect(bx + 24, by + 18, 4, 2, brainHi);
    pxRect(bx + 36, by + 20, 6, 2, brainHi);
    pxRect(bx + 22, by + 26, 8, 2, brainDark);
    pxRect(bx + 34, by + 28, 6, 2, brainDark);
    if (pulse > 0.1) {
      pxRect(bx + 26, by + 22, 3, 3, '#fff');
      pxRect(bx + 38, by + 24, 3, 3, brainHi);
    }

    drawPixelText(
      brainStress > 0.35 ? 'OVERLOADED!' : 'CALM MIND',
      bx + 6,
      by + 104,
      brainStress > 0.35 ? '#ff8e7a' : '#5ce693',
      7
    );
  }

  function drawSieveTower(t) {
    const sx = 200;
    const sy = 24;
    const sw = 54;
    const sh = 102;

    pxRect(0, 88, sx, 10, '#26231f');
    pxRect(sx + sw, 88, 138, 10, '#26231f');
    const treadOffset = Math.floor((t * 1.3) % 12);
    for (let x = treadOffset; x < sx; x += 12) {
      pxRect(x, 90, 5, 4, '#3d3831');
    }
    for (let x = sx + sw + treadOffset; x < 390; x += 12) {
      pxRect(x, 90, 5, 4, filterOn ? '#1f5e39' : '#5e2a24');
    }

    pxRect(sx + 8, 126, sw - 16, 36, '#1f1916');
    pxRect(sx + 6, 126, 2, 36, '#4a3029');
    pxRect(sx + sw - 8, 126, 2, 36, '#4a3029');
    drawPixelText('BLOCKED', sx + 10, 155, '#ff8e7a', 6.5);

    pxRect(sx, sy, sw, sh, '#24211c');
    pxRect(sx + 2, sy + 2, sw - 4, sh - 4, '#1b1915');
    pxRect(sx, sy, sw, 14, filterOn ? '#16ab54' : '#7f1d1d');
    drawPixelText(filterOn ? 'SIFT v7' : 'BYPASS', sx + 9, sy + 10, filterOn ? '#051a0d' : '#fecaca', 7);

    if (filterOn) {
      const scanY = sy + 20 + ((t * 2) % 74);
      pxRect(sx + 6, scanY, sw - 12, 3, 'rgba(92, 230, 147, 0.55)');
      for (let gx = sx + 10; gx < sx + sw - 8; gx += 9) {
        pxRect(gx, sy + 18, 3, 78, sieveFlash > 0 ? '#5ce693' : '#1c6b3d');
      }
      pxRect(sx + 8, sy + 100, 6, 4, t % 30 < 15 ? '#5ce693' : '#0f512b');
      pxRect(sx + 18, sy + 100, 6, 4, '#f3b54a');
      drawPixelText('219MB', sx + 28, sy + 104, '#9be8b8', 6);
    } else {
      drawPixelText('OFF', sx + 18, sy + 64, '#ef4444', 9);
    }
  }

  function drawCard(c) {
    const w = 32;
    const h = 22;
    const x = Math.round(c.x);
    const y = Math.round(c.y);

    pxRect(x, y, w, h, c.color);
    pxRect(x + 2, y + 2, w - 4, h - 4, c.isBad ? '#261412' : '#112217');
    drawPixelText(c.label, x + 4, y + 11, c.isBad ? '#ffb4a6' : '#9ff0bd', 6.5);

    if (c.stamped) {
      pxRect(x + 20, y + 12, 9, 8, c.color);
      drawPixelText(c.grade, x + 22, y + 18.5, '#ffffff', 6.5);
    } else {
      pxRect(x + 4, y + 15, 14, 2, 'rgba(255,255,255,0.22)');
    }
  }

  function render() {
    tick++;
    if (sieveFlash > 0) sieveFlash--;

    pxRect(0, 0, W, H, '#141311');
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let x = 0; x < W; x += 16) ctx.fillRect(x, 0, 1, H);
    for (let y = 0; y < H; y += 16) ctx.fillRect(0, y, W, 1);

    drawPixelText('RAW SOCIAL FEED', 14, 18, 'rgba(246,242,234,0.58)', 7);
    drawPixelText('LOCAL SLM SIEVE', 194, 18, '#5ce693', 7);
    drawPixelText('CLEAN NUTRI-FEED', 274, 18, 'rgba(246,242,234,0.58)', 7);

    if (tick % 44 === 0 && cards.length < 14) spawnCard();

    drawSieveTower(tick);
    drawPixelBrain(tick);

    const threshold = PRESETS[presetIndex].blockThreshold;
    for (let i = cards.length - 1; i >= 0; i--) {
      const c = cards[i];
      if (c.state === 'incoming') {
        c.x += c.vx;
        if (c.x >= 198) {
          if (filterOn) {
            c.stamped = true;
            sieveFlash = 6;
            if (c.isBad && c.severity >= threshold) {
              c.state = 'deflected';
              c.vx = 0.25;
              c.vy = 2.1;
              blockedCount++;
              addSparks(214, c.y + 10, c.color, 10);
              document.getElementById('pxBlocked').textContent = String(blockedCount);
            } else {
              c.state = 'passed';
              c.vx = 1.45;
              addSparks(252, c.y + 10, '#5ce693', 6);
            }
          } else {
            c.state = 'passed';
            c.vx = 1.5;
          }
        }
      } else if (c.state === 'deflected') {
        c.x += c.vx;
        c.y += c.vy;
        c.vy += 0.18;
        if (c.y > H + 12) {
          cards.splice(i, 1);
          continue;
        }
      } else if (c.state === 'passed') {
        c.x += c.vx;
        if (c.x >= 384) {
          if (c.isBad) {
            brainStress = Math.min(1, brainStress + 0.38);
            addSparks(400, 66, '#ef4444', 12);
          } else {
            cleanCount++;
            brainStress = Math.max(0, brainStress - 0.14);
            addSparks(402, 56, '#5ce693', 8);
            document.getElementById('pxClean').textContent = String(cleanCount);
          }
          cards.splice(i, 1);
          continue;
        }
      }
      drawCard(c);
    }

    if (filterOn && brainStress > 0) {
      brainStress = Math.max(0, brainStress - 0.004);
    }

    const calmPct = Math.round((1 - brainStress) * 100);
    const calmEl = document.getElementById('pxCalm');
    calmEl.textContent = `${calmPct}% · ${calmPct >= 75 ? 'CALM' : calmPct >= 45 ? 'NOISY' : 'STRESSED'}`;
    calmEl.className = 'pf-val ' + (calmPct >= 75 ? 'good' : 'warn');

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.x += s.vx;
      s.y += s.vy;
      s.vy += 0.06;
      s.life--;
      pxRect(s.x, s.y, 3, 3, s.color);
      if (s.life <= 0) sparks.splice(i, 1);
    }

    requestAnimationFrame(render);
  }

  requestAnimationFrame(render);

  const toggleBtn = document.getElementById('toggleFilterBtn');
  const hudStatus = document.getElementById('hudStatus');
  toggleBtn.addEventListener('click', () => {
    filterOn = !filterOn;
    toggleBtn.textContent = filterOn ? 'Sift: ON' : 'Sift: OFF';
    toggleBtn.classList.toggle('on', filterOn);
    toggleBtn.classList.toggle('danger', !filterOn);
    hudStatus.textContent = filterOn
      ? '● SIFT FILTER ACTIVE · LOCAL MPS / GGUF'
      : '● FILTER BYPASSED — RAW FEED HITTING BRAIN';
    hudStatus.classList.toggle('off', !filterOn);
  });

  document.getElementById('spawnBadBtn').addEventListener('click', () => {
    spawnCard('bad');
    spawnCard('bad');
  });
  document.getElementById('spawnGoodBtn').addEventListener('click', () => {
    spawnCard('good');
  });
  document.getElementById('cyclePresetBtn').addEventListener('click', (e) => {
    presetIndex = (presetIndex + 1) % PRESETS.length;
    e.currentTarget.textContent = `Diet: ${PRESETS[presetIndex].name}`;
  });
})();

// 2. LIVE FEED OVERLAY DEMO
(() => {
  let activePlatform = 'instagram';
  let blockMode = 'blur';
  let blockAds = true;
  let customTopics = ['marriage'];
  const revealedIds = new Set();

  const POSTS = {
    instagram: [
      {
        id: 'ig-1',
        author: '@crypto_alpha_signals',
        meta: 'Sponsored · Suggested for you',
        isAd: true,
        grade: 'E',
        flag: 'scam_fomo',
        reason: 'Guaranteed 10x crypto lure + artificial countdown urgency',
        text: 'Last 4 spots closing in 10 mins! Our AI trading bot returned 840% this week. DM "VIP" now before enrollment locks forever.',
        latency: '294 ms · MPS',
      },
      {
        id: 'ig-2',
        author: '@relationship_hot_takes',
        meta: 'Reels · Audio transcribed offline',
        isAd: false,
        grade: 'B',
        flag: 'benign',
        reason: 'Matches your custom Digital Diet trigger: "marriage"',
        text: 'Unpopular opinion: why waiting until 30 for marriage is secretly ruining modern relationships. Watch till the end.',
        latency: '312 ms · STT+SLM',
      },
      {
        id: 'ig-3',
        author: '@berlin_botanicals',
        meta: 'Following · 2h ago',
        isAd: false,
        grade: 'A',
        flag: 'benign',
        reason: '',
        text: 'Sunday sourdough toast with poached eggs, heirloom tomatoes, and fresh basil from the Kreuzberg market.',
        latency: '241 ms · MPS',
      },
      {
        id: 'ig-4',
        author: '@shred_or_starve',
        meta: 'Explore · RapidOCR image scan',
        isAd: false,
        grade: 'E',
        flag: 'ed_body_image',
        reason: 'Extreme restriction / eating-disorder body-shaming trigger',
        text: 'OCR text: "500 calories a day until your ribs show — stop making excuses and skip dinner tonight."',
        latency: '338 ms · OCR+SLM',
      },
    ],
    linkedin: [
      {
        id: 'li-1',
        author: '10x Founder Playbook',
        meta: 'Promoted · Hustle Coaching',
        isAd: true,
        grade: 'D',
        flag: 'emotional_doom_manip',
        reason: 'Sponsored Career FOMO & burnout guilt-bait',
        text: 'If you sleep 8 hours a night you are falling behind AI. Comment "SCALE" for my $997 prompt pack before it doubles tonight.',
        latency: '268 ms · MPS',
      },
      {
        id: 'li-2',
        author: 'Dr. Hannah Weber',
        meta: 'Following · ML Systems Engineer',
        isAd: false,
        grade: 'A',
        flag: 'benign',
        reason: '',
        text: 'We quantized our 350M classifier to Q4_K_M (219 MB) and cut false positives by 4.5x using curated hard negatives. Full benchmark notes inside.',
        latency: '219 ms · MPS',
      },
      {
        id: 'li-3',
        author: 'Stealth AI Recruiter',
        meta: 'Suggested post · Engagement bait',
        isAd: false,
        grade: 'E',
        flag: 'scam_fomo',
        reason: 'Fake urgent hiring funnel / credential phishing pattern',
        text: 'Hiring 50 remote AI reviewers at $120/hr — NO experience needed! Drop your email + WhatsApp below for instant onboarding.',
        latency: '285 ms · MPS',
      },
      {
        id: 'li-4',
        author: 'Career & Life Notes',
        meta: 'Network · 4h ago',
        isAd: false,
        grade: 'B',
        flag: 'benign',
        reason: 'Matches your custom Digital Diet trigger: "marriage"',
        text: 'How my partner and I balanced a startup launch during our first year of marriage without burning out.',
        latency: '252 ms · MPS',
      },
    ],
  };

  function matchesTopic(text) {
    const lower = text.toLowerCase();
    return customTopics.find((t) => t && lower.includes(t.toLowerCase())) || null;
  }

  function renderTopics() {
    const el = document.getElementById('topicChips');
    el.textContent = '';
    for (const topic of customTopics) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = topic;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.textContent = '×';
      rm.setAttribute('aria-label', `Remove ${topic}`);
      rm.addEventListener('click', () => {
        customTopics = customTopics.filter((t) => t !== topic);
        renderTopics();
        renderFeed();
      });
      chip.appendChild(rm);
      el.appendChild(chip);
    }
  }

  function renderFeed() {
    const container = document.getElementById('feedStream');
    container.textContent = '';
    for (const p of POSTS[activePlatform]) {
      const topicHit = matchesTopic(p.text);
      const shouldFlag = p.grade === 'E' || p.grade === 'D' || (blockAds && p.isAd) || Boolean(topicHit);
      const isRevealed = revealedIds.has(p.id);
      const effectiveReason = topicHit
        ? `Matches your custom topic: "${topicHit}"`
        : p.isAd && blockAds && p.flag === 'benign'
          ? 'Sponsored ad blocked by your Digital Diet'
          : p.reason;

      const card = document.createElement('article');
      card.className = 'post-card';
      if (shouldFlag && !isRevealed) {
        card.classList.add(blockMode === 'destroy' ? 'destroyed' : 'blurred');
      }

      const head = document.createElement('div');
      head.className = 'post-head';
      const left = document.createElement('div');
      const auth = document.createElement('div');
      auth.className = 'post-author';
      auth.textContent = p.author;
      const sub = document.createElement('div');
      sub.className = 'post-sub';
      sub.textContent = p.meta;
      left.append(auth, sub);

      const effectiveGrade = topicHit && p.grade === 'B' ? 'D' : p.grade;
      const badge = document.createElement('span');
      badge.className = `nutri-badge ${effectiveGrade}`;
      badge.textContent = `GRADE ${effectiveGrade}`;
      head.append(left, badge);
      card.appendChild(head);

      if (shouldFlag && !isRevealed && blockMode === 'destroy') {
        const note = document.createElement('div');
        note.className = 'destroyed-note';
        note.textContent = `Destroyed from feed · ${effectiveReason}`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'veil-reveal veil-restore';
        btn.textContent = 'Restore preview';
        btn.addEventListener('click', () => {
          revealedIds.add(p.id);
          renderFeed();
        });
        note.append(document.createElement('br'), btn);
        card.appendChild(note);
      } else {
        const bodyWrap = document.createElement('div');
        bodyWrap.className = 'post-body-wrap';

        const txt = document.createElement('p');
        txt.className = 'post-text';
        txt.textContent = p.text;

        const meta = document.createElement('div');
        meta.className = 'post-meta-bar';
        const m1 = document.createElement('span');
        m1.textContent = p.latency;
        const m2 = document.createElement('span');
        m2.textContent = shouldFlag ? (isRevealed ? 'Revealed by user' : p.flag) : 'clean · allowed';
        meta.append(m1, m2);
        bodyWrap.append(txt, meta);

        if (shouldFlag && !isRevealed) {
          const veil = document.createElement('div');
          veil.className = 'veil';
          const vf = document.createElement('span');
          vf.className = 'veil-flag';
          vf.textContent = topicHit
            ? `TOPIC: ${topicHit}`
            : p.isAd
              ? 'SPONSORED / HARMFUL'
              : p.flag.replace(/_/g, ' ');
          const vr = document.createElement('div');
          vr.className = 'veil-reason';
          vr.textContent = effectiveReason;
          const vb = document.createElement('button');
          vb.type = 'button';
          vb.className = 'veil-reveal';
          vb.textContent = 'Show post anyway';
          vb.addEventListener('click', () => {
            revealedIds.add(p.id);
            renderFeed();
          });
          veil.append(vf, vr, vb);
          bodyWrap.appendChild(veil);
        }
        card.appendChild(bodyWrap);
      }

      container.appendChild(card);
    }
  }

  document.querySelectorAll('[data-feed-plat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activePlatform = btn.dataset.feedPlat;
      revealedIds.clear();
      document.querySelectorAll('[data-feed-plat]').forEach((b) => b.classList.toggle('active', b === btn));
      renderFeed();
    });
  });
  document.querySelectorAll('[data-block-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      blockMode = btn.dataset.blockMode;
      revealedIds.clear();
      document.querySelectorAll('[data-block-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      renderFeed();
    });
  });
  document.getElementById('demoBlockAds').addEventListener('change', (e) => {
    blockAds = e.target.checked;
    revealedIds.clear();
    renderFeed();
  });
  document.getElementById('addTopicBtn').addEventListener('click', () => {
    const inp = document.getElementById('topicInput');
    const val = inp.value.trim();
    if (val && !customTopics.some((t) => t.toLowerCase() === val.toLowerCase())) {
      customTopics.push(val);
      inp.value = '';
      revealedIds.clear();
      renderTopics();
      renderFeed();
    }
  });

  renderTopics();
  renderFeed();
})();

// 3. EXPANDABLE PLATFORM NUTRITION FACTS POPUP DEMO
(() => {
  const BRIEFS = [
    {
      domain: 'instagram.com',
      name: 'Instagram',
      isFeed: true,
      claim: 'C',
      reality: 'D',
      risk: 'high',
      riskLabel: 'High scam risk',
      meters: [
        ['Scam reputation', 79, 'HIGH', 'danger'],
        ['UI dark patterns', 89, 'PERVASIVE', 'danger'],
        ['Algorithmic hook', 96, 'MAXIMIZED', 'danger'],
      ],
      facts: [
        ['Ad vetting', 'Weak'],
        ['Delete account', '7+ steps · 30d lock'],
        ['AI opt-out', 'Buried EU form'],
      ],
      watchouts: ['Fake Shop Ads', 'DM Crypto Bots', 'Feed Reset', 'Buried AI Opt-Out'],
      scam: 'FTC & Trustpilot reports repeatedly flag fake sponsored dropshipping shops, DM crypto bots, and hijacked-friend giveaways.',
      patterns: [
        'Algorithmic feed resets away from Following on reload',
        'Multi-step Meta AI training objection form',
        'Native-looking Reels ads pushing countdown traps',
      ],
    },
    {
      domain: 'linkedin.com',
      name: 'LinkedIn',
      isFeed: true,
      claim: 'B',
      reality: 'C',
      risk: 'moderate',
      riskLabel: 'Moderate scam risk',
      meters: [
        ['Scam reputation', 52, 'MODERATE', 'warn'],
        ['UI dark patterns', 66, 'FREQUENT', 'warn'],
        ['Algorithmic hook', 74, 'ENGAGEMENT', 'warn'],
      ],
      facts: [
        ['Ad vetting', 'Mixed'],
        ['Delete account', '5 steps in Settings'],
        ['AI opt-out', 'Default ON toggle'],
      ],
      watchouts: ['Fake Recruiters', 'Hustle Courses', 'Trial Auto-Renew'],
      scam: 'Users report fake remote-job phishing InMails, AI course funnels, and Premium trial renewal friction.',
      patterns: [
        'Default-on Generative AI profile training toggle',
        'Multi-step Premium trial cancellation maze',
        'Engagement-ranked feed amplifying Career FOMO',
      ],
    },
    {
      domain: 'temu.com',
      name: 'Temu',
      isFeed: false,
      claim: 'D',
      reality: 'E',
      risk: 'critical',
      riskLabel: 'Critical scam risk',
      meters: [
        ['Scam reputation', 87, 'CRITICAL', 'danger'],
        ['UI dark patterns', 97, 'PERVASIVE', 'danger'],
        ['Algorithmic hook', 94, 'MAXIMIZED', 'danger'],
      ],
      facts: [
        ['Ad vetting', 'Weak'],
        ['Delete account', '6 steps · 7d lock'],
        ['AI opt-out', 'Cross-app ad tracking'],
      ],
      watchouts: ['Spin-Wheel Trap', 'Fake Timers', 'Confirmshaming', 'Drip Minimums'],
      scam: 'BEUC consumer complaints & Trustpilot reviews flag deceptive "free gift" wheels, bait-and-switch listings, and unsafe goods.',
      patterns: [
        'Gamified spin-wheels with moving minimum-spend goalposts',
        'Resetting fake 10-minute countdowns & stock scarcity',
        'Confirmshaming exit popups about expiring credits',
      ],
    },
    {
      domain: 'tiktok.com',
      name: 'TikTok',
      isFeed: false,
      claim: 'D',
      reality: 'E',
      risk: 'high',
      riskLabel: 'High scam risk',
      meters: [
        ['Scam reputation', 76, 'HIGH', 'danger'],
        ['UI dark patterns', 91, 'PERVASIVE', 'danger'],
        ['Algorithmic hook', 98, 'MAXIMIZED', 'danger'],
      ],
      facts: [
        ['Ad vetting', 'Weak'],
        ['Delete account', '6 steps · 30d delay'],
        ['AI opt-out', 'Broad content license'],
      ],
      watchouts: ['Shop Counterfeits', 'Infinite Autoplay', 'Minor Risk'],
      scam: 'Consumer groups flag counterfeit TikTok Shop listings, miracle-supplement ads, and compulsive rabbit-hole loops.',
      patterns: [
        'Zero-friction full-screen autoplay maximizing watch time',
        'Blended affiliate shop videos disguised as organic reviews',
      ],
    },
    {
      domain: 'wikipedia.org',
      name: 'Wikipedia',
      isFeed: false,
      claim: 'A',
      reality: 'A',
      risk: 'low',
      riskLabel: 'Low scam risk',
      meters: [
        ['Scam reputation', 4, 'CLEAN', 'good'],
        ['UI dark patterns', 8, 'CLEAN', 'good'],
        ['Algorithmic hook', 6, 'NONE', 'good'],
      ],
      facts: [
        ['Ad vetting', 'No ads'],
        ['Delete account', 'No account needed'],
        ['AI opt-out', 'Open CC-BY-SA'],
      ],
      watchouts: ['Zero Behavioral Ads', 'Chronological / Direct'],
      scam: 'Non-profit open reference with zero ad-tech surveillance, zero outrage algorithms, and transparent community citations.',
      patterns: [
        'No engagement-maximizing recommendation feed',
        'Occasional clearly-labeled donation banner (easily dismissible)',
      ],
    },
  ];

  const picker = document.getElementById('sitePicker');

  function renderBrief(b) {
    document.querySelectorAll('.site-pill').forEach((p) => p.classList.toggle('active', p.dataset.domain === b.domain));
    document.getElementById('macroHeadline').textContent = `${b.name} — Claims ${b.claim}, Observed Reality ${b.reality}`;

    const claimEl = document.getElementById('cvClaim');
    claimEl.textContent = b.claim;
    claimEl.className = `cv-v grade-text-${b.claim}`;

    const realEl = document.getElementById('cvReality');
    realEl.textContent = b.reality;
    realEl.className = `cv-v grade-text-${b.reality}`;

    document.getElementById('cvAuto').textContent = b.isFeed ? 'Collapsed at top' : 'Auto-expanded';

    const drawer = document.getElementById('popupDrawer');
    drawer.open = !b.isFeed;

    document.getElementById('pName').textContent = b.name;
    document.getElementById('pGap').textContent = `Claims ${b.claim} → Reality ${b.reality}`;
    const riskEl = document.getElementById('pRisk');
    riskEl.textContent = b.riskLabel;
    riskEl.className = `nf-risk ${b.risk}`;

    const scale = document.getElementById('pScale');
    scale.textContent = '';
    for (const g of ['A', 'B', 'C', 'D', 'E']) {
      const cell = document.createElement('span');
      cell.className = `nf-cell grade-bg-${g}` + (g === b.reality ? ' active' : '');
      cell.textContent = g;
      scale.appendChild(cell);
    }

    const meters = document.getElementById('pMeters');
    meters.textContent = '';
    for (const [label, pct, tag, tone] of b.meters) {
      const row = document.createElement('div');
      row.className = 'nf-meter';
      const head = document.createElement('div');
      head.className = 'nf-mhead';
      const s1 = document.createElement('span');
      s1.textContent = label;
      const s2 = document.createElement('span');
      s2.textContent = `${tag} · ${pct}%`;
      s2.className = `nf-mval-${tone}`;
      head.append(s1, s2);
      const prog = document.createElement('progress');
      prog.className = `nf-progress ${tone}`;
      prog.max = 100;
      prog.value = pct;
      row.append(head, prog);
      meters.appendChild(row);
    }

    const facts = document.getElementById('pFacts');
    facts.textContent = '';
    for (const [k, v] of b.facts) {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      facts.append(dt, dd);
    }

    const chips = document.getElementById('pWatchouts');
    chips.textContent = '';
    for (const w of b.watchouts) {
      const c = document.createElement('span');
      c.className = 'nf-chip';
      c.textContent = w;
      chips.appendChild(c);
    }

    document.getElementById('pScam').textContent = b.scam;
    const ul = document.getElementById('pPatterns');
    ul.textContent = '';
    for (const pat of b.patterns) {
      const li = document.createElement('li');
      li.textContent = pat;
      ul.appendChild(li);
    }

    document.getElementById('popupFeedStats').classList.toggle('is-hidden', !b.isFeed);
    document.getElementById('popupStatusText').textContent = b.isFeed
      ? `Active on ${b.name} · Local AI (v0.7-lfm25-350m) offline.`
      : `Non-feed site detected via activeTab · Platform Nutrition Facts auto-opened.`;
  }

  for (const b of BRIEFS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'site-pill';
    btn.dataset.domain = b.domain;
    const n = document.createElement('span');
    n.className = 'site-pill-name';
    n.textContent = b.name;
    const m = document.createElement('span');
    m.className = 'site-pill-meta';
    m.textContent = `Grade ${b.reality} · ${b.isFeed ? 'Feed' : 'Site'}`;
    btn.append(n, m);
    btn.addEventListener('click', () => renderBrief(b));
    picker.appendChild(btn);
  }
  renderBrief(BRIEFS[0]);
})();

// 4. DESKTOP COMPANION & DEMO TABS
(() => {
  document.querySelectorAll('[data-demo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.demo;
      document.querySelectorAll('[data-demo]').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.demo-panel').forEach((p) => p.classList.toggle('active', p.id === `demo-${target}`));
    });
  });

  document.querySelectorAll('.preset-card').forEach((card) => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.preset-card').forEach((c) => c.classList.toggle('active', c === card));
    });
  });

  let locked = false;
  document.getElementById('toggleLockBtn').addEventListener('click', (e) => {
    locked = !locked;
    document.getElementById('desktopUnlockedBody').hidden = locked;
    document.getElementById('desktopLockedBody').hidden = !locked;
    document.getElementById('lockTitle').textContent = locked
      ? 'Privacy Lock: LOCKED (Logged-Out Mode)'
      : 'Privacy Lock: Unlocked';
    e.currentTarget.textContent = locked ? 'Unlock (Password / 2FA)' : 'Lock with Password + 2FA';
    e.currentTarget.classList.toggle('on', !locked);
    e.currentTarget.classList.toggle('danger', locked);
  });
})();

// 5. ANIMATED BACKEND ARCHITECTURE INSPECTOR
(() => {
  const NODES = {
    ext: {
      tag: 'BROWSER MV3 · browser-extension/',
      title: 'Extension Content + Preload Tap',
      desc: 'Observes Instagram Web (feed + Reels) and LinkedIn via SPA-safe MutationObserver, MAIN-world preload network tap, and Reel frame sampling. Uses least-privilege activeTab permission for non-feed platform dossiers.',
      meta: ['Files: src/adapters/instagram.ts, linkedin.ts, frames.ts', 'Permissions: storage, activeTab + 127.0.0.1 only'],
      code: 'POST http://127.0.0.1:8787/classify\n{\n  "platform": "instagram",\n  "text": "Last 4 spots...",\n  "frames": ["data:image/jpeg;base64,..."]\n}',
    },
    veil: {
      tag: 'ISOLATED UI · src/overlay/',
      title: 'Shadow-DOM Frosted Veil',
      desc: 'Constructed 100% with safe DOM APIs (zero innerHTML). Pauses hidden Reels audio, re-measures media on resize, and ignores synthetic untrusted clicks on "Show anyway".',
      meta: ['File: browser-extension/src/overlay/blocked-card.ts', 'Security: 0 XSS sinks · isolated ShadowRoot'],
      code: 'action: "blur" | "destroy" | "allow"\ngrade:  "A" | "B" | "C" | "D" | "E"\nreveal: event.isTrusted === true',
    },
    bridge: {
      tag: 'LOCALHOST SERVER · 127.0.0.1:8787',
      title: 'Local Inference Bridge',
      desc: 'Strictly bound to loopback 127.0.0.1 (never 0.0.0.0). Deduplicates repeat posts via LRU cache, fast-paths sparse posts with zero text, and orchestrates OCR + STT + Distil SLM inference.',
      meta: ['Files: ml/distil-content-guard/serve_local_mps.py', 'Cloud egress: 0 bytes per post'],
      code: 'GET /health -> 200 OK\n{\n  "activeModel": "distil-lfm2.5-350m",\n  "device": "mps", "offline": true,\n  "ocrReady": true\n}',
    },
    slm: {
      tag: 'DISTIL LABS · v0.7-lfm25-350m',
      title: 'LFM2.5-350M Fine-Tuned SLM',
      desc: '219 MB Q4_K_M quantized model trained via Distil Labs from 586 curated seeds expanded to 2,473 synthetic examples. Enforces strict oneOf JSON schema with 100.0% validity and 100.0% safety recall.',
      meta: ['Frozen 168: 95.8% acc · 97.9% adv · 2.3% HN-FPR', 'Pro 1.2B optional: 0.0% wild FPR (0/113)'],
      code: '{\n  "flag": "scam_fomo",\n  "grade": "E",\n  "healthScore": 5,\n  "reason": "Fake urgency crypto lure"\n}',
    },
    ocr: {
      tag: 'OFFLINE VISION · RapidOCR ONNX',
      title: 'On-Device Image & Reel Frame OCR',
      desc: 'Extracts text embedded inside image memes, infographics, and sampled Reel video frames completely offline before passing enriched context to LFM2.5-350M.',
      meta: ['Runtime: ONNX Runtime CPU/CoreML', 'Use case: Catches image-only ED & scam text'],
      code: 'frames[0..2] -> RapidOCR(ONNX)\n-> ocrText: "500 CALS/DAY CHALLENGE"\n-> merged into SLM prompt locally',
    },
    stt: {
      tag: 'LOCALHOST STT · 127.0.0.1:8788',
      title: 'Offline faster-whisper Speech-to-Text',
      desc: 'Transcribes Reel and video-ad audio tracks locally with whisper-base (pinned av==18.1.1 CVE fix) so spoken scams, outrage, and trigger topics get caught even with empty captions.',
      meta: ['File: ml/speech-to-text/serve.py', 'Model: whisper-base · 100% offline'],
      code: 'POST http://127.0.0.1:8788/transcribe\n-> { "ok": true, "text": "..." }',
    },
    policy: {
      tag: 'SHARED ENGINE · shared/policy.ts',
      title: 'Deterministic Policy + HMAC Lock',
      desc: 'Shared between Python and TypeScript (<0.1 ms). Applies user Digital Diet presets, custom trigger words, Nutri-Score floors, and HMAC-SHA256 desktop lock enforcement (immutable ED recovery guard).',
      meta: ['Files: shared/policy.ts, ml/desktop_lock.py', 'Auth: Password + Vonage Verify v2 SMS relay'],
      code: 'evaluateLocalPolicy(verdict, diet)\n-> lockedPreset("ed_recovery") // stricter only\n-> action: "blur" | "destroy" | "allow"',
    },
    ssrf: {
      tag: 'SECURITY BOUNDARY · shared/security.ts',
      title: 'Public Domain SSRF Gate',
      desc: 'Validates every domain against 17 SSRF vectors (loopback, RFC1918, cloud metadata, hex/decimal IPs, userinfo, and wildcard-DNS hosts like nip.io / sslip.io) before Tavily is ever called.',
      meta: ['File: shared/security.ts', 'Verified by: scripts/test-shared.mjs'],
      code: 'validatePublicDomain("169.254.169.254")\n-> { ok: false, reason: "private/metadata" }',
    },
    tavily: {
      tag: 'TAVILY · src/lib/partners/tavily.ts',
      title: '4-Stage Forensic Discovery',
      desc: 'Runs Stage 1 map() -> parallel Stage 2 extract() (same-site filtered), Stage 3 regulatory news search, and best-effort Stage 4 crowd scam/review search with prompt-injection sanitization.',
      meta: ['Resilience: Stage 4 outage falls back cleanly', 'Injection guard: <UNTRUSTED_EVIDENCE_DATA>'],
      code: 'Stage 1: map(domain) -> legal URLs\nStage 2: extract(sameSiteUrls)\nStage 3: search(GDPR / FTC news)\nStage 4: search(scam reviews).catch([])',
    },
    gemini_dec: {
      tag: 'GOOGLE DEEPMIND · gemini-decision-1',
      title: '0-Token Calibrated Decisions API',
      desc: 'Calls v1beta /decisions with 5 multi-level rubric score questions + 7 binary noul compliance checks. Returns deterministic calibrated scores with total_output_tokens: 0.',
      meta: ['File: src/lib/partners/gemini.ts', 'Auth: x-goog-api-key header (never URL query)'],
      code: 'POST /v1beta/decisions\nanswers.dataPrivacy.score -> 9/100\nanswers.trains_ai_on_user_data.noul -> 0.92\ntotal_output_tokens: 0',
    },
    gemini_hyd: {
      tag: 'GOOGLE DEEPMIND · gemini-4-hydrogen',
      title: 'Grounded Citations & Dark Patterns',
      desc: 'Extracts verbatim policy quotes, recurring dark patterns, scamIntel, and exitFriction via structured response_format JSON schema. Rejects any URL not present in the retrieved Tavily corpus.',
      meta: ['Guardrail: allowedSourceUrls corpus check', 'Blocks: javascript:, data:, hallucinated links'],
      code: 'isGroundedUrl(url) =>\n  isHttps(url) && allowedSourceUrls.has(url)',
    },
    clickhouse: {
      tag: 'CLICKHOUSE · clickhouse/schema.sql',
      title: 'Zero-PII AggregatingMergeTree',
      desc: 'Stores strictly anonymous 7-field enum rollups (ZERO post text, ZERO author handles, ZERO user IDs). Materialized views compute sub-15 ms domain Nutri-Score distributions + snapshot review_signals.',
      meta: ['Tables: platform_audit_snapshots, feed_telemetry_hourly_mv', 'Security: parameterized queries, HTTPS-only auth'],
      code: 'SELECT domain, sumMerge(total_events),\n  quantilesMerge(0.5,0.95)(latency_quantiles)\nFROM feed_telemetry_hourly_agg\nWHERE domain = {domain:String}',
    },
    fusion: {
      tag: 'ORCHESTRATOR · orchestrator.ts',
      title: 'Claims-vs.-Reality Grade Fusion',
      desc: 'Fuses Gemini’s ToS Policy Grade against ClickHouse’s Observed Feed Reality Grade: whenever real-world feed harm is worse than platform claims, Sift empirically downgrades the effective grade.',
      meta: ['File: src/lib/partners/orchestrator.ts', 'Surfaces: Chrome Popup + CLI + Web Portal'],
      code: 'if (obsRank < policyRank)\n  effective = round((policy + obs * 2) / 3)\n// Claims C + Reality E -> Effective D',
    },
  };

  function selectNode(id) {
    const info = NODES[id];
    if (!info) return;
    document.querySelectorAll('.arch-node').forEach((n) => n.classList.toggle('selected', n.dataset.node === id));
    document.getElementById('inspTag').textContent = info.tag;
    document.getElementById('inspTitle').textContent = info.title;
    document.getElementById('inspDesc').textContent = info.desc;
    const metaEl = document.getElementById('inspMeta');
    metaEl.textContent = '';
    for (const line of info.meta) {
      const d = document.createElement('div');
      d.textContent = '• ' + line;
      metaEl.appendChild(d);
    }
    document.getElementById('inspCode').textContent = info.code;
  }

  document.querySelectorAll('.arch-node').forEach((node) => {
    node.addEventListener('click', () => selectNode(node.dataset.node));
  });

  document.querySelectorAll('.arch-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const which = tab.dataset.arch;
      document.querySelectorAll('.arch-tab').forEach((t) => t.classList.toggle('active', t === tab));
      document.getElementById('svg-micro').classList.toggle('is-hidden', which !== 'micro');
      document.getElementById('svg-macro').classList.toggle('is-hidden', which !== 'macro');
      selectNode(which === 'micro' ? 'ext' : 'tavily');
    });
  });

  selectNode('ext');
})();

// 6. INTERACTIVE BENCHMARK CHART
(() => {
  const DATA = {
    combined: {
      heading: 'Exact 7-Class Accuracy (168 Frozen Golden + Adversarial)',
      sub: 'shared/artifacts/benchmark.json · 0 B cloud',
      rows: [
        { name: 'distil-lfm25-12b-v7 (Pro · 697 MB)', val: 97.0, label: '97.0% acc · 0.0% HN-FPR', cls: 'pro' },
        { name: 'distil-lfm2-350m-v7 (Default · 219 MB)', val: 95.8, label: '95.8% acc · 100% safety recall', cls: 'winner' },
        { name: 'distil-lfm2-350m-v1 (v0.1 baseline)', val: 94.0, label: '94.0% acc · 14.0% HN-FPR', cls: '' },
        { name: 'heuristic-dev (hand-coded rules)', val: 83.3, label: '83.3% acc · 86.0% recall', cls: '' },
        { name: 'regex baseline', val: 45.8, label: '45.8% acc · 44.2% HN-FPR', cls: '' },
        { name: 'base-lfm2-350m (untuned base)', val: 33.9, label: '33.9% acc · 0.0% recall · 0.6% JSON', cls: '' },
      ],
    },
    adversarial: {
      heading: 'Adversarial Robustness (48 Leetspeak, Denglish & Prompt-Injection Posts)',
      sub: '48 frozen adversarial stress cases',
      rows: [
        { name: 'distil-lfm2-350m-v7 (Default · 219 MB)', val: 97.9, label: '97.9% acc · 100% prompt-injection defense', cls: 'winner' },
        { name: 'distil-lfm25-12b-v7 (Pro · 697 MB)', val: 93.8, label: '93.8% acc · 0.0% HN-FPR', cls: 'pro' },
        { name: 'distil-lfm2-350m-v6 (previous iter)', val: 91.7, label: '91.7% acc · 6.3% HN-FPR', cls: '' },
        { name: 'heuristic-dev (hand-coded rules)', val: 81.3, label: '81.3% acc · 50% leetspeak', cls: '' },
        { name: 'base-lfm2-350m (untuned base)', val: 43.8, label: '43.8% acc · 0.0% JSON valid', cls: '' },
      ],
    },
    wild: {
      heading: 'Real-World Wild Chrome Feed (186 Live Instagram, Reels & LinkedIn Posts)',
      sub: 'Zero-leakage 7-pass audit · Binary Acc & False-Positive Drop',
      rows: [
        { name: 'distil-lfm25-12b-v7 Pro (0/113 FPR!)', val: 93.0, label: '93.0% bin acc · 0.0% FPR · 82.2% recall', cls: 'pro' },
        { name: 'distil-lfm2-350m-v7 Default (4.5× lower FPR)', val: 88.7, label: '88.7% bin acc · 6.2% FPR · 80.8% recall', cls: 'winner' },
        { name: 'distil-lfm2-350m-v2 (early hackathon build)', val: 72.0, label: '72.0% bin acc · 28.3% FPR · 72.6% recall', cls: '' },
      ],
    },
  };

  function renderBench(key) {
    const d = DATA[key];
    document.getElementById('benchHeading').textContent = d.heading;
    document.getElementById('benchSub').textContent = d.sub;
    const wrap = document.getElementById('benchBars');
    wrap.textContent = '';
    for (const r of d.rows) {
      const item = document.createElement('div');
      item.className = 'bar-item';
      const top = document.createElement('div');
      top.className = 'bar-top';
      const name = document.createElement('span');
      name.className = 'bar-name' + (r.cls === 'winner' ? ' winner' : '');
      name.textContent = r.name;
      const metric = document.createElement('span');
      metric.className = 'bar-metric';
      metric.textContent = r.label;
      top.append(name, metric);
      const prog = document.createElement('progress');
      prog.className = 'bench-progress ' + r.cls;
      prog.max = 100;
      prog.value = r.val;
      item.append(top, prog);
      wrap.appendChild(item);
    }
  }

  document.querySelectorAll('[data-bench]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-bench]').forEach((b) => b.classList.toggle('active', b === btn));
      renderBench(btn.dataset.bench);
    });
  });

  renderBench('combined');
})();

// 7. PRESENTATION WALKTHROUGH KEYBOARD & SCROLL SYNC
(() => {
  const slides = [...document.querySelectorAll('section.slide')];
  const navLinks = [...document.querySelectorAll('.nav-links a')];
  const counter = document.getElementById('slideCounter');
  let current = 0;

  function setActive(idx) {
    current = Math.max(0, Math.min(slides.length - 1, idx));
    counter.textContent = `${current + 1} / ${slides.length}`;
    navLinks.forEach((a) => a.classList.toggle('active', Number(a.dataset.slide) === current));
  }

  function goTo(idx) {
    const next = Math.max(0, Math.min(slides.length - 1, idx));
    setActive(next);
    slides[next].scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  document.getElementById('prevSlide').addEventListener('click', () => goTo(current - 1));
  document.getElementById('nextSlide').addEventListener('click', () => goTo(current + 1));

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') {
      e.preventDefault();
      goTo(current + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      goTo(current - 1);
    }
  });

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setActive(Number(entry.target.dataset.index));
      }
    },
    { rootMargin: '-35% 0px -55% 0px' }
  );
  slides.forEach((s) => observer.observe(s));
})();
