export const SOLO_DEFAULTS = Object.freeze({ opponents: 2, style: 'balanced' });

export const SOLO_OPPONENTS = [
  { name: '双子伙伴', sign: 'gemini' },
  { name: '金牛伙伴', sign: 'taurus' },
  { name: '天蝎伙伴', sign: 'scorpio' },
];

export const SOLO_STYLES = {
  cautious: { label: '谨慎', description: '更常出真牌，较少冒险质疑。' },
  balanced: { label: '均衡', description: '视手牌与桌面情况决定出牌或质疑。' },
  aggressive: { label: '激进', description: '更常诈唬、一次出多张牌，也更愿意质疑。' },
};

export const isOpponentCount = count => Number.isInteger(count) && count >= 1 && count <= SOLO_OPPONENTS.length;
export const isSoloStyle = style => typeof style === 'string' && Object.hasOwn(SOLO_STYLES, style);
