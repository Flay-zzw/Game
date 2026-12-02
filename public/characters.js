import { originalGender, setPortraitFrame } from './character-art.js';
export { originalGender } from './character-art.js';

export const CHARACTERS = [
  { id: 'aries', name: '白羊座', symbol: '♈', color: '#a8cceb', skill: '拍案而起', description: '阳光开朗，敢于拍桌抓谎。回合外抢先质疑刚打出的牌。' },
  { id: 'taurus', name: '金牛座', symbol: '♉', color: '#82ad92', skill: '无懈可击', description: '沉稳可靠。受罚前保护自己，挡住整次药剂处罚，包括两瓶的情况。' },
  { id: 'gemini', name: '双子座', symbol: '♊', color: '#f2cf70', skill: '双面交易', description: '机灵多变。与一位对手各随机交换一张手牌。' },
  { id: 'cancer', name: '巨蟹座', symbol: '♋', color: '#c3dbea', skill: '有我在', description: '温柔而坚定。为另一位玩家挡下整次处罚。' },
  { id: 'leo', name: '狮子座', symbol: '♌', color: '#e9ac68', skill: '王者威压', description: '自信张扬。随出牌发动；若全真却被质疑，质疑者须喝两瓶药剂。' },
  { id: 'virgo', name: '处女座', symbol: '♍', color: '#aec1a1', skill: '精选底牌', description: '细致敏锐。随机查看一张旧弃牌，可选择与自己一张手牌交换。' },
  { id: 'libra', name: '天秤座', symbol: '♎', color: '#c8b9de', skill: '等价交易', description: '从容优雅。双方各自选择一张手牌，随后交换。' },
  { id: 'scorpio', name: '天蝎座', symbol: '♏', color: '#c491a8', skill: '洞察', description: '冷静犀利。随机查看一张对手手牌，或刚打出的牌中的一张。' },
  { id: 'sagittarius', name: '射手座', symbol: '♐', color: '#7fbeb5', skill: '转移话锋', description: '洒脱爽朗。出牌时指定另一位合法玩家接话。' },
  { id: 'capricorn', name: '摩羯座', symbol: '♑', color: '#c0ad97', skill: '收回伏笔', description: '沉着有序。用一张手牌换回自己本轮先前打出的旧弃牌。' },
  { id: 'aquarius', name: '水瓶座', symbol: '♒', color: '#a0b5ec', skill: '重构', description: '灵感跳脱。重洗所有存活玩家的剩余手牌，保持各人张数。' },
  { id: 'pisces', name: '双鱼座', symbol: '♓', color: '#e8b7cd', skill: '镜花水月', description: '浪漫灵动。按原技能的合法时机，模仿本场已成功使用的非双鱼技能。' },
];
export const getCharacter = id => CHARACTERS.find(c => c.id === id) ?? CHARACTERS[0];
export const isCharacterGender = gender => gender === 'male' || gender === 'female';
export const genderLabel = gender => gender === 'female' ? '女版' : '男版';

export function portrait(id, className = '', gender = originalGender(id)) {
  const c = getCharacter(id), index = CHARACTERS.indexOf(c), node = document.createElement('div');
  node.className = `portrait ${className}`;
  node.dataset.sign = c.id;
  node.dataset.gender = gender;
  node.toggleAttribute('data-alternate', gender !== originalGender(c.id));
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', `${c.name}${genderLabel(gender)}人物立绘`);
  node.style.setProperty('--portrait-x', `${index % 4 * 100 / 3}%`);
  node.style.setProperty('--portrait-y', `${Math.floor(index / 4) * 50}%`);
  setPortraitFrame(node);
  return node;
}
