# 整场结算画面概念 v1

日期：2026-11-21

状态：2026-11-21 用户明确回复“可以”，整场结算画面按本版继续推进。使用内置 imagegen，参考白羊 v7 及整桌对局 v3，生成[整场结算概念图](match-results-v1.png)。实际模型、动画、结算程序和交互仍待实现。

示例：白羊为最后存活的获胜者，左侧展示获胜角色，右侧列出各人昵称、星座、整场用时与技能使用情况。所有昵称、08:42 用时和技能使用状态均为美术示例，不代表实际对局记录。

主入口为返回原房间，保留成员和语音，可换角色、重新准备，再由房主开始。结算不自动开始新整场，不要求退出语音或重新建房；下一整场技能与个人转轮按既定规则重置，不新增积分、排名奖励或养成机制。

已检查获胜者、四角色头像、技能名称与状态、用时、返回房间入口及关麦不等于退出语音的区分。此图不代表模型、动画、结算程序或交互已实现。

## 完整提示词

```text
Use case: ui-mockup / stylized-concept.
Create ONE landscape 16:9 polished 3D CARTOON WHOLE-MATCH RESULTS screen for the established zodiac bluffing card game.
Reference 1 is approved ARIES character identity: sunny handsome cartoon young man, pale-blue sculpted hair with white forelock, ivory ram-horn accessories, blue/white varsity jacket, gray-blue trousers and sneakers, balanced moderate head size.
Reference 2 is established warm midnight celestial lounge art and approved GEMINI, LEO and SCORPIO identities for small result-row portraits: Gemini blonde bob/cyan forelock/yellow top; Leo amber hair/caramel jacket/ivory fluffy collar; Scorpio plum ponytail/burgundy jacket/scorpion clip. Preserve these identities and warm 3D CARTOON materials and lighting, not anime realism or huge chibi heads.
Scene: the local ARIES is the last surviving winner of a finished whole match. LEFT HALF shows full-body 3D Aries standing in the lounge with a bright delighted confident smile, one fist raised gently in celebration and other hand relaxed at hip. Natural cartoon pose, complete shoes visible, moderate proportions. Small warm golden zodiac floor light and a few restrained star sparkles suggest victory, not giant crown, huge throne or money rewards. Starry indigo arched windows, dark wood, teal furniture, soft warm pendant lights, attractive real 3D depth and contact shadows; character dominates rather than a flat illustration.
Above/near him elegant title exactly '本场胜者', name line exactly '白羊座 · 我'. No invented game brand or tournament rank.
RIGHT HALF: a clean comfortable dark-teal/indigo result panel with restrained warm-gold edge, cream Chinese typography, small character portraits and good spacing. Header exactly '整场结算'. Short duration line exactly '整场用时 08:42'.
Four rows under headings '玩家', '星座', '技能使用':
1 ARIES portrait, '我', '白羊座', '拍案而起 · 已使用', one small tasteful winner star/tag '胜者'.
2 GEMINI portrait, '阿青', '双子座', '双面交易 · 未使用'.
3 LEO portrait, '小狮', '狮子座', '王者威压 · 已使用'.
4 SCORPIO portrait, '小蝎', '天蝎座', '洞察 · 已使用'.
No placement/rank numbers, no detailed death order, no guessed survival score, no skill recharging button, no progression stats, currencies, XP, rewards, points or ads. The only claimed outcome is Aries wins. Name, zodiac, whole-match time and skill-use statuses are the useful summary.
BOTTOM RIGHT/MIDDLE: one clear prominent light-blue rounded primary button exact '返回房间'. Small one-line explanation exact '保留成员与语音，可换角色再准备'. This returns to SAME friend room, does not instantly restart and does not require new room creation. A small microphone icon with slash and label '麦克风：关闭' remains at upper-right, indicating local mute rather than forced voice disconnect; keep service connection implied. No '退出语音', no automatic rematch countdown, no '立即开始' button, no forced shared ready state.
UI is moderate and tidy, main focus still winner's distinct 3D character and warm room. No giant website dashboard grid, fake phone frame, logos or watermark. Portraits must be proper approved characters, not zodiac emojis. Refined inviting cheerful polished CARTOON 3D mobile social-game screenshot concept with legible Chinese text.
```

