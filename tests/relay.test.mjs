/* relay.test.mjs — 🧑‍🤝‍🧑 接力玩法的純邏輯（relay.js）：輪替順序、每隊人數 2~4、悔棋退回順位 */
import { countTeamMoves, clampTeamSize, currentRelayIndex, relayPosition, relayStatusText } from "../relay.js";

let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("  ✗ " + m); } };
const mv = (color) => ({ row: 0, col: 0, color });

/* ① 每隊 2 人：同一隊連續下 ⇒ 位子 1,2,1,2,1… 繞回去 */
{
  let h = [];
  const want = [1, 2, 1, 2, 1];
  for (let i = 0; i < want.length; i++) {
    ok(relayPosition(h, "black", 2) === want[i], `黑隊 2 人第 ${i + 1} 次該輪到第 ${want[i]} 位（實際 ${relayPosition(h, "black", 2)}）`);
    h.push(mv("black"));
  }
}

/* ② 每隊 3 人 / 4 人：一樣照 (已下手數 % 人數) + 1 遞增、滿了繞回第 1 位 */
for (const size of [3, 4]) {
  let h = [];
  for (let i = 0; i < size * 2 + 1; i++) {
    const want = (i % size) + 1;
    ok(relayPosition(h, "white", size) === want, `每隊 ${size} 人、白隊第 ${i + 1} 次該輪到第 ${want} 位（實際 ${relayPosition(h, "white", size)}）`);
    h.push(mv("white"));
  }
}

/* ③ 黑白隊各自獨立計數，互不影響（正常對弈：黑白交替落子） */
{
  const h = [mv("black"), mv("white"), mv("black"), mv("white"), mv("black")];
  ok(countTeamMoves(h, "black") === 3, "黑隊下了 3 手");
  ok(countTeamMoves(h, "white") === 2, "白隊下了 2 手");
  ok(relayPosition(h, "black", 2) === 2, "黑隊 2 人下了 3 手 ⇒ 下一手輪到第 2 位（0-based 1 % 2）");
  ok(relayPosition(h, "white", 2) === 1, "白隊 2 人下了 2 手 ⇒ 下一手輪到第 1 位（繞回）");
}

/* ④ 正常對局模擬（team size 2）：黑白交替落子，確認每一步「輪到的那隊、第幾位」都對 */
{
  let h = [];
  // (下一手輪到, 預期顏色, 預期位子)
  const steps = [
    ["black", 1], ["white", 1], ["black", 2], ["white", 2], ["black", 1], ["white", 1],
  ];
  const order = ["black", "white"];
  for (let i = 0; i < steps.length; i++) {
    const [color, want] = steps[i];
    ok(relayPosition(h, color, 2) === want, `第 ${i + 1} 手前，${color} 該輪到第 ${want} 位（實際 ${relayPosition(h, color, 2)}）`);
    h.push(mv(color));
  }
}

/* ⑤ 悔棋退回順位：history 少一步，位子要跟著退回去（不是另外存一份、而是直接重算） */
{
  // 2 人一隊，黑白交替下了 5 手：黑(位1) 白(位1) 黑(位2) 白(位2) 黑(位1)
  const full = [mv("black"), mv("white"), mv("black"), mv("white"), mv("black")];
  ok(relayPosition(full, "white", 2) === 1, "悔棋前：下一手輪到白隊第 1 位");
  // 悔掉最後一手（黑的第 3 手，是黑隊第 1 位下的）
  const undone = full.slice(0, -1);
  ok(relayPosition(undone, "black", 2) === 1, "悔棋後：黑隊退回第 1 位（原本下那一手的人，可以重下）");
  ok(countTeamMoves(undone, "black") === 2, "悔棋後黑隊只剩 2 手");
}

/* ⑥ 每隊人數夾限：非數字 / 超出範圍一律夾回 2~4，預設 2 */
{
  ok(clampTeamSize(2) === 2 && clampTeamSize(3) === 3 && clampTeamSize(4) === 4, "2/3/4 原樣通過");
  ok(clampTeamSize(1) === 2, "小於 2 夾回 2");
  ok(clampTeamSize(0) === 2, "0 夾回 2");
  ok(clampTeamSize(-5) === 2, "負數夾回 2");
  ok(clampTeamSize(5) === 4, "大於 4 夾回 4");
  ok(clampTeamSize(99) === 4, "離譜大的數夾回 4");
  ok(clampTeamSize(NaN) === 2, "NaN 當成預設 2");
  ok(clampTeamSize("abc") === 2, "非數字字串當成預設 2");
  ok(clampTeamSize(undefined) === 2, "undefined 當成預設 2");
  ok(clampTeamSize(null) === 2, "null 當成預設 2");
  ok(clampTeamSize("3") === 3, "數字字串照常轉換（select 的 value 是字串）");
  ok(clampTeamSize(2.6) === 3, "小數四捨五入");
}

/* ⑦ currentRelayIndex 是 0-based，relayPosition 永遠 = currentRelayIndex + 1 */
{
  const h = [mv("black"), mv("black")];
  ok(currentRelayIndex(h, "black", 2) === 0, "0-based：下過 2 手、每隊 2 人 ⇒ index 回到 0");
  ok(relayPosition(h, "black", 2) === 1, "1-based：對應上面的 index 0 應為第 1 位");
}

/* ⑧ 顯示文字：黑隊 / 白隊 + 位子 */
{
  ok(relayStatusText("black", 2) === "輪到：黑隊 第 2 位", `文字錯：${relayStatusText("black", 2)}`);
  ok(relayStatusText("white", 1) === "輪到：白隊 第 1 位", `文字錯：${relayStatusText("white", 1)}`);
}

console.log(fail ? `🔴 relay ${fail} 項紅` : "✅ relay 全過");
process.exit(fail ? 1 : 0);
