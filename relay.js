/* relay.js — 一人一手的接力玩法(本機雙人 pvp 專用，純函式、零 DOM)
   由來：使用者原話「一人一手的接力玩法，直接做」——小組或家庭聚會用：同機雙人對弈時
   可以開「接力」，黑隊、白隊各 2~4 個人，同一隊的人輪流下，每人只下一手就交給隊友；
   棋的規則完全不變，只是多了「現在輪到這一隊的第幾位」。

   ★ 不另外存一份「目前輪到第幾位」的進度：每隊目前該輪到的位子，純粹是
   「這一隊已經下過幾手 % 每隊人數」，從 moveHistory（script.js 既有的那一份）當場算出來。
   好處是悔棋 / 重做天然正確——moveHistory 被 undoMove 退回幾步，位子就自動跟著退回去，
   不必另外寫一條「悔棋要同步退位子」的程式（也就不會漏改、忘記同步）。

   只服務本機雙人（mode === "pvp"）：對電腦（pve）與線上對戰（online）不開放，
   由呼叫端（script.js）自行判斷 mode === "pvp" 才用這支。 */

/** 這一隊（黑 / 白）在這份棋譜裡已經下過幾手 */
export function countTeamMoves(moveHistory, color) {
  let n = 0;
  for (const m of moveHistory || []) if (m && m.color === color) n++;
  return n;
}

/** 每隊人數夾在 2~4（非數字、NaN、超出範圍一律夾回界線；預設 2） */
export function clampTeamSize(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return 2;
  return Math.min(4, Math.max(2, v));
}

/** 這一隊目前輪到第幾位（0-based），= 已下手數 % 每隊人數 */
export function currentRelayIndex(moveHistory, color, teamSize) {
  const size = clampTeamSize(teamSize);
  return countTeamMoves(moveHistory, color) % size;
}

/** 給人看的位子（1-based）：第 1 位、第 2 位…… */
export function relayPosition(moveHistory, color, teamSize) {
  return currentRelayIndex(moveHistory, color, teamSize) + 1;
}

/** 畫面上那一行提示文字，例如「輪到：黑隊 第 2 位」 */
export function relayStatusText(color, position) {
  const team = color === "black" ? "黑隊" : "白隊";
  return `輪到：${team} 第 ${position} 位`;
}
