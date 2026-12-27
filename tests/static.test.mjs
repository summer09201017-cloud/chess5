import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("..", import.meta.url);
const rootPath = fileURLToPath(root);
const read = (path) => readFileSync(new URL(path, root), "utf8");

const index = read("index.html");
const manifest = JSON.parse(read("manifest.webmanifest"));
const serviceWorker = read("service-worker.js");
const readme = read("README.md");
const gitignore = read(".gitignore");
const style = read("style.css");
const script = read("script.js");

assert.match(index, /<title>3D 五子棋<\/title>/);
assert.match(index, /<script type="module" src="script\.js"><\/script>/);
assert.equal(manifest.name, "3D 五子棋");
assert.match(serviceWorker, /game-rules\.js/);
assert.match(serviceWorker, /gomoku-pwa-v34/);
// v34:開接力時,上面那行「輪到 X棋玩家」跟接力那行重複 ⇒ 收掉上面那行;不是「輪到…」的訊息(勝負、禁手)照常顯示;關接力要放回來
assert.match(script, /statusEl\.hidden = \/\^輪到\/\.test\(statusEl\.textContent\)/, "開接力時要收掉重複的「輪到…」那一行");
assert.match(script, /relayStatusEl\.hidden = true;\s*statusEl\.hidden = false;/, "沒開接力(或終局、回放)時,原本那一行一定要放回來");
assert.match(serviceWorker, /"\.\/dice-toss\.js"/, "🎲 dice-toss.js 是 script.js 的 import ⇒ 必須進 SW 快取");
// 0914 全艦隊:CF 把 /index.html 308 到 / ⇒ 名單/退路有 index.html 就會快取到 redirected 回應 ⇒ 裝成 App 開就 ERR_FAILED(3D-Chess 實錘)
assert.doesNotMatch(serviceWorker.replace(/^\s*\/\/.*$/gm, ""), /["'](\.\/|\/)?index\.html["']/, "service-worker.js 的名單 / 退路不得出現 index.html(只准 ./)");
assert.match(serviceWorker, /caches\.match\("\.\/"\)/, "離線導覽退路要退 ./");
assert.doesNotMatch(serviceWorker, /\.addAll\(/, "install 要逐一 add + catch,不用 addAll(一個檔抓不到就整批沒快取)");
// 解謎題庫、解題器、每日抽題器都是 script.js 的 import ⇒ 必須進 SW 快取,否則離線開解謎會整個模組載入失敗(白畫面)
assert.match(serviceWorker, /"\.\/puzzle-solver\.js"/);
assert.match(serviceWorker, /"\.\/puzzles\.js"/);
assert.match(serviceWorker, /"\.\/daily-picker\.js"/);
assert.match(serviceWorker, /"\.\/commentary\.js"/);   // 🤖 口白句庫也是 import ⇒ 一樣要進快取
assert.match(serviceWorker, /"\.\/ai-engine\.js"/);
assert.match(serviceWorker, /"\.\/ai-worker\.js"/);   // 🧵 離線時 new Worker 抓不到 = 退回同步算(不壞但會凍),所以要進快取   // 🧠 少了它 cache.addAll 不會失敗,但離線時大師/提示會 import 不到而整支 script.js 掛掉
assert.match(script, /from "\.\/puzzles\.js"/);
assert.match(script, /from "\.\/puzzle-solver\.js"/);
assert.match(script, /from "\.\/daily-picker\.js"/);
assert.match(script, /from "\.\/commentary\.js"/);
/* ⏸ 暫停三件套(0907):鈕、蓋版容器、狀態機。少一件就是「按了沒反應」或「蓋版關不掉」。 */
assert.match(index, /id="pauseBtn"/);
assert.match(index, /id="pauseVeil"/);
assert.match(script, /function setPaused/);
assert.match(script, /function resumeTimer/);   // 「繼續」不可以用 startTimer(會把剩餘秒數重設成滿鐘)
assert.doesNotMatch(script, /paused[^\n]{0,40}=\s*!paused[^\n]{0,40}startTimer\(/);
assert.match(script, /from "\.\/ai-engine\.js"/);
/* 🏷 鐵則⑦ 兩件套(0906):詳細規則在 tests/vertag.test.mjs,這裡只守「還在」 */
assert.match(index, /<details class="ver-fold">/);
assert.match(index, /id="appVerBadge"/);
/* 🧠 大師檔必須走引擎(0906):使用者照提示輸棋的病根就是提示用的大師只有淺搜。拿掉 engine:true 這條會紅。 */
assert.match(script, /master:\s*\{[^\n]*engine:\s*true/);
assert.match(script, /if \(!skipEngine && config\.engine\) \{\s*\n\s*const m = chooseBestMove\(boardState, BOARD_SIZE, aiColor/);
/* 🛡 困難檔接防守層(0906 使用者拍板):hard 要 defend:true;其餘兩檔(easy/normal)不准接 —— 孩子要玩得贏 */
assert.match(script, /hard:\s*\{[^\n]*defend:\s*true/);
assert.doesNotMatch(script, /(easy|normal):\s*\{[^\n]*(engine|defend):\s*true/);
/* 🧵 引擎在 module worker 跑;失敗要有同步退路 */
assert.match(script, /new Worker\(new URL\("\.\/ai-worker\.js", import\.meta\.url\), \{ type: "module" \}\)/);
assert.match(script, /m === undefined \? engineSync\(fn, color, opts\) : m/);
// 解謎面板四顆鈕 + 進度行(2026-09-02 重做:步數限制、最強防守、答錯判負可重試、分級與進度)
for (const id of ["puzzleSelect", "puzzleStart", "puzzleNext", "puzzleHintBtn", "puzzleShare", "puzzleProgress", "puzzleHint", "puzzleStars"]) {
  assert.match(index, new RegExp(`id="${id}"`), `index.html 缺 #${id}`);
}
// 每日挑戰面板(2026-09-03 改題庫制:每天一組 3 題階梯、全世界同一組、全破才記一天)
for (const id of ["dailyLine", "dailyStart", "dailyNext", "dailyRetry", "dailyHintBtn", "dailyHint", "dailyStars"]) {
  assert.match(index, new RegExp(`id="${id}"`), `index.html 缺 #${id}`);
}
// 每日模式不進 gomoku.session(存檔是「重播棋譜」,自訂起手會重建出別的局面 —— daily-puzzle-kit §四)
assert.match(script, /if \(isPuzzleMode\(\) \|\| mode === "online"\) return;/);
// 舊的每日挑戰(跟 hard AI 下一局、步數金銀銅)已拆掉,不准復活
assert.doesNotMatch(script, /handleDailyHumanMove/);
assert.doesNotMatch(script, /function dateSeed/);
// 解謎不准借對局 AI 的難度檔當對手(hard 會故意犯錯、還帶隨機)—— 對手一律走解題器的最頑強防守。
// 只看第 19 節:每日挑戰(第 20 節)的對手用 hard 是刻意的難度設計,不在此限。
const puzzleSection = script.slice(script.indexOf("19. 殘局解謎"), script.indexOf("20. 每日挑戰"));
assert.ok(puzzleSection.length > 1000, "找不到解謎那一節");
assert.doesNotMatch(puzzleSection, /chooseAiMove\(/);
assert.match(puzzleSection, /puzzleBestDefence\(boardState, BOARD_SIZE/);
// 解謎模式的悔棋/重做不能變成無限試錯
assert.match(script, /if \(replayIndex !== null \|\| isPuzzleMode\(\)\) return;/);

/* 💡 提示必須用 master 檔位,不可以用 hard。
   hard 是 { randomTop: 2, mistake: 0.03 } ⇒ 從前兩名隨機挑(按兩次會跳針)、
   而且有 3% 機率**故意**挑一步更差的。對手該不該犯錯是難度設計,提示不該 ——
   提示是玩家問「最好怎麼走」的答案。這一條就是釘死不准改回去。 */
assert.match(script, /chooseAiMove\(AI_LEVELS\.master, currentPlayer(, true)?\)/);
assert.doesNotMatch(script, /const config = AI_LEVELS\.hard;\s*\n\s*const move = chooseAiMove/);
// 同局面按兩次要回同一手 ⇒ 一定要有快取那條路
assert.match(script, /hintCache && hintCache\.key === key/);
assert.match(gitignore, /\.claude\//);
assert.match(readme, /npm run verify/);
assert.match(style, /\.intersection\.last-move::after/);
assert.match(style, /body\[data-skin="cat"\] \.stone::before/);
assert.match(style, /--board-thickness/);
assert.match(style, /--stone-size/);
assert.doesNotMatch(style, /\.stone[\s\S]*?transform:\s*translateZ/);
assert.match(style, /width:\s*100vw/);
assert.match(style, /perspective:\s*none/);
assert.match(style, /\.stone[\s\S]*?filter:\s*none/);
assert.match(style, /\.stone[\s\S]*?box-shadow:\s*none/);
assert.doesNotMatch(style, /drop-shadow/);
assert.match(script, /function refreshZoomLimit/);
assert.match(script, /mobile \? 1\.00 : 1\.45/);
assert.equal(existsSync(join(rootPath, "docs", "screenshot.png")), true);

// ── 接續上一盤(2026-09-04):gomoku.session 的讀取半邊 ──
assert.match(index, /id="resumeBtn"/, 'index.html 缺 #resumeBtn(接續上一盤那顆鈕)');
assert.match(index, /id="resumeBtn"[^>]*hidden/, '#resumeBtn 預設要 hidden —— 沒棋局可接時不要擋路');
// UA 的 [hidden] 選擇器比 .action-row button 弱,少了這行鈕永遠藏不掉(地雷 1 同族)
assert.match(style, /\.action-row button\[hidden\]/);
// ★★ 重播守門:沒有它,分享連結/匯入棋譜載入已分勝負的棋譜會讓勝場數加一(2026-09-04 前就存在的 bug)
assert.match(script, /if \(replaying\) return;/);
/* 「重播要安靜」的守法(0907 改寫:那一行從一行變成一個區塊,因為多了電腦口白)。
   守的還是同一條:落子聲、棋型播報、電腦口白都必須關在 if (!replaying) 裡,
   而且各自只有「一個定義 + 一個呼叫」——多一個裸呼叫就是重播時會出聲/冒泡。 */
const quietBlock = (script.match(/if \(!replaying\) \{\r?\n([\s\S]{0,500}?)\r?\n  \}/) || [])[1] || "";
assert.match(quietBlock, /playClick\(\)/, "落子聲要在 !replaying 區塊裡");
assert.match(quietBlock, /showCommentary\(/, "棋型播報要在 !replaying 區塊裡");
assert.match(quietBlock, /sayAiMoveLine\(/, "電腦口白要在 !replaying 區塊裡");
// 只數「真正的呼叫形式」:註解裡提到函式名不算(0907 首跑就被自己的註解算成第三次)
// 呼叫點要排掉「函式定義」那一行(定義的參數列長得跟呼叫一模一樣)——lookbehind 擋 function 前綴
assert.equal((script.match(/(?<!function )showCommentary\(row, col, color\)/g) || []).length, 1, "showCommentary 只准有一個呼叫點");
assert.equal((script.match(/function showCommentary\(/g) || []).length, 1, "showCommentary 只准有一個定義");
assert.equal((script.match(/(?<!function )sayAiMoveLine\(row, col, color\)/g) || []).length, 1, "sayAiMoveLine 只准有一個呼叫點");
assert.equal((script.match(/function sayAiMoveLine\(/g) || []).length, 1, "sayAiMoveLine 只准有一個定義");
assert.match(script, /placeStone\(row, col, color, !replaying\)/);
// 兩條重播路徑都要走 replaySilently,不可以再直接裸呼叫 commitMove 迴圈
assert.match(script, /function replaySilently/);
assert.equal((script.match(/replaySilently\(/g) || []).length, 4, 'replaySilently 應為 1 個定義 + 3 個呼叫(匯入棋譜、分享連結、接續上一盤)');
// ⚠ RESUMABLE_SIZES 必須宣告在 offerResume() 被呼叫(開機 ~148 行)之前,否則是 TDZ ReferenceError
//   —— 這個錯 npm test 完全看不到,只有真瀏覽器會炸;2026-09-04 實際踩過一次
assert.ok(script.indexOf('const RESUMABLE_SIZES') < script.indexOf('offerResume();'),
  'RESUMABLE_SIZES 要宣告在 offerResume() 呼叫之前(const 不會像 function 那樣提升到可用)');
// 開機那行「黑棋先手」不可以無條件蓋掉分享棋譜載好的狀態
assert.match(script, /if \(moveHistory\.length === 0\) updateStatus\(`黑棋先手/);


/* ══ ⛶ 「真的全螢幕」(2026-09-08 使用者實機退件)══
   原話:「手機上的全螢幕,不是真的全螢幕,還能看到一半的選單」。
   v24 那顆放大鈕是通用補丁(add-portrait-zoom)打的,它只藏 .panel-head、
   本站整片控制面板(.action-row + 十幾個 details)一個字都沒被藏 ⇒
   實機 390x844 量出來:按下放大之後棋盤還是 390(沒變大)、選單還看得到 395px、
   頁面還能捲(總高 1582)。這一節守修好之後的三件事,免得下一手改版面時又漏掉。
   ⚠ 這裡守的是「規則在不在」,版面實際多大只有真瀏覽器量得到
     (scratchpad/chess5fs.mjs:選單 0px / 不捲動 / 棋盤 390 / 工具列 98px 浮層)。 */
assert.match(style, /body\.immersive \.panel \{ display: none !important; \}/,
  "immersive 要整片藏掉 .panel(不是只藏 .panel-head)");
assert.match(style, /body\.immersive \{ overflow: hidden; \}/,
  "immersive 不可以還能捲動");
assert.match(style, /body\.immersive \.scene-wrap \{[\s\S]{0,400}?position: fixed; inset: 0;/,
  "immersive 的 .scene-wrap 要固定蓋滿視窗");
assert.match(style, /body\.immersive \.scene-wrap \.board-3d \{\s*width: min\(100vw, 100dvh, 900px\);/,
  "棋盤要吃滿螢幕寬(留邊會比沒按放大時更小 —— 那是把放大鈕做成縮小鈕)");
// 選單藏了之後,提示/悔棋/重新開始要有別的地方按
assert.match(index, /id="immersiveHud"/, "immersive 要有浮動工具列(不然選單藏了就沒鈕可按)");
assert.match(index, /id="immersiveStatus"/, "immersive 要有浮層狀態文字");
for (const proxy of ["hintBtn", "undoBtn", "redoBtn", "resetBtn", "pauseBtn", "mfsFull"]) {
  assert.match(index, new RegExp(`data-proxy="${proxy}"`), `浮動工具列缺 ${proxy} 的代按鈕`);
}
// ★ 代按而不是自己實作第二份邏輯(自己實作的那天會分岔,而且不會有任何測試變紅)
assert.match(script, /const src = document\.getElementById\(btn\.dataset\.proxy\);\s*\n\s*if \(src\) src\.click\(\);/,
  "浮動工具列只准代按原鈕,不可以自己實作一份邏輯");
// ★★ MutationObserver 的寫入一定要先比較 —— 寫同一個值也算一次 mutation,
//    不比較就是無窮迴圈:0908 實際炸過,整頁卡死到連 DOMContentLoaded 都不發。
assert.match(script, /if \(out\.textContent !== txt\) out\.textContent = txt;/,
  "狀態鏡射要先比較再寫(不然 MutationObserver 自己觸發自己 ⇒ 整頁卡死)");
assert.match(script, /if \(btns\[i\]\.disabled !== want\) btns\[i\]\.disabled = want;/,
  "disabled 鏡射也要先比較再寫");
assert.match(script, /if \(n && \(hud\.contains\(n\) \|\| out === n \|\| out\.contains\(n\)\)\) continue;/,
  "工具列自己發出的 mutation 要略過(第二道防迴圈)");

assert.match(script, /function immersiveHud\(\)/,
  "浮動工具列的接線要住在 script.js(本站鐵則:index.html 不放內嵌 JS)");

/* ══ 🧊 3D 立體 / 2D 平面 一鍵切換(2026-09-20 使用者:「平面版也能像 3D 象棋與西洋棋那樣切換嗎」)══
   守三件事:①鈕 + 全螢幕代按鈕在 ②壓平的 CSS 只准掛在 body.view2d 下 —— 手機媒體查詢裡不准再**無條件**關透視
   (0501 v8 那幾行就是「手機永遠看不到 3D」的病根,四顆預設按了只是把棋盤壓扁)③2D 時拖曳旋轉要早退、模式要記進設定。 */
assert.match(index, /id="viewModeBtn"/, "index.html 缺 #viewModeBtn(3D/2D 切換鈕)");
assert.match(index, /data-proxy="viewModeBtn"/, "全螢幕工具列缺 3D/2D 的代按鈕");
assert.match(style, /body\.view2d \.scene \{ perspective: none; \}/, "2D 的壓平規則要掛在 body.view2d 下");
// 註解不是程式碼:區塊裡的說明文字寫著「以前寫死 perspective:none」,先剝掉註解再驗(首跑就被自己的註解算成紅燈)
const mobileBlock = ((style.match(/@media \(max-width: 980px\) \{([\s\S]*?)\n\}/) || [])[1] || "").replace(/\/\*[\s\S]*?\*\//g, "");
assert.ok(mobileBlock.length > 200, "找不到手機媒體查詢區塊");
assert.doesNotMatch(mobileBlock, /perspective:\s*none/, "手機媒體查詢不准無條件關透視(0501 v8 那行就是手機永遠平面的病根)");
assert.doesNotMatch(mobileBlock, /transform-style:\s*flat/, "手機媒體查詢不准無條件壓平");
assert.match(script, /function setViewMode\(/);
assert.match(script, /function applyViewMode\(/);
assert.match(script, /viewMode,\s*\n\s*\};/, "viewMode 要進 gomoku.settings(換模式要記住)");
assert.match(script, /if \(viewMode === "2d"\) return;/, "2D 時拖曳旋轉要早退");

/* ══ 🧑‍🤝‍🧑 接力玩法(2026-12-26,使用者原話「一人一手的接力玩法，直接做」)══
   只服務本機雙人:開關 / 每隊人數 / 提示行三件都要在,而且只准掛 .pvp-only(其他模式藏掉),
   relay.js 是 script.js 的 import ⇒ 一定要進 SW 快取,否則離線開本機雙人會整支 script 載不起來。 */
assert.match(index, /id="relayToggle"/, "index.html 缺 #relayToggle(接力玩法開關)");
assert.match(index, /id="relayTeamSize"/, "index.html 缺 #relayTeamSize(每隊人數)");
assert.match(index, /id="relayStatus"/, "index.html 缺 #relayStatus(那一行提示)");
assert.match(index, /id="relayStatus"[^>]*hidden/, "#relayStatus 預設要 hidden —— 沒開接力時不要出現");
assert.match(index, /class="check-row pvp-only"[\s\S]{0,80}id="relayToggle"/, "接力開關只准在本機雙人出現(pvp-only)");
assert.match(index, /id="relayTeamSize" class="pvp-only"/, "每隊人數只准在本機雙人出現(pvp-only)");
assert.match(script, /from "\.\/relay\.js"/);
assert.match(serviceWorker, /"\.\/relay\.js"/, "🧑‍🤝‍🧑 relay.js 是 script.js 的 import ⇒ 必須進 SW 快取");
assert.match(script, /function updateRelayStatus\(/);
// 位子永遠從 moveHistory 當場算(不是另存一份進度)⇒ 悔棋天然正確;守「沒有另外一份 relayIndex/relayPos 狀態」
assert.doesNotMatch(script, /let relay(Index|Pos)/i, "位子不准另外存狀態,要從 moveHistory 當場算(否則悔棋要另外寫同步,容易漏改)");
assert.match(script, /function updateStatus\(t\) \{ statusEl\.textContent = t; syncPet\(\); updateRelayStatus\(\); \}/,
  "updateStatus 每次都要連帶更新接力提示行(涵蓋重開/換模式/落子換手/悔棋/重做/結束所有時機)");

console.log("static tests passed");
