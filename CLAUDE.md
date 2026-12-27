# CLAUDE.md — 3D 五子棋(chess5)

給下一手 AI 的專案說明。**先讀這份,再動手。**

## 這是什麼

純前端 PWA 五子棋,**無建置步驟**(沒有 npm 套件、沒有 bundler)——改完檔案直接就是產物。
- GitHub:`summer09201017-cloud/chess5`
- 線上正式站:<https://5-chess.pages.dev>(Cloudflare Pages)—— **唯一正式網址**
- 舊網址 <https://5-chess.netlify.app> 已於 2026-09-01 掛 301 轉址到 pages.dev,
  Netlify 端自動建置已停(`stop_builds`)。**留置一個月後再刪站**(照 netlify-to-cloudflare-migrate 慣例);
  還原點:Netlify deploy `6a96a4c9f62e310008e8a2a4`。

## 現況(2026-09-20)

### 已完成
- 9/13/15/19 四種盤面、單人對 AI(4 難度)、本機雙人、PeerJS 線上對戰、殘局解謎、每日挑戰
- 3D 棋盤旋轉/俯仰/縮放/自動旋轉、四種主題、五種棋子皮膚、四種天氣
- 黑棋禁手(長連/雙四/雙三)、計時、悔棋/重做、AI 提示、棋譜匯入匯出/分享/回放、戰績成就
- PWA 可安裝、離線可玩
- **2026-12-28 接力提示收成一行**(SW **v34**,12/28 使用者回「上線」,已上線並驗過線上版號):開接力時 `#status` 若是「輪到…」就 hidden(跟 `#relayStatus` 重複),其他訊息照常;關接力、終局、回放一律放回來(`updateRelayStatus()`,`tests/static.test.mjs` 釘住)。
- **2026-12-26 🧑‍🤝‍🧑 一人一手的接力玩法(SW v33,12/26 使用者看過預覽回「上線」,已上線並驗過線上版號)**(使用者原話「一人一手的接力玩法,直接做」;只服務本機雙人;SW **v33**;工作樹 `../chess5-preview-relay`、分支 `preview/relay-mode`):開「接力」後黑隊、白隊各 2~4 個人(預設 2,`relayTeamSize`),同一隊的人輪流下,每人只下一手就換下一位,棋的規則完全不變。新檔 `relay.js`(純函式、零 DOM):位子永遠從 `moveHistory` 當場算(「這隊已下手數 % 每隊人數」),不另存一份進度 ⇒ 悔棋 / 重做天然正確,不必另寫同步程式。`script.js` 新增 `relayOn` / `relayTeamSize` 兩個設定(進 `gomoku.settings`)、`updateRelayStatus()` 掛在 `updateStatus()` 尾巴(涵蓋重開/換模式/落子換手/悔棋/重做/結束所有時機);`index.html` 新增 `#relayStatus`(狀態列下方那一行提示)與對戰模式面板裡的 `#relayToggle` / `#relayTeamSize`(class `pvp-only`,只在本機雙人顯示,CSS 規則與既有 `.pve-only` 相反)。對電腦(pve)、線上對戰(online)不開放。測試:`tests/relay.test.mjs` 新 20 項(輪替順序、每隊 2/3/4 人、悔棋退回順位、人數夾限 2~4)+ `tests/static.test.mjs` 補 9 項(id 三件套、pvp-only、SW 快取、不准另存進度狀態);`npm test` 全綠。⚠ 這是**預覽**,版號已照專案慣例 +1 到 v33,但還沒 push/部署;若 main 在這之前被別場推到 v33 以上,合併時要重新核對版號不要撞號。
- **2026-10-07 🐾 動物對手坐到棋盤對面、會說話**(skill `animal-opponent-kit` 第八節「CSS 棋盤 = 透明 WebGL 小窗」;SW **v32**;agape250 機):使用者聽了 gomoku3d 的「讓老夫想想」說很棒,要艦隊適合的站都加 ⇒ 本站第一個。`js/` 五支:animals / voice / three-shim(skill 正本 cp,**站內不改**)、opponent(由 3d-chess-co 改:LEVEL_ANIMAL 四檔、PET_KEY `chess5-pet`、量 `.stone`)、voicePhrases(= gomoku3d 那份);`voice/` 36 句 mp3 = gomoku3d 同一份。`script.js` 的 🐾 段在 `updateStatus` 前:`updateStatus` 每次都 `syncPet()`(誰坐 / waiting);`commitMove` 落子後 `petAfterMove`、`finalizeGame` / `puzzleFinish` 叫 `petGameOver`;`let pet` 宣告在檔頭(開場 resetGame 就會碰到,放檔尾會 TDZ)。index.html 加 three r128 CDN + import map(要在 script.js 之前)。
- **2026-09-30 🎲 擲骰 / 擲硬幣決定先後**(skill `dice-coin-toss`,大表骰5;SW **v31**):「玩家先後手」多 `dice` / `coin`;`colorChoice`(選單值)與 `humanColor`(這局實際執色)分開,`beginPveGame()` 每局開局解色,擲骰期間 `tossing` 擋棋盤與電腦、`tossTok` 讓舊結果作廢;`dice-toss.js` 是 skill 正本 cp 來的,**站內不改**。順手修悔棋:PvE 退到「剛好退掉你那一手」(執白悔到開局、贏棋後悔棋兩個洞)。
- **2026-09-20 🧊 3D 立體 / 2D 平面 一鍵切換**(使用者:「平面版 chess5 是否也能加上 3D 與 2D 能切換,像 3D 象棋與西洋棋?」;照 3D 象棋對局場 / 3D 西洋棋 CO 的「視角模式」做法;SW **v30**):左欄最上面 `#viewModeBtn`(標籤永遠寫「現在是哪種 + 點了變哪種」,不靠 title)、全螢幕工具列 `data-proxy="viewModeBtn"`;`script.js` §22 `applyViewMode()/setViewMode()`,`viewMode` 進 `gomoku.settings`。2D = `body.view2d`(style.css:沒透視、盤身側面藏掉、不能拖轉、yaw/pitch/自動旋轉停用);3D 開場 `VIEW_HOME_3D`(yaw 0 / pitch 38 / 手機 zoom 0.92),`resetView()` 回**目前模式**的開場;四顆預設在 2D 按會自動切回 3D。★ 病根順手拔掉:手機媒體查詢(0501 v8)把 `perspective:none` / `transform-style:flat` 寫死 ⇒ 手機**永遠**平面、四顆預設按了只是壓扁 —— 那幾行搬到 `body.view2d` 下,`tests/static.test.mjs` 守「手機媒體查詢不准再無條件壓平」。另加 gomoku3d(WebGL 真 3D)連結。`scripts/check-reset-view.mjs`(npm run check:reset)改驗「回到目前模式的開場」+ 切換三件事。
- **2026-09-14 🩹 拔掉「index.html 進 SW 快取名單」地雷**(全艦隊六棋類站同修,3D-Chess 幻影版實錘「裝成 App 打開就無法連上 / ERR_FAILED」;SW **v29**):Cloudflare Pages 把 `/index.html` 308 到 `/`,`CORE_ASSETS` 裡有 `./index.html` ⇒ install 存到 redirected:true 的回應 ⇒ 導覽拿到它瀏覽器拒收,每次 bump SW 重踩。改動:名單拔 `./index.html`、導覽退路 `caches.match("./")`、`addAll` → 逐一 `add().catch()`;`tests/static.test.mjs` 加守「SW 零 index.html / 退路是 ./ / 不用 addAll」。補丁來源 skill `static-pwa-ship/patches/patch-sw-index.mjs`(--cf --write),線上重演 `scripts/check-sw-nav-fleet.mjs` 🟢。**永遠不要把 index.html 加回名單。**
- **2026-09-14 🎥 多了「重置視角」**(全艦隊棋類體檢:本站是唯一「轉得動、卻沒有一顆鈕回到開場角度」的 3D 站;SW **v28**):左欄「視角」四顆預設下面加 `#resetViewBtn`,`script.js` 的 `resetView()` 回 `VIEW_HOME`(= rotation 初值 0/0/1.0)並關掉自動旋轉;全螢幕工具列加一顆 `data-proxy="resetViewBtn"` 代按(沿用 immersiveHud 的代按機制,不另寫邏輯)。驗收 `scripts/check-reset-view.mjs`(真點擊:拖曳/滑桿轉歪 → 按重置 → 三個值回初值、全螢幕代按鈕也回得去)。
- **2026-09-10 🗂 全螢幕工具列可以收起來了**(照抄 3D-Xiangqi 的「▲ 收起」——使用者:「浮層永遠佔著版面,收起式收起時棋盤看得更清楚」;SW **v27**):`#immersiveHud` 最左邊加一顆 `#immersiveFoldBtn`,點下去用 `.folded` class 藏掉其餘 `data-proxy` 按鈕(只留折疊鈕本身),狀態記 `localStorage`(讀寫包 try/catch)。⚠ 只改 `class`/`aria-expanded`,不碰 MutationObserver 的 `attributeFilter`(`disabled`/`hidden`/`aria-pressed`)⇒ 不會觸發那套「鏡射代按鈕狀態」的迴圈守門。
- **2026-09-01 修好「落子對不到十字交叉線」**(見下面「本機地雷」第 1 條)
- **2026-09-02 殘局解謎重做**(使用者原話「只有 8 題,太少題目,又太簡單」):
  - 題庫 **67 題、四級**(入門 16・進階 16・高手 20・大師 15;黑先 34 / 白先 33),最深 7 步;由 `scripts/gen-puzzles.mjs` 自我對弈生成、
    每題經 `puzzle-solver.js` 證明(N 步必勝且 N-1 步殺不了、正解首手數已記錄),`tests/puzzles.test.mjs` **每次 npm test 逐題重證**
  - 玩法真的變成解謎:「剩 N 步」會遞減、對手走解題器算出的**最頑強防守**(不再借會犯錯的 hard 檔)、
    走錯立刻判失敗(對手回應後剩下步數內已無必勝)、可重試;守備題答錯對手會把連殺演出來
  - 三級星等只記最佳(`gomoku.puzzles`)、分級進度、`?puzzle=<id>` 深連結(老師投影全班同一題)、🔗 複製題目連結
  - 舊版 8 題的病:「剩 N 步」從不遞減、對手 `AI_LEVELS.hard`、答錯不判負 ⇒ 其實只是「從一個局面跟電腦下」
