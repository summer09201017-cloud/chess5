import { analyzeForbiddenMove, analyzeMoveThreat } from "./game-rules.js";
import { chooseBestMove, chooseDefensiveMove } from "./ai-engine.js";   // 🧠 大師/提示的引擎 + 困難檔的只守不攻入口(0906;純函式、零 DOM;實際在 ai-worker.js 裡跑)
import { createTouchLens, paintBoardNeighborhood } from "./touch-lens.js";   // 🔍 手機觸控放大鏡(共用件,正本在 skills repo canvas-touch-targets/assets)
import { PUZZLES, PUZZLE_TIERS } from "./puzzles.js";
import { solve as puzzleSolve, bestDefence as puzzleBestDefence } from "./puzzle-solver.js";
import { pickDailySet, dailyKey, shiftKey, DAILY_KEEP_DAYS } from "./daily-picker.js";
import { pickAiLine, situationFromShape } from "./commentary.js";
import { tossForOrder, topFace } from "./dice-toss.js";   // 🎲 擲骰 / 🪙 擲硬幣決定先後(v31;正本在 skills repo dice-coin-toss/assets,站內不改)   // 🤖 電腦口白(純函式,句庫與挑句規則在那支;本檔只管什麼時候講)
import { relayPosition, relayStatusText, clampTeamSize } from "./relay.js";   // 🧑‍🤝‍🧑 接力玩法(本機雙人專用;純函式,位子由 moveHistory 當場算出,悔棋天然正確)

/* ============================================================
 * 3D 五子棋 — 全功能版
 * ============================================================ */

/* ---------- 1. 常數 ---------- */
const DIRECTIONS = [[1, 0], [0, 1], [1, 1], [1, -1]];
const COLORS = ["A","B","C","D","E","F","G","H","I","J","K","L","M","N","O","P","Q","R","S"];
const STAR_PATTERNS = {
  9:  [[2,2],[2,6],[6,2],[6,6],[4,4]],
  13: [[3,3],[3,9],[9,3],[9,9],[6,6]],
  15: [[3,3],[3,7],[3,11],[7,3],[7,7],[7,11],[11,3],[11,7],[11,11]],
  19: [[3,3],[3,9],[3,15],[9,3],[9,9],[9,15],[15,3],[15,9],[15,15]],
};

const AI_LEVELS = {
  easy:    { label:"簡單",   topK:8,  randomTop:5, mistake:0.42, blockErr:0.20, lookahead:0, thinkDelay:[240,520] },
  normal:  { label:"普通",   topK:10, randomTop:3, mistake:0.15, blockErr:0.0,  lookahead:0, thinkDelay:[300,620] },
  /* 🛡 defend:true ⇒ 先問引擎「有沒有要守的」(成五/擋五/破連四/擋活三,最多 budgetMs);沒威脅才走下面的舊打分 + 故意犯錯。
     0906 使用者拍板:「不會漏擋、但仍會犯錯」——孩子還是贏得了,只是不會再輸給「電腦眼睜睜看著活三不擋」。 */
  hard:    { label:"困難",   topK:12, randomTop:2, mistake:0.03, blockErr:0.0,  lookahead:1, thinkDelay:[360,760], defend:true, budgetMs:400 },
  /* 🧠 engine:true ⇒ 走 ai-engine.js(成五/擋五/VCF/破 VCF/VCT/擋活三/深算 分層決策,每手最多 budgetMs)。
     其他三檔維持舊的「候選打分 + 淺搜 + 故意犯錯」,孩子才玩得贏;大師與 💡 提示要的是真的強。
     ⏱ budgetMs 900 → 2000(0906 使用者拍板):引擎搬 Worker 後主執行緒最長只停 50~67ms,再久也不卡畫面,
        900 的上限就只是白白綁住棋力。★ 這不是「多想一點點」而已 —— 900ms 時 VCT 層常來不及跑完就掉進
        alpha-beta,理由印「往後算了 3 手」(=只是覺得局面好);過了門檻才會印「活三連殺,N 手內必勝」(=真的算出必勝)。
        本機(HFP,較慢那台)實測門檻在 1200~1500ms 之間,agape250 較快 ⇒ 同一份程式在兩台機棋力不同,2000 讓兩台都過得了門檻。
     ⏱ 0906 使用者拍板「砍掉大師的假思考」:原本 thinkDelay(0.42~0.9 秒)是一個 setTimeout **加在引擎之前**
        ——兩段相加、不是重疊。引擎本來就真的在算(實測平均 259ms/手)⇒ 那段假裝思考純浪費。
        大師改成**沒有 thinkDelay、只有 minThinkMs**:馬上開算,只有引擎回得太快(一眼看穿的必勝/必擋)才補到 minThinkMs,
        免得「思考中...」閃一下就沒了、棋子瞬間冒出來。⇒ 總等待 = max(引擎時間, minThinkMs):
        典型 0.7~1.2 秒 → 約 0.26~0.3 秒,最壞 2.9 秒 → 2.0 秒(= budgetMs 上限,引擎算不完才會用滿)。
        ★ 其他三檔的 thinkDelay 是**故意**的:它們幾乎瞬間就算完,沒有停頓會像作弊 ⇒ 不要一起砍。 */
  master:  { label:"大師",   topK:10, randomTop:1, mistake:0.0,  blockErr:0.0,  lookahead:3, minThinkMs:240      , engine:true, budgetMs:2000 },
};

const PATTERN = {
  FIVE: 1000000, LIVE_FOUR: 100000, FOUR: 10000,
  LIVE_THREE: 8000, THREE: 800, LIVE_TWO: 600, TWO: 60, ONE: 8,
};

/* 殘局題庫在 puzzles.js(scripts/gen-puzzles.mjs 產生、每題經 puzzle-solver.js 證明、tests/puzzles.test.mjs 每次重證)。
   2026-09-02 之前這裡手擺了 8 題:「剩 N 步」從不遞減、對手用會犯錯的 hard 檔、答錯不判負,
   實際上只是「從一個局面開始跟電腦下」——使用者原話「只有 8 題,太少題目,又太簡單」。 */

const ACHIEVEMENTS = [
  { id:"first_win", name:"初出茅蘆", desc:"贏得第一場勝利", icon:"🏆" },
  { id:"swift", name:"神速勝利", desc:"在 12 步內取勝", icon:"⚡" },
  { id:"streak5", name:"連勝五場", desc:"連續勝利 5 場", icon:"🔥" },
  { id:"beat_master", name:"挑戰大師", desc:"擊敗大師難度 AI", icon:"👑" },
  { id:"puzzle_solved", name:"解謎啟程", desc:"完成第一個解謎", icon:"🧩" },
  { id:"puzzle_10", name:"解謎達人", desc:"解出 10 道殘局", icon:"🧠" },
  { id:"puzzle_master", name:"殘局宗師", desc:"解完所有大師級殘局", icon:"🏯" },
  { id:"all_boards", name:"環遊棋盤", desc:"在四種尺寸都下過棋", icon:"🌐" },
  { id:"daily_gold", name:"每日金牌", desc:"每日挑戰三題全破、全部一次過", icon:"🥇" },
  { id:"daily_streak7", name:"七日不斷", desc:"連續 7 天破完每日挑戰", icon:"📅" },
  { id:"online_match", name:"線上對手", desc:"完成第一場線上對戰", icon:"🌍" },
];

/* ---------- 2. 狀態 ---------- */
const RESUMABLE_SIZES = [9, 13, 15, 19];   // 接續上一盤:認得的盤面大小(宣告在這裡,見 16b 節那條 TDZ 註解)
let BOARD_SIZE = 15;
let MARGIN_RATIO = 0.072;
let CELL_RATIO = (1 - MARGIN_RATIO * 2) / (BOARD_SIZE - 1);
let HOTSPOT_RATIO = CELL_RATIO * 1.0;

let boardState = createEmptyBoard(BOARD_SIZE);
let pointRefs = [];
let moveHistory = [];          // [{row,col,color}]
let redoStack = [];
let replayIndex = null;        // null = 即時, 數字 = 回放某步
let replaying = false;         // ★ 正在重播棋譜(接續/分享連結/匯入):落子要「安靜」——不出聲、不冒泡、不動畫、不計分、不存檔
let pendingSession = null;     // 開機時讀到的可接續棋局(還沒套用);null = 沒有可接的
let currentPlayer = "black";
let gameOver = false;
let aiThinking = false;
let pet = null;                // 🐾 動物對手(initPet 在檔尾 dynamic import;沒載到就一直是 null)
let aiTimer = null;
let aiGen = 0;                 // 🧵 電腦這一手的世代:Worker 回來時世代不同(重開/換模式後)一律丟掉
let hintBusy = false;          // 🧵 提示在 Worker 算的期間,再按不重算
let mode = "pve";              // pve | pvp | online | puzzle | daily
let relayOn = false;         // 🧑‍🤝‍🧑 接力玩法(只服務本機雙人):同隊輪流下,一人一手交給隊友
let relayTeamSize = 2;       // 每隊人數 2~4(預設 2);黑白隊共用同一個數字;位子永遠從 moveHistory 當場算(見 relay.js)
let humanColor = "black";   // 這一局你實際執的顏色(永遠是 black / white)
let colorChoice = "black";  // 選單值:black / white / random / dice / coin —— 每局開局才解成 humanColor(v31 起分開,以前 random 解一次就被蓋掉)
let tossTok = 0;            // 🎲 擲骰局號:新局 / 換模式就 +1,舊的擲骰結果回來一律作廢
let tossing = false;        // 擲骰浮層開著 ⇒ 棋盤不收點、電腦不開想
let forbiddenOn = false;
let perMoveSeconds = 0;
let timerInterval = null;
let timerRemain = { black: 0, white: 0 };
let activeTimerColor = "black";
let lastMoveCell = null;
let winningCells = [];
let currentPuzzle = null;
let puzzleRun = null;          // 進行中的一題:{ idx, movesLeft, attempts, hintUsed, moved, result, demo }
let puzzleBest = {};           // 題目 id → 最佳星數(localStorage gomoku.puzzles)
let puzzleLastIdx = 0;
let dailyState = null;         // 今天這一組:{ key, set:[{index,id,label}], pos }
let dailyLog = { days: {} };   // localStorage gomoku.daily:{ days: { "YYYY-MM-DD": { solved: { id: stars }, clear: bool } } },只留 60 天
let onlinePeer = null;
let onlineConn = null;
let onlineColor = null;
let onlineLocked = false;
let deferredInstallPrompt = null;
let soundOn = true;
let paused = false;              // ⏸ 暫停:凍結計時與電腦思考(0907)。線上對戰不給暫停——凍不住對手
let resumeAiOnUnpause = false;   // 暫停時電腦正想到一半 ⇒ 那一手作廢(世代 +1),繼續時重新開始想
let aiVoiceOn = true;            // 🤖 電腦口白開關(存進 gomoku.settings)
let lastAiLine = "";             // 上一句口白:避免連兩次講一樣的
let aiTurnNo = 0;                // 電腦第幾次出手(拿來節流:不要每一手都講話)
let lastShape = null;            // 最後一手造成的棋型 { color, liveThrees, liveFours, fours }(showCommentary 算好的,口白拿來判情境,不重算一份)
let stats = { black:0, white:0, draw:0, streak:0, lastWinner:null, sizesPlayed:[], achievements:[] };

// 這些必須在 top-level 就 hoist 完成，否則 attachEvents() 透過 spawnWeather/playClick 等
// 函式會在它們的 let 行還沒執行前就讀取到，觸發 TDZ 錯誤造成整個 commitMove 中斷。
let audioCtx = null;
let bubbleTimer = null;
let snapshotHistory = null;
let weatherParticles = [];
let confettiParticles = [];
let weatherStarted = false;

const rotation = { yaw: 0, pitch: 0, zoom: 1.0, autoSpin: false };
const dragState = { active:false, pointerId:null, startX:0, startY:0, startYaw:0, startPitch:0 };
/* 🧊 3D 立體 / 2D 平面(2026-09-20 使用者:「平面版也能像 3D 象棋與西洋棋那樣 3D 與 2D 切換嗎」)。
   照 3D 象棋對局場的做法:一個開關、記進 gomoku.settings;2D = body.view2d(沒透視、不能轉,CSS 在 style.css)。
   ★ 手機版以前是**永遠**平面(0501 v8 手機媒體查詢把 perspective 關掉)—— 使用者「手機看不到 3D」在本站的病根。 */
let viewMode = "3d";
/* ⚠ 兩個開場角度放這裡不放 §22:開機第 4 節就 applyViewMode() → resetView() 讀它們,const 不像 function 會提升,
   放 §22 就是 TDZ ReferenceError(npm test 全綠、只有真瀏覽器炸 —— 0920 首跑就踩到,同 RESUMABLE_SIZES 那條)。 */
const VIEW_HOME = { yaw: 0, pitch: 0, zoom: 1.0 };          // 2D 平面的開場 = 正視
/* 3D 立體的開場 = 斜俯視(跟 gomoku3d 那站 58° 的相機差不多;yaw 0 才好落子)。
   手機 zoom 收到 0.92(見 viewHome):棋盤傾斜後下緣往鏡頭靠會被透視放大,1.0 在 390 寬會左右各切掉十幾 px。 */
const VIEW_HOME_3D = { yaw: 0, pitch: 38, zoom: 1.0 };

/* ---------- 3. DOM refs ---------- */
const $ = (id) => document.getElementById(id);
const statusEl = $("status");
const intersections = $("intersections");
const grid = $("grid");
const scene = $("scene");
const board3d = $("board3d");
const yawRange = $("yawRange");
const pitchRange = $("pitchRange");
const zoomRange = $("zoomRange");
const autoSpinInput = $("autoSpin");
const aiLevelInput = $("aiLevel");
const modeSelect = $("modeSelect");
const boardSizeSelect = $("boardSize");
const forbiddenToggle = $("forbiddenToggle");
const timerModeSelect = $("timerMode");
const themeSelect = $("themeSelect");
const skinSelect = $("skinSelect");
const weatherSelect = $("weatherSelect");
const soundToggle = $("soundToggle");
const pauseBtn = $("pauseBtn");
const pauseVeil = $("pauseVeil");
const pauseResumeBtn = $("pauseResumeBtn");
const aiVoiceToggle = $("aiVoiceToggle");
const resumeBtn = $("resumeBtn");
const relayToggle = $("relayToggle");
const relayTeamSizeSelect = $("relayTeamSize");
const relayStatusEl = $("relayStatus");
const commentaryBubble = $("commentaryBubble");
const weatherCanvas = $("weatherCanvas");
const confettiCanvas = $("confettiCanvas");
const blackTimerEl = $("blackTimer");
const whiteTimerEl = $("whiteTimer");
const blackTimerValue = $("blackTimerValue");
const whiteTimerValue = $("whiteTimerValue");

/* ---------- 4. 初始化 ---------- */
loadStats();
loadPersistedSettings();
loadPuzzleProgress();
buildPuzzleList();
populateAchievements();
buildGrid();
buildIntersections();
refreshZoomLimit();
applyViewMode();   // 🧊 套用 3D/2D(body class、鈕文字、該模式的開場角度;裡面會 applyRotation())
attachEvents();
startAutoRotateLoop();
startWeatherLoop();
initPwa();
maybeLoadFromUrl();
// 只有真的是空盤才報「黑棋先手」—— maybeLoadFromUrl() 若載進了分享棋譜(甚至是一盤已分勝負的),
// 無條件蓋掉會讓狀態列說謊:滿盤棋子配「黑棋先手」。
if (moveHistory.length === 0) updateStatus(`黑棋先手（${humanColor === "black" ? "你" : "電腦"}）`);
bootstrapPuzzleMode();   // ?puzzle=<id> 深連結,或上次就是解謎模式 → 直接載題(否則會是空盤配「黑棋先手」)
offerResume();           // 有可接續的棋局才會亮出那顆鈕;放最後,分享連結/解謎深連結都處理完才問
if (mode === "pve" && moveHistory.length === 0 && !isPuzzleMode()) beginPveGame();   // 🎲 開頁也算一局:選了擲骰就先擲

/* ---------- 5. 棋盤建構 ---------- */
function setBoardSize(n) {
  BOARD_SIZE = n;
  CELL_RATIO = (1 - MARGIN_RATIO * 2) / (BOARD_SIZE - 1);
  HOTSPOT_RATIO = CELL_RATIO * 1.0;
  boardState = createEmptyBoard(BOARD_SIZE);
  moveHistory = [];
  redoStack = [];
  lastMoveCell = null;
  winningCells = [];
  buildGrid();
  buildIntersections();
  if (!stats.sizesPlayed.includes(n)) {
    stats.sizesPlayed.push(n);
    saveStats();
    if (stats.sizesPlayed.length >= 4) unlockAchievement("all_boards");
  }
}

