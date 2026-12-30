/* لمة — أسئلة ومراهنة (قسم مستقل). صفر تكلفة: كل حاجة محلي أو على بروكر عام مجاني. */
(function () {
  "use strict";

  var D = window.QZ_DATA;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  /* ---------- حالة ---------- */
  var S = {
    mode: null,        /* local | online */
    role: null,        /* host | guest */
    me: "",            /* اسمي */
    myId: "",
    room: "",
    topic: "",
    players: [],       /* {id,name,score,answers:{},away} */
    qs: [],            /* [{q,o,a,cat,sym}] */
    qi: -1,
    phase: "idle",     /* lobby | q | wager | reveal | final */
    deadline: 0,
    answers: {},       /* playerId -> {c, ms} */
    wagers: {},        /* playerId -> n */
    chat: [],
    settings: { cats: [], count: 10, time: 20 },
    pack: null,        /* باك مخصص مختار */
    seen: {},          /* أسئلة اتلعبت قبل كده */
    local: { names: [], turn: 0, picks: {}, wagers: {} }
  };

  /* ---------- أدوات ---------- */
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  function clear(n) { while (n && n.firstChild) n.removeChild(n.firstChild); }
  function arNum(n) {
    return String(n).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[+d]; });
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function rid(n) {
    var A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = "";
    for (var i = 0; i < (n || 8); i++) s += A[Math.floor(Math.random() * A.length)];
    return s;
  }
  function roomCode() { return "Q" + rid(4); }
  var toastT;
  function toast(msg) {
    var box = $("#toast"); if (!box) return;
    box.firstChild.textContent = msg;
    box.classList.add("show");
    clearTimeout(toastT);
    toastT = setTimeout(function () { box.classList.remove("show"); }, 2400);
  }
  function haptic(ms) { try { navigator.vibrate && navigator.vibrate(ms || 12); } catch (e) {} }

  /* ---------- صوت (Web Audio، مفيش ملفات) ---------- */
  var AC = null;
  function ac() {
    if (AC) return AC;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      AC = new C();
    } catch (e) { AC = null; }
    return AC;
  }
  function tone(freq, dur, type, gain, delay) {
    var c = ac(); if (!c) return;
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || "sine"; o.frequency.value = freq;
    var t0 = c.currentTime + (delay || 0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.16, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function noise(dur, gain, delay, hp) {
    var c = ac(); if (!c) return;
    var n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = c.createBufferSource(); src.buffer = buf;
    var f = c.createBiquadFilter(); f.type = hp ? "highpass" : "lowpass"; f.frequency.value = hp || 1800;
    var g = c.createGain(); g.gain.value = gain || 0.12;
    src.connect(f); f.connect(g); g.connect(c.destination);
    src.start(c.currentTime + (delay || 0));
  }
  function sfx(kind) {
    if (!ac()) return;
    if (kind === "tap") { tone(660, 0.06, "triangle", 0.07); }
    else if (kind === "correct") { tone(660, 0.12, "triangle", 0.14); tone(880, 0.16, "triangle", 0.13, 0.1); tone(1180, 0.2, "triangle", 0.11, 0.2); }
    else if (kind === "wrong") { tone(200, 0.18, "sawtooth", 0.12); tone(150, 0.24, "sawtooth", 0.1, 0.14); }
    else if (kind === "wager") { tone(520, 0.08, "square", 0.08); }
    else if (kind === "tick") { tone(880, 0.04, "sine", 0.05); }
    else if (kind === "join") { tone(700, 0.1, "sine", 0.1); tone(1050, 0.12, "sine", 0.09, 0.09); }
    else if (kind === "clap") { noise(0.09, 0.16, 0, 2400); noise(0.09, 0.13, 0.11, 2200); noise(0.12, 0.12, 0.22, 2000); }
    else if (kind === "laugh") { for (var i = 0; i < 4; i++) tone(420 - i * 22, 0.09, "triangle", 0.07, i * 0.11); }
    else if (kind === "win") { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.22, "triangle", 0.13, i * 0.13); }); noise(0.5, 0.05, 0.3, 1200); }
    else if (kind === "start") { [392, 523, 659].forEach(function (f, i) { tone(f, 0.16, "square", 0.09, i * 0.1); }); }
  }
  function unlockAudio() { var c = ac(); if (c && c.state === "suspended") { try { c.resume(); } catch (e) {} } }

  /* ---------- تخزين ---------- */
  var K_STATS = "lamma_quiz_stats_v1", K_PACKS = "lamma_quiz_packs_v1", K_NAME = "lamma_quiz_name_v1";
  function lsGet(k, dflt) {
    try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? dflt : v; } catch (e) { return dflt; }
  }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function stats() {
    var s = lsGet(K_STATS, null);
    if (!s || typeof s !== "object") s = { games: 0, wins: 0, best: 0, right: 0, total: 0, cats: {} };
    s.cats = s.cats || {};
    return s;
  }
  function myPacks() { var p = lsGet(K_PACKS, []); return Array.isArray(p) ? p : []; }

  /* ---------- شاشات ---------- */
  var TITLES = {
    home: ["لمة — أسئلة ومراهنة", "العب مع اللي بتحبهم"],
    setup: ["إعداد اللعبة", "فئات · عدد أسئلة · وقت"],
    lobby: ["غرفة الأسئلة", "ابعت الكود لأصحابك"],
    join: ["ادخل غرفة", "اكتب الكود"],
    play: ["اللعبة", "جاهز؟"],
    final: ["النتيجة", "مبروك للفايز"],
    packs: ["الباكات", "جاهزة أو من عندك"],
    packedit: ["باك جديد", "أسئلتك بنفسك"],
    stats: ["بروفايلي", "إحصائياتك"]
  };
  var navOn = { home: "nav-home", packs: "nav-packs", stats: "nav-stats" };
  function setScreen(id) {
    $$(".screen").forEach(function (s) { s.classList.toggle("on", s.id === "s-" + id); });
    document.body.setAttribute("data-screen", id);
    var t = TITLES[id] || ["لمة", ""];
    $("#tb-title").textContent = t[0];
    $("#tb-sub").textContent = t[1];
    $$(".nav button").forEach(function (b) { b.classList.remove("on"); });
    if (navOn[id]) $("#" + navOn[id]).classList.add("on");
    try { $("#sheet").scrollTop = 0; window.scrollTo(0, 0); } catch (e) {}
  }
  var backStack = [];
  function go(id, push) {
    if (push !== false) backStack.push(document.body.getAttribute("data-screen"));
    if (backStack.length > 20) backStack.shift();
    setScreen(id);
  }
  function goBack() {
    var prev = backStack.pop();
    if (!prev || prev === "play" || prev === "lobby") { setScreen("home"); return; }
    setScreen(prev);
  }

  /* ---------- كونفيتي ---------- */
  function confetti(n) {
    var box = el("div", "confetti");
    var cols = ["#C77FD6", "#E458B0", "#F0995A", "#f8b800", "#6FB6E8", "#5FBF9E"];
    for (var i = 0; i < Math.round((n || 60) / 2); i++) {
      var p = el("i");
      p.style.left = Math.random() * 100 + "%";
      p.style.background = cols[Math.floor(Math.random() * cols.length)];
      p.style.animationDuration = (1.6 + Math.random() * 1.4) + "s";
      p.style.animationDelay = (Math.random() * 0.5) + "s";
      box.appendChild(p);
    }
    var slot = document.getElementById('final-confetti');
    (slot || document.getElementById('sheet') || document.body).appendChild(box);
    setTimeout(function () { box.remove(); }, 1600);
  }

  /* ---------- اختيار الأسئلة ---------- */
  function allFromCats(cats) {
    var out = [];
    cats.forEach(function (c) {
      (D.bank[c] || []).forEach(function (q, i) {
        out.push({ q: q.q, o: q.o.slice(), a: q.a, cat: c, id: c + ":" + i });
      });
    });
    return out;
  }
  function fromPack(p) {
    if (!p) return [];
    if (p.img) return D.img.map(function (q, i) {
      return { q: q.q, o: q.o.slice(), a: q.a, cat: "img", img: q.img, lvl: q.lvl, credit: q.credit, id: "img:" + i };
    });
    if (p.qs && p.qs.length) return p.qs.map(function (q, i) {
      return { q: q.q, o: q.o.slice(), a: q.a, cat: "pack", id: "p:" + i };
    });
    return allFromCats(p.cats || []);
  }
  function pickQuestions(cats, count, level) {
    var all = S.pack ? fromPack(S.pack) : allFromCats(cats && cats.length ? cats : D.cats.map(function (c) { return c.k; }));
    var pool = all;
    if (level != null && level >= 0) {
      var lv = all.filter(function (q) { return q.lvl === level; });
      if (lv.length >= count) pool = lv;
    }
    var fresh = pool.filter(function (q) { return !S.seen[q.id]; });
    if (fresh.length < count) { S.seen = {}; fresh = pool; }
    shuffle(fresh);
    var out = fresh.slice(0, count);
    out.forEach(function (q) { S.seen[q.id] = 1; });
    return out;
  }
  function catName(k) {
    if (k === "img") return "بالصور";
    if (k === "pack") return "باكك";
    var c = D.cats.filter(function (x) { return x.k === k; })[0];
    return c ? c.n : "سؤال";
  }

  /* ---------- الإعداد ---------- */
  var draft = { cats: D.cats.map(function (c) { return c.k; }), count: 10, time: 20, names: [], bots: 1, level: 1, qlevel: -1 };
  function renderSetup() {
    var cc = $("#cat-chips"); clear(cc);
    D.cats.forEach(function (c) {
      var b = el("button", "chip" + (draft.cats.indexOf(c.k) >= 0 ? " on" : ""), c.n);
      b.type = "button";
      b.onclick = function () {
        var i = draft.cats.indexOf(c.k);
        if (i >= 0) draft.cats.splice(i, 1); else draft.cats.push(c.k);
        if (!draft.cats.length) draft.cats = [c.k];
        sfx("tap"); renderSetup();
      };
      cc.appendChild(b);
    });
    var nc = $("#count-chips"); clear(nc);
    [5, 10, 15].forEach(function (n) {
      var b = el("button", "chip" + (draft.count === n ? " on" : ""), arNum(n) + " أسئلة");
      b.type = "button";
      b.onclick = function () { draft.count = n; sfx("tap"); renderSetup(); };
      nc.appendChild(b);
    });
    var qlc = $("#qlevel-chips"), qll = $("#qlevel-lab");
    var hasLv = !!(S.pack && S.pack.img);
    if (qlc) {
      qlc.hidden = !hasLv;
      if (qll) qll.hidden = !hasLv;
      clear(qlc);
      if (hasLv) [["الكل", -1], ["سهل", 0], ["متوسط", 1], ["صعب", 2]].forEach(function (o) {
        var b = el("button", "chip" + (draft.qlevel === o[1] ? " on" : ""), o[0]);
        b.type = "button";
        b.onclick = function () { draft.qlevel = o[1]; sfx("tap"); renderSetup(); };
        qlc.appendChild(b);
      });
    }
    var tc = $("#time-chips"); clear(tc);
    [{ n: 0, t: "بدون وقت" }, { n: 15, t: "١٥ ثانية" }, { n: 30, t: "٣٠ ثانية" }].forEach(function (o) {
      var b = el("button", "chip" + (draft.time === o.n ? " on" : ""), o.t);
      b.type = "button";
      b.onclick = function () { draft.time = o.n; sfx("tap"); renderSetup(); };
      tc.appendChild(b);
    });
    $("#setup-mode").textContent = S.mode === "local" ? "على موبايل واحد" : S.mode === "solo" ? "ضد الكمبيوتر" : "أونلاين بكود";
    $("#setup-local-names").hidden = S.mode !== "local";
    $("#setup-solo").hidden = S.mode !== "solo";
    if (S.mode === "local") renderLocalNames();
    if (S.mode === "solo") renderSoloOpts();
  }
  function renderSoloOpts() {
    var bc = $("#solo-bots"); clear(bc);
    [1, 2, 3].forEach(function (n) {
      var b = el("button", "chip" + (draft.bots === n ? " on" : ""), arNum(n) + (n === 1 ? " خصم" : " خصوم"));
      b.type = "button";
      b.onclick = function () { draft.bots = n; sfx("tap"); renderSetup(); };
      bc.appendChild(b);
    });
    var lc = $("#solo-levels"); clear(lc);
    ["سهل", "متوسط", "صعب"].forEach(function (t, i) {
      var b = el("button", "chip" + (draft.level === i ? " on" : ""), t);
      b.type = "button";
      b.onclick = function () { draft.level = i; sfx("tap"); renderSetup(); };
      lc.appendChild(b);
    });
  }
  function renderLocalNames() {
    var box = $("#local-rows"); clear(box);
    if (!draft.names.length) draft.names = ["", ""];
    draft.names.forEach(function (nm, i) {
      var wrap = el("div", "row");
      var inp = el("input");
      inp.maxLength = 14; inp.placeholder = "اسم اللاعب " + arNum(i + 1); inp.value = nm; inp.dir = "auto";
      inp.oninput = function () { draft.names[i] = inp.value; };
      wrap.appendChild(inp);
      if (draft.names.length > 2) {
        var del = el("button", "btn ghost small", "✕");
        del.type = "button"; del.style.flex = "0 0 46px";
        del.onclick = function () { draft.names.splice(i, 1); renderLocalNames(); };
        wrap.appendChild(del);
      }
      box.appendChild(wrap);
    });
    $("#add-local").hidden = draft.names.length >= 6;
  }

  /* ---------- الرسم: بطاقة السؤال ---------- */
  function cardBox() { return $("#play-card"); }
  function playerOf(id) { return S.players.filter(function (x) { return x.id === id; })[0]; }
  function setPlayHead() {
    var q = S.qs[S.qi];
    $("#play-cat").textContent = q ? catName(q.cat) : "سؤال";
    $("#play-count").textContent = arNum(Math.max(1, S.qi + 1)) + " / " + arNum(S.qs.length);
    var pct = S.qs.length ? Math.round(((S.qi + (S.phase === "reveal" ? 1 : 0)) / S.qs.length) * 100) : 0;
    $("#play-prog").style.width = pct + "%";
  }
  function recapBox(q, ci) {
    var wrap = el("div", "recap");
    wrap.appendChild(el("div", "recap-lab", "السؤال اللي جاوبته"));
    wrap.appendChild(el("div", "recap-q", q.q));
    var pick = (ci != null && q.o && q.o[ci] != null) ? q.o[ci] : "—";
    var row = el("div", "recap-pick");
    row.appendChild(el("span", "recap-lab", "إجابتك"));
    row.appendChild(el("b", "recap-a", pick));
    wrap.appendChild(row);
    return wrap;
  }
  function imgBox(q) {
    var wrap = el("div", "qimgwrap");
    var im = el("img", "qimg");
    im.src = q.img; im.alt = ""; im.decoding = "async";
    wrap.appendChild(im);
    if (q.credit) wrap.appendChild(el("div", "qcredit", q.credit));
    return wrap;
  }
  function qCard(q) {
    var card = el("div", "card");
    if (q.img) card.appendChild(imgBox(q));
    else if (q.sym) card.appendChild(el("div", "imgsym", q.sym));
    card.appendChild(el("div", "q", q.q));
    return card;
  }
  function optsBox(q, onPick, chosen, locked) {
    var box = el("div", "opts");
    q.o.forEach(function (txt, i) {
      var b = el("button", "opt" + (chosen === i ? " sel" : ""), txt);
      b.type = "button";
      if (locked) b.disabled = true;
      else b.onclick = function () { sfx("tap"); haptic(10); onPick(i); };
      box.appendChild(b);
    });
    return box;
  }

  /* ---------- مؤقت ---------- */
  var timerInt = null, lastTick = -1;
  function startTimer() { stopTimer(); timerInt = setInterval(paintTimer, 250); paintTimer(); }
  function stopTimer() { if (timerInt) { clearInterval(timerInt); timerInt = null; } }
  function paintTimer() {
    var box = $("#play-turn"), tm = $("#play-timer");
    if (!S.deadline || S.phase === "reveal" || S.phase === "final") { box.hidden = true; return; }
    var left = Math.max(0, Math.ceil((S.deadline - Date.now()) / 1000));
    box.hidden = false;
    tm.textContent = arNum(left) + "ث";
    tm.classList.toggle("low", left <= 5);
    if (left <= 5 && left > 0 && left !== lastTick) { lastTick = left; sfx("tick"); }
  }

  /* ---------- مراحل اللعب ---------- */
  function renderAnswerPhase() {
    var q = S.qs[S.qi], box = cardBox(); clear(box);
    var mine = S.answers[S.myId];
    var card = qCard(q);
    card.appendChild(optsBox(q, function (i) { submitAnswer(i); }, mine ? mine.c : null, !!mine));
    box.appendChild(card);
    if (mine) {
      var done = el("div", "card soft");
      done.appendChild(el("div", "hint", "إجابتك اتسجلت — مستنيين الباقي…"));
      box.appendChild(done);
    }
    $("#play-turn").hidden = false;
    $("#play-turn-txt").textContent = mine ? "مستنيين الباقي" : "اختار إجابتك";
    paintTimer();
  }
  function renderWagerPhase() {
    var q = S.qs[S.qi];
    var box = cardBox(); clear(box);
    var card = el("div", "card");
    card.appendChild(recapBox(q, (S.answers[S.myId] || {}).c));
    card.appendChild(el("div", "q", "قد إيه واثق في إجابتك؟"));
    card.appendChild(el("div", "hint", "اختار رقم. صح؟ يتزود في مجموعك. غلط؟ ينقص من مجموعك."));
    var grid = el("div", "wgrid");
    grid.style.marginTop = "12px";
    var mineW = S.wagers[S.myId];
    for (var i = 1; i <= 10; i++) {
      (function (n) {
        var b = el("button", "wbtn" + (mineW === n ? " on" : ""), arNum(n));
        b.type = "button";
        if (mineW) b.disabled = true;
        else b.onclick = function () { sfx("wager"); haptic(12); submitWager(n); };
        grid.appendChild(b);
      })(i);
    }
    card.appendChild(grid);
    box.appendChild(card);
    $("#play-turn").hidden = false;
    $("#play-turn-txt").textContent = mineW ? "مراهنتك: " + arNum(mineW) : "اختار مراهنتك";
    paintTimer();
  }
  function renderRevealPhase() {
    var q = S.qs[S.qi], box = cardBox(); clear(box);
    $("#play-turn").hidden = true;
    var card = el("div", "card");
    if (q.img) card.appendChild(imgBox(q));
    else if (q.sym) card.appendChild(el("div", "imgsym", q.sym));
    card.appendChild(el("div", "q", q.q));
    var opts = el("div", "opts");
    q.o.forEach(function (txt, i) {
      var b = el("button", "opt" + (i === q.a ? " right" : ""), txt);
      b.type = "button"; b.disabled = true;
      opts.appendChild(b);
    });
    card.appendChild(opts);
    box.appendChild(card);

    var res = el("div", "card");
    var head = el("div", "catbar"); head.appendChild(el("span", "cattag", "النتيجة"));
    res.appendChild(head);
    var list = el("div", "reveal");
    S.players.forEach(function (p) {
      var a = S.answers[p.id], w = S.wagers[p.id];
      var line = el("div", "rline");
      var left = el("span");
      left.appendChild(document.createTextNode(p.name + ": "));
      if (!a) left.appendChild(el("span", "no", "مجاوبش"));
      else if (a.c === q.a) left.appendChild(el("span", "ok", "صح"));
      else left.appendChild(el("span", "no", "غلط"));
      var right = el("span", "");
      if (w && a) right.textContent = (a.c === q.a ? "+" : "−") + arNum(w);
      else right.textContent = "٠";
      right.className = (w && a && a.c === q.a) ? "ok" : "no";
      line.appendChild(left); line.appendChild(right);
      list.appendChild(line);
    });
    res.appendChild(list);
    box.appendChild(res);

    var isLast = S.qi >= S.qs.length - 1;
    if (S.mode === "local" || S.role === "host") {
      var next = el("button", "btn", isLast ? "النتيجة النهائية" : "السؤال اللي بعده");
      next.type = "button";
      next.onclick = function () {
        sfx("tap");
        if (S.mode === "local") localNextQuestion(); else hostAdvance();
      };
      box.appendChild(next);
    } else {
      box.appendChild(el("div", "hint", "مستنيين المضيف يكمّل…"));
    }
  }

  /* ---------- المحرك (مضيف / ضد الكمبيوتر) ---------- */
  var loop = null, revealAt = 0, qCap = 0;
  function engineStart() {
    stopEngine();
    loop = setInterval(engineTick, 250);
  }
  function stopEngine() { if (loop) { clearInterval(loop); loop = null; } stopTimer(); }
  function beginQuestion() {
    S.phase = "q";
    S.answers = {};
    S.wagers = {};
    var secs = S.settings.time > 0 ? S.settings.time : 60;
    S.deadline = Date.now() + secs * 1000;
    qCap = S.deadline;
    lastTick = -1;
    startTimer();
    if (S.mode === "solo") scheduleBots();
    renderAll();
    sync();
  }
  function goWager() {
    if (S.phase !== "q") return;
    S.phase = "wager";
    S.deadline = Date.now() + (S.settings.time > 0 ? 15 : 30) * 1000;
    lastTick = -1;
    startTimer();
    if (S.mode === "solo") scheduleBotWagers();
    renderAll(); sync();
  }
  function goReveal() {
    if (S.phase !== "wager" && S.phase !== "q") return;
    var q = S.qs[S.qi];
    S.players.forEach(function (p) {
      var a = S.answers[p.id], w = S.wagers[p.id];
      if (a && w) p.score += (a.c === q.a ? w : -w);
    });
    tallyMe(q);
    S.phase = "reveal";
    S.deadline = 0;
    stopTimer();
    revealAt = Date.now();
    var mine = S.answers[S.myId], w = S.wagers[S.myId];
    if (mine) sfx(mine.c === q.a ? "correct" : "wrong");
    if (S.mode === "solo") { if (mine && mine.c === q.a) setTimeout(function () { sfx("clap"); }, 420); }
    renderAll(); sync();
  }
  function hostAdvance() {
    if (S.qi >= S.qs.length - 1) { finishGame(); return; }
    S.qi++;
    beginQuestion();
  }
  function engineTick() {
    if (S.mode !== "solo" && S.role !== "host") return;
    var now = Date.now();
    if (S.phase === "q" || S.phase === "wager") {
      var all = S.players.every(function (p) {
        var done = S.phase === "q" ? !!S.answers[p.id] : !!S.wagers[p.id];
        return done || (S.mode === "online" && p.id !== S.myId && p.away);
      });
      if (all) { S.phase === "q" ? goWager() : goReveal(); return; }
      if (S.deadline && now >= S.deadline) { S.phase === "q" ? goWager() : goReveal(); }
    } else if (S.phase === "reveal") {
      var wait = S.mode === "solo" ? 5200 : 6000;
      if (now - revealAt > wait) hostAdvance();
    }
  }
  function renderAll() {
    if (S.qi < 0 || S.qi >= S.qs.length) return;
    var online = S.mode === "online";
    $("#play-chat").hidden = !online;
    $("#play-reacts").hidden = !online;
    renderChat();
    setPlayHead();
    if (S.phase === "q") renderAnswerPhase();
    else if (S.phase === "wager") renderWagerPhase();
    else if (S.phase === "reveal") renderRevealPhase();
  }

  /* ---------- إجابات ومراهنات ---------- */
  function submitAnswer(i) {
    var q = S.qs[S.qi];
    if (!q || S.answers[S.myId]) return;
    S.answers[S.myId] = { c: i, ms: Date.now() };
    renderAnswerPhase(); paintTimer();
    if (S.mode === "online" && S.role === "guest") {
      netSend({ k: "ans", q: S.qi, c: i });
    }
    if (S.mode === "solo") engineTick();
  }
  function submitWager(n) {
    if (S.wagers[S.myId]) return;
    S.wagers[S.myId] = n;
    renderWagerPhase();
    if (S.mode === "online" && S.role === "guest") netSend({ k: "wager", q: S.qi, w: n });
    if (S.mode === "solo") engineTick();
  }

  /* ---------- الكمبيوتر ---------- */
  var BOT_NAMES = ["نور", "سلمى", "كريم", "يوسف", "ملك", "زياد"];
  var BOT_AV = ["🦊", "🐼", "🦁", "🐨", "🐵", "🐯"];
  function botAccuracy() { return [0.4, 0.65, 0.85][draft.level] || 0.65; }
  function scheduleBots() {
    S.players.forEach(function (p) {
      if (!p.bot) return;
      var delay = 1000 + Math.random() * 1200;
      setTimeout(function () {
        if (S.phase !== "q" || S.answers[p.id]) return;
        var q = S.qs[S.qi];
        var acc = botAccuracy() + (Math.random() - 0.5) * 0.1;
        var pick;
        if (Math.random() < acc) pick = q.a;
        else {
          var wrong = [];
          for (var k = 0; k < q.o.length; k++) if (k !== q.a) wrong.push(k);
          pick = wrong[Math.floor(Math.random() * wrong.length)];
        }
        S.answers[p.id] = { c: pick, ms: delay };
        if (S.phase === "q") engineTick();
      }, delay);
    });
  }
  function scheduleBotWagers() {
    S.players.forEach(function (p) {
      if (!p.bot) return;
      setTimeout(function () {
        if (S.phase !== "wager" || S.wagers[p.id]) return;
        var q = S.qs[S.qi], a = S.answers[p.id];
        var base = a && a.c === q.a ? 6 + Math.random() * 4 : 1 + Math.random() * 4;
        S.wagers[p.id] = Math.max(1, Math.min(10, Math.round(base)));
        if (S.phase === "wager") engineTick();
      }, 800 + Math.random() * 1200);
    });
  }

  /* ---------- النهاية ---------- */
  function finishGame() {
    S.phase = "final";
    stopEngine();
    var ranked = S.players.slice().sort(function (a, b) { return b.score - a.score; });
    var top = ranked[0];
    var tied = ranked.filter(function (p) { return p.score === top.score; });
    $("#final-medal").textContent = "🏆";
    $("#final-winner").textContent = tied.length > 1
      ? "تعادل: " + tied.map(function (p) { return p.name; }).join(" و ")
      : "الفايز: " + top.name + " — " + arNum(top.score) + " نقطة";
    var list = $("#final-list"); clear(list);
    ranked.forEach(function (p, i) {
      var row = el("div", "prow" + (p.id === S.myId ? " me" : ""));
      var nm = el("div", "nm");
      nm.appendChild(el("span", "av", p.bot ? p.av : p.name.slice(0, 1)));
      nm.appendChild(el("span", "", (i === 0 ? "🥇 " : i === 1 ? "🥈 " : i === 2 ? "🥉 " : "") + p.name));
      row.appendChild(nm);
      row.appendChild(el("span", "sc" + (p.score < 0 ? " neg" : ""), arNum(p.score)));
      list.appendChild(row);
    });
    recordStats(ranked);
    renderHome();
    sfx("win"); setTimeout(function () { sfx("clap"); }, 500);
    if (top.id === S.myId) confetti(90);
    go("final");
    sync();
  }
  function recordStats(ranked) {
    if (S.mode === "online" && S.role === "guest") return;
    var st = stats();
    var me = playerOf(S.myId);
    if (!me) return;
    st.games++;
    if (ranked[0] && ranked[0].id === S.myId) st.wins++;
    if (me.score > st.best) st.best = me.score;
    S.qs.forEach(function (q) {
      var a = S.answers[myAnswerKey(q)] || null;
      void a;
    });
    lsSet(K_STATS, st);
  }
  function myAnswerKey() { return S.myId; }

  /* ---------- على موبايل واحد ---------- */
  function localStart() {
    var names = draft.names.map(function (n) { return String(n || "").trim(); }).filter(Boolean);
    if (names.length < 2) { toast("اكتب اسمين على الأقل"); return; }
    S.mode = "local"; S.role = "host";
    S.myId = "me";
    S.players = names.map(function (n, i) { return { id: "L" + i, name: n, score: 0, bot: false }; });
    S.qs = pickQuestions(draft.cats, draft.count, draft.qlevel);
    S.qi = 0; S.local.turn = 0; S.local.picks = {}; S.local.wagers = {};
    S.answers = {}; S.wagers = {};
    S.phase = "q";
    S.deadline = 0;
    S.myId = S.players[0].id;
    go("play");
    localHandoff(0);
  }
  function localHandoff(idx) {
    var p = S.players[idx];
    var box = cardBox(); clear(box);
    $("#play-turn").hidden = true;
    setPlayHead();
    var card = el("div", "card");
    card.appendChild(el("div", "q", "ادي الموبايل لـ " + p.name));
    card.appendChild(el("div", "hint", "خلي الباقي يبعد — الإجابة سر."));
    var b = el("button", "btn", "أنا " + p.name + " — جاهز");
    b.type = "button";
    b.style.marginTop = "12px";
    b.onclick = function () { sfx("tap"); localAskPlayer(idx); };
    card.appendChild(b);
    box.appendChild(card);
  }
  function localAskPlayer(idx) {
    var q = S.qs[S.qi], p = S.players[idx];
    S.myId = p.id;
    setPlayHead();
    var box = cardBox(); clear(box);
    var card = qCard(q);
    card.appendChild(el("div", "hint", "دور: " + p.name));
    card.appendChild(optsBox(q, function (i) {
      S.answers[p.id] = { c: i, ms: 0 };
      localWagerFor(idx);
    }, null, false));
    box.appendChild(card);
  }
  function localWagerFor(idx) {
    var p = S.players[idx], q = S.qs[S.qi];
    var box = cardBox(); clear(box);
    var card = el("div", "card");
    card.appendChild(recapBox(q, (S.answers[p.id] || {}).c));
    card.appendChild(el("div", "q", "قد إيه واثق في إجابتك؟"));
    card.appendChild(el("div", "hint", "اختار رقم. صح؟ يتزود في مجموعك. غلط؟ ينقص من مجموعك."));
    var grid = el("div", "wgrid"); grid.style.marginTop = "12px";
    for (var i = 1; i <= 10; i++) {
      (function (n) {
        var b = el("button", "wbtn", arNum(n));
        b.type = "button";
        b.onclick = function () {
          sfx("wager"); haptic(10);
          S.wagers[p.id] = n;
          if (idx + 1 < S.players.length) localHandoff(idx + 1);
          else localReveal();
        };
        grid.appendChild(b);
      })(i);
    }
    card.appendChild(grid);
    box.appendChild(card);
    void q;
  }
  function localReveal() {
    var q = S.qs[S.qi];
    S.players.forEach(function (p) {
      var a = S.answers[p.id], w = S.wagers[p.id];
      if (a && w) p.score += (a.c === q.a ? w : -w);
    });
    S.phase = "reveal";
    S.myId = S.players[0].id;
    setPlayHead();
    renderRevealPhase();
    var mine = S.answers[S.players[0].id];
    if (mine) sfx(mine.c === q.a ? "correct" : "wrong");
  }
  function localNextQuestion() {
    if (S.qi >= S.qs.length - 1) { finishGame(); return; }
    S.qi++;
    S.answers = {}; S.wagers = {};
    S.phase = "q";
    localHandoff(0);
  }

  /* ---------- الشبكة (Supabase Realtime — نفس نظام لودو واتوبيس) ---------- */
  var net = { clients: [], started: false, ready: false, lastState: 0, topic: "", hb: null, retry: 0, sending: false };

  function netConnect(topic, onReady) {
    net.topic = topic;
    net.ready = false;
    netSend.last = Date.now();
    if (!window.__sbEnsure) { onReady && onReady(false); return; }
    window.__kblzOnMsg = function (raw) {
      try { onMessage(JSON.parse(raw)); } catch (e) {}
    };
    window.__sbEnsure(topic).then(function (ok) {
      if (net.topic !== topic) return;
      net.ready = !!ok;
      onReady && onReady(!!ok);
    }).catch(function () {
      if (net.topic === topic) onReady && onReady(false);
    });
  }

  function netSend(obj) {
    if (S.mode !== "online" || !net.topic) return 0;
    obj.t = "qz"; obj.from = S.myId; obj.room = S.room;
    obj.mid = rid(10);
    if (window.__sbPublish && window.__sbPublish(obj)) return 1;
    return 0;
  }

  function netClose() {
    net.topic = "";
    net.ready = false;
    if (net.hb) { clearInterval(net.hb); net.hb = null; }
    net.clients = [];
    try { window.__kblzOnMsg = null; } catch (e) {}
  }
  function snapshot() {
    return {
      k: "state", phase: S.phase, qi: S.qi, qs: S.qs,
      players: S.players.map(function (p) { return { id: p.id, name: p.name, score: p.score, bot: !!p.bot, away: !!p.away }; }),
      answers: S.answers, wagers: S.wagers, deadline: S.deadline,
      settings: S.settings, chat: S.chat.slice(-20), at: Date.now()
    };
  }
  function sync() {
    if (S.mode !== "online" || S.role !== "host") return;
    netSend(Object.assign({ k: "state" }, snapshot()));
  }
  /* ---------- الصوت: مايك بين اللاعبين (نفس بروتوكول لودو) ---------- */
  var VH = { pc: null, mic: null, el: null, on: false, state: "idle" };
  function vSend(obj) {
    if (S.mode !== "online" || !net.topic) return 0;
    obj.from = S.myId; obj.room = S.room;
    try { if (window.__sbPublish && window.__sbPublish(obj)) return 1; } catch (e) {}
    return 0;
  }
  function vEl() {
    if (!VH.el) { try { var a = new Audio(); a.autoplay = true; a.setAttribute("playsinline", ""); VH.el = a; } catch (e) {} }
    return VH.el;
  }
  function vMic() {
    if (VH.mic) return Promise.resolve(VH.mic);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error("no mic"));
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
      .then(function (st) { VH.mic = st; return st; });
  }
  function vPc() {
    var pc = new RTCPeerConnection({ iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }] });
    pc.onicecandidate = function (e) { if (e.candidate) vSend({ t: "vgice", c: e.candidate }); };
    pc.ontrack = function (e) { try { var el = vEl(); el.srcObject = e.streams[0]; var p = el.play(); if (p && p.catch) p.catch(function () {}); } catch (_) {} };
    pc.onconnectionstatechange = function () { VH.state = pc.connectionState; vUi(); };
    return pc;
  }
  function vUi() {
    var b = $("#voice-btn"); if (!b) return;
    b.classList.toggle("live", !!VH.on);
    b.setAttribute("data-st", VH.state || "");
    b.title = VH.on ? "اقفل الصوت" : "افتح الصوت";
  }
  function vOpen() {
    vMic().then(function (st) {
      VH.on = true;
      try {
        if (!VH.pc) {
          VH.pc = vPc();
          st.getAudioTracks().forEach(function (t) { try { VH.pc.addTrack(t, st); } catch (_) {} });
          if (S.role === "host") {
            VH.pc.createOffer().then(function (off) {
              return VH.pc.setLocalDescription(off);
            }).then(function () { vSend({ t: "vgoff", sdp: VH.pc.localDescription }); }).catch(function () {});
          }
        }
      } catch (_) {}
      vUi(); toast("المايك مفتوح — اتكلم عادي");
    }).catch(function () { toast("محتاجين إذن المايك من إعدادات المتصفح"); });
  }
  function vClose() {
    VH.on = false;
    try { if (VH.mic) VH.mic.getAudioTracks().forEach(function (t) { t.enabled = false; }); } catch (_) {}
    try { if (VH.pc) VH.pc.close(); } catch (_) {}
    VH.pc = null;
    try { if (VH.el) VH.el.srcObject = null; } catch (_) {}
    vSend({ t: "vgend" });
    VH.state = "closed"; vUi(); toast("الصوت اتقفل");
  }
  function vSignal(m) {
    var t = m.t;
    if (t === "vgoff" && m.sdp) {
      (async function () {
        try {
          if (!VH.pc) {
            VH.pc = vPc();
            try { var st = await vMic(); st.getAudioTracks().forEach(function (tr) { VH.pc.addTrack(tr, st); }); } catch (_) {}
          }
          await VH.pc.setRemoteDescription(new RTCSessionDescription(m.sdp));
          var ans = await VH.pc.createAnswer();
          await VH.pc.setLocalDescription(ans);
          vSend({ t: "vgans", sdp: VH.pc.localDescription });
        } catch (_) {}
      })();
      return;
    }
    if (t === "vgans" && m.sdp) { try { VH.pc && VH.pc.setRemoteDescription(new RTCSessionDescription(m.sdp)).catch(function(){}); } catch (_) {} return; }
    if (t === "vgice" && m.c) { try { VH.pc && m.c && VH.pc.addIceCandidate(new RTCIceCandidate(m.c)).catch(function(){}); } catch (_) {} return; }
    if (t === "vgend") { try { if (VH.pc) VH.pc.close(); } catch (_) {} try { VH.pc = null; if (VH.el) VH.el.srcObject = null; VH.on = false; vUi(); } catch (_) {} }
  }
  window.__vq = function () { return { on: VH.on, state: VH.state, mic: !!VH.mic, pc: VH.pc ? VH.pc.connectionState : "none" }; };

  function onMessage(m) {
    if (S.mode !== "online") return;
    if (m && typeof m.t === "string" && m.t.indexOf("vg") === 0) { vSignal(m); return; }
    if (S.role === "host") return hostOnMessage(m);
    guestOnMessage(m);
  }
  function hostOnMessage(m) {
    if (m.k === "hello") {
      var ex = playerOf(m.from);
      if (ex) { ex.last = Date.now(); ex.away = false; renderLobby(); sync(); return; }
      if (S.phase !== "lobby") { netSend({ k: "full", to: m.from, why: "started" }); return; }
      if (S.players.length >= 6) { netSend({ k: "full", to: m.from, why: "full" }); return; }
      S.players.push({ id: m.from, name: String(m.n || "لاعب").slice(0, 14), score: 0, last: Date.now() });
      sfx("join");
      renderLobby(); sync();
      return;
    }
    var p = playerOf(m.from);
    if (p) p.last = Date.now();
    if (m.k === "hi") { if (p) p.away = false; return; }
    if (m.k === "ans" && m.q === S.qi && S.phase === "q" && p) {
      if (typeof m.c === "number") S.answers[p.id] = { c: m.c, ms: 0 };
      engineTick(); renderAll(); sync(); return;
    }
    if (m.k === "wager" && m.q === S.qi && S.phase === "wager" && p) {
      var w = Math.max(1, Math.min(10, m.w | 0));
      S.wagers[p.id] = w;
      engineTick(); renderAll(); sync(); return;
    }
    if (m.k === "chat" && p) {
      var txt = String(m.m || "").slice(0, 90).trim();
      if (txt) { S.chat.push({ n: p.name, m: txt }); renderChat(); sync(); }
      return;
    }
    if (m.k === "react" && p) { floatReact(m.e, p.name); return; }
    if (m.k === "bye" && p) {
      S.players = S.players.filter(function (x) { return x.id !== p.id; });
      delete S.answers[p.id]; delete S.wagers[p.id];
      renderLobby(); sync();
    }
  }
  function guestOnMessage(m) {
    if (m.k === "full") {
      var t = m.why === "full" ? "الغرفة كاملة (٦)" : "اللعبة بدأت خلاص";
      toast(t);
      netClose();
      go("home");
      return;
    }
    if (m.k !== "state") return;
    net.lastState = Date.now();
    $("#lobby-net").hidden = true;
    var wasLobby = S.phase === "lobby";
    S.phase = m.phase;
    S.qi = m.qi;
    S.qs = m.qs || [];
    S.players = m.players || [];
    S.answers = m.answers || {};
    S.wagers = m.wagers || {};
    S.deadline = m.deadline || 0;
    S.settings = m.settings || S.settings;
    S.chat = m.chat || [];
    if (S.phase === "lobby") { if (!wasLobby || document.body.getAttribute("data-screen") !== "lobby") { renderLobby(); go("lobby"); } else renderLobby(); }
    else if (S.phase === "final") { if (document.body.getAttribute("data-screen") !== "final") { renderFinalGuest(); go("final"); } }
    else {
      if (document.body.getAttribute("data-screen") !== "play") go("play");
      renderAll(); renderChat(); startTimer(); paintTimer();
    }
  }
  function renderFinalGuest() {
    var ranked = S.players.slice().sort(function (a, b) { return b.score - a.score; });
    var top = ranked[0] || { name: "—", score: 0 };
    $("#final-medal").textContent = "🏆";
    $("#final-winner").textContent = "الفايز: " + top.name + " — " + arNum(top.score) + " نقطة";
    var list = $("#final-list"); clear(list);
    ranked.forEach(function (p, i) {
      var row = el("div", "prow" + (p.id === S.myId ? " me" : ""));
      var nm = el("div", "nm");
      nm.appendChild(el("span", "av", p.name.slice(0, 1)));
      nm.appendChild(el("span", "", (i === 0 ? "🥇 " : i === 1 ? "🥈 " : i === 2 ? "🥉 " : "") + p.name));
      row.appendChild(nm);
      row.appendChild(el("span", "sc" + (p.score < 0 ? " neg" : ""), arNum(p.score)));
      list.appendChild(row);
    });
    sfx("win");
    if (top.id === S.myId) confetti(90);
  }

  /* ---------- غرفة الانتظار ---------- */
  function renderLobby() {
    $("#room-code").textContent = S.room || "·····";
    $("#lobby-count").textContent = arNum(S.players.length) + "/٦";
    var box = $("#lobby-players"); clear(box);
    S.players.forEach(function (p, i) {
      var row = el("div", "prow" + (p.id === S.myId ? " me" : "") + (p.away ? " away" : ""));
      var nm = el("div", "nm");
      nm.appendChild(el("span", "av", p.name.slice(0, 1)));
      nm.appendChild(el("span", "", p.name + (i === 0 && S.role === "host" ? " 👑" : "")));
      row.appendChild(nm);
      row.appendChild(el("span", "tick", "✓"));
      box.appendChild(row);
    });
    $("#lobby-start").hidden = S.role !== "host";
    $("#lobby-start").textContent = S.players.length < 2 ? "محتاج لاعب تاني على الأقل" : "ابدأ اللعبة";
    $("#lobby-start").disabled = S.players.length < 2;
  }
  function renderChat() {
    var feed = $("#chat-feed");
    if (!feed) return;
    var show = S.mode === "online" && S.chat.length >= 0;
    feed.hidden = !show;
    if (!show) return;
    clear(feed);
    S.chat.slice(-8).forEach(function (c) {
      var d = el("div");
      var b = el("b", "", c.n + ": ");
      d.appendChild(b); d.appendChild(document.createTextNode(c.m));
      feed.appendChild(d);
    });
    feed.scrollTop = feed.scrollHeight;
  }
  var reactT;
  function floatReact(e, who) {
    var line = $("#react-line");
    if (!line) return;
    line.hidden = false;
    line.textContent = (who ? who + " : " : "") + e;
    clearTimeout(reactT);
    reactT = setTimeout(function () { line.hidden = true; line.textContent = ""; }, 2200);
  }

  /* ---------- إحصائيات اللاعب ---------- */
  function tallyMe(q) {
    var a = S.answers[S.myId];
    if (!a || !q) return;
    var st = stats();
    st.total = (st.total || 0) + 1;
    var c = q.cat || "gen";
    st.cats[c] = st.cats[c] || { r: 0, t: 0 };
    st.cats[c].t++;
    if (a.c === q.a) { st.right = (st.right || 0) + 1; st.cats[c].r++; }
    lsSet(K_STATS, st);
  }
  function renderStats() {
    var st = stats();
    $("#stats-games").textContent = arNum(st.games || 0);
    $("#stats-wins").textContent = arNum(st.wins || 0);
    $("#stats-best").textContent = arNum(st.best || 0);
    var acc = st.total ? Math.round((st.right / st.total) * 100) : 0;
    $("#stats-acc").textContent = arNum(acc) + "%";
    var box = $("#stats-cats"); clear(box);
    var keys = Object.keys(st.cats || {});
    if (!keys.length) { box.appendChild(el("div", "empty", "لسه مفيش إحصائيات — العب جولة الأول")); return; }
    keys.forEach(function (k) {
      var v = st.cats[k];
      var row = el("div", "prow");
      row.appendChild(el("span", "", catName(k)));
      row.appendChild(el("span", "sc", arNum(Math.round((v.r / Math.max(1, v.t)) * 100)) + "% · " + arNum(v.r) + "/" + arNum(v.t)));
      box.appendChild(row);
    });
  }

  /* ---------- الباكات ---------- */
  var editPack = null, editCorrect = 0;
  function renderPacks() {
    var box = $("#pack-list"); clear(box);
    D.packs.forEach(function (p) {
      var b = el("button", "packrow");
      b.type = "button";
      var left = el("span");
      left.appendChild(document.createTextNode(p.n));
      left.appendChild(el("small", "", p.d));
      b.appendChild(left);
      b.appendChild(el("span", "pill", "▶"));
      b.onclick = function () { startWithPack(p); };
      box.appendChild(b);
    });
    var mine = $("#my-pack-list"); clear(mine);
    var list = myPacks();
    if (!list.length) mine.appendChild(el("div", "empty", "لسه مفيش باكات من عندك"));
    list.forEach(function (p, i) {
      var b = el("button", "packrow");
      b.type = "button";
      var left = el("span");
      left.appendChild(document.createTextNode(p.n));
      left.appendChild(el("small", "", arNum(p.qs.length) + " سؤال"));
      b.appendChild(left);
      b.appendChild(el("span", "pill", "▶"));
      b.onclick = function () { startWithPack(p); };
      var del = el("button", "pill", "✕");
      del.type = "button";
      del.onclick = function (ev) {
        ev.stopPropagation();
        var arr = myPacks(); arr.splice(i, 1); lsSet(K_PACKS, arr); renderPacks();
      };
      b.appendChild(del);
      mine.appendChild(b);
    });
  }
  function startWithPack(p) {
    S.pack = p;
    S.mode = "local";
    draft.names = draft.names.length ? draft.names : ["", ""];
    go("setup");
    renderSetup();
    toast("الباك: " + p.n);
  }
  function encodePack(p) {
    try {
      var s = btoa(unescape(encodeURIComponent(JSON.stringify(p))));
      return s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    } catch (e) { return ""; }
  }
  function decodePack(str) {
    try {
      var s = str.replace(/-/g, "+").replace(/_/g, "/");
      while (s.length % 4) s += "=";
      var p = JSON.parse(decodeURIComponent(escape(atob(s))));
      if (!p || !p.n || !Array.isArray(p.qs)) return null;
      return p;
    } catch (e) { return null; }
  }
  function packLink(p) {
    return location.origin + location.pathname + "#p=" + encodePack(p);
  }
  function renderPackEditor() {
    if (!editPack) editPack = { n: "", qs: [] };
    $("#pack-name").value = editPack.n || "";
    $("#packedit-count").textContent = arNum(editPack.qs.length) + " سؤال";
    var box = $("#pack-qs"); clear(box);
    editPack.qs.forEach(function (q, i) {
      var row = el("div", "prow");
      var nm = el("div", "nm");
      nm.appendChild(el("span", "", arNum(i + 1) + ". " + q.q));
      row.appendChild(nm);
      var del = el("button", "pill", "✕");
      del.type = "button";
      del.onclick = function () { editPack.qs.splice(i, 1); renderPackEditor(); };
      row.appendChild(del);
      box.appendChild(row);
    });
    var cc = $("#pq-correct"); clear(cc);
    [0, 1, 2, 3].forEach(function (i) {
      var b = el("button", "chip" + (editCorrect === i ? " on" : ""), "اختيار " + arNum(i + 1));
      b.type = "button";
      b.onclick = function () { editCorrect = i; renderPackEditor(); };
      cc.appendChild(b);
    });
  }


  /* ---------- الرئيسية ---------- */
  function renderHome() {
    var st = stats();
    $("#home-games").textContent = String(st.games || 0);
    $("#home-wins").textContent = String(st.wins || 0);
    $("#home-best").textContent = String(st.best || 0);
    var box = $("#home-packs"); clear(box);
    var cols = ["linear-gradient(135deg,#E458B0,#C77FD6)", "linear-gradient(135deg,#F0995A,#E8825E)", "linear-gradient(135deg,#4E9BE8,#6FB6E8)", "linear-gradient(135deg,#5FBF9E,#6FB6E8)"];
    var quick = D.packs.filter(function (x) { return x.id !== "elm" && x.id !== "cima"; }).slice(0, 4);
    quick.forEach(function (pk, i) {
      var b = el("button", "ptile");
      b.type = "button";
      b.style.background = cols[i % cols.length];
      b.appendChild(document.createTextNode(pk.n));
      b.appendChild(el("small", "", pk.d));
      b.onclick = function () { unlockAudio(); startWithPack(pk); };
      box.appendChild(b);
    });
  }
  var K_REJOIN = "lamma_quiz_rejoin";
  function saveRejoin(obj) { try { sessionStorage.setItem(K_REJOIN, JSON.stringify(Object.assign({ at: Date.now() }, obj))); } catch (e) {} }
  function clearRejoin() { try { sessionStorage.removeItem(K_REJOIN); } catch (e) {} }
  function loadRejoin() {
    try {
      var r = JSON.parse(sessionStorage.getItem(K_REJOIN));
      if (!r || !r.room || Date.now() - (r.at || 0) > 1800000) return null;
      return r;
    } catch (e) { return null; }
  }
  function doRejoin(r) {
    S.me = r.name || "لاعب"; S.mode = "online"; S.role = r.role; S.myId = r.id || rid(10);
    S.room = r.room; S.topic = "kblz/qz1/" + r.room;
    S.players = [{ id: S.myId, name: S.me, score: 0, last: Date.now() }];
    S.chat = []; S.phase = "lobby"; S.qi = -1; S.answers = {}; S.wagers = {};
    renderLobby(); setScreen("lobby");
    if (r.role === "guest") $("#lobby-start").hidden = true;
    netConnect(S.topic, function (ok) {
      if (!ok) { $("#lobby-net").hidden = false; $("#lobby-net-txt").textContent = "مش قادرين نوصل — جرّب تاني"; return; }
      if (S.role === "guest") netSend({ k: "hello", n: S.me }); else sync();
    });
    startNetLoop();
    toast("رجعت للغرفة " + r.room);
  }

  /* ---------- بدء اللعب ---------- */
  function hostCreate() {
    var name = String($("#my-name").value || "").trim() || "المضيف";
    S.me = name; lsSet(K_NAME, name);
    S.settings = { cats: draft.cats.slice(), count: draft.count, time: draft.time, qlevel: draft.qlevel };
    S.mode = "online"; S.role = "host"; S.pack = S.pack || null;
    S.myId = rid(10);
    S.room = roomCode();
    S.topic = "kblz/qz1/" + S.room;
    S.players = [{ id: S.myId, name: name, score: 0, last: Date.now() }];
    S.chat = []; S.phase = "lobby"; S.qi = -1; S.answers = {}; S.wagers = {};
    renderLobby(); go("lobby");
    saveRejoin({ role: "host", room: S.room, name: S.me });
    $("#lobby-net").hidden = true;
    netConnect(S.topic, function (ok) {
      if (!ok) {
        $("#lobby-net").hidden = false;
        $("#lobby-net-txt").textContent = "مش قادرين نوصل بالسيرفر — جرّب تاني";
      } else {
        $("#lobby-net").hidden = true;
        sync();
      }
    });
    startNetLoop();
  }
  function guestJoin() {
    var name = String($("#join-name").value || "").trim();
    var code = String($("#join-code").value || "").trim().toUpperCase();
    if (!name) { toast("اكتب اسمك الأول"); $("#join-name").focus(); return; }
    if (code.length < 4) { toast("الكود ناقص"); $("#join-code").focus(); return; }
    S.me = name; lsSet(K_NAME, name);
    S.mode = "online"; S.role = "guest"; S.myId = rid(10);
    S.room = code; S.topic = "kblz/qz1/" + code;
    S.players = [{ id: S.myId, name: name, score: 0 }];
    S.chat = []; S.phase = "lobby"; S.qi = -1; S.answers = {}; S.wagers = {};
    S.qs = [];
    renderLobby(); go("lobby");
    saveRejoin({ role: "guest", room: S.room, name: S.me, id: S.myId });
    $("#lobby-start").hidden = true;
    $("#lobby-net").hidden = true;
    var btn = $("#join-go"); btn.classList.add("busy");
    netConnect(S.topic, function (ok) {
      btn.classList.remove("busy");
      if (!ok) {
        $("#lobby-net").hidden = false;
        $("#lobby-net-txt").textContent = "مش قادرين نوصل — اتأكد من الكود والنت";
        return;
      }
      netSend({ k: "hello", n: name });
    });
    startNetLoop();
  }
  function startNetLoop() {
    if (net.hb) clearInterval(net.hb);
    net.hb = setInterval(function () {
      if (S.mode !== "online") return;
      if (S.role === "host") {
        sync();
        var now = Date.now();
        S.players.forEach(function (p) {
          if (p.id === S.myId) return;
          p.away = !p.last || now - p.last > 12000;
        });
        if (document.body.getAttribute("data-screen") === "lobby") renderLobby();
      } else {
        netSend({ k: "hi" });
        if (net.lastState && Date.now() - net.lastState > 12000) {
          $("#lobby-net").hidden = false;
          $("#lobby-net-txt").textContent = "المضيف مش متصل — استنى شوية أو اطلع";
        }
      }
    }, 3000);
  }
  function soloStart() {
    var name = String($("#my-name").value || "").trim() || "إنت";
    S.me = name; lsSet(K_NAME, name);
    S.settings = { cats: draft.cats.slice(), count: draft.count, time: draft.time, qlevel: draft.qlevel };
    S.mode = "solo"; S.role = "host";
    S.myId = "me";
    S.players = [{ id: "me", name: name, score: 0, bot: false }];
    var used = {};
    for (var i = 0; i < draft.bots; i++) {
      var nm = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
      while (used[nm]) nm = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
      used[nm] = 1;
      S.players.push({ id: "bot" + i, name: nm, score: 0, bot: true, av: BOT_AV[i] });
    }
    S.qs = pickQuestions(draft.cats, draft.count, draft.qlevel);
    S.qi = 0; S.answers = {}; S.wagers = {};
    go("play");
    beginQuestion();
    engineStart();
  }
  function hostStartGame() {
    if (S.players.length < 2) { toast("محتاج لاعب تاني على الأقل"); return; }
    S.qs = pickQuestions(S.settings.cats, S.settings.count, S.settings.qlevel);
    S.qi = 0; S.answers = {}; S.wagers = {};
    go("play");
    beginQuestion();
    engineStart();
    sync();
    sfx("start");
  }

  /* ---------- الربط ---------- */
  function setupGo() {
    var name = String($("#my-name").value || "").trim();
    if (!name) { toast("اكتب اسمك الأول"); $("#my-name").focus(); return; }
    S.me = name; lsSet(K_NAME, name);
    if (S.mode === "local") localStart();
    else if (S.mode === "solo") soloStart();
    else hostCreate();
  }
  function leaveGame(quiet) {
    try {
      if (S.mode === "online") { netSend({ k: "bye" }); netClose(); }
    } catch (e) {}
    stopEngine(); stopTimer(); clearRejoin();
    S.mode = null; S.role = null; S.qi = -1; S.phase = "idle";
    S.players = []; S.answers = {}; S.wagers = {}; S.chat = []; S.pack = null;
    if (!quiet) setScreen("home");
  }

  function wire() {
    $("#go-online").onclick = function () { unlockAudio(); S.mode = "online"; go("setup"); renderSetup(); };
    $("#go-local").onclick = function () { unlockAudio(); S.mode = "local"; go("setup"); renderSetup(); };
    $("#go-solo").onclick = function () { unlockAudio(); S.mode = "solo"; go("setup"); renderSetup(); };
    $("#go-join").onclick = function () {
      unlockAudio();
      $("#join-name").value = $("#join-name").value || lsGet(K_NAME, "") || "";
      go("join");
    };
    $("#cats-all").onclick = function () { draft.cats = D.cats.map(function (c) { return c.k; }); renderSetup(); };
    $("#cats-none").onclick = function () { draft.cats = [D.cats[0].k]; renderSetup(); };
    $("#add-local").onclick = function () { if (draft.names.length < 6) { draft.names.push(""); renderLocalNames(); } };
    $("#setup-go").onclick = setupGo;
    var vb = $("#voice-btn"); if (vb) vb.onclick = function () { if (VH.on) vClose(); else vOpen(); };
    $("#lobby-start").onclick = hostStartGame;
    $("#lobby-exit").onclick = function () { leaveGame(); };
    $("#lobby-retry").onclick = function () {
      $("#lobby-net").hidden = true;
      netConnect(S.topic, function (ok) {
        if (!ok) { $("#lobby-net").hidden = false; return; }
        if (S.role === "guest") netSend({ k: "hello", n: S.me });
      });
    };
    $("#copy-code").onclick = function () {
      var t = S.room || "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(function () { toast("اتنسخ: " + t); }, function () { toast("الكود: " + t); });
      } else toast("الكود: " + t);
    };
    $("#share-code").onclick = function () {
      var txt = "تعالى نلعب أسئلة ومراهنة على لمة — كود الغرفة: " + (S.room || "");
      var url = location.origin + location.pathname;
      if (navigator.share) {
        navigator.share({ title: "لمة — أسئلة ومراهنة", text: txt, url: url }).catch(function () {});
      } else {
        try { navigator.clipboard.writeText(txt + "\n" + url); toast("اتنسخ — ابعته لأصحابك"); }
        catch (e) { toast("الكود: " + S.room); }
      }
    };
    $("#join-go").onclick = guestJoin;
    $("#play-exit").onclick = function () {
      if (S.mode === "online" && S.role === "guest") netSend({ k: "bye" });
      leaveGame();
      toast("خرجت من الجولة");
    };
    $("#final-again").onclick = function () {
      var wasMode = S.mode, wasRole = S.role, wasRoom = S.room;
      if (wasMode === "online" && wasRole === "guest") { leaveGame(); return; }
      if (wasMode === "online" && wasRole === "host") {
        S.qi = -1; S.phase = "lobby"; S.answers = {}; S.wagers = {};
        S.players.forEach(function (p) { p.score = 0; });
        go("lobby"); renderLobby(); sync(); return;
      }
      if (wasMode === "solo") { soloStart(); return; }
      if (wasMode === "local") { localStart(); return; }
      void wasRoom;
    };
    $("#final-home").onclick = function () { leaveGame(); setScreen("home"); };
    $("#pack-new").onclick = function () { editPack = { n: "", qs: [] }; editCorrect = 0; renderPackEditor(); go("packedit"); };
    $("#pack-import").onclick = function () {
      var v = prompt("الصق لينك الباك أو الكود");
      if (!v) return;
      var m = String(v).match(/#p=([A-Za-z0-9\-_]+)/) || String(v).match(/^([A-Za-z0-9\-_]{20,})$/);
      var p = m ? decodePack(m[1]) : null;
      if (!p) { toast("اللينك مش مفهوم"); return; }
      var arr = myPacks(); arr.push({ n: p.n, qs: p.qs }); lsSet(K_PACKS, arr);
      renderPacks(); toast("اتضاف: " + p.n);
    };
    $("#pq-add").onclick = function () {
      var t = String($("#pq-text").value || "").trim();
      var o = [0, 1, 2, 3].map(function (i) { return String($("#pq-o" + i).value || "").trim(); });
      if (!t) { toast("اكتب السؤال"); return; }
      if (o.filter(Boolean).length < 2) { toast("اكتب اختيارين على الأقل"); return; }
      while (o.length && !o[o.length - 1]) o.pop();
      if (editCorrect >= o.length) { toast("اختار الإجابة الصح من الاختيارات المكتوبة"); return; }
      editPack.qs.push({ q: t, o: o, a: editCorrect });
      ["#pq-text", "#pq-o0", "#pq-o1", "#pq-o2", "#pq-o3"].forEach(function (s) { $(s).value = ""; });
      editCorrect = 0; renderPackEditor(); toast("اتضاف السؤال");
    };
    $("#pack-save").onclick = function () {
      var nm = String($("#pack-name").value || "").trim();
      if (!nm) { toast("اكتب اسم الباك"); return; }
      if (!editPack.qs.length) { toast("زوّد سؤال واحد على الأقل"); return; }
      var arr = myPacks();
      var idx = arr.findIndex(function (p) { return p.n === nm; });
      var obj = { n: nm, qs: editPack.qs.slice() };
      if (idx >= 0) arr[idx] = obj; else arr.push(obj);
      lsSet(K_PACKS, arr); renderPacks(); toast("اتحفظ: " + nm); go("packs");
    };
    $("#pack-share").onclick = function () {
      var nm = String($("#pack-name").value || "").trim() || "باكي";
      if (!editPack.qs.length) { toast("زوّد سؤال الأول"); return; }
      var link = packLink({ n: nm, qs: editPack.qs });
      if (navigator.share) navigator.share({ title: nm, url: link }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(link).then(function () { toast("اتنسخ لينك الباك"); });
      else toast("اللينك أطول من إنه يتنسخ");
    };
    $("#chat-send").onclick = function () {
      var v = String($("#chat-in").value || "").trim();
      if (!v) return;
      $("#chat-in").value = "";
      if (S.mode === "online") {
        if (S.role === "host") { S.chat.push({ n: S.me, m: v }); renderChat(); sync(); }
        else netSend({ k: "chat", m: v });
      }
    };
    $("#chat-in").addEventListener("keydown", function (e) { if (e.key === "Enter") $("#chat-send").click(); });
    $$("#play-reacts button").forEach(function (b) {
      b.onclick = function () {
        var e = b.getAttribute("data-react");
        floatReact(e, S.me);
        if (S.mode === "online") netSend({ k: "react", e: e });
        sfx("tap");
      };
    });
    $("#tb-back").onclick = function () { sfx("tap"); backAction(); };
    $("#tb-menu").onclick = function () { sfx("tap"); toast("لمة — أسئلة ومراهنة · الإصدار ١"); };
    $("#nav-home").onclick = function () { if (S.mode) leaveGame(true); renderHome(); setScreen("home"); };
    $("#nav-packs").onclick = function () { renderPacks(); go("packs"); };
    $("#nav-new").onclick = function () { editPack = { n: "", qs: [] }; editCorrect = 0; renderPackEditor(); go("packedit"); };
    $("#nav-stats").onclick = function () { renderStats(); go("stats"); };
    $("#nav-exit").onclick = function () {
      if (S.mode) { leaveGame(); toast("خرجت"); }
      else location.href = "index.html";
    };
    $("#tb-back").addEventListener("contextmenu", function (e) { e.preventDefault(); });
  }
  function backAction() {
    var cur = document.body.getAttribute("data-screen");
    if (cur === "play") { $("#play-exit").click(); return; }
    if (cur === "lobby") { $("#lobby-exit").click(); return; }
    if (cur === "join" || cur === "setup" || cur === "packs" || cur === "stats" || cur === "packedit") { setScreen("home"); return; }
    if (cur === "final") { leaveGame(); setScreen("home"); return; }
    location.href = "index.html";
  }

  /* ---------- حمايات ---------- */
  function guard() {
    window.addEventListener("error", function (e) {
      try {
        var m = String((e && e.message) || "");
        if (/Script error/i.test(m)) return;
        toast("حصلت مشكلة بسيطة — بنكمل");
      } catch (x) {}
    });
    window.addEventListener("unhandledrejection", function (e) {
      try { e.preventDefault(); } catch (x) {}
      toast("حصلت مشكلة بسيطة — بنكمل");
    });
    document.addEventListener("gesturestart", function (e) { e.preventDefault(); });
    document.addEventListener("dblclick", function (e) { e.preventDefault(); }, { passive: false });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible" && S.mode === "online" && !net.ready && S.topic) {
        netConnect(S.topic, function () { if (S.role === "guest") netSend({ k: "hello", n: S.me }); });
      }
    });
  }

  /* ---------- البداية ---------- */
  function init() {
    wire(); guard();
    $("#my-name").value = lsGet(K_NAME, "") || "";
    $("#join-name").value = lsGet(K_NAME, "") || "";
    var hash = String(location.hash || "");
    var m = hash.match(/#p=([A-Za-z0-9\-_]+)/);
    if (m) {
      var p = decodePack(m[1]);
      if (p) {
        var arr = myPacks(); arr.push({ n: p.n, qs: p.qs }); lsSet(K_PACKS, arr);
        setTimeout(function () { toast("اتضاف الباك: " + p.n); }, 400);
        S.pack = p;
      }
    }
    renderPacks(); renderStats(); renderHome();
    setScreen("home");
    var rj = loadRejoin();
    if (rj) setTimeout(function () { doRejoin(rj); }, 300);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