- **2026-09-03 每日挑戰改題庫制 + 補題模式**:
  - 每日挑戰 = 每天一組 3 題階梯(暖身→標準→挑戰),`daily-picker.js` 用本地日期 → FNV → 從題庫抽,**全世界同一組、零後端**;
    解題流程完全共用解謎那一套,只差題目來源與進度(`gomoku.daily`,只留 60 天,**三題全破才算破了今天**、可跳題),
    `?daily` 深連結;成就 🥇 每日金牌(三題全一次過)、📅 七日不斷。舊的「日期種子開局 + 跟 hard AI 下一局」已拆掉
  - 題目 id 改成**內容雜湊**(`vcf3-a1b2c3`):重生或補題都不會讓玩家的「已解」跑到別題身上
  - `npm run puzzles:more -- <seed>` 補題:保留現有每一題,只補配額還缺的桶;每次生成/補題記在 `PUZZLE_META.runs`
  - 題庫現況 **84 題**(入門 16・進階 18・高手 27・大師 23;黑先 43 / 白先 41;最深 7 步;守備題進階 8・高手 8・大師 7)
  - **0903 交接場**:守備配額 6/4/4 → 8/8/8 後補題 +9;「加題不是換種子」見地雷 15
  - **0904 接續上一盤**:`gomoku.session` 補上讀取半邊(⟳ 鈕,只有真的有棋局可接時才出現)
    + 修掉「載入已下完的棋譜會偷加勝場」的計分污染 + 開機狀態列說謊。SW **v15**。見地雷 14/16