function buildGrid() {
  grid.innerHTML = "";
  const innerStart = MARGIN_RATIO;
  const innerSize = 1 - MARGIN_RATIO * 2;
  for (let i = 0; i < BOARD_SIZE; i++) {
    const pos = ratioAtIndex(i);
    const v = document.createElement("div");
    v.className = `grid-line vertical${isOuter(i) ? " outer" : ""}`;
    v.style.left = toPercent(pos);
    v.style.top = toPercent(innerStart);
    v.style.height = toPercent(innerSize);
    grid.appendChild(v);
    const h = document.createElement("div");
    h.className = `grid-line horizontal${isOuter(i) ? " outer" : ""}`;
    h.style.left = toPercent(innerStart);
    h.style.top = toPercent(pos);
    h.style.width = toPercent(innerSize);
    grid.appendChild(h);
  }
  (STAR_PATTERNS[BOARD_SIZE] || []).forEach(([r, c]) => {
    const star = document.createElement("div");
    star.className = "star-point";
    star.style.left = toPercent(ratioAtIndex(c));
    star.style.top = toPercent(ratioAtIndex(r));
    grid.appendChild(star);
  });
}

/* 🔍 手機觸控放大鏡(0905,roadmap「手機觸控落子放大鏡」;共用件 touch-lens.js,五子棋/圍棋同一份):
   手機上棋子直徑約 16px、手指一按就把目標蓋住 ⇒ 按住時在手指上方放大顯示「指到哪一格、旁邊是什麼」,
   拖到別格再放開,落的是**最後那格**;放開在原格就照原本的 click 落子。桌機滑鼠完全不受影響(只認 pointerType=touch)。
   ★ 不另寫一套落子:拖到別格放開時就是「代按那格的按鈕」(.click()),規則、禁手、線上同步全部走原路。 */
const touchLens = createTouchLens({
  size: 120, offsetY: 90,
  label: (t) => `第 ${t.r + 1} 列・第 ${t.c + 1} 行`,
  paint: (ctx, t, w, h) => paintBoardNeighborhood(ctx, w, h, t,
    (r, c) => (r < 0 || c < 0 || r >= BOARD_SIZE || c >= BOARD_SIZE) ? undefined : boardState[r][c]),
});
let lensDrag = null;            // { id, startBtn, target }
let lensSuppressClick = null;   // 拖到別格放開時,若瀏覽器仍把 click 派給原格就吞掉(規格上不會,留個保險)
function lensBegin(e, p) {
  if (gameOver || aiThinking || replayIndex !== null) return;
  lensDrag = { id: e.pointerId, startBtn: p, target: p };
  touchLens.show({ r: Number(p.dataset.row), c: Number(p.dataset.col) }, e.clientX, e.clientY);
}
document.addEventListener("pointermove", (e) => {
  if (!lensDrag || e.pointerId !== lensDrag.id) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const b = el && el.closest ? el.closest(".intersection") : null;
  if (b) lensDrag.target = b;
  const t = lensDrag.target;
  touchLens.move({ r: Number(t.dataset.row), c: Number(t.dataset.col) }, e.clientX, e.clientY);
}, { passive: true });
function lensEnd(e, cancelled) {
  if (!lensDrag || e.pointerId !== lensDrag.id) return;
  const d = lensDrag; lensDrag = null; touchLens.hide();
  if (cancelled) return;
  if (d.target !== d.startBtn) {
    lensSuppressClick = d.startBtn;
    d.target.click();
    setTimeout(() => { lensSuppressClick = null; }, 400);
  }
}
document.addEventListener("pointerup", (e) => lensEnd(e, false));
document.addEventListener("pointercancel", (e) => lensEnd(e, true));

function buildIntersections() {
  intersections.innerHTML = "";
  pointRefs = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = document.createElement("button");
      p.type = "button";
      p.className = "intersection";
      p.dataset.row = r;
      p.dataset.col = c;
      p.style.left = toPercent(ratioAtIndex(c));
      p.style.top = toPercent(ratioAtIndex(r));
      p.style.width = toPercent(HOTSPOT_RATIO);
      p.style.height = toPercent(HOTSPOT_RATIO);
      // 用負邊距置中，不用 transform: translate(-50%,-50%)：
      // 百分比位移在 GPU 合成圖層上可能被解析成 0，棋子會整顆跳到右下再彈回。
      p.style.marginLeft = toPercent(-HOTSPOT_RATIO / 2);
      p.style.marginTop = toPercent(-HOTSPOT_RATIO / 2);
      p.setAttribute("aria-label", `第 ${r+1} 列 第 ${c+1} 行 空位`);
      p.addEventListener("click", onPointClick);
      // 阻止 pointerdown 冒泡到 scene 的拖曳處理器，避免微抖動吃掉 click
      p.addEventListener("pointerdown", (e) => { e.stopPropagation(); if (e.pointerType === "touch") lensBegin(e, p); });   // 🔍 觸控才開放大鏡
      intersections.appendChild(p);
      pointRefs[r][c] = p;
    }
  }
}

/* ---------- 6. 落子核心 ---------- */
function onPointClick(event) {
  if (lensSuppressClick && event.currentTarget === lensSuppressClick) { lensSuppressClick = null; return; }   // 🔍 拖到別格放開:原格的 click 不算
  if (gameOver || aiThinking || paused || replayIndex !== null) return;
  const p = event.currentTarget;
  const row = Number(p.dataset.row);
  const col = Number(p.dataset.col);

  if (isPuzzleMode()) return handlePuzzleMove(row, col);   // 殘局解謎 + 每日挑戰(每日 = 從題庫抽三題,同一套流程)
  if (mode === "online") return handleOnlineHumanMove(row, col);
  if (mode === "pvp") return playMoveLocal(row, col, currentPlayer);

  // pve
  if (tossing) return;   // 🎲 還在擲骰決定誰先
  if (currentPlayer !== humanColor) return;
  if (!playMoveLocal(row, col, humanColor)) return;
  if (gameOver) return;
  startAiTurn();
}

function playMoveLocal(row, col, color) {
  if (forbiddenOn && color === "black") {
    const forbidden = getForbiddenMove(row, col);
    if (forbidden.forbidden) {
      bubble(`❌ 黑棋禁手（${forbidden.label || "雙三 / 雙四 / 長連"}）`);
      return false;
    }
  }
  return commitMove(row, col, color);
}

function isForbiddenMove(row, col) {
  return getForbiddenMove(row, col).forbidden;
}

function getForbiddenMove(row, col) {
  if (!isInside(row, col) || boardState[row][col]) {
    return { forbidden: false, valid: false };
  }
  return analyzeForbiddenMove(boardState, BOARD_SIZE, row, col);
}

function isLegalCandidate(row, col, color) {
  if (!isInside(row, col) || boardState[row][col]) return false;
  if (forbiddenOn && color === "black" && isForbiddenMove(row, col)) {
    return false;
  }
  return true;
}

function commitMove(row, col, color) {
  if (!isInside(row, col) || boardState[row][col] || gameOver) return false;
  boardState[row][col] = color;
  moveHistory.push({ row, col, color });
  redoStack = [];
  placeStone(row, col, color, !replaying);   // 重播:不播落下動畫
  setLastMove(row, col);
  if (!replaying) {
    playClick();
    const toldShape = showCommentary(row, col, color);   // 重播:不放 N 次落子聲、不跳 N 次旁白
    if (!toldShape && mode === "pve" && color !== humanColor) sayAiMoveLine(row, col, color);
  }
  const win0 = checkWinFull(row, col, color);   // 🐾 先算一次,只為了讓「哇」不要在成五那一手搶勝負台詞
  if (!replaying && !win0) petAfterMove(color);

  const win = win0;
  if (win) {
    gameOver = true;
    winningCells = win;
    win.forEach(([r,c]) => pointRefs[r][c].classList.add("winning"));
    finalizeGame(color);
    return true;
  }
  if (moveHistory.length === BOARD_SIZE * BOARD_SIZE) {
    gameOver = true;
    finalizeGame(null);
    return true;
  }
  // switch turn
  currentPlayer = currentPlayer === "black" ? "white" : "black";
  if (mode === "pve") {
    updateStatus(`輪到${playerLabel(currentPlayer)}`);
  } else if (mode === "pvp") {
    updateStatus(`輪到 ${currentPlayer === "black" ? "黑棋玩家" : "白棋玩家"}`);
  } else if (mode === "online") {
    updateStatus(currentPlayer === onlineColor ? "輪到你" : "等待對手...");
  }
  if (!replaying && perMoveSeconds > 0 && !isPuzzleMode()) restartTurnTimer(currentPlayer);   // 解謎/每日不計時
  if (!replaying) saveOngoing();   // 重播:重播完由呼叫端存一次就好,不必每手寫一次
  return true;
}

function placeStone(row, col, color, animate) {
  const point = pointRefs[row][col];
  point.classList.add("occupied");
  point.style.setProperty("--stone-stack", String(10 + row));
  point.setAttribute("aria-label",
    `第 ${row+1} 列 第 ${col+1} 行 ${color === "black" ? "黑棋" : "白棋"}`);
  const stone = document.createElement("span");
  stone.className = `stone ${color}`;
  if (!animate) stone.style.animation = "none";
  point.replaceChildren(stone);
}

function setLastMove(row, col) {
  document.querySelectorAll(".intersection.last-move")
    .forEach(el => el.classList.remove("last-move"));
  if (row != null) pointRefs[row][col].classList.add("last-move");
  lastMoveCell = (row != null) ? [row, col] : null;
}

function finalizeGame(winnerColor) {
  clearPause();   // ⏸ 這局結束了:暫停沒有意義,按鈕轉灰
  stopTimer();
  if (winnerColor) {
    updateStatus(`${playerLabel(winnerColor)} 獲勝 🎉`);
    if (!replaying) { playWin(); burstConfetti(); }
  } else {
    updateStatus("平手");
  }
  // ★★ 重播到「已下完」的棋譜時,這一盤不是使用者下的 ⇒ 一律不計分、不存檔。
  //    修掉一個現在就存在的 bug:分享連結與匯入棋譜載入已分勝負的棋譜,本機雙人的勝場數會直接加一。
  if (replaying) return;
  if (mode === "pve") petGameOver(!winnerColor ? "draw" : winnerColor === humanColor ? "youWin" : "petWin");   // 🐾
  // 📊 play-stats -done:玩完一局(t=本局秒數,從 resetGame 起算)。重播的棋不算(上一行已 return)。統計是配菜,失敗靜默。
  try {
    if (!["localhost", "127.0.0.1"].includes(location.hostname)) {
      const dt = Math.round((Date.now() - (window.__matchT0 || Date.now())) / 1000);
      navigator.sendBeacon?.("https://hfpc-play-stats.summer09201017.workers.dev/api/ping?g=chess5-done&t=" + dt);
    }
  } catch (_) { /* 統計是配菜 */ }
  if (mode === "pve") {
    if (winnerColor === humanColor) {
      stats.black = humanColor === "black" ? stats.black + 1 : stats.black;
      stats.white = humanColor === "white" ? stats.white + 1 : stats.white;
      stats.streak = stats.lastWinner === "human" ? stats.streak + 1 : 1;
      stats.lastWinner = "human";
      unlockAchievement("first_win");
      if (moveHistory.length <= 24) unlockAchievement("swift");
      if (stats.streak >= 5) unlockAchievement("streak5");
      if (aiLevelInput.value === "master") unlockAchievement("beat_master");
    } else if (winnerColor) {
      // AI 勝
      if (humanColor === "black") stats.white += 1;
      else stats.black += 1;
      stats.streak = 0;
      stats.lastWinner = "ai";
    } else {
      stats.draw += 1;
      stats.streak = 0;
    }
  } else if (mode === "pvp") {
    if (winnerColor === "black") stats.black += 1;
    else if (winnerColor === "white") stats.white += 1;
    else stats.draw += 1;
  } else if (mode === "online") {
    unlockAchievement("online_match");
  }
  saveStats();
  saveOngoing();
  refreshStats();
}

/* ---------- 7. 勝利偵測 ---------- */
function checkWinFull(row, col, color) {
  for (const [dx, dy] of DIRECTIONS) {
    const cells = [[row, col]];
    let r = row + dy, c = col + dx;
    while (isInside(r, c) && boardState[r][c] === color) { cells.push([r, c]); r += dy; c += dx; }
    r = row - dy; c = col - dx;
    while (isInside(r, c) && boardState[r][c] === color) { cells.unshift([r, c]); r -= dy; c -= dx; }
    if (cells.length >= 5) return cells.slice(0, 5);
  }
  return null;
}

function checkWinFast(row, col, color) {
  for (const [dx, dy] of DIRECTIONS) {
    let count = 1;
    let r = row + dy, c = col + dx;
    while (isInside(r,c) && boardState[r][c] === color) { count++; r += dy; c += dx; }
    r = row - dy; c = col - dx;
    while (isInside(r,c) && boardState[r][c] === color) { count++; r -= dy; c -= dx; }
    if (count >= 5) return true;
  }
  return false;
}

/* ---------- 8. 悔棋 / 重做 / 提示 ---------- */
function undoMove() {
  if (replayIndex !== null) return;
  if (isPuzzleMode()) {
    // 解謎沒有悔棋(悔一步就能無限試錯,題目就沒意義了)—— 悔棋 = 整題重試,算一次嘗試
    if (currentPuzzle != null) { bubble("解謎模式：悔棋 = 整題重試"); loadPuzzle(currentPuzzle, { retry: true }); }
    return;
  }
  if (moveHistory.length === 0 || aiThinking || paused) return;
  // PvE:退到「剛好退掉你那一手」為止(v31)—— 以前固定退兩步,你執白時悔到開局會變成
  // 空盤卻輪到白棋、電腦也不會重下;你贏棋那手之後悔棋則會讓黑棋連下兩手。其他模式回一步。
  if (mode === "pve" && !moveHistory.some((m) => m.color === humanColor)) return;   // 你還沒下過(執白、只有電腦第一手)⇒ 沒東西可悔
  for (let i = 0; i < moveHistory.length + 1; i++) {
    const last = moveHistory.pop();
    if (!last) break;
    redoStack.push(last);
    boardState[last.row][last.col] = null;
    const p = pointRefs[last.row][last.col];
    p.classList.remove("occupied", "last-move", "winning");
    p.replaceChildren();
    p.setAttribute("aria-label", `第 ${last.row+1} 列 第 ${last.col+1} 行 空位`);
    if (mode !== "pve" || last.color === humanColor) break;
  }
  gameOver = false;
  winningCells = [];
  if (pet) { pet.cancel(); pet.endedFor = null; }   // 🐾 悔棋:收掉托腮 / 勝負姿勢
  // recompute current player from history
  if (mode === "pvp") {
    currentPlayer = moveHistory.length % 2 === 0 ? "black" : "white";
  } else if (mode === "pve") {
    currentPlayer = humanColor;
  }
  // restore last-move marker
  const last = moveHistory[moveHistory.length - 1];
  if (last) setLastMove(last.row, last.col); else setLastMove(null, null);
  updateStatus(`輪到${playerLabel(currentPlayer)}`);
  saveOngoing();
}

function redoMove() {
  if (replayIndex !== null || isPuzzleMode()) return;
  if (redoStack.length === 0 || aiThinking || paused) return;
  const m = redoStack.pop();
  commitMove(m.row, m.col, m.color);
}

/* 💡 AI 提示(2026-09-01 全艦隊棋類批次時一併修好)
   ★ 原本用的是 AI_LEVELS.hard —— 而 hard 是 { randomTop: 2, mistake: 0.03 }:
     ①從前兩名裡**隨機**挑 ⇒ 同一個局面按兩次會給不同的點,看起來像跳針;
     ②有 **3% 機率故意挑一步更差的**(pickByDifficulty 的 mistake 分支)
       ⇒ 提示偶爾會叫你走壞棋,而你永遠不會知道是哪一次。
     對手該不該犯錯是難度設計,**提示不該** —— 提示是你問「最好怎麼走」的答案。
   ⇒ 改用同檔案裡就有的 master:{ randomTop: 1, mistake: 0, lookahead: 3 },最強且決定性。
   ★ 再加一層同局面快取:master 雖然沒有隨機挑,但開局書那兩手仍有 Math.random(),
     而且將來調參也可能把隨機性放回來 —— 綁在局面上就不必再擔心這件事。 */
let hintCache = null;   // { key, row, col }

function hintKey() {
  return currentPlayer + "|" + boardState.map(r => r.map(c => c || ".").join("")).join("");
}

