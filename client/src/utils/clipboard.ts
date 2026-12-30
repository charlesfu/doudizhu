/**
 * 生成会话唯一 Token（兼容非 HTTPS 局域网 IP 环境，不强依赖 crypto.randomUUID）
 */
export function generateSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 复制文本到剪贴板（兼容局域网 HTTP 环境降级）
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback to textarea below
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

const FUN_NICKNAMES = [
  '雀神阿发',
  '明牌大王',
  '欢乐农民',
  '王炸选手',
  '春风十里',
  '牌桌老六',
  '摸鱼高手',
  '好运连连',
];

export function randomFunNickname(): string {
  const base = FUN_NICKNAMES[Math.floor(Math.random() * FUN_NICKNAMES.length)]!;
  const suffix = Math.floor(10 + Math.random() * 89);
  return `${base}${suffix}`;
}