- **2026-09-06 大師檔 + 💡 提示換引擎 `ai-engine.js`**(使用者原話「AI 提示太弱了,照提示下結果輸了,請加強 AI」):
  分層決策 成五 → 擋五 → 連續衝四必勝(VCF)→ 破對手 VCF → 活三連殺(VCT)→ 擋活三 / 破連殺 → alpha-beta 疊代加深;
  戰術層直接借 `puzzle-solver.js` 的威脅空間搜尋(84 題證明過的那支),每手時間預算 900ms(解題器為此加了 `opts.deadline`,不帶時行為不變)。
  提示氣泡會念理由(「對手活三,必須擋或反衝四」「往後算了 4 手」)。**簡單/普通/困難三檔一個字沒動**(孩子要玩得贏)。
  `tests/ai-engine.test.mjs` 24 項戰術題(解題器當裁判)・`scripts/ai-bench.mjs` 新引擎 vs 舊大師 **6:0**(引擎每手 900ms=線上設定,平均 203~303ms/手;預算壓到 250ms 時 5:1、平均 82~137ms)・`scripts/smoke-ai.mjs` 真瀏覽器 8 項(本機+線上)。SW **v19**(v18 是首版引擎、8 分鐘後被 v19 蓋掉:解題器加 deadline)。
  ⚠ 黑棋開禁手時引擎不用攻擊層(解題器是自由規則,黑的必勝線可能踩禁手點),守的那半照用;候選一律過 `analyzeForbiddenMove`。
- **2026-09-06 🏷 版本號兩件套(鐵則⑦;0906 全艦隊普查本站原列 🔴)**:左欄底 `details.ver-fold` 摺疊改版簡歷(v20→v1 白話、不跳號;v4~v1 上線前草稿版控無紀錄,寫成範圍)
  + 右下 `#appVerBadge` 問 SW 拿真版本、10 秒淡出(邏輯在 `script.js` 尾,`index.html` 維持無內嵌 JS)。`tests/vertag.test.mjs` 守 verTag==sw / 前幾版不跳號 / 帶日期 / CLAUDE.md 最新 SW vN 同版 / 徽章三件套 / script.js 不寫死版號。
  ★ **改版四處一起改:`service-worker.js` CACHE_NAME、`tests/static.test.mjs` 硬編版號、`index.html` verTag(summary + 本版一句 + 前幾版)、CLAUDE.md 這裡寫一條 SW vN**——漏一處 npm test 當場紅。SW **v20**。