function showHint() {
  if (isPuzzleMode()) return puzzleShowHint();   // 解謎/每日的提示要用解題器的正解,不是對局 AI 的建議
  if (gameOver || aiThinking || hintBusy || paused) return;

  const key = hintKey();
  if (hintCache && hintCache.key === key) { revealHint(hintCache); return; }

  /* 🧵 引擎在 Worker 算(最多 ~0.9 秒),期間先出「思考中」;算完若盤面已變(人趁機下了一手)就丟掉不顯示。
     Worker 不可用時 engineMoveAsync 會自己同步算;引擎回 null(盤滿)再退回舊路 chooseAiMove(AI_LEVELS.master, currentPlayer, true)。 */
  hintBusy = true;
  bubble("💡 思考中…", 4000);
  engineMoveAsync("full", currentPlayer, { renjuBlack: forbiddenOn, timeBudgetMs: AI_LEVELS.master.budgetMs || 900 })
    .then((m) => {
      hintBusy = false;
      if (gameOver || hintKey() !== key) return;
      if (!m) m = chooseAiMove(AI_LEVELS.master, currentPlayer, true);
      if (!m) { bubble("💡 找不到可以下的位置了"); return; }   // 三態:誠實說沒有
      hintCache = { key, row: m.row, col: m.col, reason: m.reason || "" };
      revealHint(hintCache);
    })
    .catch((e) => { hintBusy = false; console.error("[hint] failed:", e); bubble("💡 提示暫時算不出來，再按一次"); });
}
function revealHint(move) {
  const el = pointRefs[move.row][move.col];
  el.classList.add("hint-spot");
  setTimeout(() => el.classList.remove("hint-spot"), 1800);
  // 理由是引擎給的一句白話(「對手活三,必須擋」那種),讓人知道為什麼是這一點,不是只給座標
  bubble(`💡 建議：${coordLabel(move.row, move.col)}${move.reason ? `（${move.reason}）` : ""}`, 3400);
}

/* ---------- 8b. 🧵 引擎 Worker 橋(0906,使用者拍板「2 先做」) ----------
   大師(full)與困難(defend)的引擎運算跑在 ai-worker.js(module worker),主執行緒不凍:轉棋盤、按鈕、天氣動畫照常。
   建不起 Worker(舊瀏覽器 / file:)、Worker 出錯、或超過 預算+2.5 秒沒回 ⇒ 退回同步算(行為與搬進 Worker 之前一樣,只是會凍)。
   回傳 Promise<move|null>:null = 引擎說沒有(full=盤滿 / defend=沒威脅),呼叫端自己決定退路。
   window.__aiEngineMode 是測試掛勾("worker" / "sync"),scripts/smoke-ai.mjs 用它確認真的在 Worker 跑。 */
let aiWorker = null, aiWorkerBroken = false, aiReqId = 0;
const aiPending = new Map();
window.__aiEngineMode = "sync";
function engineSync(fn, color, opts) {
  return fn === "defend" ? chooseDefensiveMove(boardState, BOARD_SIZE, color, opts) : chooseBestMove(boardState, BOARD_SIZE, color, opts);
}
function getAiWorker() {
  if (aiWorkerBroken) return null;
  if (aiWorker) return aiWorker;
  try {
    if (typeof Worker === "undefined" || location.protocol === "file:") { aiWorkerBroken = true; return null; }
    aiWorker = new Worker(new URL("./ai-worker.js", import.meta.url), { type: "module" });
    aiWorker.onmessage = (e) => {
      const p = aiPending.get(e.data && e.data.id);
      if (!p) return;
      aiPending.delete(e.data.id);
      clearTimeout(p.timer);
      window.__aiEngineMode = "worker";
      p.resolve(e.data.error ? undefined : e.data.move);   // undefined = 讓 engineMoveAsync 退回同步算
    };
    aiWorker.onerror = (err) => {
      console.warn("[AI] worker 壞了,退回同步算:", err && err.message);
      aiWorkerBroken = true;
      for (const p of aiPending.values()) { clearTimeout(p.timer); p.resolve(undefined); }
      aiPending.clear();
      try { aiWorker.terminate(); } catch (_) { /* 已死 */ }
      aiWorker = null;
    };
    return aiWorker;
  } catch (_) {
    aiWorkerBroken = true;
    return null;
  }
}
function engineMoveAsync(fn, color, opts) {
  const w = getAiWorker();
  if (!w) return Promise.resolve(engineSync(fn, color, opts));
  return new Promise((resolve) => {
    const id = ++aiReqId;
    const timer = setTimeout(() => { if (aiPending.has(id)) { aiPending.delete(id); resolve(undefined); } }, (opts.timeBudgetMs || 900) + 2500);
    aiPending.set(id, { resolve, timer });
    w.postMessage({ id, fn, board: boardState, size: BOARD_SIZE, color, opts });
  }).then((m) => (m === undefined ? engineSync(fn, color, opts) : m));
}

/* ---------- 9. AI ---------- */
function startAiTurn() {
  if (gameOver || mode !== "pve") return;
  if (currentPlayer === humanColor) return;
  if (tossing) return;  // 🎲 擲骰還沒決定誰先
  if (paused) return;   // ⏸ 暫停中不開始想(繼續時 setPaused 會再叫一次)
  const config = AI_LEVELS[aiLevelInput.value] || AI_LEVELS.normal;
  setAiThinking(true);
  aiTurnNo++;
  if (aiTurnNo % 3 === 1) sayAiLine("think");   // 每三手講一次「我想想」,不要每手都講
  if (pet && pet.on) pet.think();               // 🐾 托腮;人聲「讓我想想 / 讓老夫想想」也是每三手一次(opponent.js)
  updateStatus(`${playerLabel(currentPlayer)}（${config.label}）思考中...`);
  clearTimeout(aiTimer);
  const gen = ++aiGen;
  /* ⏱ 假思考只給「幾乎瞬間算完」的三檔;大師(engine)沒有 thinkDelay ⇒ delay 0、馬上開算(見 AI_LEVELS 那段) */
  const t0 = Date.now();
  const delay = config.thinkDelay ? randomInt(config.thinkDelay[0], config.thinkDelay[1]) : 0;
  aiTimer = setTimeout(() => {
    if (gameOver) { setAiThinking(false); return; }
    const aiColor = currentPlayer;
    const finish = (move) => {
      try {
        /* 🧵 Worker 回來時世界可能變了(重開、悔棋、換模式):世代不同 / 已不在思考 / 不是這一方的回合 ⇒ 這個答案作廢 */
        if (gen !== aiGen || !aiThinking || gameOver || mode !== "pve" || currentPlayer !== aiColor) return;
        // 後備:暴力掃描第一個空位
        if (!move) {
          outer: for (let r = 0; r < BOARD_SIZE; r++) {
            for (let c = 0; c < BOARD_SIZE; c++) {
              if (!boardState[r][c]) { move = { row: r, col: c }; break outer; }
            }
          }
        }
        setAiThinking(false);
        if (!move) {
          gameOver = true;
          finalizeGame(null);
          return;
        }
        const ok = commitMove(move.row, move.col, aiColor);
        if (!ok) console.warn("[AI] commitMove failed for", move);
      } catch (e) {
        console.error("[AI] turn failed:", e);
        setAiThinking(false);
        updateStatus("⚠ 電腦回合發生錯誤，請按重新開始");
      }
    };
    /* ⏱ 最短可見思考時間:引擎回得太快時補到 config.minThinkMs(大師 240ms),不夠快就直接落子(不再加任何等待)。
       排在 aiTimer 上 ⇒ 重開/悔棋/換模式既有的 clearTimeout(aiTimer) 就取消得掉;finish 自己還有世代守門。 */
    const finishPaced = (move) => {
      const rest = (config.minThinkMs || 0) - (Date.now() - t0);
      if (rest <= 0) return finish(move);
      clearTimeout(aiTimer);
      aiTimer = setTimeout(() => finish(move), rest);
    };
    const legacy = (skipEngine) => {
      try { return chooseAiMove(config, aiColor, skipEngine); }
      catch (e) { console.error("[AI] chooseAiMove threw:", e); return null; }
    };
    if (config.engine || config.defend) {
      /* 🧵 大師(engine)與困難(defend)先到 Worker 算;engineMoveAsync 失敗/超時會自己同步算。
         defend 回 null = 沒威脅 ⇒ 走舊路(打分 + 故意犯錯,skipEngine 免得再同步算一次);engine 回 null = 盤滿 ⇒ finish 的後備掃描。 */
      engineMoveAsync(config.engine ? "full" : "defend", aiColor, { renjuBlack: forbiddenOn, timeBudgetMs: config.budgetMs || (config.engine ? 900 : 400) })
        .then((m) => finishPaced(m || (config.engine ? null : legacy(true))))
        .catch((e) => { console.error("[AI] engine failed:", e); finishPaced(legacy(false)); });
    } else {
      finish(legacy(false));
    }
  }, delay);
}

function setAiThinking(v) {
  aiThinking = v;
  applyInputLock();
}
/* 棋盤能不能點,由兩件事決定:電腦在想、或是暫停中。收在一個函式裡算,免得兩邊各設一次互相蓋掉。 */
function applyInputLock() {
  intersections.style.pointerEvents = (aiThinking || paused) ? "none" : "auto";
}

function chooseAiMove(config, aiColor, skipEngine = false) {
  /* 🧠 大師檔與提示走引擎(0906):回 {row,col,reason};只有引擎回 null(盤滿)才落回下面的舊路。
     由來:使用者照提示下棋輸了——舊的大師只擋「下一手成五」,看不見活三→活四連殺,也不會找自己的連續衝四。
     🧵 正常路徑引擎在 Worker 跑(startAiTurn / showHint 走 engineMoveAsync),這裡是同步退路;
        skipEngine=true 表示引擎已經在 Worker 算過並回 null(defend=沒威脅 / full=盤滿),別再同步算一次。 */
  if (!skipEngine && config.engine) {
    const m = chooseBestMove(boardState, BOARD_SIZE, aiColor, { renjuBlack: forbiddenOn, timeBudgetMs: config.budgetMs || 900 });
    if (m) return m;
  }
  /* 🛡 困難檔:只守不攻——有威脅就照引擎的守法,沒威脅回 null 走下面的舊路(打分 + 故意犯錯) */
  if (!skipEngine && config.defend) {
    const m = chooseDefensiveMove(boardState, BOARD_SIZE, aiColor, { renjuBlack: forbiddenOn, timeBudgetMs: config.budgetMs || 400 });
    if (m) return m;
  }
  // Opening book: 第一手中央; 第二手鄰近
  if (moveHistory.length === 0) {
    const c = Math.floor(BOARD_SIZE / 2);
    return { row: c, col: c };
  }
  if (moveHistory.length === 1) {
    const last = moveHistory[0];
    const offsets = [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]];
    const [dr, dc] = offsets[Math.floor(Math.random() * offsets.length)];
    const r = clamp(last.row + dr, 0, BOARD_SIZE - 1);
    const c = clamp(last.col + dc, 0, BOARD_SIZE - 1);
    if (!boardState[r][c]) return { row: r, col: c };
  }

  const oppColor = opp(aiColor);
  const candidates = generateCandidateMoves(2)
    .filter(m => isLegalCandidate(m.row, m.col, aiColor));
  if (candidates.length === 0) return null;

  // 立即勝
  const winNow = findWinningMove(candidates, aiColor);
  if (winNow) return winNow;
  // 必須擋
  const mustBlock = findWinningMove(candidates, oppColor);
  if (mustBlock && Math.random() > config.blockErr) return mustBlock;

  // 評分
  const scored = candidates
    .map(c => ({ ...c, score: scoreMove(c.row, c.col, aiColor) }))
    .sort((a, b) => b.score - a.score);

  if (config.lookahead > 0) {
    return alphaBetaPick(scored, config, aiColor);
  }
  return pickByDifficulty(scored, config);
}

function pickByDifficulty(scored, config) {
  const pool = scored.slice(0, Math.min(config.randomTop, scored.length));
  let pick = pool[Math.floor(Math.random() * pool.length)];
  if (scored.length > pool.length && Math.random() < config.mistake) {
    const idx = pool.length + Math.floor(Math.random() * Math.min(5, scored.length - pool.length));
    pick = scored[idx];
  }
  return { row: pick.row, col: pick.col };
}

function scoreMove(row, col, aiColor) {
  const oppColor = opp(aiColor);
  const attack = analyzeMoveThreat(boardState, BOARD_SIZE, row, col, aiColor, { renjuBlack: forbiddenOn });
  const defense = analyzeMoveThreat(boardState, BOARD_SIZE, row, col, oppColor, { renjuBlack: forbiddenOn });
  if (attack.forbidden) return -Infinity;
  return attack.score * 1.25
    + defense.score * 1.15
    + potential(row, col, aiColor) * 1.18
    + potential(row, col, oppColor) * 1.22
    + centerBias(row, col);
}

function potential(row, col, color) {
  if (boardState[row][col]) return -Infinity;
  let total = 0, strongest = 0;
  for (const [dx, dy] of DIRECTIONS) {
    const v = lineScore(row, col, dx, dy, color);
    total += v;
    if (v > strongest) strongest = v;
  }
  return total + strongest * 0.5;
}

function lineScore(row, col, dx, dy, color) {
  const f = countDir(row, col, dx, dy, color);
  const b = countDir(row, col, -dx, -dy, color);
  const stones = f.count + b.count + 1;
  const open = (f.open ? 1 : 0) + (b.open ? 1 : 0);
  if (stones >= 5) return PATTERN.FIVE;
  if (stones === 4 && open === 2) return PATTERN.LIVE_FOUR;
  if (stones === 4 && open === 1) return PATTERN.FOUR;
  if (stones === 3 && open === 2) return PATTERN.LIVE_THREE;
  if (stones === 3 && open === 1) return PATTERN.THREE;
  if (stones === 2 && open === 2) return PATTERN.LIVE_TWO;
  if (stones === 2 && open === 1) return PATTERN.TWO;
  if (stones === 1 && open === 2) return PATTERN.ONE;
  return 1;
}

function countDir(r0, c0, dx, dy, color) {
  let count = 0, r = r0 + dy, c = c0 + dx;
  while (isInside(r, c) && boardState[r][c] === color) { count++; r += dy; c += dx; }
  return { count, open: isInside(r, c) && boardState[r][c] === null };
}

function findWinningMove(cands, color) {
  for (const m of cands) {
    if (!isLegalCandidate(m.row, m.col, color)) continue;
    boardState[m.row][m.col] = color;
    const w = checkWinFast(m.row, m.col, color);
    boardState[m.row][m.col] = null;
    if (w) return m;
  }
  return null;
}

function generateCandidateMoves(radius) {
  if (moveHistory.length === 0) {
    const c = Math.floor(BOARD_SIZE / 2);
    return [{ row: c, col: c }];
  }
  const seen = new Set();
  const out = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!boardState[r][c]) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nr = r + dy, nc = c + dx;
          if (!isInside(nr, nc) || boardState[nr][nc]) continue;
          const k = nr * BOARD_SIZE + nc;
          if (seen.has(k)) continue;
          seen.add(k);
          out.push({ row: nr, col: nc });
        }
      }
    }
  }
  return out;
}

function centerBias(row, col) {
  const c = (BOARD_SIZE - 1) / 2;
  const d = Math.abs(row - c) + Math.abs(col - c);
  return (BOARD_SIZE * 2 - d) * 4;
}

/* alpha-beta 簡化版：對 top-K 候選展開 */
function alphaBetaPick(scoredMoves, config, aiColor) {
  const sample = scoredMoves.slice(0, Math.min(config.topK, scoredMoves.length));
  let best = null;
  let bestScore = -Infinity;
  const depth = config.lookahead;
  for (const m of sample) {
    boardState[m.row][m.col] = aiColor;
    let val;
    if (checkWinFast(m.row, m.col, aiColor)) val = PATTERN.FIVE;
    else val = -negamax(depth - 1, -1e12, 1e12, opp(aiColor));
    boardState[m.row][m.col] = null;
    if (val > bestScore) { bestScore = val; best = m; }
  }
  return best ? { row: best.row, col: best.col } : pickByDifficulty(scoredMoves, config);
}

function negamax(depth, alpha, beta, sideToMove) {
  if (depth === 0) return staticEval(sideToMove);
  const cands = generateCandidateMoves(1);
  if (cands.length === 0) return 0;
  const ranked = cands
    .map(c => ({ ...c, s: scoreMove(c.row, c.col, sideToMove) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 8);
  let val = -1e12;
  for (const m of ranked) {
    boardState[m.row][m.col] = sideToMove;
    let s;
    if (checkWinFast(m.row, m.col, sideToMove)) s = PATTERN.FIVE - (10 - depth);
    else s = -negamax(depth - 1, -beta, -alpha, opp(sideToMove));
    boardState[m.row][m.col] = null;
    if (s > val) val = s;
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }
  return val;
}

function staticEval(side) {
  // 全棋盤掃描 4 方向，從 side 視角回傳 (myScore - opScore)
  let myScore = 0, opScore = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = boardState[r][c];
      if (!cell) continue;
      for (const [dx, dy] of DIRECTIONS) {
        // 只在連續同色 run 起點計分
        const pr = r - dy, pc = c - dx;
        if (isInside(pr, pc) && boardState[pr][pc] === cell) continue;
        let count = 1, rr = r + dy, cc = c + dx;
        while (isInside(rr, cc) && boardState[rr][cc] === cell) { count++; rr += dy; cc += dx; }
        const endA = isInside(rr, cc) && boardState[rr][cc] === null;
        const endB = isInside(pr, pc) && boardState[pr][pc] === null;
        const open = (endA?1:0) + (endB?1:0);
        const v = patternValue(count, open);
        if (cell === side) myScore += v; else opScore += v;
      }
    }
  }
  return myScore - opScore;
}

