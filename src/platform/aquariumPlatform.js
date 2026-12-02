// @ts-check
/**
 * 生态缸互动的平台能力封装（GEM-02）：
 * - 键盘输入：网页端走 window.prompt；小游戏走 wx / tt 原生键盘。
 * - 拍照分享：网页端导出 PNG；小游戏用画布临时文件作为分享图片。
 */

const g = /** @type {any} */ (globalThis);

/**
 * 检测当前运行环境是否支持自定义文字输入（键盘/弹窗）
 * @param {any} [env]
 * @returns {boolean}
 */
export function hasKeyboardInput(env = g) {
  if (!env) return false;
  const api = env.wx || env.tt;
  if (typeof api?.showKeyboard === 'function' && typeof api.onKeyboardConfirm === 'function') return true;
  if (typeof env.prompt === 'function') return true;
  return false;
}

/**
 * 调起平台键盘或输入框，让玩家为猫猫鱼起名。
 * 无键盘能力的平台返回 null（调用方自动回退为随机起名）。
 * @param {{ defaultValue?: string, maxLength?: number, title?: string, env?: any }} [opts]
 * @returns {Promise<string | null>}
 */
export function requestFishNameInput(opts = {}) {
  const { defaultValue = '', maxLength = 6, title = '给猫猫鱼起个可爱的名字（最多6字）', env = g } = opts;

  const api = env?.wx || env?.tt;
  if (typeof api?.showKeyboard === 'function' && typeof api.onKeyboardConfirm === 'function') {
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        try {
          if (typeof api.offKeyboardConfirm === 'function') api.offKeyboardConfirm(onConfirm);
          if (typeof api.offKeyboardComplete === 'function') api.offKeyboardComplete(onComplete);
          if (typeof api.hideKeyboard === 'function') api.hideKeyboard();
        } catch {
          // ignore cleanup error
        }
        resolve(typeof val === 'string' ? val : null);
      };
      const onConfirm = (res) => done(res?.value ?? '');
      const onComplete = () => done(null);

      try {
        if (typeof api.onKeyboardConfirm === 'function') api.onKeyboardConfirm(onConfirm);
        if (typeof api.onKeyboardComplete === 'function') api.onKeyboardComplete(onComplete);
        api.showKeyboard({
          defaultValue: String(defaultValue || ''),
          maxLength: Math.max(1, Math.floor(maxLength)),
          multiple: false,
          confirmHold: false,
          confirmType: 'done',
          fail: () => done(null),
        });
      } catch {
        done(null);
      }
    });
  }

  // 网页端 prompt
  if (typeof env?.prompt === 'function') {
    try {
      const res = env.prompt(title, String(defaultValue || ''));
      return Promise.resolve(typeof res === 'string' ? res : null);
    } catch {
      return Promise.resolve(null);
    }
  }

  return Promise.resolve(null);
}

/**
 * 导出或分享生态缸照片。
 * - 网页端：toDataURL('image/png') 并触发浏览器下载。
 * - 小游戏：canvas.toTempFilePath + 宿主 shareAppMessage。
 * @param {any} canvas
 * @param {{ title?: string, filename?: string, env?: any }} [opts]
 * @returns {Promise<{ ok: boolean, mode: 'web_download' | 'wechat_share' | 'douyin_share' | 'unsupported', dataUrl?: string, tempFilePath?: string }>}
 */
export function shareAquariumPhoto(canvas, opts = {}) {
  const { title = '我的喵鱼缸', filename = 'kitty-aquarium.png', env = g } = opts;
  if (!canvas) return Promise.resolve({ ok: false, mode: 'unsupported' });

  const api = env?.wx || env?.tt;
  const mode = env?.wx ? 'wechat_share' : 'douyin_share';
  if (typeof api?.shareAppMessage === 'function' && typeof canvas.toTempFilePath === 'function') {
    return new Promise((resolve) => {
      try {
        canvas.toTempFilePath({
          fileType: 'png',
          quality: 1,
          success: (res) => {
            const tempFilePath = res?.tempFilePath || '';
            try {
              api.shareAppMessage({
                title,
                imageUrl: tempFilePath,
              });
              resolve({ ok: true, mode, tempFilePath });
            } catch {
              resolve({ ok: false, mode, tempFilePath });
            }
          },
          fail: () => resolve({ ok: false, mode }),
        });
      } catch {
        resolve({ ok: false, mode });
      }
    });
  }

  // 网页端下载 PNG
  if (typeof canvas.toDataURL === 'function') {
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const doc = env?.document;
      if (doc && typeof doc.createElement === 'function') {
        const link = doc.createElement('a');
        link.href = dataUrl;
        link.download = filename;
        if (doc.body && typeof doc.body.appendChild === 'function') {
          doc.body.appendChild(link);
          link.click?.();
          doc.body.removeChild?.(link);
        } else {
          link.click?.();
        }
      }
      return Promise.resolve({ ok: true, mode: 'web_download', dataUrl });
    } catch {
      return Promise.resolve({ ok: false, mode: 'web_download' });
    }
  }

  return Promise.resolve({ ok: false, mode: 'unsupported' });
}