- **2026-09-06 ⏱ 大師思考上限 900ms → 2000ms**(使用者拍板;SW **v22**):`AI_LEVELS.master.budgetMs`,一個數字。
  Worker 化(v21)之後主執行緒最長只停 50~67ms ⇒ 放寬上限不再有卡畫面的代價,900 只是白白綁住棋力。💡 提示走同一個值(`showHint` 讀 `AI_LEVELS.master.budgetMs`)。
  ★ **量法用殘局題庫,不要用自我對打**:同引擎不同預算自我對打 8 局 = 3:3:2,**看不出差別**(雜訊遠大於差異);
  改用 61 題「解題器證明過必勝」的殘局各跑一次,訊號立刻乾淨——招法對 58→59、**認出必勝 48→50**(79%→82%),多認出的兩題都是 t5 vct(五手必勝且對手有反衝四)。
  預算曲線(本機 HFP):900→48 題・1200→49・**1500→50**・2000→50・3000→50 ⇒ **1500 就吃滿**,桌機上 2000 沒有再多。
  仍選 2000 的理由:①budgetMs 是**上限不是固定成本**(算出來就提早收工,實測平均只有 259ms/手,不是 2 秒)②使用者是在**手機**上玩(原始抱怨就是手機實玩來的),手機 CPU 比這台桌機慢得多,2000 是給慢裝置的餘裕。
  ⚠ 使用者實際等待 = `thinkDelay`(0.42~0.9 秒)+ 引擎時間,**thinkDelay 是加在引擎之前的** ⇒ 最壞約 2.9 秒,典型約 0.7~1.2 秒。
  ⚠ `tests/ai-engine.test.mjs` 的 VCT 那題預算改用 2000(原本 call() 的 700):700ms 在**較慢的機器**上 VCT 來不及收工 ⇒ 招法仍對但 reason 掉成「往後算了 3 手」⇒ 那一行在 HFP 機紅、agape250 機綠。
  ★ 通則:凡是「要證明某個搜尋層跑得完」的測試,預算要對齊正式設定,否則測到的是這台機今天多快。
- **2026-09-08 ⛶ 真的全螢幕**(使用者 0908 實機退件「手機上的全螢幕,不是真的全螢幕,還能看到一半的選單」;SW **v26**):
  v24 那顆放大鈕是通用補丁打的,它只做 `.panel-head{display:none}` + 放寬 `.board-3d` ——
  可是本站的**整片控制面板**(`.action-row` + 十幾個 `<details>`)是 `.panel` 的其他部分,一個字都沒被藏。
  實機 390×844 量出來:按下放大之後棋盤還是 390(一點都沒變大)、選單還看得到 **395px**、頁面還能捲(總高 1582)。
  ⇒ `style.css` 自己那一段(**不改注入段**)把 immersive 做成真的:`.panel` 整片 `display:none`、
    `body{overflow:hidden}`、`.scene-wrap{position:fixed;inset:0}` 置中、`.board-3d → min(100vw,100dvh,900px)`。
  ⚠ **不要留邊**:第一版寫 `96vw` = 374 < 原本的 390,等於把放大鈕做成縮小鈕(同 v24 的 94vmin 那個坑,同一個病第二次)。
  選單藏了就沒鈕可按 ⇒ 新增 `#immersiveHud`(標記在 index.html、接線在 `script.js` 的 `immersiveHud()`,
  本站鐵則:index.html 不放內嵌 JS)+ `#immersiveStatus`(鏡射 `#status`,浮在下緣)。
  六顆鈕**只代按**原鈕(`src.click()`),不自己實作第二份邏輯。
  ⚠⚠ MutationObserver 鏡射狀態文字**一定要先比較再寫**:`out.textContent = txt` 就算寫的是同一個字串
    也算一次 mutation ⇒ 觀察者自己觸發自己 ⇒ 無窮迴圈,整頁卡死到**連 DOMContentLoaded 都不發**
    (0908 實際炸過:Playwright 開這一頁直接逾時,而畫面上什麼錯誤都沒有)。第二道防線:
    工具列自己發出的 mutation 直接 `continue`。兩道都在 `tests/static.test.mjs` 守著。
  驗收:實機量測(390×844 直向)選單 0px、頁面不捲(844=844)、棋盤 390 吃滿寬、浮層工具列 98px = 視窗高 12%;
    浮層六顆鈕真點擊(提示/悔棋/離開)全部有效、狀態文字同步、零 pageerror。