function patternValue(stones, open) {
  if (stones >= 5) return PATTERN.FIVE;
  if (stones === 4 && open === 2) return PATTERN.LIVE_FOUR;
  if (stones === 4 && open === 1) return PATTERN.FOUR;
  if (stones === 3 && open === 2) return PATTERN.LIVE_THREE;
  if (stones === 3 && open === 1) return PATTERN.THREE;
  if (stones === 2 && open === 2) return PATTERN.LIVE_TWO;
  if (stones === 2 && open === 1) return PATTERN.TWO;
  return 1;
}

/* ---------- 11. 計時 ---------- */
function startTimer() {
  stopTimer();
  if (perMoveSeconds <= 0) {
    blackTimerValue.textContent = "--";
    whiteTimerValue.textContent = "--";
    return;
  }
  timerRemain.black = perMoveSeconds;
  timerRemain.white = perMoveSeconds;
  activeTimerColor = currentPlayer;
  refreshTimerUi();
  timerInterval = setInterval(tickTimer, 1000);
}

function restartTurnTimer(color) {
  if (perMoveSeconds <= 0) return;
  activeTimerColor = color;
  timerRemain[color] = perMoveSeconds;
  refreshTimerUi();
}

function tickTimer() {
  if (gameOver) return;
  timerRemain[activeTimerColor]--;
  if (timerRemain[activeTimerColor] <= 5 && timerRemain[activeTimerColor] > 0) {
    playTick();
  }
  if (timerRemain[activeTimerColor] <= 0) {
    gameOver = true;
    finalizeGame(opp(activeTimerColor));
    bubble(`⏰ ${activeTimerColor === "black" ? "黑" : "白"}棋超時，判負`);
  }
  refreshTimerUi();
}

function refreshTimerUi() {
  blackTimerValue.textContent = perMoveSeconds > 0 ? `${timerRemain.black}s` : "--";
  whiteTimerValue.textContent = perMoveSeconds > 0 ? `${timerRemain.white}s` : "--";
  blackTimerEl.classList.toggle("active", activeTimerColor === "black" && perMoveSeconds > 0);
  whiteTimerEl.classList.toggle("active", activeTimerColor === "white" && perMoveSeconds > 0);
  blackTimerEl.classList.toggle("urgent", perMoveSeconds > 0 && timerRemain.black <= 5);
  whiteTimerEl.classList.toggle("urgent", perMoveSeconds > 0 && timerRemain.white <= 5);
}

/* ⏸ 繼續:只把 interval 接回去,**不重設剩餘秒數** —— startTimer() 會把兩邊都設回滿鐘,
   用它來「繼續」等於偷偷送你一整鐘,那就不是暫停而是重新計時了。 */
function resumeTimer() {
  if (timerInterval || perMoveSeconds <= 0 || gameOver || replaying || isPuzzleMode()) return;
  refreshTimerUi();
  timerInterval = setInterval(tickTimer, 1000);
}

function stopTimer() {
  if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
  blackTimerEl.classList.remove("active", "urgent");
  whiteTimerEl.classList.remove("active", "urgent");
}

/* ---------- 11b. 暫停(0907 使用者拍板:「決戰房市五子棋」有、我們沒有,而教室最需要的就是這個)----------
   ★ 暫停要凍住的是**會自己往前走的東西**:每手倒數計時、電腦的思考。
     棋盤本身不會自己動,但要擋住點擊,不然暫停中還能下棋。
   ★ 線上對戰不給暫停:凍得住自己這邊,凍不住對手 —— 按了只會讓自己超時。按鈕會 disabled 並說明原因。
   ★ 電腦想到一半被暫停:那一手直接作廢(clearTimeout + 世代 +1,既有的世代守門會把 Worker 的答案丟掉),
     繼續時重新開始想。比「把算好的答案存起來」簡單得多,而五子棋重算一手很便宜。 */
function canPause() { return !gameOver && mode !== "online" && replayIndex === null; }

function setPaused(v, opts = {}) {
  const want = !!v && canPause();
  if (want === paused) { refreshPauseUi(); return; }
  paused = want;
  if (paused) {
    stopTimer();                       // 只停 interval:timerRemain 留在原地
    resumeAiOnUnpause = aiThinking;
    if (aiThinking) { clearTimeout(aiTimer); aiGen++; setAiThinking(false); }
    clearTimeout(bubbleTimer);
    commentaryBubble.hidden = true;    // 暫停時不要留著半句話在畫面上
  } else {
    resumeTimer();
    if (resumeAiOnUnpause) {
      resumeAiOnUnpause = false;
      if (!gameOver && mode === "pve" && currentPlayer !== humanColor) startAiTurn();
    }
  }
  applyInputLock();
  refreshPauseUi();
  /* 刻意不冒泡:蓋版卡片本身就寫著「已暫停」,而氣泡的位置在蓋版底下(z-index 較低)⇒ 只會糊成一團。
     鈕字也同步變成「▶ 繼續」,狀態不會沒人講。 */
}

function togglePause() { setPaused(!paused); }

function clearPause() {   // 重新開始/換模式:直接清狀態,不要走 setPaused(false) 的「繼續」副作用(會去叫 AI)
  paused = false;
  resumeAiOnUnpause = false;
  applyInputLock();
  refreshPauseUi();
}

function refreshPauseUi() {
  if (pauseVeil) pauseVeil.hidden = !paused;
  document.body.classList.toggle("paused", paused);
  if (!pauseBtn) return;
  pauseBtn.textContent = paused ? "▶ 繼續" : "⏸ 暫停";
  pauseBtn.setAttribute("aria-pressed", paused ? "true" : "false");
  pauseBtn.disabled = !paused && !canPause();
  pauseBtn.title = mode === "online"
    ? "線上對戰不能暫停(對手還在下)"
    : gameOver ? "這局已結束" : "凍結計時與電腦思考(快捷鍵 P)";
}

/* ---------- 11c. 🤖 電腦口白(句庫在 commentary.js)----------
   ★ 跟舊的 showCommentary() 分工:那支講**棋盤上的事實**(活三/活四/雙四),這支講**電腦的心情**。
     同一手若已經有棋型播報,就不插口白 —— 兩句話搶同一個氣泡會變跑馬燈,而棋型那句對玩家更重要。
   ★ 只做字幕不做語音:本系列人聲鐵則是「要唸就得用預烤 mp3 神經人聲」,五子棋沒有語音包 ⇒ 不用機器聲硬上。 */
function sayAiLine(situation) {
  if (!aiVoiceOn || replaying || paused || gameOver) return false;
  const level = (aiLevelInput && aiLevelInput.value) || "normal";
  const line = pickAiLine({ level, situation, rand: Math.random(), avoid: lastAiLine });
  if (!line) return false;
  lastAiLine = line.text;
  bubble((pet && pet.on ? pet.emoji + " " + pet.name : "🤖 " + line.name) + ":" + line.text, 2400);
  return true;
}

/* 電腦剛下完那一手 ⇒ 從棋型推情境,講一句。節流:每兩手才講一次(整局都在講話會很吵)。 */
function sayAiMoveLine(row, col, aiColor) {
  if (!aiVoiceOn || mode !== "pve" || replaying) return;
  if (aiTurnNo % 2 === 0) return;
  const shape = lastShape && lastShape.color === aiColor ? lastShape : { liveThrees: 0, liveFours: 0, fours: 0 };
  const humanThreats = lastShape && lastShape.color !== aiColor ? (lastShape.liveThrees + lastShape.fours) : 0;
  sayAiLine(situationFromShape({
    aiLiveThrees: shape.liveThrees,
    aiFours: shape.fours + shape.liveFours,
    humanThreats,
    blocked: touchesOpponentLine(row, col, aiColor),
  }));
}

/* 這一手是不是踩在對手的線上(= 擋)。近似判法:八個方向裡有沒有一邊緊貼著對手 2 顆以上。
   夠用就好 —— 它只決定講哪一句話,判錯的代價是「話講得不夠貼切」,不是下錯棋。 */
function touchesOpponentLine(row, col, color) {
  const other = color === "black" ? "white" : "black";
  for (const [dx, dy] of DIRECTIONS) {
    if (countDir(row, col, dx, dy, other).count >= 2) return true;
    if (countDir(row, col, -dx, -dy, other).count >= 2) return true;
  }
  return false;
}

/* ---------- 12. 重新開始 ---------- */
/* 🎲 PvE 開局:把選單值解成這一局的 humanColor。擲骰 / 擲硬幣 ⇒ 開浮層,先的人執黑(黑先);
   每局重擲;期間 tossing=true 擋棋盤與電腦;局號對不上(中途換局 / 換模式)的結果作廢。 */
function beginPveGame() {
  const tok = ++tossTok;
  const go = (color) => {
    if (tok !== tossTok || mode !== "pve" || moveHistory.length) return;
    tossing = false;
    humanColor = color;
    updateStatus(`黑棋先手（${humanColor === "black" ? "你" : "電腦"}）`);
    saveSettings();
    if (humanColor === "white") setTimeout(startAiTurn, 200);
  };
  if (colorChoice === "dice" || colorChoice === "coin") {
    tossing = true;
    updateStatus(colorChoice === "dice" ? "🎲 擲骰決定誰先…" : "🪙 擲硬幣決定誰先…");
    const foe = `電腦（${(AI_LEVELS[aiLevelInput.value] || AI_LEVELS.normal).label}）`;
    tossForOrder({
      players: ["你", foe],
      mode: colorChoice,
      onEvent: (e) => { if (e === "roll") playTick(); else if (e === "land") playClick(); },
      firstText: (name) => `${name} 先!執 ⚫ 黑棋`,
    }).then((r) => go(r.first === 0 ? "black" : "white"))
      .catch((e) => { console.warn("[dice]", e); go("black"); });   // 浮層出事也不能卡住:照規則你執黑先下
    return;
  }
  go(colorChoice === "white" ? "white" : colorChoice === "random" ? (Math.random() < 0.5 ? "black" : "white") : "black");
}
window.__dice = { topFace, get colorChoice() { return colorChoice; }, get humanColor() { return humanColor; }, get tossing() { return tossing; } };   // 🧪 冒煙測試掛勾

function resetGame(opts = {}) {
  window.__matchT0 = Date.now();   // 📊 給 finalizeGame 的 -done 算「本局秒數」用
  clearPause();                    // ⏸ 新局一定從「沒暫停」開始(暫停中按重新開始也要能開得起來)
  aiTurnNo = 0; lastAiLine = ""; lastShape = null;
  if (pet) { pet.cancel(); pet.endedFor = null; }   // 🐾 收掉托腮、新的一局可以再反應一次
  clearTimeout(aiTimer);
  setAiThinking(false);
  boardState = createEmptyBoard(BOARD_SIZE);
  moveHistory = [];
  redoStack = [];
  replayIndex = null;
  lastMoveCell = null;
  winningCells = [];
  gameOver = false;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = pointRefs[r][c];
      p.classList.remove("occupied", "last-move", "winning", "hint-spot");
      p.style.removeProperty("--stone-stack");
      p.replaceChildren();
      p.setAttribute("aria-label", `第 ${r+1} 列 第 ${c+1} 行 空位`);
    }
  }
  currentPlayer = "black";
  tossTok++; tossing = false;   // 🎲 上一局還沒擲完的結果作廢
  if (mode === "pve") {
    if (replaying) updateStatus(`黑棋先手（${humanColor === "black" ? "你" : "電腦"}）`);   // 重播:照棋譜原本的執色,不擲、電腦也不先下(會毀掉要重播的棋譜)
    else beginPveGame();
  } else if (mode === "pvp") {
    updateStatus("黑棋先手（玩家 1）");
  } else if (mode === "online") {
    updateStatus(currentPlayer === onlineColor ? "輪到你（黑棋）" : "等待對手（黑棋）");
  } else if (mode === "puzzle") {
    // 舊版寫 if (currentPuzzle):第 0 題是 falsy,「重新開始」會把第 1 題清成空盤
    if (currentPuzzle != null) loadPuzzle(currentPuzzle, { retry: true });
  } else if (mode === "daily") {
    startDailyChallenge();
  }
  if (!replaying && perMoveSeconds > 0 && !isPuzzleMode()) startTimer();
  if (!replaying) saveOngoing();   // 重播:別在重播開始前就把要接續的存檔清成空盤
  refreshReplayUi();
}

/* ---------- 13. 音效 (WebAudio) ---------- */
function ensureAudio() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch { audioCtx = null; }
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
}
function playClick() {
  if (!soundOn) return;
  ensureAudio(); if (!audioCtx) return;
  const t = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(820, t);
  osc.frequency.exponentialRampToValueAtTime(180, t + 0.07);
  g.gain.setValueAtTime(0.18, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
  osc.connect(g).connect(audioCtx.destination);
  osc.start(t); osc.stop(t + 0.15);
}
function playWin() {
  if (!soundOn) return;
  ensureAudio(); if (!audioCtx) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, i) => {
    const t = audioCtx.currentTime + i * 0.13;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(g).connect(audioCtx.destination);
    osc.start(t); osc.stop(t + 0.55);
  });
}
function playTick() {
  if (!soundOn) return;
  ensureAudio(); if (!audioCtx) return;
  const t = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.frequency.value = 1400;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
  osc.connect(g).connect(audioCtx.destination);
  osc.start(t); osc.stop(t + 0.1);
}

/* ---------- 14. 旁白 / 提示氣泡 ---------- */
function bubble(msg, ms = 2200) {
  commentaryBubble.hidden = false;
  commentaryBubble.textContent = msg;
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => { commentaryBubble.hidden = true; }, ms);
}

function showCommentary(row, col, color) {
  let liveThrees = 0, liveFours = 0, fours = 0;
  for (const [dx, dy] of DIRECTIONS) {
    const f = countDir(row, col, dx, dy, color);
    const b = countDir(row, col, -dx, -dy, color);
    const stones = f.count + b.count + 1;
    const open = (f.open?1:0) + (b.open?1:0);
    if (stones === 3 && open === 2) liveThrees++;
    if (stones === 4 && open === 2) liveFours++;
    if (stones === 4 && open >= 1) fours++;
  }
  lastShape = { color, liveThrees, liveFours, fours };   // 🤖 口白拿它判情境(不重算一份,改判定只改這裡)
  const who = color === "black" ? "黑棋" : "白棋";
  /* 回傳「有沒有播報」:有的話 commitMove 就不再插電腦口白(同一個氣泡不搶) */
  if (liveFours >= 1) { bubble(`${who}活四！下一手致勝 🔥`); return true; }
  if (fours >= 2) { bubble(`${who}雙四！致命攻擊 ⚔️`); return true; }
  if (liveThrees >= 2) { bubble(`${who}雙活三！漂亮 ✨`); return true; }
  if (liveThrees === 1) { bubble(`${who}活三 ↗`); return true; }
  return false;
}

/* ---------- 15. 戰績 / 成就 ---------- */
function loadStats() {
  try {
    const raw = localStorage.getItem("gomoku.stats");
    if (raw) stats = { ...stats, ...JSON.parse(raw) };
  } catch {}
}
function saveStats() {
  try { localStorage.setItem("gomoku.stats", JSON.stringify(stats)); } catch {}
  refreshStats();
}
function refreshStats() {
  $("statBlack").textContent = stats.black;
  $("statWhite").textContent = stats.white;
  $("statDraw").textContent = stats.draw;
  $("statStreak").textContent = stats.streak;
  populateAchievements();
}
function unlockAchievement(id) {
  if (stats.achievements.includes(id)) return;
  stats.achievements.push(id);
  saveStats();
  const a = ACHIEVEMENTS.find(x => x.id === id);
  if (a) bubble(`🎉 解鎖成就「${a.name}」`, 2800);
}
function populateAchievements() {
  const ul = $("achievements");
  ul.innerHTML = "";
  ACHIEVEMENTS.forEach(a => {
    const got = stats.achievements.includes(a.id);
    const li = document.createElement("li");
    if (!got) li.classList.add("locked");
    li.innerHTML = `<span><span class="achv-icon">${a.icon}</span> ${a.name}</span><small>${got ? "已解鎖" : a.desc}</small>`;
    ul.appendChild(li);
  });
}

