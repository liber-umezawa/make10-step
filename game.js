(() => {
  "use strict";

  const APP_VERSION = "v1.11";
  const MIN_EDGE = 1;
  const MAX_EDGE = 5;
  const TARGET = 10;
  const NORMAL_STALE_LIMIT = 5;
  const HARD_STALE_LIMIT = 3;
  const COUNTDOWN_SEC = 3;
  const DIRECTIONS = ["up", "right", "down", "left"];
  const STORAGE_BEST_NORMAL_KEY = "make10_step_best_make10_v1";
  const STORAGE_BEST_HARD_KEY = "make10_step_best_hard_v1";
  const STORAGE_TUTORIAL_KEY = "make10_step_tutorial_seen_v1";

  const NORMAL_TIME_CFG = { baseMs: 3000, stepMs: 70, minMs: 1400 };
  const HARD_TIME_CFG = { baseMs: 3000, stepMs: 120, minMs: 1000 };

  // ランク定義（上位から判定）
  const RANK_TIERS = [
    { rank: "SSS", minMake10: 55, title: "アルティメット・テン", className: "rank-sss" },
    { rank: "SS", minMake10: 40, title: "閃光の賢者", className: "rank-ss" },
    { rank: "S", minMake10: 28, title: "テンマスター", className: "rank-s" },
    { rank: "A", minMake10: 18, title: "スピードスター", className: "rank-a" },
    { rank: "B", minMake10: 10, title: "暗算ランナー", className: "rank-b" },
    { rank: "C", minMake10: 5, title: "チャレンジャー", className: "rank-c" },
    { rank: "D", minMake10: 0, title: "ビギナー", className: "rank-d" },
  ];

  // DOM要素
  const appEl = document.getElementById("app");
  const versionBadgeEl = document.getElementById("version-badge");
  const make10El = document.getElementById("make10-value");
  const bestLabelEl = document.getElementById("best-label");
  const bestEl = document.getElementById("best-value");
  const helpToggleBtn = document.getElementById("help-toggle");
  const soundToggleBtn = document.getElementById("sound-toggle");
  const stageEl = document.getElementById("stage");
  const statusBannerEl = document.getElementById("status-banner");
  const centerBoxEl = document.getElementById("center-box");
  const currentLabelEl = document.getElementById("current-label");
  const currentValueEl = document.getElementById("current-value");
  const timerProgressEl = document.getElementById("timer-progress");
  const burstEffectEl = document.getElementById("burst-effect");
  const hardModePanelEl = document.getElementById("hard-mode-panel");
  const hardModeToggleEl = document.getElementById("hard-mode-toggle");
  const tutorialOverlayEl = document.getElementById("tutorial-overlay");
  const tutorialCloseBtn = document.getElementById("tutorial-close-btn");
  const gameoverOverlayEl = document.getElementById("gameover-overlay");
  const gameoverReasonEl = document.getElementById("gameover-reason");
  const gameoverDetailEl = document.getElementById("gameover-detail");
  const rankLetterEl = document.getElementById("rank-letter");
  const rankTitleEl = document.getElementById("rank-title");
  const rankNextEl = document.getElementById("rank-next");
  const finalBestEl = document.getElementById("final-best");
  const finalMake10El = document.getElementById("final-make10");
  const finalStepsEl = document.getElementById("final-steps");
  const newRecordBadgeEl = document.getElementById("new-record-badge");
  const shareBtn = document.getElementById("share-btn");
  const retryBtn = document.getElementById("retry-btn");

  const edgeEls = {
    up: document.getElementById("edge-up"),
    right: document.getElementById("edge-right"),
    down: document.getElementById("edge-down"),
    left: document.getElementById("edge-left"),
  };

  const numEls = {
    up: document.getElementById("num-up"),
    right: document.getElementById("num-right"),
    down: document.getElementById("num-down"),
    left: document.getElementById("num-left"),
  };

  const fillEls = {
    up: document.getElementById("fill-up"),
    right: document.getElementById("fill-right"),
    down: document.getElementById("fill-down"),
    left: document.getElementById("fill-left"),
  };

  const timerLength = timerProgressEl.getTotalLength();
  timerProgressEl.style.strokeDasharray = `${timerLength}`;

  // ゲーム状態
  let state = "idle"; // "idle" | "countdown" | "playing" | "gameover"
  let current = 0;
  let make10Count = 0;
  let steps = 0;
  let isHardMode = false;
  let bestNormal = Number(localStorage.getItem(STORAGE_BEST_NORMAL_KEY) || 0);
  let bestHard = Number(localStorage.getItem(STORAGE_BEST_HARD_KEY) || 0);
  let isNewRecord = false;
  let soundEnabled = true;

  let edges = { up: 2, right: 5, down: 4, left: 3 };
  let staleCount = { up: 0, right: 0, down: 0, left: 0 };
  let turnDurationMs = NORMAL_TIME_CFG.baseMs;
  let turnStartTime = 0;
  let rafId = null;
  let nudgeTimer = null;
  let make10GlowTimer = null;
  let bannerTimer = null;
  let shareResetTimer = null;
  let countdownTimers = [];
  let lastTickSecond = -1;
  let isTutorialOpen = false;
  let lastRankInfo = RANK_TIERS[RANK_TIERS.length - 1];

  // スワイプ検知用
  let pointerStart = null;
  let swipeHandled = false;
  const SWIPE_THRESHOLD = 28;

  // Web Audio API 効果音
  let audioCtx = null;
  function getAudioCtx() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = "sine", gainValue = 0.08, delay = 0) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function playMoveSound(val) {
    playTone(300 + val * 35, 0.09, "triangle", 0.07);
  }

  function playMake10Sound() {
    playTone(523.25, 0.12, "sine", 0.09, 0);
    playTone(659.25, 0.12, "sine", 0.09, 0.06);
    playTone(783.99, 0.18, "sine", 0.1, 0.12);
    playTone(1046.5, 0.24, "triangle", 0.09, 0.18);
  }

  function playTickSound() {
    playTone(880, 0.04, "square", 0.025);
  }

  function playCountdownBeep() {
    playTone(587.33, 0.1, "triangle", 0.08);
  }

  function playStartGoSound() {
    playTone(880, 0.1, "sine", 0.09, 0);
    playTone(1174.66, 0.18, "sine", 0.1, 0.07);
  }

  function playGameOverSound() {
    playTone(210, 0.14, "sawtooth", 0.06, 0);
    playTone(155, 0.18, "sawtooth", 0.06, 0.09);
  }

  function playRankFanfare(rank) {
    const baseDelay = 0.24;
    switch (rank) {
      case "D":
        playTone(261.63, 0.14, "triangle", 0.06, baseDelay);
        playTone(220.0, 0.22, "triangle", 0.06, baseDelay + 0.11);
        break;
      case "C":
        playTone(392.0, 0.13, "triangle", 0.08, baseDelay);
        playTone(523.25, 0.24, "sine", 0.09, baseDelay + 0.1);
        break;
      case "B":
        playTone(440.0, 0.11, "triangle", 0.08, baseDelay);
        playTone(554.37, 0.11, "triangle", 0.08, baseDelay + 0.09);
        playTone(659.25, 0.26, "sine", 0.09, baseDelay + 0.18);
        break;
      case "A":
        playTone(523.25, 0.1, "triangle", 0.08, baseDelay);
        playTone(659.25, 0.1, "triangle", 0.08, baseDelay + 0.08);
        playTone(783.99, 0.1, "triangle", 0.08, baseDelay + 0.16);
        playTone(1046.5, 0.3, "sine", 0.1, baseDelay + 0.24);
        break;
      case "S":
        playTone(523.25, 0.1, "triangle", 0.08, baseDelay);
        playTone(659.25, 0.1, "triangle", 0.08, baseDelay + 0.07);
        playTone(783.99, 0.1, "triangle", 0.08, baseDelay + 0.14);
        playTone(1046.5, 0.28, "sine", 0.1, baseDelay + 0.22);
        playTone(1318.51, 0.34, "sine", 0.08, baseDelay + 0.22);
        break;
      case "SS":
        playTone(587.33, 0.09, "triangle", 0.08, baseDelay);
        playTone(739.99, 0.09, "triangle", 0.08, baseDelay + 0.07);
        playTone(880.0, 0.09, "triangle", 0.08, baseDelay + 0.14);
        playTone(1174.66, 0.12, "sine", 0.09, baseDelay + 0.21);
        playTone(1479.98, 0.36, "sine", 0.1, baseDelay + 0.3);
        playTone(880.0, 0.36, "triangle", 0.06, baseDelay + 0.3);
        break;
      case "SSS":
        playTone(523.25, 0.08, "triangle", 0.08, baseDelay);
        playTone(659.25, 0.08, "triangle", 0.08, baseDelay + 0.06);
        playTone(783.99, 0.08, "triangle", 0.08, baseDelay + 0.12);
        playTone(1046.5, 0.09, "sine", 0.09, baseDelay + 0.18);
        playTone(1318.51, 0.09, "sine", 0.09, baseDelay + 0.24);
        playTone(1567.98, 0.1, "sine", 0.09, baseDelay + 0.3);
        playTone(2093.0, 0.45, "sine", 0.1, baseDelay + 0.37);
        playTone(1046.5, 0.45, "triangle", 0.07, baseDelay + 0.37);
        playTone(1567.98, 0.45, "triangle", 0.06, baseDelay + 0.37);
        break;
    }
  }

  function evaluateRank(count) {
    for (let i = 0; i < RANK_TIERS.length; i++) {
      if (count >= RANK_TIERS[i].minMake10) {
        return {
          tier: RANK_TIERS[i],
          nextTier: i > 0 ? RANK_TIERS[i - 1] : null,
        };
      }
    }
    return { tier: RANK_TIERS[RANK_TIERS.length - 1], nextTier: RANK_TIERS[RANK_TIERS.length - 2] };
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function pickInitialEdges() {
    // 1〜5 の範囲でバランス良く初期配置
    const nums = [randInt(1, 2), randInt(2, 3), randInt(3, 4), randInt(4, 5)];
    for (let i = nums.length - 1; i > 0; i--) {
      const j = randInt(0, i);
      [nums[i], nums[j]] = [nums[j], nums[i]];
    }
    return { up: nums[0], right: nums[1], down: nums[2], left: nums[3] };
  }

  /**
   * 選択された1辺のみ 1〜5 の新しい数字に入れ替える。
   * - 合計が 9 のとき、残り3辺に 1 がなければ必ず「1」を出現させて理不尽な詰みを防ぐ。
   * - 0〜8 のときも、残り3辺と合わせて次も生存できる選択肢が最低1つ存在するよう保証する。
   */
  function pickNextEdgeValue(usedDir, nextValue) {
    const otherValues = DIRECTIONS.filter((d) => d !== usedDir).map((d) => edges[d]);

    if (nextValue === 9) {
      if (!otherValues.includes(1)) {
        return 1;
      }
      return randInt(MIN_EDGE, MAX_EDGE);
    }

    const hasIdealExit = otherValues.some((v) => nextValue + v <= TARGET && nextValue + v !== 9);
    if (hasIdealExit) {
      return randInt(MIN_EDGE, MAX_EDGE);
    }

    const idealCandidates = [];
    const fallbackCandidates = [];
    for (let v = MIN_EDGE; v <= MAX_EDGE; v++) {
      const sum = nextValue + v;
      if (sum <= TARGET && sum !== 9) {
        idealCandidates.push(v);
      } else if (sum <= TARGET) {
        fallbackCandidates.push(v);
      }
    }

    if (idealCandidates.length > 0) {
      return idealCandidates[randInt(0, idealCandidates.length - 1)];
    }
    if (fallbackCandidates.length > 0) {
      return fallbackCandidates[randInt(0, fallbackCandidates.length - 1)];
    }
    return randInt(MIN_EDGE, MAX_EDGE);
  }

  function pickDifferentRandomEdge(oldVal) {
    const candidates = [];
    for (let v = MIN_EDGE; v <= MAX_EDGE; v++) {
      if (v !== oldVal) candidates.push(v);
    }
    return candidates[randInt(0, candidates.length - 1)];
  }

  function getStaleLimit() {
    return isHardMode ? HARD_STALE_LIMIT : NORMAL_STALE_LIMIT;
  }

  function getCurrentBest() {
    return isHardMode ? bestHard : bestNormal;
  }

  function saveCurrentBest(value) {
    if (isHardMode) {
      bestHard = value;
      localStorage.setItem(STORAGE_BEST_HARD_KEY, String(value));
    } else {
      bestNormal = value;
      localStorage.setItem(STORAGE_BEST_NORMAL_KEY, String(value));
    }
  }

  function refreshStaleEdges(chosenDir) {
    const staleLimit = getStaleLimit();
    staleCount[chosenDir] = 0;
    const expiredDirs = [];
    for (const d of DIRECTIONS) {
      if (d === chosenDir) continue;
      staleCount[d] += 1;
      if (staleCount[d] >= staleLimit) {
        staleCount[d] = 0;
        edges[d] = pickDifferentRandomEdge(edges[d]);
        expiredDirs.push(d);
      }
    }
    return expiredDirs;
  }

  function calcTurnDurationMs() {
    const cfg = isHardMode ? HARD_TIME_CFG : NORMAL_TIME_CFG;
    return Math.max(cfg.minMs, cfg.baseMs - make10Count * cfg.stepMs);
  }

  function setStatusBanner(text, variant = "") {
    clearTimeout(bannerTimer);
    statusBannerEl.textContent = text;
    statusBannerEl.className = "status-banner" + (variant ? ` ${variant}` : "");
    if (variant === "make10") {
      bannerTimer = setTimeout(() => {
        if (state === "playing") {
          updateIdleOrPlayingBanner();
        }
      }, 650);
    }
  }

  function updateIdleOrPlayingBanner() {
    if (state === "idle") {
      setStatusBanner("タップ/スペースキーで、ゲームスタート！", "start-prompt");
      return;
    }
    if (state === "countdown") {
      setStatusBanner("まもなくスタート！ 準備して…");
      return;
    }
    if (current === 9) {
      setStatusBanner("現在 9！ 「1」を探して 10 を作ろう！", "danger");
    } else if (current === 8) {
      setStatusBanner("現在 8！ 「2」で 10（または「1」で 9）", "danger");
    } else {
      setStatusBanner("1〜5 を足してぴったり 10 でリセット！");
    }
  }

  function renderBoard(refreshedDir = null, revealAll = false, expiredDirs = []) {
    const staleLimit = getStaleLimit();
    appEl.classList.toggle("is-hard", isHardMode);
    hardModePanelEl.classList.toggle("is-hidden", state !== "idle");
    hardModeToggleEl.disabled = state !== "idle";

    make10El.textContent = String(make10Count);
    bestLabelEl.textContent = isHardMode ? "HARD BEST" : "BEST";
    bestEl.textContent = String(getCurrentBest());

    const hideBoardNumbers = state === "idle" || state === "countdown";
    centerBoxEl.classList.toggle("is-ready", state === "idle");

    if (state === "idle") {
      currentLabelEl.textContent = isHardMode ? "HARD READY" : "READY";
      currentValueEl.textContent = "START";
      currentValueEl.className = "current-value is-start-text";
      centerBoxEl.classList.remove("is-danger");
    } else if (state === "countdown") {
      currentLabelEl.textContent = isHardMode ? "HARD" : "GET READY";
      centerBoxEl.classList.remove("is-danger");
    } else {
      currentLabelEl.textContent = isHardMode ? "HARD · NOW" : "NOW";
      currentValueEl.classList.remove("is-start-text", "is-countdown");
      currentValueEl.textContent = String(current);
      currentValueEl.classList.toggle("nine-alert", current === 9);
      centerBoxEl.classList.toggle("is-danger", current >= 8);
      if (revealAll) {
        currentValueEl.classList.remove("pop-num");
        void currentValueEl.offsetWidth;
        currentValueEl.classList.add("pop-num");
      }
    }

    for (const dir of DIRECTIONS) {
      const slot = edgeEls[dir];
      slot.classList.toggle("is-hidden-num", hideBoardNumbers);
      if (hideBoardNumbers) {
        numEls[dir].textContent = "?";
        slot.classList.remove("is-one", "is-expiring", "chosen", "pop-in");
      } else {
        const isOneRescue = current === 9 && edges[dir] === 1;
        const isExpiring = !isOneRescue && staleCount[dir] === staleLimit - 1;
        const remainingLife = Math.max(1, staleLimit - staleCount[dir]);

        numEls[dir].textContent = String(edges[dir]);
        slot.classList.toggle("is-one", isOneRescue);
        slot.classList.toggle("is-expiring", isExpiring);

        // 縦方向の水位ゲージ（残り放置猶予の割合）を更新
        const fillEl = fillEls[dir];
        const ratioPercent = (remainingLife / staleLimit) * 100;
        fillEl.style.height = `${ratioPercent}%`;
        fillEl.classList.toggle("is-full", remainingLife === staleLimit);
        if (dir === refreshedDir || revealAll || expiredDirs.includes(dir)) {
          slot.classList.remove("pop-in", "chosen");
          void slot.offsetWidth;
          slot.classList.add("pop-in");
          if (dir === refreshedDir) {
            slot.classList.add("chosen");
          }
        } else {
          slot.classList.remove("chosen");
        }
      }
    }
  }

  function renderTimer(remainingMs) {
    const ratio = Math.max(0, Math.min(1, remainingMs / turnDurationMs));
    const offset = timerLength * (1 - ratio);
    timerProgressEl.style.strokeDashoffset = `${offset}`;

    timerProgressEl.classList.remove("warn", "critical");
    if (ratio <= 0.35) {
      timerProgressEl.classList.add("critical");
    } else if (ratio <= 0.6) {
      timerProgressEl.classList.add("warn");
    }
  }

  function triggerCenterNudge(dir) {
    clearTimeout(nudgeTimer);
    centerBoxEl.classList.remove("nudge-up", "nudge-down", "nudge-left", "nudge-right");
    currentValueEl.classList.remove("pop-num");
    void centerBoxEl.offsetWidth;
    centerBoxEl.classList.add(`nudge-${dir}`);
    currentValueEl.classList.add("pop-num");
    nudgeTimer = setTimeout(() => {
      centerBoxEl.classList.remove("nudge-up", "nudge-down", "nudge-left", "nudge-right");
      currentValueEl.classList.remove("pop-num");
    }, 260);
  }

  function triggerMake10Effect() {
    clearTimeout(make10GlowTimer);
    centerBoxEl.classList.remove("is-make10");
    burstEffectEl.classList.remove("active");
    make10El.classList.remove("pop-count");
    void burstEffectEl.offsetWidth;
    centerBoxEl.classList.add("is-make10");
    burstEffectEl.classList.add("active");
    make10El.classList.add("pop-count");
    make10GlowTimer = setTimeout(() => {
      centerBoxEl.classList.remove("is-make10");
      make10El.classList.remove("pop-count");
    }, 360);
  }

  function startTurnTimer() {
    turnDurationMs = calcTurnDurationMs();
    turnStartTime = performance.now();
    lastTickSecond = Math.ceil(turnDurationMs / 1000);
    renderTimer(turnDurationMs);

    cancelAnimationFrame(rafId);
    const loop = (now) => {
      if (state !== "playing") return;
      const elapsed = now - turnStartTime;
      const remaining = turnDurationMs - elapsed;

      if (remaining <= 0) {
        renderTimer(0);
        endGame("TIME UP!", "制限時間内に移動できませんでした");
        return;
      }

      const secLeft = Math.ceil(remaining / 1000);
      if (remaining <= 1050 && secLeft !== lastTickSecond) {
        lastTickSecond = secLeft;
        playTickSound();
      }

      renderTimer(remaining);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  }

  function clearCountdownTimers() {
    for (const id of countdownTimers) {
      clearTimeout(id);
    }
    countdownTimers = [];
  }

  function startCountdown() {
    if (state !== "idle" || isTutorialOpen) return;
    clearCountdownTimers();
    state = "countdown";
    helpToggleBtn.disabled = true;

    renderBoard();
    updateIdleOrPlayingBanner();

    const showStep = (sec) => {
      currentValueEl.className = "current-value is-countdown";
      void currentValueEl.offsetWidth;
      currentValueEl.textContent = String(sec);
      currentValueEl.classList.add("pop-num");
      playCountdownBeep();
    };

    showStep(COUNTDOWN_SEC);
    for (let i = 1; i < COUNTDOWN_SEC; i++) {
      const remainingSec = COUNTDOWN_SEC - i;
      countdownTimers.push(setTimeout(() => showStep(remainingSec), i * 1000));
    }
    countdownTimers.push(setTimeout(() => beginPlaying(), COUNTDOWN_SEC * 1000));
  }

  function beginPlaying() {
    clearCountdownTimers();
    state = "playing";
    current = isHardMode ? randInt(0, 5) : 0;
    edges = pickInitialEdges();
    staleCount = { up: 0, right: 0, down: 0, left: 0 };

    renderBoard(null, true);
    playStartGoSound();
    setStatusBanner("GO! ぴったり 10 を目指そう！", "make10");
    startTurnTimer();
  }

  function move(dir) {
    if (isTutorialOpen || state !== "playing") return;

    const addVal = edges[dir];
    const nextVal = current + addVal;
    steps += 1;

    triggerCenterNudge(dir);

    if (nextVal > TARGET) {
      current = nextVal;
      renderBoard();
      endGame("OVERFLOW!", `${nextVal} になり、11 以上でゲームオーバー！`);
      return;
    }

    if (nextVal === TARGET) {
      make10Count += 1;
      if (make10Count > getCurrentBest()) {
        isNewRecord = true;
        saveCurrentBest(make10Count);
      }

      current = isHardMode ? randInt(0, 5) : 0;
      const expiredDirs = refreshStaleEdges(dir);
      edges[dir] = pickNextEdgeValue(dir, current);
      renderBoard(dir, false, expiredDirs);
      triggerMake10Effect();
      playMake10Sound();
      const resetMsg = isHardMode
        ? `MAKE 10! (${make10Count}回目) → ${current} から再スタート！`
        : `MAKE 10! (${make10Count}回目) → 0 にリセット！`;
      setStatusBanner(resetMsg, "make10");
    } else {
      current = nextVal;
      const expiredDirs = refreshStaleEdges(dir);
      edges[dir] = pickNextEdgeValue(dir, current);
      renderBoard(dir, false, expiredDirs);
      playMoveSound(current);
      updateIdleOrPlayingBanner();
    }

    startTurnTimer();
  }

  function endGame(reasonTitle, detailText) {
    state = "gameover";
    cancelAnimationFrame(rafId);
    helpToggleBtn.disabled = false;

    const { tier, nextTier } = evaluateRank(make10Count);
    lastRankInfo = tier;

    playGameOverSound();
    playRankFanfare(tier.rank);

    gameoverReasonEl.textContent = isHardMode ? `HARD · ${reasonTitle}` : reasonTitle;
    gameoverDetailEl.textContent = detailText;

    rankLetterEl.textContent = tier.rank;
    rankLetterEl.className = `rank-letter ${tier.className}`;
    rankTitleEl.textContent = tier.title;
    if (nextTier) {
      const remain = nextTier.minMake10 - make10Count;
      rankNextEl.classList.remove("is-max");
      rankNextEl.innerHTML = `🔥 あと <strong>${remain}回</strong> で ランク <strong>${nextTier.rank}</strong>！`;
    } else {
      rankNextEl.classList.add("is-max");
      rankNextEl.textContent = "👑 最高ランク SSS 到達！";
    }

    finalBestEl.textContent = String(getCurrentBest());
    finalMake10El.textContent = String(make10Count);
    finalStepsEl.textContent = String(steps);
    newRecordBadgeEl.classList.toggle("hidden", !isNewRecord);

    clearTimeout(shareResetTimer);
    shareBtn.classList.remove("copied");
    shareBtn.textContent = "結果をシェア（コピー）";

    gameoverOverlayEl.classList.remove("hidden");
  }

  function resetGame() {
    cancelAnimationFrame(rafId);
    clearCountdownTimers();
    state = "idle";
    current = 0;
    make10Count = 0;
    steps = 0;
    isNewRecord = false;
    edges = pickInitialEdges();
    staleCount = { up: 0, right: 0, down: 0, left: 0 };
    turnDurationMs = calcTurnDurationMs();

    gameoverOverlayEl.classList.add("hidden");
    helpToggleBtn.disabled = false;

    renderBoard();
    renderTimer(turnDurationMs);
    updateIdleOrPlayingBanner();
  }

  function openTutorial() {
    if (state === "playing" || state === "countdown") return;
    isTutorialOpen = true;
    tutorialOverlayEl.classList.remove("hidden");
  }

  function closeTutorial() {
    isTutorialOpen = false;
    tutorialOverlayEl.classList.add("hidden");
    localStorage.setItem(STORAGE_TUTORIAL_KEY, "1");
    tutorialCloseBtn.blur();
  }

  function buildShareText() {
    const modeName = isHardMode ? "HARD" : "NORMAL";
    return [
      `【MAKE 10 STEP ${APP_VERSION}】`,
      `モード：${modeName}`,
      `ランク：${lastRankInfo.rank}（${lastRankInfo.title}）`,
      `記録：MAKE 10 ${make10Count}回（${steps}ステップ）`,
      `自己ベスト：${getCurrentBest()}回`,
    ].join("\n");
  }

  async function copyShareText() {
    const text = buildShareText();
    let ok = false;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        ok = false;
      }
    }

    if (!ok) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      document.body.removeChild(ta);
    }

    clearTimeout(shareResetTimer);
    if (ok) {
      shareBtn.classList.add("copied");
      shareBtn.textContent = "✓ 結果をコピーしました！";
    } else {
      shareBtn.textContent = "コピーに失敗しました";
    }
    shareResetTimer = setTimeout(() => {
      shareBtn.classList.remove("copied");
      shareBtn.textContent = "結果をシェア（コピー）";
    }, 2200);
  }

  // キーボード操作（方向キーのみ）
  const KEY_TO_DIR = {
    ArrowUp: "up",
    ArrowRight: "right",
    ArrowDown: "down",
    ArrowLeft: "left",
  };

  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;

    if (isTutorialOpen) {
      if (e.key === " " || e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        closeTutorial();
      }
      return;
    }

    if (state === "idle") {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        startCountdown();
      }
      return;
    }

    if (state === "gameover") {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        resetGame();
      }
      return;
    }

    const dir = KEY_TO_DIR[e.key];
    if (dir) {
      e.preventDefault();
      move(dir);
    }
  });

  // スワイプ操作（スマホのタッチ＆PCのドラッグ両対応）
  stageEl.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button") || state !== "playing" || isTutorialOpen) return;
    pointerStart = { x: e.clientX, y: e.clientY };
    swipeHandled = false;
  });

  stageEl.addEventListener("pointermove", (e) => {
    if (!pointerStart || swipeHandled || state !== "playing" || isTutorialOpen) return;
    const dx = e.clientX - pointerStart.x;
    const dy = e.clientY - pointerStart.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (Math.max(absX, absY) >= SWIPE_THRESHOLD) {
      swipeHandled = true;
      if (absX > absY) {
        move(dx > 0 ? "right" : "left");
      } else {
        move(dy > 0 ? "down" : "up");
      }
    }
  });

  stageEl.addEventListener("click", (e) => {
    if (
      state === "idle" &&
      !e.target.closest("button, label, input, .hard-mode-panel") &&
      !isTutorialOpen
    ) {
      startCountdown();
    }
  });

  hardModeToggleEl.addEventListener("change", () => {
    if (state !== "idle") return;
    isHardMode = hardModeToggleEl.checked;
    hardModeToggleEl.blur();
    renderBoard();
    updateIdleOrPlayingBanner();
  });

  const clearPointer = () => {
    pointerStart = null;
    swipeHandled = false;
  };
  stageEl.addEventListener("pointerup", clearPointer);
  stageEl.addEventListener("pointercancel", clearPointer);

  // チュートリアル＆シェアボタン
  helpToggleBtn.addEventListener("click", () => {
    openTutorial();
    helpToggleBtn.blur();
  });

  tutorialCloseBtn.addEventListener("click", () => {
    closeTutorial();
  });

  shareBtn.addEventListener("click", () => {
    copyShareText();
    shareBtn.blur();
  });

  // 効果音ON/OFF
  soundToggleBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    soundToggleBtn.textContent = soundEnabled ? "🔊" : "🔇";
    soundToggleBtn.blur();
  });

  retryBtn.addEventListener("click", () => {
    resetGame();
    retryBtn.blur();
  });

  // 初期化
  if (versionBadgeEl) {
    versionBadgeEl.textContent = APP_VERSION;
  }
  resetGame();
  if (!localStorage.getItem(STORAGE_TUTORIAL_KEY)) {
    openTutorial();
  }
})();