- **2026-09-07 ⏸ 暫停 + 🤖 電腦口白**(使用者拍板「補只有暫停鈕和旁白兩樣」;SW **v25**):兩樣都是拿別人的站(決戰房市五子棋 5chess.pages.dev,《住宅週報》的宣傳遊戲)比較出來的缺口。
  - **暫停**:`setPaused()` 狀態機。凍的是「會自己往前走的東西」——`stopTimer()` 只停 interval(**不可以用 `startTimer()` 當「繼續」:它會把兩邊剩餘秒數重設成滿鐘 = 偷送一整鐘**,所以另立 `resumeTimer()`);電腦想到一半就 `clearTimeout(aiTimer) + aiGen++` 讓那一手作廢(既有的世代守門會丟掉 Worker 的答案),繼續時重新 `startAiTurn()`——重算一手很便宜,比存起來簡單。棋盤點擊鎖收成 `applyInputLock()`(電腦在想 **或** 暫停中都鎖,兩邊各設一次會互相蓋掉)。悔棋/重做/提示一律擋。`canPause()`:線上對戰不給暫停(凍不住對手,按了只會自己超時)、已結束不給。重新開始/換模式走 `clearPause()` 而不是 `setPaused(false)`——後者會去叫 AI。快捷鍵 P;Esc 只在暫停中才接手(不然跟 `<dialog>` 的關閉搶)。
  - **口白**:句庫在 `commentary.js`(純函式:`pickAiLine({level,situation,rand,avoid})` + `situationFromShape()`,零 DOM、rand 由呼叫方給 ⇒ 可測)。四難度四個角色(初學小白/穩穩下/守門員/老師傅)× 五情境(think/calm/block/attack/danger)。★ 跟舊的 `showCommentary()` 分工:那支講**棋盤事實**(活三/活四),這支講**電腦心情**;`showCommentary()` 改成回傳 boolean,有播報就不插口白(同一個氣泡不搶)。節流:開場句每三手一次、落子句每兩手一次。`lastShape` 存下棋型給口白判情境,不重算第二份判定。⚠ **只做字幕不做語音**:人聲鐵則是「要唸就烤 mp3 神經人聲」,五子棋沒語音包 ⇒ 不用 speechSynthesis 硬上。`tests/commentary.test.mjs` 另守語氣紅線(不准出現斷頭/破產/笨這類字眼——那是 A 站的毛病,學形式不學內容)。
- **2026-09-07 ⛶ 手機放大鈕**(使用者拍板「棋類 9 站套直向放大鈕」;SW **v24**):右上角 `#mfsFull`(觸控裝置才顯示、進全螢幕就藏),按下 `requestFullscreen()` + `body.immersive`(收 `.panel-head`、`.board-3d` → `min(100%,900px,94vh)`;⚠ 第一版寫 94vmin,手機直向 94vmin=367 < 本來的 100%=390,反而縫小——vmin 在直向等於寬度,不能拿來「放大」),進出補發 resize。跨專案補丁 `~/.claude/skills/force-landscape-pwa/patches/add-portrait-zoom.mjs`,勿手改注入段。
- **2026-09-06 ⏱ 砍掉大師的「假思考」**(使用者拍板;SW **v23**):`AI_LEVELS.master` 的 `thinkDelay:[420,900]` 換成 `minThinkMs:240`。
  原本 `startAiTurn` 是「先 `setTimeout` 假裝思考 0.42~0.9 秒,**再**叫引擎算」——兩段**相加不是重疊**,而大師的引擎本來就真的在算 ⇒ 那段等待純浪費。
  改成馬上開算,只有引擎回得太快(一眼看穿的必勝/必擋)才補到 `minThinkMs`(`finishPaced`,排在 `aiTimer` 上 ⇒ 重開/悔棋/換模式既有的 `clearTimeout` 照樣取消得掉)。
  ⇒ 總等待 = max(引擎時間, `minThinkMs`)。**同機 A/B 實測**(本機站,只換 `script.js`,同一組 7 手 × 3 輪):中位 **1124~1416ms → 535~674ms**、
  平均 1321~1490 → 716~828、最快 734~990 → 408~436、最慢 2627~2832 → 1713~1836;rAF 最大間隔 150~167ms 兩邊一樣(沒有換來新的卡頓)、console 零錯誤。
  ★ **其他三檔的 `thinkDelay` 不要一起砍**:easy/normal/hard 幾乎瞬間就算完,沒有那個停頓會像作弊 —— 那是難度設計的一部分,不是浪費。
  ⚠ 量法:別用「感覺變快了」。這件事量的是**畫面上的等待**(從點下去到電腦的子出現),`scripts/measure-master-wait.mjs` 那型的量法;
  也別只量一輪 —— 開局書有隨機性,同一組手也會落在不同局面。
- **2026-09-06 🧵 引擎搬 Web Worker + 🛡 困難檔接防守層**(使用者拍板「兩個都做」;SW **v21**):
  `ai-worker.js`(module worker,零邏輯殼)跑 `chooseBestMove` / `chooseDefensiveMove`;`script.js` 8b 節 `engineMoveAsync` 是橋——Worker 建不起 / 出錯 / 超時(預算+2.5s)一律退回同步算(行為同搬之前,只是會凍)。
  `startAiTurn` 用世代號 `aiGen` + `aiThinking` 守「Worker 回來時世界變了就丟」;`showHint` 先出「思考中」再顯示,盤面變了就不顯示。
  困難檔 `defend:true`:先問引擎守的那幾層(成五/擋五/破對手 VCF/擋活三・破對手 VCT,400ms),沒威脅回 null 走舊路(打分 + 3% 故意犯錯)⇒「不會漏擋、但仍會犯錯」;easy/normal 不准接(static.test 釘)。
  smoke-ai ⑥:`window.__aiEngineMode === "worker"` + rAF 最大間隔 < 400ms(之前大師一手凍 ~0.9 秒);`LEVEL=hard` 再跑一次。