/* ---------- 16. 設定持久化 ---------- */
function loadPersistedSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem("gomoku.settings") || "{}");
    if (raw.theme) document.body.dataset.theme = raw.theme;
    if (raw.skin) document.body.dataset.skin = raw.skin;
    if (raw.weather) document.body.dataset.weather = raw.weather;
    if (raw.boardSize) BOARD_SIZE = raw.boardSize;
    if (typeof raw.sound === "boolean") soundOn = raw.sound;
    if (typeof raw.aiVoice === "boolean") aiVoiceOn = raw.aiVoice;
    if (raw.aiLevel) aiLevelInput.value = raw.aiLevel;
    if (raw.mode) mode = raw.mode;
    if (raw.humanColor === "black" || raw.humanColor === "white") humanColor = raw.humanColor;
    colorChoice = ["black", "white", "random", "dice", "coin"].includes(raw.colorChoice) ? raw.colorChoice
      : raw.humanColor === "random" ? "random" : humanColor;   // 舊存檔沒有 colorChoice ⇒ 沿用當時的執色
    if (typeof raw.forbidden === "boolean") forbiddenOn = raw.forbidden;
    if (raw.timer != null) perMoveSeconds = raw.timer;
    if (raw.viewMode === "2d" || raw.viewMode === "3d") viewMode = raw.viewMode;   // 🧊 3D/2D(套用在開機的 applyViewMode)
    if (typeof raw.relayOn === "boolean") relayOn = raw.relayOn;   // 🧑‍🤝‍🧑 接力玩法
    if (raw.relayTeamSize != null) relayTeamSize = clampTeamSize(raw.relayTeamSize);
  } catch {}
  CELL_RATIO = (1 - MARGIN_RATIO * 2) / (BOARD_SIZE - 1);
  HOTSPOT_RATIO = CELL_RATIO * 1.0;
  boardState = createEmptyBoard(BOARD_SIZE);
  // sync UI
  if (themeSelect) themeSelect.value = document.body.dataset.theme;
  if (skinSelect) skinSelect.value = document.body.dataset.skin;
  if (weatherSelect) weatherSelect.value = document.body.dataset.weather;
  if (boardSizeSelect) boardSizeSelect.value = BOARD_SIZE;
  if (modeSelect) modeSelect.value = mode;
  if (forbiddenToggle) forbiddenToggle.checked = forbiddenOn;
  if (timerModeSelect) timerModeSelect.value = String(perMoveSeconds);
  if (soundToggle) soundToggle.checked = soundOn;
  if (aiVoiceToggle) aiVoiceToggle.checked = aiVoiceOn;
  document.body.dataset.mode = mode;
  document.querySelectorAll('input[name="playerColor"]').forEach(r => r.checked = (r.value === colorChoice));
  if (relayToggle) relayToggle.checked = relayOn;
  if (relayTeamSizeSelect) relayTeamSizeSelect.value = String(relayTeamSize);
}
function saveSettings() {
  const data = {
    theme: document.body.dataset.theme,
    skin: document.body.dataset.skin,
    weather: document.body.dataset.weather,
    boardSize: BOARD_SIZE,
    sound: soundOn,
    aiVoice: aiVoiceOn,
    aiLevel: aiLevelInput.value,
    mode,
    humanColor,
    colorChoice,
    forbidden: forbiddenOn,
    timer: perMoveSeconds,
    relayOn,
    relayTeamSize,
    viewMode,
  };
  try { localStorage.setItem("gomoku.settings", JSON.stringify(data)); } catch {}
}

function saveOngoing() {
  hideResume();   // 只要棋局有任何前進,開機時那個「接續上一盤」的提議就過期了
  if (isPuzzleMode() || mode === "online") return;   // 解謎/每日不進存檔:存檔是「重播棋譜」,自訂起手會重建出別的局面
  try {
    localStorage.setItem("gomoku.session", JSON.stringify({
      size: BOARD_SIZE, mode, humanColor, history: moveHistory, gameOver,
    }));
  } catch {}
}

/* ---------- 16b. 接續上一盤（gomoku.session 的讀取半邊） ---------- */
/*
  設計三條(2026-09-04):
  ① 不做成開機問話 —— 孩子與長輩開網頁就是想馬上下,多一個對話框是擋路。
     改成「重新開始」旁邊,只有真的有棋局可接時才出現一顆鈕;沒有就完全看不到。
  ② 已分勝負的存檔不接 —— 結算時也會存檔,接回來只會看到一盤下完的棋。
  ③ 只接本機的 pve / pvp。解謎與每日本來就不寫存檔(局面是題目不是棋譜);
     線上對戰接回來對手不在,接了也沒用。
  ★ 計時器不必存:perMoveSeconds 是「每一手」的限時、每手都重設 ⇒ 接續回來拿到滿鐘
    本來就是對的行為(你被打斷,重新輪到你就給你完整的思考時間),不是要修的漏洞。
*/
// ⚠ RESUMABLE_SIZES 宣告在檔案最上面的「狀態」節,不放這裡 ——
//   offerResume() 在開機(第 ~148 行)就跑,而 const 不像 function 會提升到可用:
//   放這裡會是 TDZ 的 ReferenceError,而且 npm test 全綠、只有真瀏覽器看得到。

// 把一段「重播棋譜」的動作包起來:期間落子不出聲、不冒泡、不動畫、不計分、不存檔
function replaySilently(fn) {
  const was = replaying;
  replaying = true;
  try { fn(); } finally { replaying = was; }
}

function readSession() {
  let s;
  try {
    const raw = localStorage.getItem("gomoku.session");
    if (!raw) return null;
    s = JSON.parse(raw);
  } catch { return null; }
  if (!s || typeof s !== "object") return null;
  if (s.gameOver) return null;                                  // ② 已下完的不接
  if (s.mode !== "pve" && s.mode !== "pvp") return null;        // ③ 只接本機對局
  if (!RESUMABLE_SIZES.includes(s.size)) return null;
  if (!Array.isArray(s.history) || s.history.length === 0) return null;
  // 逐手驗形狀:存檔壞掉時要安靜地不提供接續,不能讓開機炸掉
  const seen = new Set();
  for (const m of s.history) {
    if (!m || !Number.isInteger(m.row) || !Number.isInteger(m.col)) return null;
    if (m.row < 0 || m.row >= s.size || m.col < 0 || m.col >= s.size) return null;
    if (m.color !== "black" && m.color !== "white") return null;
    const k = m.row * s.size + m.col;
    if (seen.has(k)) return null;                               // 同一點下兩次 = 壞檔
    seen.add(k);
  }
  return s;
}

function hideResume() {
  pendingSession = null;
  if (resumeBtn) resumeBtn.hidden = true;
}

function offerResume() {
  if (!resumeBtn) return;
  if (isPuzzleMode()) { hideResume(); return; }   // 正在解謎/每日,不要用一顆鈕把人拉走
  const s = readSession();
  if (!s) { hideResume(); return; }
  pendingSession = s;
  resumeBtn.textContent = `⟳ 接續上一盤（第 ${s.history.length} 手）`;
  resumeBtn.title = `${s.size}路・${s.mode === "pve" ? "單人 vs 電腦" : "本機雙人"}，下到第 ${s.history.length} 手`;
  resumeBtn.hidden = false;
}

function resumeSession() {
  const s = pendingSession;
  if (!s) return;
  hideResume();                     // 先收鈕:底下 resetGame 會經過 saveOngoing,不收會再讀到自己
  // 盤面大小與模式要在 resetGame 之前套好,resetGame 才會走對的分支
  if (s.size !== BOARD_SIZE) {
    BOARD_SIZE = s.size;
    boardSizeSelect.value = String(s.size);
    setBoardSize(s.size);
  }
  mode = s.mode;
  modeSelect.value = s.mode;
  document.body.dataset.mode = s.mode;
  if (s.mode === "pve" && (s.humanColor === "black" || s.humanColor === "white")) {
    humanColor = s.humanColor;
    // 先手顏色是 radio 不是 select(同 loadPersistedSettings 的寫法)
    if (colorChoice === "black" || colorChoice === "white") {   // 固定執色的人:選單跟著接續那盤;選了隨機 / 擲骰就不動他的選擇
      colorChoice = humanColor;
      document.querySelectorAll('input[name="playerColor"]').forEach(r => { r.checked = (r.value === colorChoice); });
    }
  }
  replaySilently(() => {
    resetGame();
    for (const m of s.history) {
      if (!commitMove(m.row, m.col, m.color)) break;
      if (gameOver) break;
    }
  });
  // 重播完才把「活的」狀態接回來
  saveOngoing();
  if (perMoveSeconds > 0 && !isPuzzleMode() && !gameOver) startTimer();
  refreshReplayUi();
  bubble(`⟳ 已接續上一盤（第 ${moveHistory.length} 手）`);
  if (!gameOver) {
    if (mode === "pve") {
      updateStatus(currentPlayer === humanColor ? "輪到你" : "輪到電腦");
      if (currentPlayer !== humanColor) startAiTurn();
    } else {
      updateStatus(`輪到 ${currentPlayer === "black" ? "黑棋玩家" : "白棋玩家"}`);
    }
  }
}

/* ---------- 17. 棋譜匯出 / 匯入 / 分享 ---------- */
function coordLabel(row, col) {
  return `${COLORS[col]}${row + 1}`;
}
function parseCoord(token) {
  const m = /^([A-Sa-s])(\d{1,2})$/.exec(token.trim());
  if (!m) return null;
  const col = COLORS.indexOf(m[1].toUpperCase());
  const row = parseInt(m[2], 10) - 1;
  if (col < 0 || row < 0 || row >= BOARD_SIZE || col >= BOARD_SIZE) return null;
  return { row, col };
}
function exportGame() {
  if (moveHistory.length === 0) return bubble("尚未開始的棋局");
  const text = moveHistory.map(m => coordLabel(m.row, m.col)).join(" ");
  navigator.clipboard?.writeText(text).then(
    () => bubble("📋 已複製棋譜到剪貼簿"),
    () => prompt("複製失敗，請手動複製：", text)
  );
}
function importGameFromText(text) {
  const tokens = text.trim().split(/[\s,]+/).filter(Boolean);
  replaySilently(() => {
    resetGame();
    for (const tk of tokens) {
      const c = parseCoord(tk);
      if (!c) { bubble(`座標錯誤：${tk}`); break; }
      const color = moveHistory.length % 2 === 0 ? "black" : "white";
      if (!commitMove(c.row, c.col, color)) { bubble(`重複座標：${tk}`); break; }
      if (gameOver) break;
    }
  });
  bubble(`匯入完成（${moveHistory.length} 步）`);
}
function makeShareUrl() {
  const data = {
    s: BOARD_SIZE,
    m: moveHistory.map(m => [m.row, m.col]),
  };
  const enc = btoa(unescape(encodeURIComponent(JSON.stringify(data))));
  return `${location.origin}${location.pathname}#share=${enc}`;
}
function shareCurrent() {
  if (moveHistory.length === 0) return bubble("還沒下任何一步");
  const url = makeShareUrl();
  navigator.clipboard?.writeText(url).then(
    () => bubble("🔗 分享連結已複製"),
    () => prompt("請手動複製：", url)
  );
}
function maybeLoadFromUrl() {
  const m = location.hash.match(/^#share=(.+)$/);
  if (!m) return;
  try {
    const data = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
    if (data.s) {
      BOARD_SIZE = data.s;
      boardSizeSelect.value = BOARD_SIZE;
      setBoardSize(BOARD_SIZE);
    }
    mode = "pvp";
    modeSelect.value = "pvp";
    document.body.dataset.mode = "pvp";
    replaySilently(() => {
      for (const [r, c] of data.m) {
        const color = moveHistory.length % 2 === 0 ? "black" : "white";
        commitMove(r, c, color);
        if (gameOver) break;
      }
    });
    bubble(`已載入分享棋譜（${moveHistory.length} 步）`);
  } catch (e) { console.warn("分享連結解析失敗", e); }
}

/* ---------- 18. 回放（步驟瀏覽） ---------- */
function enterReplay(idx) {
  if (snapshotHistory === null) snapshotHistory = moveHistory.slice();
  replayIndex = clamp(idx, 0, snapshotHistory.length);
  // rebuild board
  boardState = createEmptyBoard(BOARD_SIZE);
  moveHistory = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = pointRefs[r][c];
      p.classList.remove("occupied","last-move","winning");
      p.style.removeProperty("--stone-stack");
      p.replaceChildren();
    }
  }
  for (let i = 0; i < replayIndex; i++) {
    const m = snapshotHistory[i];
    boardState[m.row][m.col] = m.color;
    placeStone(m.row, m.col, m.color, false);
  }
  if (replayIndex > 0) {
    const last = snapshotHistory[replayIndex - 1];
    setLastMove(last.row, last.col);
  } else {
    setLastMove(null, null);
  }
  refreshReplayUi();
  if (replayIndex === snapshotHistory.length) {
    moveHistory = snapshotHistory.slice();
    snapshotHistory = null;
    replayIndex = null;
  }
}
function refreshReplayUi() {
  const total = (snapshotHistory || moveHistory).length;
  const cur = replayIndex == null ? total : replayIndex;
  $("replayPos").textContent = total ? `${cur}/${total}` : "--/--";
}

/* ---------- 19. 殘局解謎 ----------
   題庫 = puzzles.js(scripts/gen-puzzles.mjs 產生;tests/puzzles.test.mjs 每次 npm test 逐題重證)。
   判定 = puzzle-solver.js —— 與生成/測試同一支,瀏覽器端即時算「對手最頑強的防守」與「你還救不救得回來」。
   一題的流程:
     攻擊題(vcf / vct):你 = 先走方,剩 target 步。每一步後對手用 bestDefence 走最能撐的一手;
       走錯(對手回應後,剩下步數內已無必勝)→ 立刻判失敗、盤面留著給你看、可重試;步數用完沒成五 → 失敗。
     守備題(defend):你 = 守方,只有一手。走對(對手在 target+2 步內不再有連續衝四)→ 過;
       走錯 → 對手把連殺演給你看(你仍可回應擋),結束後可重試。
   星等:一次過且沒提示 ⭐⭐⭐ / 重試一次或用過提示 ⭐⭐ / 其餘 ⭐;只記最佳(localStorage gomoku.puzzles)。
   ★ 這一節不放 module 層的 const:init 段在檔案前面就會呼叫 buildPuzzleList(),
     這裡的 const 那時還在 TDZ(見檔頭「這些必須在 top-level 就 hoist 完成」那段註解)。 */
function puzzleTitle(p) {
  const who = p.turn === "black" ? "黑先" : "白先";
  if (p.kind === "defend") return `${who}・守住 ${p.target} 步連殺`;
  if (p.target === 1) return `${who}・一手成五`;
  if (p.target === 2) return `${who}・做出活四／雙四`;
  return `${who}・${p.target} 步${p.kind === "vcf" ? "連殺" : "必勝"}`;
}
function puzzleTask(p) {
  const you = playerLabel(p.turn);
  if (p.kind === "defend") return `對手下一手起有 ${p.target} 步連續衝四必勝。${you}${p.firstCount > 1 ? "只有兩個點" : "只有一個點"}擋得住——找出它（一手定勝負）。`;
  if (p.target === 1) return `${you}已有四，找出成五的那一點。`;
  if (p.kind === "vcf") return `${you}連續衝四、不給對手空手，${p.target} 步內成五（含最後一手）。對手會全力防守。`;
  return `${you}用活三與衝四交錯進攻，${p.target} 步內成五。對手會反衝四，注意順序。`;
}

function loadPuzzleProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem("gomoku.puzzles") || "{}");
    if (raw && raw.best && typeof raw.best === "object") puzzleBest = raw.best;
    if (Number.isInteger(raw.last) && raw.last >= 0 && raw.last < PUZZLES.length) puzzleLastIdx = raw.last;
  } catch { puzzleBest = {}; }
}
function savePuzzleProgress() {
  try { localStorage.setItem("gomoku.puzzles", JSON.stringify({ best: puzzleBest, last: puzzleLastIdx })); } catch {}
}
function puzzleSolvedCount() { return PUZZLES.filter(p => puzzleBest[p.id]).length; }

function buildPuzzleList() {
  const sel = $("puzzleSelect");
  const keep = sel.value;
  sel.innerHTML = "";
  for (const t of PUZZLE_TIERS) {
    const inTier = PUZZLES.filter(p => p.tier === t.tier);
    if (!inTier.length) continue;
    const g = document.createElement("optgroup");
    const done = inTier.filter(p => puzzleBest[p.id]).length;
    g.label = `${t.name} ${t.stars}（${done}/${inTier.length}）`;
    PUZZLES.forEach((p, i) => {
      if (p.tier !== t.tier) return;
      const o = document.createElement("option");
      o.value = String(i);
      const best = puzzleBest[p.id];
      o.textContent = `${best ? "✅" : "▫"} ${i + 1}. ${puzzleTitle(p)}（${p.size}路）${best ? " " + "⭐".repeat(best) : ""}`;
      g.appendChild(o);
    });
    sel.appendChild(g);
  }
  const want = keep !== "" ? keep : String(puzzleLastIdx);
  sel.value = sel.querySelector(`option[value="${want}"]`) ? want : "0";
  refreshPuzzleProgress();
}
function refreshPuzzleProgress() {
  const el = $("puzzleProgress");
  if (!el) return;
  const stars = Object.values(puzzleBest).reduce((a, b) => a + (Number(b) || 0), 0);
  el.textContent = `已解 ${puzzleSolvedCount()}/${PUZZLES.length} 題・累計 ⭐ ${stars}`;
}

