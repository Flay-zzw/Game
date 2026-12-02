# 2D 运行资源 v1

2026-11-21 用户明确要求“所有都换成 2d 的”。已确认的手绘 2D 画风取代此前 3D 方向，人物沿用各星座已确认配色与气质。使用内置 image_gen 分别生成透明十二角色图集与无人物、无文字的房间背景。运行中使用独立人物、场景、卡牌和界面层，不将概念整图充当可操作牌局。

资源：[十二角色图集](../../public/art/zodiac-characters-2d.png)、[房间背景](../../public/art/zodiac-room-2d.png)。角色按四列三行排列，原图保留透明背景。图集用于当前基础立绘，尚未包含完整表情与技能动画。

## 角色图集完整提示词

```text
Use case: illustration-story. Asset type: production 2D character sprite atlas for an illustrated Chinese zodiac card game.
Create one high-resolution TRANSPARENT BACKGROUND PNG contact sheet, exactly FOUR equal-width columns and THREE equal-height rows, exactly TWELVE separate beautiful waist-up human character illustrations. Each character belongs entirely within one identical rectangular cell; leave at least 8% transparent padding at the left/right of each cell and 6% above the head. Straight-on or subtle three-quarter view facing the viewer. Identical head scale and consistent eye height across ALL 12 cells. Every torso ends at the same waist baseline near the bottom of its cell, flat clean cut-off (not vignette). NO frames, no panels, no labels, no text, no table, no ground shadow, no scenery, no watermarks. Empty cell background is truly alpha transparent, not white and not a drawn checkerboard. No overlapping characters across cells.
Art style: high-quality 2D anime/cartoon videogame illustration, flowing dark navy ink outlines, expressive appealing youthful adult faces, carefully designed hair, bold clean flat colors, limited two-tone cel shading, warm cream highlights. Balanced head/body proportions, handsome boys, stylish girls, no chibi babies, no 3D, no plastic or clay. Uniform coherent line thickness and style. Arms/hands held near their own torso, relaxed confident sitting-compatible pose, optional one hand near face. No cards, no weapons.
STRICT reading-order character identities:
ROW 1 COL 1 Aries: sunny smiling handsome boy, pale blue tousled hair with white forelock, small ivory curled ram-horn hair accessories, pale blue and white varsity jacket and white shirt.
ROW 1 COL 2 Taurus: sturdy calm handsome boy, dark brown short hair, small tasteful gold bull-horn accessory, forest-green casual jacket over ivory shirt.
ROW 1 COL 3 Gemini: playful smiling girl, blonde bob with one turquoise streak, yellow and white casual shirt, simple geometric hair clips.
ROW 1 COL 4 Cancer: gentle silver-haired girl with a loose silver braid, mist-blue cardigan over ivory dress, subtle pearl and crescent crab-inspired clip.
ROW 2 COL 1 Leo: confident orange wavy-haired handsome boy, caramel casual jacket with cream fleece collar, small gold lion brooch.
ROW 2 COL 2 Virgo: neat brown ponytail girl with delicate gold-rim glasses, ivory shirt and sage-green vest, thoughtful smile.
ROW 2 COL 3 Libra: elegant silver-haired handsome boy with a lavender casual collared shirt, gold scale-shaped earring, poised smile.
ROW 2 COL 4 Scorpio: cool attractive girl with long dark plum high ponytail, burgundy jacket over black shirt, silver scorpion hairclip, knowing expression.
ROW 3 COL 1 Sagittarius: energetic russet short-haired handsome boy with small arrow hairclip, teal hoodie. Absolutely NO BAG, NO SHOULDER STRAP.
ROW 3 COL 2 Capricorn: composed charcoal bob-haired girl, stone beige vest over warm brown knit top, tiny gold curved horn clip.
ROW 3 COL 3 Aquarius: creative handsome boy with indigo/cyan hair, small goggles resting atop head, ice-blue and lilac hoodie.
ROW 3 COL 4 Pisces: dreamy smiling girl with wavy sea-blue hair, soft pink top with blue details, small twin-fish hairclip.
Canvas aspect ratio 4:3, ideally 3072 by 2304 or larger, each cell aspect ratio 1:1. High clarity for runtime sprites. This is an atlas with twelve separable transparent waist-up character assets, not a poster.
```

## 场景完整提示词

```text
Use case: illustration-story. Asset type: background environment layer for a polished 2D illustrated Chinese zodiac card game. Create one 16:9 landscape hand-painted 2D cartoon clubhouse interior at night, matching an elegant youthful anime card-game illustration. Confident dark ink outlines, flat cel-shaded colors, subtle paper texture, midnight navy, warm honey gold, teal, brown wood. Symmetrical gently perspective room with three tall arched windows overlooking a deep blue starry night, understated gold zodiac motifs, warm hanging amber lanterns near upper corners, bookshelves and a little green foliage at far sides, wood wall panels, a dark low sill / sideboard across midground. Lower 35 percent is simple empty dark wood floor, middle area visually quiet and uncluttered to place characters. View faces the back wall from seated eye level. Elegant intimate warm atmosphere, no neon, no oversized magical effects. CRITICAL this is ONLY THE EMPTY ROOM BACKGROUND: NO table, NO people, NO chairs, NO cards, NO text, NO labels, NO UI, NO logos, NO watermark. All objects are fully 2D illustrated with clean ink outlines and restrained flat shadows; absolutely not a 3D render, not realistic lighting, not plastic. Beautiful finished game environment that is less contrasty than character foreground layers.
```