### 待做
見 `roadmap.md`。

## 一檔一責

| 檔案 | 責任 |
|---|---|
| `index.html` | 版面骨架、左側控制面板、`<dialog>`。**無內嵌 JS** |
| `style.css` | 全部樣式。棋盤幾何在 `.board-3d` / `.grid-line` / `.intersection` / `.stone` |
| `script.js` | 遊戲主體(ES module):建盤、落子、AI、計時、線上、PWA 註冊 |
| `game-rules.js` | 純函式規則(禁手判定、威脅分析),對局 AI 用 |
| `ai-engine.js` | 對局引擎(純函式、零 DOM):**大師檔與 💡 提示**用。分層決策(成五/擋五/VCF/破 VCF/VCT/擋活三/深算),戰術層 import `puzzle-solver.js`;回 `{row,col,reason}`,reason 給氣泡念 |
| `ai-worker.js` | 引擎的 Web Worker 殼(module worker,零邏輯):收 `{id,fn,board,size,color,opts}` 回 `{id,move,error}`。**要進 SW CORE_ASSETS 與 stage SITE_FILES** |
| `puzzle-solver.js` | 殘局解題器(純函式、零 DOM):威脅空間搜尋 / VCF。生成、測試、瀏覽器端判定**同一支** |
| `puzzles.js` | 殘局題庫(**自動產生,不要手改**;改 `scripts/gen-puzzles.mjs` 再 `npm run puzzles` / 補題 `npm run puzzles:more -- <seed>`)。含 `PUZZLE_META.runs` 生成歷史 |
| `daily-picker.js` | 每日挑戰抽題(純函式):本地日期 → FNV → 三段階梯各抽一題,全世界同一組 |
| `service-worker.js` | PWA 快取。`CACHE_NAME` **改任何殼層檔就要 bump**;`CORE_ASSETS` 含 puzzle-solver.js / puzzles.js / daily-picker.js / ai-engine.js / ai-worker.js |
| `scripts/gen-puzzles.mjs` | 題庫生成器:自我對弈 → 解題器證明 → 分級挑題 → 寫 puzzles.js(種子+局數決定,可重現) |
| `scripts/smoke-puzzles.mjs` | 解謎流程真瀏覽器冒煙(Playwright,借 Desktop/hfpc-sparks-hub 的;不在 npm test 裡) |
| `scripts/smoke-resume.mjs` | 接續上一盤真瀏覽器冒煙(15 項;同樣借 Playwright、不在 npm test 裡)。**動 `replaying` / `commitMove` / 開機序列就要跑它** |
| `scripts/smoke-ai.mjs` | 大師檔 + 💡 提示真瀏覽器冒煙(8 項;自己起 127.0.0.1:8766,`BASE=` 可打線上;借 Playwright、不在 npm test 裡)。**動 `ai-engine.js` / `chooseAiMove` / `showHint` 就要跑它** |
| `scripts/ai-bench.mjs` | 新引擎 vs 舊大師對打(舊 `chooseAiMove` master 檔逐行搬進去當基準)。改了引擎手跑一次、結果記進 HANDOFF;不在 npm test 裡(一局幾十秒) |
| `tests/` | `game-rules.test.mjs`(規則)+ `ai-engine.test.mjs`(引擎戰術 24 項,解題器當裁判)+ `puzzle-solver.test.mjs`(解題器)+ `puzzles.test.mjs`(**逐題重證**)+ `daily-picker.test.mjs`(每日抽題掃 400 天)+ `static.test.mjs`(靜態字串) |

棋盤座標的單一真相:`script.js` 的 `ratioAtIndex()` / `CELL_RATIO` / `MARGIN_RATIO` / `HOTSPOT_RATIO`。

## ⚠ 本機地雷(踩過的,別再踩)

1. **★ 全域 `button` 樣式會打到棋盤交點。**
   `.intersection` 是 `<button>`。`button:hover:not(:disabled)` 的優先序 (0,2,1) 高於 `.intersection` (0,1,0),
   會**整條取代**交點的 `transform`。舊版交點靠 `translate(-50%,-50%)` 置中,於是滑鼠一移上去,
   該格連同棋子往右下跳**半格**(實測 15×15:+20.06 / +19.04 px),移開才復原。
   → 現在:① `button:not(.intersection):hover` ② 交點改 `inset`/負邊距置中,不靠 transform
     ③ `.intersection` 明寫 `transform/filter/transition: none`。
   **新增任何全域 button 樣式前,先想一下棋盤。**
2. **定位不要用 `transform`。** 置中用 `inset: calc((100% - 尺寸)/2)` 或負邊距;
   `transform` 只留給動畫特效,靜止態必須是 `none`。`@keyframes` 若每格都得複寫 `translate(-50%,-50%)`,那就是設計錯了。