function loadPuzzle(idx, { retry = false } = {}) {
  const p = PUZZLES[idx];
  if (!p) return;
  clearTimeout(aiTimer);
  setAiThinking(false);
  const prev = puzzleRun;
  const sameAgain = retry && prev && prev.idx === idx;
  currentPuzzle = idx;
  if (mode !== "daily") {            // 每日模式不動練功房的「上次那題」與下拉選單
    puzzleLastIdx = idx;
    savePuzzleProgress();
    $("puzzleSelect").value = String(idx);
  }
  boardSizeSelect.value = String(p.size);
  setBoardSize(p.size);                 // 清盤 + 重建交點
  for (const [color, r, c] of p.setup) {
    boardState[r][c] = color;
    placeStone(r, c, color, false);
  }
  moveHistory = [];                     // 解謎不計入歷史(悔棋在解謎裡 = 重試)
  redoStack = [];
  replayIndex = null;
  winningCells = [];
  setLastMove(null, null);
  currentPlayer = p.turn;
  gameOver = false;
  puzzleRun = {
    idx,
    movesLeft: p.target,
    attempts: sameAgain ? prev.attempts + (prev.moved ? 1 : 0) : 0,   // 還沒動就重來不算一次
    hintUsed: sameAgain ? prev.hintUsed : false,
    moved: false,
    result: null,
    demo: false,
  };
  const els = puzzleEls();
  els.hint.className = "hint";
  els.hint.textContent = puzzleTask(p);
  const best = mode === "daily" ? (dailyToday().solved[p.id] || 0) : (puzzleBest[p.id] || 0);
  els.stars.textContent = best ? `最佳 ${"⭐".repeat(best)}` : "";
  refreshPuzzleStatus();
  refreshDailyLine();
  refreshReplayUi();
}

/** 解謎與每日各有自己的一組文字元素(兩個面板);流程共用,只差寫到哪裡 */
function puzzleEls() {
  return mode === "daily"
    ? { hint: $("dailyHint"), stars: $("dailyStars") }
    : { hint: $("puzzleHint"), stars: $("puzzleStars") };
}
function isPuzzleMode() { return mode === "puzzle" || mode === "daily"; }

function refreshPuzzleStatus() {
  const p = PUZZLES[currentPuzzle];
  if (!p || !puzzleRun) return;
  const t = PUZZLE_TIERS.find(x => x.tier === p.tier);
  const head = (mode === "daily" && dailyState)
    ? `📅 每日 第 ${dailyState.pos + 1}/${dailyState.set.length}「${dailyState.set[dailyState.pos].label}」`
    : `解謎 ${currentPuzzle + 1}/${PUZZLES.length}（${t ? t.name : ""}）`;
  if (puzzleRun.result === "solved") updateStatus(`${head} ✅ 解出！`);
  else if (puzzleRun.result === "failed") updateStatus(puzzleRun.demo && !gameOver ? `${head} ❌ 對手示範連殺中…` : `${head} ❌ 失敗，按「開始 / 重試」`);
  else if (p.kind === "defend") updateStatus(`${head} ${playerLabel(p.turn)}守備・一手定勝負`);
  else updateStatus(`${head} ${playerLabel(p.turn)}進攻・剩 ${puzzleRun.movesLeft} 步`);
}

function puzzleFallbackMove(color) {
  // 你走了一手沒有威脅的棋,對手有空手:用對局引擎的評分挑最好的一步(決定性,不用會犯錯的難度檔)
  const cands = generateCandidateMoves(2).filter(m => !boardState[m.row][m.col]);
  let best = null, bestS = -Infinity;
  for (const c of cands) {
    const s = scoreMove(c.row, c.col, color);
    if (s > bestS) { bestS = s; best = c; }
  }
  return best ? [best.row, best.col] : null;
}

function handlePuzzleMove(row, col) {
  const p = PUZZLES[currentPuzzle];
  if (!p || !puzzleRun) return;
  if (boardState[row][col]) return;
  const you = p.turn;
  if (currentPlayer !== you) return;
  if (puzzleRun.result === "solved") return;
  if (puzzleRun.result === "failed" && !puzzleRun.demo) return;   // 失敗後盤面留著看,要按重試
  puzzleRun.moved = true;
  if (!commitMove(row, col, you)) return;

  if (p.kind === "defend") return handleDefendMove(p);

  puzzleRun.movesLeft -= 1;
  if (gameOver) {
    if (winningCells.length) return puzzleFinish("solved");
    return puzzleFinish("failed", "棋盤滿了。");
  }
  if (puzzleRun.movesLeft <= 0) {
    return puzzleFinish("failed", `步數用完了：${p.target} 步內沒有成五。`);
  }
  refreshPuzzleStatus();

  const foe = opp(you);
  setAiThinking(true);
  clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    setAiThinking(false);
    if (gameOver || !isPuzzleMode() || !puzzleRun || puzzleRun.idx !== currentPuzzle) return;
    let reply = null;
    try {
      const d = puzzleBestDefence(boardState, BOARD_SIZE, you, puzzleRun.movesLeft, { budget: 60000 });
      reply = d.move;
    } catch (e) { console.warn("[puzzle] bestDefence 失敗", e); }
    if (!reply) reply = puzzleFallbackMove(foe);
    if (!reply) return puzzleFinish("failed", "沒有空位了。");
    commitMove(reply[0], reply[1], foe);
    if (gameOver) return puzzleFinish("failed", "對手先成五了。");
    // 走錯的判定:對手回應後,剩下步數內已經沒有必勝 → 不必等步數用完
    // (預算用完 aborted 就不判,寧可讓你走完;「不知道」不能當「無解」)
    const chk = puzzleSolve(boardState, BOARD_SIZE, you, puzzleRun.movesLeft, { budget: 60000 });
    if (chk.depth == null && !chk.aborted) {
      return puzzleFinish("failed", `這一手不是最強。對手擋住後，剩 ${puzzleRun.movesLeft} 步已沒有必勝。`);
    }
    refreshPuzzleStatus();
  }, 380);
}

function handleDefendMove(p) {
  const foe = opp(p.turn);
  if (puzzleRun.demo) {                 // 失敗示範中:你擋、對手繼續衝
    if (!gameOver) scheduleDemoAttack(p);
    return;
  }
  if (gameOver) return puzzleFinish("solved");   // 直接成五(題目設計上不會,保險)
  // 對的守法 = 對手在 target+2 步內不再有連續衝四(與生成/測試同一個判準)
  const res = puzzleSolve(boardState, BOARD_SIZE, foe, p.target + 2, { vcfOnly: true, budget: 80000 });
  if (res.depth == null && !res.aborted) return puzzleFinish("solved");
  puzzleFinish("failed", `沒擋住！看對手怎麼連續衝四（你可以跟著擋，看它擋不擋得完）。正解只有${p.firstCount > 1 ? "兩個點" : "一個點"}。`, { keepPlaying: true });
  puzzleRun.demo = true;
  scheduleDemoAttack(p);
}
function scheduleDemoAttack(p) {
  const foe = opp(p.turn);
  setAiThinking(true);
  clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    setAiThinking(false);
    if (gameOver || !isPuzzleMode() || !puzzleRun || !puzzleRun.demo) return;
    const res = puzzleSolve(boardState, BOARD_SIZE, foe, p.target + 4, { vcfOnly: true, budget: 80000 });
    const m = res.move || puzzleFallbackMove(foe);
    if (!m) return;
    commitMove(m[0], m[1], foe);
    if (gameOver) {
      puzzleEls().hint.textContent = `❌ 對手成五了。按「${mode === "daily" ? "這題再來" : "開始 / 重試"}」再想一次——正解只有${p.firstCount > 1 ? "兩個點" : "一個點"}。`;
    }
    refreshPuzzleStatus();
  }, 420);
}

function puzzleFinish(result, msg, { keepPlaying = false } = {}) {
  const p = PUZZLES[currentPuzzle];
  if (!p || !puzzleRun) return;
  clearTimeout(aiTimer);
  setAiThinking(false);
  puzzleRun.result = result;
  const { hint: hintEl, stars: starsEl } = puzzleEls();
  if (result === "solved") {
    const { attempts, hintUsed } = puzzleRun;
    const stars = (attempts === 0 && !hintUsed) ? 3
      : ((attempts === 0 && hintUsed) || (attempts === 1 && !hintUsed)) ? 2 : 1;
    if (stars > (puzzleBest[p.id] || 0)) puzzleBest[p.id] = stars;   // 練功房的「最佳」也記(同一題)
    savePuzzleProgress();
    buildPuzzleList();
    starsEl.textContent = "⭐".repeat(stars) + "☆".repeat(3 - stars);
    hintEl.className = "hint ok";
    hintEl.textContent = `✅ 解出！${stars === 3 ? "一次過、沒用提示，滿星。" : stars === 2 ? "重試過一次或用了提示，兩星。" : "多次嘗試，一星。"} 按「下一題」繼續。`;
    unlockAchievement("puzzle_solved");
    if (puzzleSolvedCount() >= 10) unlockAchievement("puzzle_10");
    const masters = PUZZLES.filter(q => q.tier === 4);
    if (masters.length && masters.every(q => puzzleBest[q.id])) unlockAchievement("puzzle_master");
    if (mode === "daily") recordDailySolve(p, stars);
    gameOver = true;
    petGameOver("solved");   // 🐾
  } else {
    hintEl.className = "hint bad";
    hintEl.textContent = `❌ ${msg || "失敗"}`;
    petGameOver("failed");   // 🐾
    starsEl.textContent = "";
    if (!keepPlaying) gameOver = true;     // 鎖盤,留著看局面;重試才清
  }
  refreshPuzzleStatus();
}

function puzzleShowHint() {
  const p = PUZZLES[currentPuzzle];
  if (!p || !puzzleRun) { bubble("先選一題按「開始」"); return; }
  if (puzzleRun.result === "solved") return;
  if (puzzleRun.result === "failed") { bubble("先按「開始 / 重試」"); return; }
  if (currentPlayer !== p.turn || aiThinking) return;
  let m = null;
  if (p.kind === "defend") {
    m = moveHistory.length === 0 ? p.solution : null;
  } else {
    const res = puzzleSolve(boardState, BOARD_SIZE, p.turn, puzzleRun.movesLeft, { budget: 80000 });
    m = res.move;
  }
  if (!m) { bubble("💡 這個局面已經沒有必勝手了，建議重試"); return; }
  puzzleRun.hintUsed = true;
  const el = pointRefs[m[0]][m[1]];
  el.classList.add("hint-spot");
  setTimeout(() => el.classList.remove("hint-spot"), 2200);
  bubble(`💡 試試 ${coordLabel(m[0], m[1])}（用了提示，本題最多 ⭐⭐）`, 2800);
}

function nextPuzzle() {
  if (mode === "daily") return dailyNext();
  if (!PUZZLES.length) return;
  const start = currentPuzzle == null ? -1 : currentPuzzle;
  for (let k = 1; k <= PUZZLES.length; k++) {      // 先找後面第一個還沒解的
    const i = (start + k) % PUZZLES.length;
    if (!puzzleBest[PUZZLES[i].id]) return loadPuzzle(i);
  }
  loadPuzzle((start + 1) % PUZZLES.length);        // 全解完了就單純下一題
}

function sharePuzzleLink() {
  const idx = currentPuzzle ?? Number($("puzzleSelect").value || 0);
  const p = PUZZLES[idx];
  if (!p) return;
  const url = `${location.origin}${location.pathname}?puzzle=${encodeURIComponent(p.id)}`;
  const done = () => bubble(`🔗 已複製第 ${idx + 1} 題的連結`, 2600);
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => bubble(url, 8000));
  else bubble(url, 8000);
}

function enterPuzzleMode(idx) {
  mode = "puzzle";
  modeSelect.value = "puzzle";
  document.body.dataset.mode = "puzzle";
  loadPuzzle(idx);
}

/** 開機:網址 ?puzzle=<id> 直接開那一題(老師投影、全班同一題)、?daily 直接進今日挑戰;
 *  否則上次是解謎/每日模式就接著載題(不然會是空盤配「黑棋先手」) */
function bootstrapPuzzleMode() {
  loadDailyLog();
  refreshDailyLine();
  const params = new URLSearchParams(location.search);
  if (params.has("daily")) { enterDailyMode(); return; }
  const id = params.get("puzzle");
  const idx = id ? PUZZLES.findIndex(p => p.id === id) : -1;
  if (idx >= 0) {
    enterPuzzleMode(idx);
    const det = $("puzzleSelect").closest("details");
    if (det) det.open = true;
    return;
  }
  if (mode === "puzzle") loadPuzzle(Math.min(puzzleLastIdx, PUZZLES.length - 1));
  else if (mode === "daily") startDailyChallenge();
}

/* ---------- 20. 每日挑戰(每天一組 3 題,從殘局題庫抽) ----------
   daily-puzzle-kit §十一「兩層」:📅 每日一組(儀式:全世界同一組、全破才記一天)+ 🧩 練功房(第 19 節,無限)。
   今天這一組由 daily-picker.js 決定(本地日期 → FNV → 三段階梯各抽一題),沒有後端。
   解題流程完全共用第 19 節(handlePuzzleMove / puzzleFinish…),只差:題目來自 dailyState.set、
   結果記進 gomoku.daily(只留 60 天)、文字寫到 #dailyHint / #dailyStars / #dailyLine。
   2026-09-03 之前的每日挑戰是「日期種子開局 + 跟 hard AI 下一局、步數金銀銅」—— 那不是題,已拆掉。 */
function loadDailyLog() {
  try {
    const raw = JSON.parse(localStorage.getItem("gomoku.daily") || "{}");
    if (raw && raw.days && typeof raw.days === "object") dailyLog = { days: raw.days };
  } catch { dailyLog = { days: {} }; }
}
function saveDailyLog() {
  const keys = Object.keys(dailyLog.days).sort();
  while (keys.length > DAILY_KEEP_DAYS) delete dailyLog.days[keys.shift()];
  try { localStorage.setItem("gomoku.daily", JSON.stringify(dailyLog)); } catch {}
}
function dailyToday() {
  const key = dailyState ? dailyState.key : dailyKey();
  return dailyLog.days[key] || (dailyLog.days[key] = { solved: {}, clear: false });
}
function dailySolvedCount() {
  if (!dailyState) return 0;
  const d = dailyLog.days[dailyState.key];
  return d ? dailyState.set.filter(s => d.solved[s.id]).length : 0;
}
/** 連續全破天數:今天破了從今天數,今天還沒破就從昨天往前數(今天還有機會接上) */
function dailyStreak() {
  let key = dailyKey();
  if (!(dailyLog.days[key] && dailyLog.days[key].clear)) key = shiftKey(key, -1);
  let n = 0;
  while (dailyLog.days[key] && dailyLog.days[key].clear) { n++; key = shiftKey(key, -1); }
  return n;
}
function refreshDailyLine() {
  const el = $("dailyLine");
  if (!el) return;
  const key = dailyKey();
  const set = dailyState && dailyState.key === key ? dailyState.set : pickDailySet(PUZZLES, key);
  const d = dailyLog.days[key];
  const k = d ? set.filter(s => d.solved[s.id]).length : 0;
  const streak = dailyStreak();
  el.textContent = `📅 ${key}・今天已解 ${k}/${set.length}${d && d.clear ? "・今天破了 🎉" : ""}${streak ? `・連續 ${streak} 天` : ""}`;
}

function startDailyChallenge() {
  const key = dailyKey();
  dailyState = { key, set: pickDailySet(PUZZLES, key), pos: 0 };
  if (!dailyState.set.length) { updateStatus("題庫是空的"); return; }
  const today = dailyToday();
  const firstOpen = dailyState.set.findIndex(s => !today.solved[s.id]);
  dailyState.pos = firstOpen >= 0 ? firstOpen : 0;
  loadPuzzle(dailyState.set[dailyState.pos].index);
  if (firstOpen < 0) bubble("今天三題都破了 🎉 明天有新的一組", 3000);
}
function dailyNext() {
  if (!dailyState) return startDailyChallenge();
  const today = dailyToday();
  const n = dailyState.set.length;
  for (let k = 1; k <= n; k++) {          // 先找下一個還沒解的(跳過不算破,可以回來)
    const i = (dailyState.pos + k) % n;
    if (!today.solved[dailyState.set[i].id]) { dailyState.pos = i; return loadPuzzle(dailyState.set[i].index); }
  }
  bubble("今天三題都破了 🎉 明天有新的一組", 3000);
  dailyState.pos = (dailyState.pos + 1) % n;
  loadPuzzle(dailyState.set[dailyState.pos].index);
}
function dailyRetry() {
  if (!dailyState) return startDailyChallenge();
  loadPuzzle(dailyState.set[dailyState.pos].index, { retry: true });
}
/** 只有贏才記、同一題一天只記最佳;三題全破 → clear(streak 只看 clear) */
function recordDailySolve(p, stars) {
  if (!dailyState) return;
  const today = dailyToday();
  if (stars > (today.solved[p.id] || 0)) today.solved[p.id] = stars;
  const allDone = dailyState.set.every(s => today.solved[s.id]);
  if (allDone && !today.clear) {
    today.clear = true;
    bubble("🎉 今天三題全破！明天有新的一組", 3200);
    if (dailyState.set.every(s => today.solved[s.id] === 3)) unlockAchievement("daily_gold");
  }
  saveDailyLog();
  if (dailyStreak() >= 7) unlockAchievement("daily_streak7");
  refreshDailyLine();
}
function enterDailyMode() {
  mode = "daily";
  modeSelect.value = "daily";
  document.body.dataset.mode = "daily";
  startDailyChallenge();
  const det = $("dailyLine").closest("details");
  if (det) det.open = true;
}

