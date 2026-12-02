# 白羊座 2D 表现 v1

使用内置 image_gen，以原透明十二角色图集左上角的白羊为身份和画风参照，制作独立高清待机立绘及六格动作图集。原图集保留，其余十一角色继续使用原立绘。

高清待机：[aries-idle-v1.png](../../public/art/characters/aries-idle-v1.png)，实际 1254 × 1254，真实 alpha 透明。动作图集：[aries-actions-v1.png](../../public/art/characters/aries-actions-v1.png)，1536 × 1024，三列两行，每格 512 × 512，真实 alpha 透明。顺序为微笑、说话、抬手、拍桌、庆祝、失落。动作系统使用抬手和拍桌两个关键姿势配合现有动作变换，不称为完整逐帧或骨骼动画。说话开合为两帧示意，未做音素级口型。实际输出尺寸以文件测量值为准，提示词中的期望尺寸不作为交付尺寸。

## 动作图集完整提示词

```text
Use case: identity-preserve. Asset type: production transparent 2D character animation sprite sheet for an existing illustrated card game. The input image is a reference character atlas. Use ONLY the Aries boy in the TOP LEFT cell as identity/style reference; do not draw any of the other eleven characters. Create a new high resolution image, ideally 3072 x 2048 pixels, exactly THREE equal columns and TWO equal rows of SQUARE cells. SIX separate waist-up portraits of this SAME young adult sunny handsome Aries boy. Maintain his pale blue tousled hair, distinct white forelock, small curled ivory ram-horn accessories, blue eyes, pale blue and white varsity jacket over a plain white T-shirt. Keep identical face identity, head proportions, outfit details, eye-line, camera, torso width and waist baseline across all six cells. Style: finished hand-drawn 2D anime/cartoon game art, crisp navy ink linework, restrained two-tone cel shading, warm cream highlights, matching the reference. Slightly smaller head relative to torso than a chibi; not 3D. Face viewer or subtle three-quarter toward viewer. Entire character including hands stays INSIDE each cell, leave a minimum 8 percent transparent margin on all sides, clean horizontal waist crop, no part crosses a cell boundary. Top row left to right: 1) IDLE, friendly relaxed closed-mouth smile, hands lowered near own torso; 2) SPEAK, same pose as idle, lips open mid-word, lively smiling eyes, same body exactly; 3) WINDUP, confident challenge expression, one OPEN hand raised near own shoulder preparing to slap a table. Bottom row left to right: 4) SLAP IMPACT, SAME hand extended DOWNWARD at lower waist baseline with open palm horizontal facing down, slight forward lean and assertive open mouth, as if palm has just hit an invisible table, no table drawn; 5) RELIEF / WIN, bright joyful eyes and broad smile, small celebratory fist close to own chest; 6) DEFEAT, eyes closed, downturned eyebrows and subdued embarrassed closed mouth, lowered shoulders, no injury or gore. No extra arms, no extra fingers, no cards, no guns, no furniture, no scene, no text, no symbols, no labels, no borders, no dividers, no checkerboard. Background must be REAL alpha transparency, preserve clean semitransparent antialiasing. Exactly SIX full distinct separate sprites in fixed 3 by 2 grid. These are actual runtime assets, not a concept poster.
```

## 高清待机完整提示词

```text
undefined
```