3. **格線要以「線中心」對齊座標。** 只設 `left: pos%` 是把線的**左緣**貼上去,整張網格會偏半條線寬(實測 0.78px)。
   現在靠 `margin-left: calc(max(1px,0.24%) * -0.5)` 校正。
4. **改了 `index.html`/`style.css`/`script.js`/`game-rules.js` 就要 bump `service-worker.js` 的 `CACHE_NAME`**,
   否則已安裝的 PWA 永遠吃舊快取(它是 cache-first)。`tests/static.test.mjs` 有硬編版本號,要一起改。
   **0906 起還要一起改 `index.html` 的 verTag(summary 與簡歷)並在 CLAUDE.md 現況寫一條 SW vN**,`tests/vertag.test.mjs` 會紅。
5. **push 到 GitHub 不會上線。** 見下面「部署」。
6. **部署清單的單一真相之源是 `scripts/stage.mjs`**,不要另外手抄一份要上傳哪些檔。
   它同時會檢查 `service-worker.js` 的 CORE_ASSETS 每一項都真的在 `.deploy/` 裡
   (少一個 → 安裝時 `cache.addAll` 整批失敗 → PWA 靜默地不再離線可玩)。
7. **`puzzles.js` 不要手改。** 每題都由解題器證明過、`npm test` 每次重證;手擺的題目直覺錯誤率實測七成
   (這輪我手算「活四怕反衝四」就是錯的,被解題器抓出來)。要更多/更難的題:改 `scripts/gen-puzzles.mjs` 的 `TIERS` 配額,
   `npm run puzzles` 重生(約 12 分鐘;預算是**局數**不是秒數,才可重現)。改了 `puzzle-solver.js` 也要重跑測試——舊題可能不再成立。
8. **`script.js` 第 19 節(解謎)不放 module 層 `const`。** 第 4 節 init 在檔案前面就會呼叫 `buildPuzzleList()`,
   那時第 19 節的 `const` 還在 TDZ,整支模組會炸(同檔頭「這些必須在 top-level 就 hoist 完成」那條)。函式宣告可以,`const` 不行。
9. **解謎的對手不准借 `AI_LEVELS.hard`**(會故意犯錯、帶隨機)—— 一律走 `puzzleBestDefence`;`tests/static.test.mjs` 釘死了。
   每日挑戰(第 20 節)用 hard 是刻意的難度設計,不在此限。
10. 解謎採**自由規則**(五連或以上即勝、無禁手),與 `commitMove → checkWinFull` 一致;禁手開關在解謎裡刻意不生效,
    解題器也照這個規則證明。要改規則兩邊要一起改、題庫要重生。
11. **這台機器(agape250,Node 24.13.0 Windows)呼叫 `fs.rmSync(x, {recursive:true})` 或 `fs.cpSync(dir, dst, {recursive:true})`
    會讓 node 整個崩潰**(exit 0xC0000409,連刪不存在的目錄也崩、什麼都不印,shell 只看到 exit 127)。
    `npm run stage` 因此靜默失敗、`.deploy/` 是舊的或缺 icons/、部署會把壞版推上去。
    已改用 `fs/promises` 的 `rm` + 自己遞迴 `copyFileSync`;新腳本要刪/複製目錄一律照這個寫。
    ★ 驗法:`node scripts/stage.mjs; echo $?` 一定要看到「✅ .deploy/ 已備妥」那行,只看 exit code 不夠(npm 會吃掉)。
12. **題目 id 是局面的內容雜湊,不是序號。** 玩家進度(`gomoku.puzzles` / `gomoku.daily`)都用 id 當鍵;
    `tests/puzzles.test.mjs` 會重算雜湊比對。要加題用 `npm run puzzles:more -- <seed>`(保留現有、只補缺),
    全部重生(`npm run puzzles`)也不會改變沒動過的題的 id。**不要手改 setup、不要手編 id。**
13. **每日挑戰與解謎共用第 19 節的流程**,分歧只在 `mode === "daily"` 幾個點(`puzzleEls()` 寫到哪個面板、
    `dailyState` 決定題目、`recordDailySolve` 記進度)。要改解題流程改第 19 節一處就好;不要為每日另寫一套。
14. **`replaying` 旗標:任何「把棋譜放回盤上」的路徑都必須包在 `replaySilently()` 裡。**
    `localStorage` 五個鍵現在都是「有寫也有讀」的完整對(`stats`/`settings`/`puzzles`/`daily`/`session`);
    `gomoku.session` 的讀取半邊 2026-09-04 補上了(第 16b 節:`readSession` / `offerResume` / `resumeSession`)。
    ★★ **為什麼需要這個旗標**:重播是走 `commitMove`,而它帶四個副作用——落子音效、旁白氣泡、
    落下動畫,以及**最後一手觸發 `finalizeGame`**。第四個是真的 bug:
    **載入一盤「已下完」的棋譜,本機雙人的勝場數會直接加一**,而那盤棋不是使用者下的。
    現在有三條路徑走重播(匯入棋譜 / 分享連結 / 接續上一盤),`replaySilently()` 把它們全包起來:
    期間**不出聲、不冒泡、不動畫、不計分、不存檔**;`resetGame` 在重播中也不踢 AI、不起鐘、不覆蓋存檔。
    ⇒ **以後再加任何一條重播路徑,一律包 `replaySilently()`**;static test 會數 `replaySilently(` 的出現次數。
    ⚠ `hook localstorage-key-guard` 現在對這支檔仍會提醒「讀了從不寫」——那是它只看單檔的限制,已是誤報。
    ⚠ **計時器刻意不存**:`perMoveSeconds` 是「每一手」的限時、每手都重設 ⇒ 接續回來拿到滿鐘
    本來就對(被打斷、重新輪到你就給完整思考時間)。0903 的卡把它列成第四個地雷,**那是誤判**。