/* ---------- 21. 線上對戰 (PeerJS) ---------- */
function ensurePeerLib() {
  return typeof window.Peer !== "undefined";
}
function startHosting() {
  if (!ensurePeerLib()) return setOnlineStatus("PeerJS 載入失敗");
  if (onlinePeer) onlinePeer.destroy();
  onlinePeer = new Peer();
  onlinePeer.on("open", id => {
    setOnlineStatus(`房號：${id}（複製給朋友）`);
    navigator.clipboard?.writeText(id).catch(() => {});
    onlineColor = "black";
  });
  onlinePeer.on("connection", conn => attachOnlineConn(conn, "host"));
  onlinePeer.on("error", e => setOnlineStatus(`PeerJS 錯誤：${e.type}`));
}
function joinRoom(code) {
  if (!ensurePeerLib()) return setOnlineStatus("PeerJS 載入失敗");
  if (!code) return setOnlineStatus("請輸入房號");
  if (onlinePeer) onlinePeer.destroy();
  onlinePeer = new Peer();
  onlinePeer.on("open", () => {
    const conn = onlinePeer.connect(code);
    attachOnlineConn(conn, "guest");
    onlineColor = "white";
    setOnlineStatus("連線中...");
  });
  onlinePeer.on("error", e => setOnlineStatus(`PeerJS 錯誤：${e.type}`));
}
function attachOnlineConn(conn, role) {
  onlineConn = conn;
  conn.on("open", () => {
    setOnlineStatus(`已連線（你是${onlineColor === "black" ? "黑" : "白"}棋）`);
    mode = "online";
    modeSelect.value = "online";
    document.body.dataset.mode = "online";
    resetGame();
  });
  conn.on("data", data => {
    if (data.type === "move") {
      commitMove(data.row, data.col, data.color);
    } else if (data.type === "reset") {
      resetGame();
    }
  });
  conn.on("close", () => setOnlineStatus("對手已離線"));
  conn.on("error", () => setOnlineStatus("連線錯誤"));
}
function handleOnlineHumanMove(row, col) {
  if (!onlineConn || !onlineColor) return;
  if (currentPlayer !== onlineColor) return;
  if (!commitMove(row, col, onlineColor)) return;
  onlineConn.send({ type:"move", row, col, color: onlineColor });
}
function setOnlineStatus(msg) {
  $("onlineStatus").textContent = msg;
}

