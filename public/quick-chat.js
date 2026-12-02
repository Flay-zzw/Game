// Only these public phrases may be sent; the server owns sender identity and timing.
export const CHAT_COOLDOWN = 2000;
export const CHAT_LIMIT = 12;
export const CHAT_PHRASES = Object.freeze([
  { id: 'hello', text: '朋友们，晚上好！' },
  { id: 'wait', text: '等我想一想…' },
  { id: 'truth', text: '这手绝对是真的！' },
  { id: 'bluff', text: '我觉得你在诈唬。' },
  { id: 'protect', text: '这次能保护我吗？' },
  { id: 'again', text: '再来一局！' },
].map(Object.freeze));