16. **★★ `const` 不會像 `function` 那樣提升到「可用」——開機那段程式碰不到檔案下半部的 `const`。**
    2026-09-04 實錄:`offerResume()` 在開機(約第 148 行)就跑,而 `const RESUMABLE_SIZES` 原本
    宣告在第 16b 節(約第 1030 行)⇒ **TDZ 的 `ReferenceError`**,
    而且它一拋,**開機序列後面那行 `startAiTurn()` 也整個沒跑**。
    ★★ **`npm run verify` 完全綠**(`node --check` 只驗語法、單元測試載不進 DOM 耦合的 `script.js`),
    部署也會全綠,只有**真的開一次瀏覽器**才看得到。
    ⇒ 開機序列(第 4 節)呼叫得到的東西,`const` 一律宣告在第 2 節「狀態」那裡。
15. **加題不是換種子。** 生成器的桶滿了就不再搜那一類(`needKind`),所以配額滿的情況下
    `npm run puzzles:more -- <新種子>` 會在幾秒內誠實回報「新增 0」。要更多題**先調 `TIERS` 的 `want`**。

## 部署

Cloudflare Pages 專案 `5-chess` 是 **direct upload**(不連 Git),所以由
`.github/workflows/deploy-cloudflare.yml` 用 wrangler 推上去。

- **push 到 main → CI 跑 `npm run verify`,再自動部署到 pages.dev。** ⚠ **截至 2026-09-06 secrets 沒設 ⇒ CI 實際只驗證、不部署**(annotation 明寫「已跳過部署」但 run 是綠的)——線上版本**只靠本機 `npm run deploy`**;0906 深夜就是只看這一行以為推了就會上,等了十分鐘線上還是舊版。
  前提是 repo 已設好 secrets `CLOUDFLARE_API_TOKEN` 與 `CLOUDFLARE_ACCOUNT_ID`;
  **沒設好時部署那一步會被跳過、CI 仍是綠的**(只跑驗證),不會留紅燈。
- 本機要手動出一版:`npm run deploy`(= verify → stage → wrangler pages deploy)。

部署後驗版號:
```bash
curl -s "https://5-chess.pages.dev/service-worker.js?b=<隨機數>" | head -1
```

## 驗收

```bash
npm run verify        # lint + 單元測試(必須綠)

# 動了 replaying / commitMove / 開機序列 / localStorage 讀寫 → 一定要再跑真瀏覽器冒煙:
python -m http.server 8765 --bind 127.0.0.1      # 另一個視窗
node scripts/smoke-resume.mjs                    # 接續上一盤(15 項)
node scripts/smoke-puzzles.mjs                   # 解謎流程(23 項)
node scripts/smoke-ai.mjs                        # 大師檔+提示+兩件套+Worker(自己起 8766,不必先開 http.server)
LEVEL=hard node scripts/smoke-ai.mjs             # 困難檔再跑一次(防守層)
npm run bench:ai                                 # 動了 ai-engine.js → 新引擎 vs 舊大師 6 局,結果記進 HANDOFF
```
★★ **`npm run verify` 綠 ≠ 開得起來。** `script.js` 與 DOM 耦合、單元測試載不進去,
`node --check` 只驗語法 ⇒ **TDZ 的 ReferenceError、開機序列被中斷、狀態列說謊這三類全部驗不到**
(2026-09-04 三個都真的踩到了,見地雷 16)。
★ 冒煙紅了先問「**是產品錯還是驗法錯**」:0904 那輪連三次紅燈全是驗法寫錯
(4 手後輪黑不是輪白 / 第 9 手成五就 break 所以 9 顆不是 10 顆 /
`page.goto(BASE + "#share=...")` 是**同文件 hash 跳轉不會重跑 script.js**,不 `reload()` 會**假綠**)。
版面/對位類改動**一定要用真瀏覽器量**,而且:
- 量「棋子 vs 格線」,**不要只量「棋子 vs 它所屬的交點」**——兩者會一起位移,量出來永遠是 0,會誤判沒問題。
- hover 類問題要量**三態**:hover 前 / hover 中 / 移開後,並印 `getComputedStyle(el).transform`。
