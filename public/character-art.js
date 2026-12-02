const frames = { rest: 0, talk: 1, windup: 2, slap: 3, happy: 4, defeat: 5, skill: 2 };
const potionFrames = { 'potion-raise': 0, 'potion-sip': 1, 'potion-poisoned': 2 };
const woodlandSigns = [
  'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio',
  'sagittarius', 'capricorn', 'aquarius', 'pisces',
];

export const CHARACTER_ART = {
  aries: {
    idle: '/art/characters/aries-idle-woodland.png',
    sheet: '/art/characters/aries-actions-woodland.png',
  },
  ...Object.fromEntries(woodlandSigns.map(sign => [sign, {
    sheet: `/art/characters/woodland-actions/${sign}.png`,
  }])),
};

const loadingSheets = new Map();
const readySheets = new Set();

const originalFemaleSigns = new Set(['gemini', 'cancer', 'virgo', 'scorpio', 'capricorn', 'pisces']);
export const originalGender = sign => originalFemaleSigns.has(sign) ? 'female' : 'male';

function legacyCharacterArt(sign, gender) {
  const alternate = gender !== originalGender(sign);
  const poses = alternate ? {
    idle: `/art/characters/woodland-alternate/portraits/${sign}.png`,
    sheet: `/art/characters/woodland-alternate/actions/${sign}.png`,
  } : CHARACTER_ART[sign];
  return { ...poses, potion: `/art/characters/woodland-potions/${sign}-${alternate ? 'alternate' : 'original'}.png` };
}

export function characterArt(sign, gender = originalGender(sign)) {
  if (gender === 'female') return {
    idle: `/art/characters/woodland-women/portraits/${sign}.png`,
    sheet: `/art/characters/woodland-women/actions/${sign}.png`,
    potion: `/art/characters/woodland-women/potions/${sign}.png`,
  };
  return legacyCharacterArt(sign, gender);
}

export function warmCharacterArt(sign, gender) {
  const { sheet, potion } = characterArt(sign, gender);
  if (sheet !== CHARACTER_ART.aries.sheet) void warmSheet(sheet);
  void warmSheet(potion);
}

function warmSheet(sheet) {
  if (readySheets.has(sheet)) return Promise.resolve(true);
  if (!loadingSheets.has(sheet)) {
    const image = new Image();
    image.src = sheet;
    const pending = image.decode().then(() => {
      readySheets.add(sheet);
      return true;
    }, () => false).finally(() => loadingSheets.delete(sheet));
    loadingSheets.set(sheet, pending);
  }
  return loadingSheets.get(sheet);
}

function drawSheetFrame(node, sheet, index, rows) {
  node.dataset.drawnPose = '';
  node.style.backgroundImage = `url("${sheet}")`;
  node.style.backgroundSize = `300% ${rows * 100}%`;
  node.style.backgroundPosition = `${index % 3 * 50}% ${rows === 1 ? 0 : Math.floor(index / 3) * 100}%`;
}

function drawIdlePortrait(node, idle) {
  delete node.dataset.drawnPose;
  node.style.backgroundImage = idle ? `url("${idle}")` : '';
  node.style.backgroundSize = idle ? '100% 100%' : '';
  node.style.backgroundPosition = idle ? '0% 0%' : '';
}

export function setPortraitFrame(node, frame = 'idle') {
  node.dataset.performance = frame;
  const { sign, gender } = node.dataset;
  const art = characterArt(sign, gender);
  const potion = Object.hasOwn(potionFrames, frame);
  const index = potion ? potionFrames[frame] : frames[frame];
  if (index === undefined) {
    if (gender !== 'female' || readySheets.has(art.idle)) drawIdlePortrait(node, art.idle);
    else {
      drawIdlePortrait(node, legacyCharacterArt(sign, gender).idle);
      void warmSheet(art.idle).then(ready => {
        if (ready && node.dataset.performance === 'idle') drawIdlePortrait(node, art.idle);
      });
    }
  } else {
    const sheet = potion ? art.potion : art.sheet;
    const rows = potion ? 1 : 2;
    if (sheet === CHARACTER_ART.aries.sheet || readySheets.has(sheet)) drawSheetFrame(node, sheet, index, rows);
    else void warmSheet(sheet).then(ready => {
      if (ready && node.dataset.performance === frame) drawSheetFrame(node, sheet, index, rows);
    });
  }
}

export const characterArtSources = () => [CHARACTER_ART.aries.idle, CHARACTER_ART.aries.sheet];
