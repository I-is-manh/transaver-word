/**
 * Cấu hình kết nối backend. File duy nhất chứa địa chỉ API (docs/api-contract.md mục 1.1).
 * Đổi địa chỉ thì nhớ sửa cả host_permissions trong manifest.json.
 */
(function (global) {
  global.TV_CONFIG = Object.freeze({
    API_BASE_URL: 'http://localhost:8000/api',
    WEB_APP_URL: 'http://localhost:5173',
  });

  /**
   * Trang (hoặc iframe) hiện tại có phải chính web app Transaver không: so origin (scheme + host + cổng)
   * với WEB_APP_URL, hoặc trang có <meta name="transaver-web-app">. Trên web app, content script không
   * dịch và không gạch chân từ đã lưu (web đã có nghĩa, phát âm); web-bridge.js vẫn chạy để đồng bộ.
   * Trang localhost cổng khác (vd. :3000) vẫn dịch bình thường.
   */
  /*
   * Gọi chrome.* an toàn (FE-27). Khi extension được tải lại / cập nhật trong lúc tab còn mở, content
   * script cũ vẫn nằm trong trang nhưng mọi lời gọi chrome.* ném "Extension context invalidated".
   * Các hàm dưới đây kiểm tra trước, bắt cả lỗi ném đồng bộ lẫn promise bị từ chối, và trả null thay
   * vì ném. Phát hiện mất ngữ cảnh lần đầu thì gọi các hàm dọn dẹp đã đăng ký (TV.onDead) đúng một lần.
   */
  const TV = (global.TV = global.TV || {});
  if (!TV.alive) {
    let dead = false;
    const hooks = [];
    const isDeadError = (e) => /context invalidated/i.test(String((e && e.message) || e || ''));
    const alive = () => {
      if (dead) return false;
      try {
        return !!(global.chrome && chrome.runtime && chrome.runtime.id);
      } catch (_) {
        return false;
      }
    };
    /** Đánh dấu đã mất ngữ cảnh và dọn dẹp; reason: 'save' khi người dùng bấm Lưu */
    const markDead = (reason) => {
      if (dead) return;
      dead = true;
      for (const fn of hooks.splice(0)) {
        try {
          fn(reason);
        } catch (_) {
          // dọn dẹp lỗi thì bỏ qua
        }
      }
    };
    /** true nếu còn sống; nếu đã mất thì dọn dẹp và trả false */
    const check = (reason) => {
      if (alive()) return true;
      markDead(reason);
      return false;
    };
    const fail = (e, reason) => {
      if (isDeadError(e) || !alive()) markDead(reason);
      return null;
    };
    Object.assign(TV, {
      alive,
      check,
      isDeadError,
      markDead,
      /** Đăng ký hàm dọn dẹp khi mất ngữ cảnh (gọi ngay nếu đã mất) */
      onDead(fn) {
        if (dead) fn();
        else hooks.push(fn);
      },
      /** chrome.runtime.sendMessage an toàn: trả phản hồi hoặc null */
      async send(message, reason) {
        if (!check(reason)) return null;
        try {
          return await chrome.runtime.sendMessage(message);
        } catch (e) {
          return fail(e, reason);
        }
      },
      /** chrome.storage[area].get an toàn: trả object hoặc null */
      async storageGet(area, keys) {
        if (!check()) return null;
        try {
          return await chrome.storage[area].get(keys);
        } catch (e) {
          return fail(e);
        }
      },
      /** chrome.storage[area].set an toàn: true nếu ghi được */
      async storageSet(area, items) {
        if (!check()) return false;
        try {
          await chrome.storage[area].set(items);
          return true;
        } catch (e) {
          fail(e);
          return false;
        }
      },
      /** chrome.storage.onChanged an toàn: không gọi cb khi đã mất ngữ cảnh */
      onStorageChanged(cb) {
        if (!check()) return;
        try {
          chrome.storage.onChanged.addListener((changes, area) => {
            if (!check()) return;
            try {
              cb(changes, area);
            } catch (e) {
              if (isDeadError(e)) markDead();
              else throw e;
            }
          });
        } catch (e) {
          fail(e);
        }
      },
    });
  }

  global.TV_IS_WEB_APP = () => {
    try {
      if (location.origin === new URL(global.TV_CONFIG.WEB_APP_URL).origin) return true;
    } catch (_) {
      // WEB_APP_URL sai định dạng: chỉ dựa vào thẻ meta
    }
    return !!document.querySelector('meta[name="transaver-web-app"]');
  };
})(globalThis);
