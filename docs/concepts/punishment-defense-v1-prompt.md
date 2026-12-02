# 处罚与防御画面概念 v1

日期：2026-11-21

状态：2026-11-21 用户明确回复“可以”，处罚与防御画面按本版继续推进。使用内置 imagegen，以整桌对局 v3 为场景编辑目标、金牛 v1 为本机角色参考，生成[处罚与防御概念图](punishment-defense-v1.png)。实际模型、动画和交互仍待实现。

示例：目标牌 A，金牛质疑上一手 A 与 Joker 失败，需接受普通一枪处罚；公开已空枪两次，金牛技能尚未使用，合法可用。当前是开枪前 8 秒防御窗口，尚未开枪，也未消耗技能。揭牌原因、受罚者、枪数、倒计时、技能状态和免罚入口同时可见。

本例没有其他护人者；不发动有效免罚时继续处罚。通用流程仍按完整规则处理本人自保优先、其他合法护人者与多人竞争，不能把示例文案解释为忽略其他人的保护。免罚生效才取消整个处罚，不推进弹巢、不公开本次实弹或空弹结果；超时不自动消耗技能。

已检查揭示牌 A/Joker、公开空枪两次与单枪免罚合法性、8 秒窗口、技能入口、牌面与隐藏转轮结果的区分及主要文字。其他计数与手持卡数为美术示意；界面不等于规则程序验收。图为美术概念，不代表模型、动画、多人连接或交互已实现。

## 完整提示词

```text
Use case: ui-mockup / precise scene edit.
Image 1 is the edit target: established 3D CARTOON game-table scene, camera, room, opponents and UI style.
Image 2 is TAURUS identity reference, replacing ONLY the local foreground Aries player. Taurus has brown chunky hair, small golden bull horns and forest-green jacket, sturdy but appealing adult cartoon build.
Create ONE landscape 16:9 scene concept at the PRE-SHOT PUNISHMENT DEFENSE WINDOW after a failed challenge. Preserve the actual spatial table, starry warm celestial lounge, three opponents GEMINI left / LEO center / SCORPIO right, their established identities and clothes, rounded 3D CARTOON rendering, moderate head sizes, soft warm light and camera perspective. Local Taurus partial back/shoulder and hint of bull horns at bottom-left, do not block table.
Exact scenario: target rank A. Local Taurus challenged Leo's latest TWO cards, revealed A and JOKER, both truthful. Taurus therefore faces ONE ordinary shot. He has TWO prior blank shots publicly known, his once-per-match immunity is UNUSED and legally AVAILABLE. This frame is BEFORE any shot or skill commitment, with 8-second defense countdown. No live/blank result is known or displayed.
At table center show exactly TWO FACE-UP REVEALED cards clearly marked A and JOKER, physically on felt with coherent perspective, target plaque '目标牌 A' still visible. Do not expose other players' hand faces. Leo has a confident amused reaction, Gemini watches with a playful sympathetic expression, Scorpio looks interested, no taunting text or violence.
Make the defense decision clear with a compact beautiful integrated dark-teal/indigo and gold message banner across the lower-middle TABLE AREA, never covering opponents' faces. Exact prominent heading '质疑失败'. Short explanation '上家两张牌均为真牌'. Clear consequence '受罚者：我（金牛座）' and '本次处罚：1枪'. A distinct round countdown near decision panel reads '防御时间' and '8秒'. Small status '尚未开枪'.
Local bottom-left label exact '金牛座（我）', small PUBLIC status label '空枪 2次', small '技能未使用'. Keep any local hand cards subordinate and visually paused/dimmed; normal play controls are replaced during this phase, no active '出牌' or '质疑' buttons.
BOTTOM RIGHT decision: ONE large light-blue/soft-gold shield-icon button exact '发动无懈可击'. Under it short clear benefit '免除本次处罚，跳过开枪'. Small once-per-match tag '整场限用一次'. Nearby quiet explanatory text '未使用技能则继续处罚'. No active '开枪' button while defense countdown runs, no early-skip button, no automatically spent immunity, no celebratory shield already protecting him before he presses the skill. Other controls minimal: small microphone icon remains at upper-right, no chat log.
Do NOT show a bullet, cylinder contents, red/green hidden result, lethal prediction, gun firing, muzzle flash, injuries, blood, weapon aiming or a character already eliminated. No gun animation is needed for this pre-shot decision frame. This is an inviting cartoon card-game UI state, not an action shooting scene. Keep warm 3D characters and coherent scene main visual appeal; clear hierarchy of reason, recipient, shot count, timer and available self-defense. No huge modal hiding scene, no extra stats or pages, no logo, watermark or phone frame.
```

