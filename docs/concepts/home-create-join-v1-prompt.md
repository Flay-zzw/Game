# 首页与创建加入房间概念 v1

日期：2026-11-21

状态：2026-11-21 用户明确回复“可以”，首页与创建/加入房间入口按本版继续推进。使用内置 imagegen，参考白羊 v7 及整桌对局 v3，生成[首页概念图](home-create-join-v1.png)。实际建房、加入和界面交互仍待实现。

本轮评审：创建房间主入口、输入六位房间码加入、玩法说明和声音设置。无房间码时加入按钮置灰，填满六位后才允许提交；实际提交仍需验证房间存在与可加入状态。“好友牌局”只是页面描述标题，游戏正式名称未定。

左侧白羊与背景双子、狮子、天蝎用于表现好友围桌的卡通 3D 氛围；没有实际创建房间、展示真实成员或要求首页开麦。进房后的默认关麦、手动准备与房主开始规则保持不变。

已检查角色辨识、主要文字、六个输入格、主次入口和加入按钮初始状态。图片只为视觉概念，不代表账号、建房、加入、键盘输入、说明弹层或声音交互已实现。

## 完整提示词

```text
Use case: ui-mockup / stylized-concept.
Create ONE polished landscape 16:9 3D CARTOON HOME / CREATE AND JOIN FRIEND ROOM screen for the established zodiac bluffing card game.
Image 1 is exact ARIES character identity and moderate head/body proportions: sunny friendly cartoon young man, pale sky-blue sculpted hair with white forelock, ivory ram-horn accessories, blue/white varsity jacket, gray-blue trousers, sneakers.
Image 2 is shared 3D midnight celestial lounge world and approved background friends GEMINI (blonde bob/cyan forelock/yellow shirt), LEO (amber hair/caramel jacket/ivory collar), SCORPIO (dark plum ponytail/burgundy jacket). Preserve identities, rounded 3D cartoon forms, simplified matte materials, soft warm light and moderate head sizes, not photorealism or huge chibi heads.
This is the game's ROOT HOME screen, before a room exists. Do NOT show a real room code, current room roster, readiness controls, player account/profile login claims or an in-progress hand.
Composition: LEFT half has full-body selected promotional ARIES standing naturally inside the welcoming celestial lounge, casually waving the viewer toward a table with a bright confident friendly smile, all shoes visible, no portrait frame around him. Real 3D perspective, floor contact shadows, stylish rounded furniture. Behind him and farther inside the room, the three approved friends sit relaxed around a teal card table talking and smiling, smaller scale, identity recognizable but not distracting. Arched windows reveal a deep indigo starry sky, dark wood, teal upholstery, restrained brass star ornament, warm pendant lamps and a few plants. Keep the scene inviting and readable, not a grand palace or busy casino. No guns, weapon animations or fantasy effects.
RIGHT half has a clear comfortable menu integrated into scene, dark-teal/indigo rounded frosted surfaces, restrained warm-gold edges, cream Chinese typography, light-blue primary action, generous touch spacing. Modest top heading exactly '好友牌局' as a neutral screen heading, not a new brand/logo. Small subtitle exactly '和朋友一起玩，2～4人开局'.
Two clear entry groups:
1 Prominent available primary light-blue button exact '创建房间', small supporting line '创建后邀请朋友加入'. This is just a button, do not show any room already created.
2 Secondary compact join area titled exactly '加入房间', short prompt '输入6位房间码', SIX EMPTY digit input cells in one row, no numbers in them, then a visibly disabled muted gray-indigo button exact '加入房间' until all six digits entered. No random sample code, no actual keyboard overlay or fake successful join.
Small secondary actions below the entry groups: a simple book icon with text '玩法说明', a simple speaker icon with text '声音设置'. No extra menu categories, no shop, ranks, reward claims, gacha, currency, daily tasks, strangers matchmaking, ads or paid unlocks.
Do not include an active microphone control or request microphone permission on home screen; microphone is voluntarily enabled after entering a room according to established game flow. No automatic matchmaking/start countdown and no readiness button on home page.
Keep menu moderate in size and the independent volumetric characters and attractive shared room a strong visual presence; not a web dashboard, flat poster or giant grid of UI cards. No phone bezel, external logo, watermark, account IDs or implementation details. Crisp legible text and coherent 3D cartoon anatomy, inviting polished mobile social-game home screen concept.
```