/* ---------- 22. 視角 / 自動旋轉 ---------- */
function applyRotation() {
  rotation.zoom = clamp(rotation.zoom, Number(zoomRange.min), Number(zoomRange.max));
  board3d.style.transform =
    `rotateX(${rotation.pitch}deg) rotateY(${rotation.yaw}deg) scale(${rotation.zoom})`;
}
function refreshZoomLimit() {
  const mobile = window.matchMedia("(max-width: 980px)").matches;
  const min = mobile ? 0.78 : 0.65;
  const max = mobile ? 1.00 : 1.45;
  zoomRange.min = String(min);
  zoomRange.max = String(max);
  const nextZoom = clamp(rotation.zoom, min, max);
  if (rotation.zoom !== nextZoom) {
    rotation.zoom = nextZoom;
    syncControls();
  }
}
function syncControls() {
  yawRange.value = normalizeAngle(rotation.yaw).toFixed(1);
  pitchRange.value = rotation.pitch.toFixed(1);
  zoomRange.value = rotation.zoom.toFixed(2);
}
function startAutoRotateLoop() {
  const tick = () => {
    if (rotation.autoSpin && !dragState.active) {
      rotation.yaw = normalizeAngle(rotation.yaw + 0.35);
      yawRange.value = rotation.yaw.toFixed(1);
      applyRotation();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
/* 🎥 重置視角(2026-09-14 使用者拍板「五子棋補一顆重置視角」)。
   和四顆預設的差別:預設是「換一個角度」,這顆是「回到開場」—— 開場就是 rotation 的初值(正視 0/0、zoom 1.0),
   所以直接回初值,不另外抄一份數字(抄第二份的那天兩邊就會漂)。自動旋轉也關掉:重置完還在轉等於沒重置。
   全螢幕工具列的「🎥 視角」是代按這顆(data-proxy),不自己實作第二份。 */
/* VIEW_HOME / VIEW_HOME_3D 宣告在第 2 節(開機就用到,放這裡會 TDZ) */
function viewHome() {
  if (viewMode !== "3d") return VIEW_HOME;
  const mobile = window.matchMedia("(max-width: 980px)").matches;
  return mobile ? { ...VIEW_HOME_3D, zoom: 0.92 } : VIEW_HOME_3D;
}
function resetView() {
  rotation.autoSpin = false;
  if (autoSpinInput) autoSpinInput.checked = false;
  Object.assign(rotation, viewHome());
  syncControls();
  applyRotation();
}
/* 🧊 3D 立體 / 2D 平面 —— 一顆鈕來回切(#viewModeBtn;全螢幕工具列的「🧊 3D/2D」代按它)。
   2D:body.view2d(CSS 拿掉透視與盤身側面)、yaw/pitch/自動旋轉停用、拖曳旋轉不理;
   四顆視角預設在 2D 按了會自動切回 3D(預設本來就是「換一個角度」)。
   換模式一律回該模式的開場角度:免得 2D 帶著 3D 的斜角被壓成扁的、或 3D 開場還是正視看不出立體。 */
function applyViewMode() {
  const is3d = viewMode === "3d";
  document.body.classList.toggle("view2d", !is3d);
  document.body.classList.toggle("view3d", is3d);
  for (const el of [yawRange, pitchRange, autoSpinInput]) if (el) el.disabled = !is3d;
  const btn = $("viewModeBtn");
  if (btn) btn.setAttribute("aria-pressed", String(is3d));
  const lab = $("viewModeLabel");
  if (lab) lab.textContent = is3d ? "🧊 3D 立體" : "▦ 2D 平面";
  const hint = $("viewModeHint");
  if (hint) hint.textContent = is3d ? "點一下換 2D 平面" : "點一下換 3D 立體";
  resetView();
}
function setViewMode(next) {
  viewMode = next === "2d" ? "2d" : "3d";
  applyViewMode();
  saveSettings();
}
function applyViewPreset(name) {
  if (viewMode !== "3d") setViewMode("3d");   // 預設是 3D 的角度:在 2D 按就先切回 3D
  const p = {
    flat:  { yaw: 0,   pitch: 0,   zoom: 1.0 },
    slant: { yaw: 24,  pitch: 38,  zoom: 1.05 },
    top:   { yaw: 0,   pitch: 80,  zoom: 1.0 },
    fpv:   { yaw: 12,  pitch: 65,  zoom: 1.25 },
  }[name];
  if (!p) return;
  Object.assign(rotation, p);
  syncControls();
  applyRotation();
}

/* ---------- 23. 天氣 / 撒花 ---------- */

function startWeatherLoop() {
  if (weatherStarted) return;
  weatherStarted = true;
  resizeCanvases();
  window.addEventListener("resize", resizeCanvases);
  const tick = () => {
    drawWeather();
    drawConfetti();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function resizeCanvases() {
  for (const cv of [weatherCanvas, confettiCanvas]) {
    cv.width = cv.clientWidth * devicePixelRatio;
    cv.height = cv.clientHeight * devicePixelRatio;
  }
}
function spawnWeather() {
  weatherParticles = [];
  const kind = document.body.dataset.weather;
  if (kind === "none") return;
  const W = weatherCanvas.width, H = weatherCanvas.height;
  const count = kind === "stars" ? 80 : 90;
  for (let i = 0; i < count; i++) {
    weatherParticles.push({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * (kind === "rain" ? 0.5 : 1.2),
      vy: (kind === "rain" ? 7 : kind === "stars" ? 0 : 1.5) + Math.random() * 1.5,
      r: kind === "rain" ? 1 : kind === "stars" ? 1 + Math.random()*2 : 2 + Math.random()*4,
      a: Math.random() * Math.PI * 2,
      tw: Math.random() * 0.04 + 0.01,
    });
  }
}
function drawWeather() {
  const ctx = weatherCanvas.getContext("2d");
  ctx.clearRect(0, 0, weatherCanvas.width, weatherCanvas.height);
  const kind = document.body.dataset.weather;
  if (kind === "none") return;
  const W = weatherCanvas.width, H = weatherCanvas.height;
  for (const p of weatherParticles) {
    p.x += p.vx; p.y += p.vy; p.a += 0.03;
    if (p.y > H + 10) { p.y = -10; p.x = Math.random() * W; }
    if (p.x > W + 10) p.x = -10;
    if (p.x < -10) p.x = W + 10;
    if (kind === "snow") {
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === "rain") {
      ctx.strokeStyle = "rgba(180,210,255,0.55)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + 1, p.y + 8);
      ctx.stroke();
    } else if (kind === "sakura") {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.fillStyle = "rgba(255,180,200,0.9)";
      ctx.beginPath();
      ctx.ellipse(0, 0, p.r, p.r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (kind === "stars") {
      const tw = 0.5 + 0.5 * Math.sin(p.a);
      ctx.fillStyle = `rgba(255,255,200,${0.4 + 0.5 * tw})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function burstConfetti() {
  resizeCanvases();
  const W = confettiCanvas.width, H = confettiCanvas.height;
  confettiParticles = [];
  const colors = ["#ff5e5e","#ffd24c","#5cd6a3","#5da7ff","#c97aff","#ff97c4"];
  for (let i = 0; i < 140; i++) {
    confettiParticles.push({
      x: W / 2,
      y: H / 2,
      vx: (Math.random() - 0.5) * 14,
      vy: (Math.random() - 0.9) * 14,
      g: 0.35,
      a: Math.random() * Math.PI * 2,
      va: (Math.random() - 0.5) * 0.3,
      size: 4 + Math.random() * 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 120,
    });
  }
}
function drawConfetti() {
  const ctx = confettiCanvas.getContext("2d");
  ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  if (confettiParticles.length === 0) return;
  const remain = [];
  for (const p of confettiParticles) {
    p.vy += p.g;
    p.x += p.vx; p.y += p.vy;
    p.a += p.va;
    p.life--;
    if (p.life > 0) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.45);
      ctx.restore();
      remain.push(p);
    }
  }
  confettiParticles = remain;
}

/* ---------- 24. 事件綁定 ---------- */
function attachEvents() {
  /* ⏸ 暫停:鈕、蓋版上的繼續、鍵盤 P(Esc 只在暫停中才接手 —— 不然會跟 dialog 的關閉搶) */
  if (pauseBtn) pauseBtn.addEventListener("click", togglePause);
  if (pauseResumeBtn) pauseResumeBtn.addEventListener("click", () => setPaused(false));
  document.addEventListener("keydown", (e) => {
    if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;   // 在輸入框裡打 p 不該暫停
    if (document.querySelector("dialog[open]")) return;
    const k = (e.key || "").toLowerCase();
    if (k === "p" || (k === "escape" && paused)) { e.preventDefault(); togglePause(); }
  });
  if (aiVoiceToggle) aiVoiceToggle.addEventListener("change", () => {
    aiVoiceOn = aiVoiceToggle.checked;
    saveSettings();
    bubble(aiVoiceOn ? "🤖 電腦旁白:開" : "🤖 電腦旁白:關", 1400);
  });
  // 模式
  modeSelect.addEventListener("change", () => {
    mode = modeSelect.value;
    document.body.dataset.mode = mode;
    clearPause();   // ⏸ 換模式(尤其換到線上)先把暫停清掉,免得留一個關不掉的蓋版
    saveSettings();
    if (mode === "puzzle") {
      const idx = Number($("puzzleSelect").value || 0);
      loadPuzzle(idx);
    } else if (mode === "daily") {
      resetGame();
    } else {
      resetGame();
    }
  });

  document.querySelectorAll('input[name="playerColor"]').forEach(r => {
    r.addEventListener("change", () => {
      colorChoice = r.value;
      saveSettings();
      if (mode === "pve") resetGame();
    });
  });

  boardSizeSelect.addEventListener("change", () => {
    setBoardSize(Number(boardSizeSelect.value));
    saveSettings();
    resetGame();
  });

  forbiddenToggle.addEventListener("change", () => {
    forbiddenOn = forbiddenToggle.checked;
    saveSettings();
  });

  // 🧑‍🤝‍🧑 接力玩法(只服務本機雙人):開關與每隊人數,改了馬上重算那一行提示(位子永遠從 moveHistory 當場算)
  if (relayToggle) relayToggle.addEventListener("change", () => {
    relayOn = relayToggle.checked;
    saveSettings();
    updateRelayStatus();
  });
  if (relayTeamSizeSelect) relayTeamSizeSelect.addEventListener("change", () => {
    relayTeamSize = clampTeamSize(relayTeamSizeSelect.value);
    relayTeamSizeSelect.value = String(relayTeamSize);
    saveSettings();
    updateRelayStatus();
  });

  timerModeSelect.addEventListener("change", () => {
    perMoveSeconds = Number(timerModeSelect.value);
    saveSettings();
    if (perMoveSeconds > 0) startTimer(); else stopTimer();
  });

  // 操作按鈕
  $("resetBtn").addEventListener("click", () => resetGame());
  if (resumeBtn) resumeBtn.addEventListener("click", resumeSession);
  $("undoBtn").addEventListener("click", undoMove);
  $("redoBtn").addEventListener("click", redoMove);
  $("hintBtn").addEventListener("click", showHint);

  // AI 等級
  aiLevelInput.addEventListener("change", () => {
    saveSettings();
    if (aiThinking) updateStatus(`電腦切換為「${AI_LEVELS[aiLevelInput.value].label}」`);
  });

  // 視角
  yawRange.addEventListener("input", () => { rotation.yaw = +yawRange.value; applyRotation(); });
  pitchRange.addEventListener("input", () => { rotation.pitch = +pitchRange.value; applyRotation(); });
  zoomRange.addEventListener("input", () => { rotation.zoom = +zoomRange.value; applyRotation(); });
  autoSpinInput.addEventListener("change", () => { rotation.autoSpin = autoSpinInput.checked; });
  document.querySelectorAll(".preset[data-preset]").forEach(b => {
    b.addEventListener("click", () => applyViewPreset(b.dataset.preset));
  });
  const resetViewBtn = $("resetViewBtn");
  if (resetViewBtn) resetViewBtn.addEventListener("click", resetView);
  const viewModeBtn = $("viewModeBtn");   // 🧊 3D/2D 來回切
  if (viewModeBtn) viewModeBtn.addEventListener("click", () => setViewMode(viewMode === "3d" ? "2d" : "3d"));

  // 外觀
  themeSelect.addEventListener("change", () => {
    document.body.dataset.theme = themeSelect.value;
    saveSettings();
  });
  skinSelect.addEventListener("change", () => {
    document.body.dataset.skin = skinSelect.value;
    saveSettings();
  });
  weatherSelect.addEventListener("change", () => {
    document.body.dataset.weather = weatherSelect.value;
    saveSettings();
    spawnWeather();
  });
  soundToggle.addEventListener("change", () => {
    soundOn = soundToggle.checked;
    saveSettings();
    if (soundOn) ensureAudio();
  });

  // 戰績
  $("resetStatsBtn").addEventListener("click", () => {
    if (!confirm("確定清除所有戰績與成就？")) return;
    stats = { black:0, white:0, draw:0, streak:0, lastWinner:null, sizesPlayed:[], achievements:[] };
    saveStats();
  });

  // 棋譜
  $("exportBtn").addEventListener("click", exportGame);
  $("shareBtn").addEventListener("click", shareCurrent);
  $("importBtn").addEventListener("click", () => $("importDialog").showModal());
  $("importConfirm").addEventListener("click", () => {
    importGameFromText($("importText").value);
    $("importDialog").close();
  });

  // 回放
  $("replayPrev").addEventListener("click", () => {
    if (snapshotHistory === null) snapshotHistory = moveHistory.slice();
    enterReplay((replayIndex == null ? snapshotHistory.length : replayIndex) - 1);
  });
  $("replayNext").addEventListener("click", () => {
    if (snapshotHistory === null) snapshotHistory = moveHistory.slice();
    enterReplay((replayIndex == null ? snapshotHistory.length : replayIndex) + 1);
  });

  // 解謎
  $("puzzleStart").addEventListener("click", () => {
    const idx = Number($("puzzleSelect").value || 0);
    if (mode !== "puzzle") { enterPuzzleMode(idx); saveSettings(); return; }
    loadPuzzle(idx, { retry: currentPuzzle === idx });
  });
  $("puzzleNext").addEventListener("click", () => {
    if (mode !== "puzzle") { enterPuzzleMode(Number($("puzzleSelect").value || 0)); saveSettings(); return; }
    nextPuzzle();
  });
  $("puzzleHintBtn").addEventListener("click", () => {
    if (mode !== "puzzle") { bubble("先按「開始」進入解謎"); return; }
    puzzleShowHint();
  });
  $("puzzleShare").addEventListener("click", sharePuzzleLink);
  $("puzzleSelect").addEventListener("change", () => {
    if (mode === "puzzle") loadPuzzle(Number($("puzzleSelect").value || 0));
  });

  // 每日挑戰
  $("dailyStart").addEventListener("click", () => { enterDailyMode(); saveSettings(); });
  $("dailyNext").addEventListener("click", () => { if (mode !== "daily") { enterDailyMode(); saveSettings(); return; } dailyNext(); });
  $("dailyRetry").addEventListener("click", () => { if (mode !== "daily") { enterDailyMode(); saveSettings(); return; } dailyRetry(); });
  $("dailyHintBtn").addEventListener("click", () => {
    if (mode !== "daily") { bubble("先按「今日挑戰」"); return; }
    puzzleShowHint();
  });

  // 線上
  $("hostBtn").addEventListener("click", startHosting);
  $("joinBtn").addEventListener("click", () => joinRoom($("joinCode").value.trim()));

  // 安裝
  $("installBtn").addEventListener("click", handleInstallClick);

  // 拖曳旋轉（延後觸發：要移動 5px 以上才視為拖曳）
  scene.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    if (viewMode === "2d") return;   // 🧊 2D 平面不能轉(沒透視的板子被 rotateX 只會壓成扁的;和 3D 象棋對局場一樣兩套控制不打架)
    if (e.target.closest(".intersection")) return;
    dragState.active = false; // 還未確定要拖
    dragState.pending = true;
    dragState.pointerId = e.pointerId;
    dragState.startX = e.clientX;
    dragState.startY = e.clientY;
    dragState.startYaw = rotation.yaw;
    dragState.startPitch = rotation.pitch;
  });
  scene.addEventListener("pointermove", (e) => {
    if (e.pointerId !== dragState.pointerId) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (dragState.pending) {
      if (Math.abs(dx) + Math.abs(dy) < 5) return;
      dragState.pending = false;
      dragState.active = true;
      board3d.classList.add("is-dragging");
      try { scene.setPointerCapture(e.pointerId); } catch {}
    }
    if (!dragState.active) return;
    rotation.yaw = normalizeAngle(dragState.startYaw + dx * 0.45);
    rotation.pitch = clamp(dragState.startPitch - dy * 0.35, -80, 80);
    syncControls();
    applyRotation();
  });
  scene.addEventListener("pointerup", endDrag);
  scene.addEventListener("pointercancel", endDrag);
  scene.addEventListener("wheel", (e) => {
    e.preventDefault();
    rotation.zoom = clamp(rotation.zoom - e.deltaY * 0.0009, Number(zoomRange.min), Number(zoomRange.max));
    syncControls();
    applyRotation();
  }, { passive: false });
  window.addEventListener("resize", () => {
    refreshZoomLimit();
    applyRotation();
  });
  scene.addEventListener("contextmenu", e => e.preventDefault());

  // 第一次點擊解鎖音訊
  document.addEventListener("pointerdown", ensureAudio, { once: true });

  spawnWeather();
}
function endDrag(e) {
  if (e.pointerId !== dragState.pointerId) return;
  dragState.active = false;
  dragState.pending = false;
  dragState.pointerId = null;
  board3d.classList.remove("is-dragging");
  try { if (scene.hasPointerCapture(e.pointerId)) scene.releasePointerCapture(e.pointerId); } catch {}
}

/* ---------- 25. PWA / 安裝 ---------- */
function initPwa() {
  refreshInstallUi();
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    refreshInstallUi();
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    refreshInstallUi("已安裝完成。");
  });
  if (!("serviceWorker" in navigator)) {
    refreshInstallUi("瀏覽器不支援離線安裝。");
    return;
  }
  if (location.protocol === "file:") {
    refreshInstallUi("請改用本機伺服器或 HTTPS 開啟。");
    return;
  }
  navigator.serviceWorker.register("./service-worker.js").catch(() => {
    refreshInstallUi("安裝功能初始化失敗。");
  });
}
function refreshInstallUi(message) {
  const installBtn = $("installBtn");
  const installHelp = $("installHelp");
  const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (standalone) {
    installBtn.hidden = true;
    installHelp.textContent = message ?? "已以 APP 模式開啟。";
    return;
  }
  installBtn.hidden = false;
  if (deferredInstallPrompt) {
    installBtn.disabled = false;
    installHelp.textContent = message ?? "可安裝至主畫面。";
  } else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
    installBtn.disabled = false;
    installHelp.textContent = message ?? "iOS 請按瀏覽器分享 → 加入主畫面。";
  } else {
    installBtn.disabled = true;
    installHelp.textContent = message ?? "瀏覽器尚未提供安裝提示。";
  }
}
async function handleInstallClick() {
  if (deferredInstallPrompt) {
    const e = deferredInstallPrompt;
    deferredInstallPrompt = null;
    e.prompt();
    await e.userChoice;
    refreshInstallUi();
    return;
  }
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
    alert("iOS 安裝：Safari 分享按鈕 → 加入主畫面。");
  }
}

/* ---------- 26. Utils ---------- */
function createEmptyBoard(n) {
  return Array.from({ length: n }, () => Array(n).fill(null));
}
function ratioAtIndex(i) { return MARGIN_RATIO + CELL_RATIO * i; }
function toPercent(v) { return `${(v * 100).toFixed(6)}%`; }
function isOuter(i) { return i === 0 || i === BOARD_SIZE - 1; }
function clamp(v, mn, mx) { return Math.max(mn, Math.min(mx, v)); }
function normalizeAngle(a) { return ((a % 360) + 360) % 360; }
function isInside(r, c) { return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE; }
function opp(c) { return c === "black" ? "white" : "black"; }
function randomInt(mn, mx) { return Math.floor(Math.random() * (mx - mn + 1)) + mn; }
function playerLabel(color) {
  if (mode === "pve") {
    return color === humanColor ? `${color === "black" ? "黑" : "白"}棋（你）` : `${color === "black" ? "黑" : "白"}棋（電腦）`;
  }
  return color === "black" ? "黑棋" : "白棋";
}
/* ---------- 🐾 動物對手(2026-10-07,skill animal-opponent-kit 第八節:CSS 棋盤 = 透明 WebGL 小窗) ----------
   簡單 🐰 / 普通 🐱 / 困難 🐻 / 大師 🦉;殘局・每日 🦉;本機雙人・線上不坐。想棋托腮、你下出活三/四會「哇」、
   贏了跳、輸了低頭、你發呆 15 秒才說「該你了」(一回合最多兩句)。人聲 = gomoku3d 同一套預烤 mp3(voice/),絕無 Web Speech。
   dynamic import():three CDN 沒到(離線第一次開)⇒ pet 留 null,棋照下、零錯誤。純觀感,不碰規則與 AI。 */
function petKind() {
  if (isPuzzleMode()) return "owl";
  if (mode !== "pve") return null;
  return ({ easy: "rabbit", normal: "cat", hard: "bear", master: "owl" })[aiLevelInput.value] || "cat";
}
function youColor() {
  if (mode === "pve") return humanColor;
  if (isPuzzleMode()) { const p = PUZZLES[currentPuzzle]; return p ? p.turn : null; }
  return null;
}
async function initPet() {
  const canvas = $("petCanvas");
  if (!canvas || pet) return;
  try {
    const [{ Opponent }, { createVoice }] = await Promise.all([import("./js/opponent.js"), import("./js/voice.js")]);
    const voice = createVoice({ muted: () => !soundToggle.checked });
    pet = new Opponent({ canvas, wrap: $("scene"), board: $("board3d"), voice });
    window.__pet = { get pet() { return pet; }, syncPet };   // 🧪 scripts/smoke-pet.mjs 的掛勾
    const opts = document.querySelectorAll("#petRow .pet-opt");
    const paint = () => opts.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pet === pet.mode)));
    opts.forEach((b) => b.addEventListener("click", () => { pet.setMode(b.dataset.pet); paint(); syncPet(); }));
    paint();
    $("board3d").addEventListener("pointerdown", () => pet.noteInput());
    document.addEventListener("keydown", () => pet.noteInput());
    modeSelect.addEventListener("change", () => setTimeout(syncPet, 0));
    aiLevelInput.addEventListener("change", () => syncPet());
    if (gameOver) pet.endedFor = moveHistory;   // 開場接續的存檔已經下完:別一坐下就慶祝
    syncPet();
  } catch (e) {
    console.warn("[pet] 動物對手沒載起來(棋照下):", e && e.message);
    pet = null;
  }
}
/** 每次狀態列變(換手 / 開局 / 結束)叫一次:誰坐、等不等你 */
function syncPet() {
  if (!pet) return;
  pet.seat(petKind());
  document.body.classList.toggle("pet-on", pet.on);
  pet.waiting = !gameOver && !aiThinking && !tossing && !paused && replayIndex === null && currentPlayer === youColor();
}
/** commitMove 落子後:電腦下 ⇒ 放子手勢;你下出活三 / 四 ⇒「哇!好棋」 */
function petAfterMove(color) {
  if (!pet || !pet.kind || replaying) return;
  const you = youColor();
  if (!you) return;
  if (color !== you) { pet.react("place"); return; }
  if (!gameOver && lastShape && lastShape.color === color && (lastShape.fours > 0 || lastShape.liveThrees > 0)) pet.react("gasp", "wow");
}
/** 一局結束(finalizeGame / puzzleFinish)只反應一次 */
function petGameOver(result) {
  if (!pet || !pet.kind || replaying || pet.endedFor === moveHistory) return;
  pet.endedFor = moveHistory;
  if (result === "draw") pet.react("shrug", "draw", 300);
  else if (result === "petWin") pet.react("win", "win", 200);
  else if (result === "solved") pet.react("gasp", "wow", 200);    // 🦉 解出來了 ⇒「好棋!有兩下子」
  else if (result === "failed") pet.react("shrug", "again", 300); // 沒解開 ⇒「別急,再想一想」
  else pet.react("lose", "lose", 300);
}

function updateStatus(t) { statusEl.textContent = t; syncPet(); updateRelayStatus(); }

/* 🧑‍🤝‍🧑 接力玩法(本機雙人專用):多一行清楚的提示「輪到：黑隊 第 2 位」。
   只服務 mode === "pvp";位子由 relay.js 純函式從 moveHistory 當場算出(不是另存一份進度)
   ⇒ 悔棋 / 重做時這一行自動跟著對,不必另外寫同步程式。每次 updateStatus() 都會呼叫到這裡,
   涵蓋重新開始 / 換模式 / 落子換手 / 悔棋 / 重做 / 結束對局所有時機。 */
function updateRelayStatus() {
  if (!relayStatusEl) return;
  if (mode !== "pvp" || !relayOn || gameOver || replayIndex !== null) {
    relayStatusEl.hidden = true;
    statusEl.hidden = false;
    return;
  }
  const pos = relayPosition(moveHistory, currentPlayer, relayTeamSize);
  relayStatusEl.textContent = relayStatusText(currentPlayer, pos);
  relayStatusEl.hidden = false;
  // v34:上面那行「輪到 白棋玩家」跟這一行意思重複 ⇒ 只在它是「輪到…」時收掉;勝負、禁手這類訊息照常顯示
  statusEl.hidden = /^輪到/.test(statusEl.textContent);
}

/* ---------- 🏷 版本號徽章(艦隊鐵則⑦,0906;index.html 只放容器,邏輯在這) ----------
   問「正在控制本頁的 SW」拿版本 = 你手上真的在跑的那一版;頁面不寫死任何版號(不會漂;tests/vertag.test.mjs 釘死)。
   徽章 position:fixed 在右下角會蓋住按鈕的字(pointer-events:none 只讓點擊穿過去)⇒ 10 秒後淡出,想看就重整一次。
   硬重整(Ctrl+F5)的分頁不受 SW 管、問不到 → 誠實顯示退路;SW 換版接管時(controllerchange)會再問,自動換新。 */
(function appVerBadge() {
  const el = $("appVerBadge");
  if (!el) return;
  el.style.transition = "opacity .8s";
  setTimeout(() => { el.style.opacity = "0"; setTimeout(() => { el.style.display = "none"; }, 900); }, 10000);
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  let got = false;
  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data && e.data.type === "SW_VERSION") {
      got = true;
      const s = String(e.data.v), m = /-((?:v|nf)?\d+)$/.exec(s);
      el.textContent = `🏷️ 版本 ${m ? m[1] : s}（這台裝置實際執行中的版本）`;
    }
  });
  const ask = () => { const c = navigator.serviceWorker.controller; if (c) c.postMessage("GET_VERSION"); };
  navigator.serviceWorker.ready.then(ask).catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", ask);
  setTimeout(() => {
    if (got) return;
    if (!navigator.serviceWorker.controller) el.textContent = "🏷️ 版本 —（強制重新整理的分頁問不到；普通重整一次即顯示）";
    else { ask(); setTimeout(() => { if (!got) el.textContent = "🏷️ 版本 —（讀不到，重整一次即顯示）"; }, 1500); }
  }, 1600);
})();

/* ══════════ ⛶ 沉浸模式的浮動工具列(2026-09-08)══════════
   使用者 0908 實機退件:「手機上的全螢幕,不是真的全螢幕,還能看到一半的選單」。
   style.css 的 body.immersive 那一段現在把整片 .panel 藏掉了 ⇒ 提示/悔棋/重做/重新開始/暫停
   就沒地方按 ⇒ 補一條浮在上緣的小工具列(#immersiveHud,標記在 index.html)。
   ★ 這幾顆**只代按**原本那幾顆鈕(dispatch 一個真的 click),不自己實作第二份邏輯 ——
     自己實作的那一天就會和主程式分岔,而且不會有任何測試變紅。 */
(function immersiveHud() {
  try {
    const hud = $("immersiveHud");
    const out = $("immersiveStatus");
    const statusEl = $("status");
    if (!hud || !out || !statusEl) return;

    hud.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-proxy]");
      if (!btn) return;
      const src = document.getElementById(btn.dataset.proxy);
      if (src) src.click();
    });

    /* 🗂 可收起(2026-09-10,3D-Xiangqi 同款「▲ 收起」)——使用者:「浮層永遠佔著版面,
       收起式收起時棋盤看得更清楚」。⚠ localStorage 在 Safari 私密模式會丟例外,讀寫都要包起來。 */
    const foldBtn = $("immersiveFoldBtn");
    if (foldBtn) {
      const FOLD_KEY = "chess5-immersive-fold-v1";
      let folded = false;
      try { folded = localStorage.getItem(FOLD_KEY) === "1"; } catch (_) { /* 私密模式 */ }
      const applyFold = () => {
        hud.classList.toggle("folded", folded);
        foldBtn.setAttribute("aria-expanded", String(!folded));
        foldBtn.textContent = folded ? "▼" : "▲";
        foldBtn.title = folded ? "展開工具列" : "收起工具列(棋盤看得更清楚)";
      };
      applyFold();
      foldBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        folded = !folded;
        try { localStorage.setItem(FOLD_KEY, folded ? "1" : "0"); } catch (_) { /* 私密模式 */ }
        applyFold();
      });
    }

    /* 原鈕 disabled/hidden 的時候,代按鈕也要跟著暗掉 —— 不然按了沒反應,
       使用者會以為全螢幕壞了(而他是對的:那顆鈕在這個狀態本來就不能按)。
       ★★ 兩道防無限迴圈,兩道都要有(0908 實際炸過一次:整頁卡死,
          連 DOMContentLoaded 都不發,Playwright 開這一頁直接逾時、查了三輪才找到):
          ① 只有值**真的變了**才寫 —— 就算寫進去的是同一個字串,
             textContent = x 也算一次 mutation,觀察者會再被叫起來 ⇒ 無窮迴圈。
          ② 從工具列自己身上發出的 mutation 直接略過。 */
    function sync() {
      const btns = hud.querySelectorAll("button[data-proxy]");
      for (let i = 0; i < btns.length; i++) {
        const src = document.getElementById(btns[i].dataset.proxy);
        const want = !src || src.disabled || src.hidden;
        if (btns[i].disabled !== want) btns[i].disabled = want;
      }
      const txt = statusEl.textContent || "";
      if (out.textContent !== txt) out.textContent = txt;
    }
    sync();
    new MutationObserver((recs) => {
      for (let i = 0; i < recs.length; i++) {
        const t = recs[i].target;
        const n = t && t.nodeType === 1 ? t : (t ? t.parentNode : null);
        if (n && (hud.contains(n) || out === n || out.contains(n))) continue;
        sync();
        return;
      }
    }).observe(document.body, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ["disabled", "hidden", "aria-pressed"],
    });
  } catch (e) { /* 工具列壞掉不可以連遊戲一起拖下水 */ }
})();

initPet();   // 🐾 最後才載(dynamic import;three CDN 沒到就沒動物,棋照下)
