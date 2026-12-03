/**
 * 全站明暗主题偏好存储键与旧键（`theme` → `nimora-theme`）一次性迁移脚本。
 * 与 `lib/theme-accent.ts`、`lib/motion-preference.ts` 并列作为前端存储键唯一事实源。
 */
export const THEME_STORAGE_KEY = 'nimora-theme'
const LEGACY_THEME_STORAGE_KEY = 'theme'

export function buildThemeStorageMigrationScript(): string {
  return `(function(){try{if(!localStorage.getItem('${THEME_STORAGE_KEY}')){var t=localStorage.getItem('${LEGACY_THEME_STORAGE_KEY}');if(t){localStorage.setItem('${THEME_STORAGE_KEY}',t);localStorage.removeItem('${LEGACY_THEME_STORAGE_KEY}');}}}catch(e){}})();`
}
