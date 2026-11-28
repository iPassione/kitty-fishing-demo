// @ts-check
/**
 * 生态缸互动的平台能力封装（GEM-02）：
 * - 键盘输入：网页端走 window.prompt；抖音小游戏走 tt.showKeyboard（未在抖音开发者工具/真机验证）。
 * - 拍照分享：网页端导出 PNG 下载；抖音小游戏走 canvas.toTempFilePath + tt.shareAppMessage（未验证）。
 */

const g = /** @type {any} */ (globalThis);

/**
 * 检测当前运行环境是否支持自定义文字输入（键盘/弹窗）
 * @param {any} [env]
 * @returns {boolean}
 */
export function hasKeyboardInput(env = g) {
  if (!env) return false;
  if (env.tt && typeof env.tt.showKeyboard === 'function') return true;
  if (typeof env.prompt === 'function') return true;
  return false;
}

/**
 * 调起平台键盘或输入框，让玩家为猫猫鱼起名。
 * 无键盘能力的平台返回 null（调用方自动回退为随机起名）。
 * 注意：抖音 tt.showKeyboard 分支尚未在抖音开发者工具或真机验证。
 * @param {{ defaultValue?: string, maxLength?: number, title?: string, env?: any }} [opts]
 * @returns {Promise<string | null>}
 */
export function requestFishNameInput(opts = {}) {
  const { defaultValue = '', maxLength = 6, title = '给猫猫鱼起个可爱的名字（最多6字）', env = g } = opts;

  // 抖音小游戏键盘（未验证接口封装）
  if (env?.tt && typeof env.tt.showKeyboard === 'function') {
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        try {
          if (typeof env.tt.offKeyboardConfirm === 'function') env.tt.offKeyboardConfirm(onConfirm);
          if (typeof env.tt.offKeyboardComplete === 'function') env.tt.offKeyboardComplete(onComplete);
          if (typeof env.tt.hideKeyboard === 'function') env.tt.hideKeyboard();
        } catch {
          // ignore cleanup error
        }
        resolve(typeof val === 'string' ? val : null);
      };
      const onConfirm = (res) => done(res?.value ?? '');
      const onComplete = () => done(null);

      try {
        if (typeof env.tt.onKeyboardConfirm === 'function') env.tt.onKeyboardConfirm(onConfirm);
        if (typeof env.tt.onKeyboardComplete === 'function') env.tt.onKeyboardComplete(onComplete);
        env.tt.showKeyboard({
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
 * - 抖音小游戏：canvas.toTempFilePath + tt.shareAppMessage（未在开发者工具/真机验证）。
 * @param {any} canvas
 * @param {{ title?: string, filename?: string, env?: any }} [opts]
 * @returns {Promise<{ ok: boolean, mode: 'web_download' | 'douyin_share' | 'unsupported', dataUrl?: string, tempFilePath?: string }>}
 */
export function shareAquariumPhoto(canvas, opts = {}) {
  const { title = '我的喵鱼缸', filename = 'kitty-aquarium.png', env = g } = opts;
  if (!canvas) return Promise.resolve({ ok: false, mode: 'unsupported' });

  // 抖音小游戏分享（未在抖音开发者工具或真机验证，仅按官方文档写好接口）
  if (env?.tt && typeof env.tt.shareAppMessage === 'function' && typeof canvas.toTempFilePath === 'function') {
    return new Promise((resolve) => {
      try {
        canvas.toTempFilePath({
          fileType: 'png',
          quality: 1,
          success: (res) => {
            const tempFilePath = res?.tempFilePath || '';
            try {
              env.tt.shareAppMessage({
                title,
                imageUrl: tempFilePath,
              });
              resolve({ ok: true, mode: 'douyin_share', tempFilePath });
            } catch {
              resolve({ ok: false, mode: 'douyin_share', tempFilePath });
            }
          },
          fail: () => resolve({ ok: false, mode: 'douyin_share' }),
        });
      } catch {
        resolve({ ok: false, mode: 'douyin_share' });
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
