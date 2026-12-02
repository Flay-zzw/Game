# 3D 围桌场景概念图 v1

日期：2026-11-19

用途：视觉评审。用户已明确立体场景和独立人物形象；本提案中的横屏、夜间会客室、人物性别与具体服装尚未确认。使用内置 imagegen 生成，概念图不代表实际模型或可运行游戏。

生成结果：[3D 围桌场景概念图 v1](3d-table-scene-v1.png)。2026-11-19 用户评审后要求进一步卡通化，本版不采用为美术基准；后续卡通 v2 已获风格认可。图中的手牌展示和状态数字仅为美术示意，实际牌数、合法操作、公开状态和隐藏信息以设计文档规则与程序为准。

## 评审重点

- 人物应坐在同一立体空间里，脸型、发型、轮廓、服装和动作各有辨识度。
- 镜头能看见对手的神情和相互观察，同时保留牌桌信息与自己的操作空间。
- 角色与场景是画面主体，界面避免大块面板遮挡。

## 生成提示词

```text
Use case: stylized-concept
Asset type: landscape 16:9 3D anime multiplayer card game art-direction screenshot.
Primary request: a beautiful, genuinely dimensional game scene of four distinct adult anime human characters physically seated around one oval card table, bluffing each other in a stylish intimate celestial lounge. It must look like a polished rendered 3D game with sculpted hair, modeled clothing, volumetric bodies, coherent perspective and contact shadows.
Composition: player's seated viewpoint across table, three opponents clearly visible at different positions around the table; a sliver of the local fourth player's shoulder and hand in foreground. Characters and their expressive faces dominate, tabletop actions easily readable, balanced inviting composition.
Characters: Leo, charismatic man with swept amber hair, ivory/gold short jacket with subtle lion details, confident smirk and forward leaning pose; Cancer, woman with silver-blue braided hair, navy velvet clothing with pearl moon accessories, soft distinctive face, reserved watchful pose; Scorpio, sharp-eyed man with asymmetric dark purple hair, burgundy tailored jacket and scorpion brooch, sly relaxed pose. Local Gemini has pale hair and asymmetric cyan/amber sleeve. Original recognizable silhouettes, distinct face shapes, hairstyles, outfits, expressions; tasteful astrology motifs, attractive refined anime art direction.
Scene: warm brass pendant lights, deep indigo starry arched windows, elegant small art-deco celestial room, wood and brass, rich teal felt table. Two face-down cards in the table center, a small upright target card marked A. Opponents naturally look at each other or the recent play. Lighting warm on faces, cool moonlight accents; rich material detail, game-ready stylized rendering rather than flat illustration.
HUD: understated integrated translucent nameplates '狮子座', '巨蟹座', '天蝎座', tiny card-count indicators; five own cards A A K Q JOKER along bottom, modest buttons '出牌' '质疑' '技能', a tiny voice icon. No large panels. No flat portraits or emoji replacing characters. No website dashboard, mobile phone bezel, logo or watermark. No violence or gore. This is one cohesive believable in-game scene, not a concept sheet.
```
