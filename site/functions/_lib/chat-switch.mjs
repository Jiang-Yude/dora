// 朵拉官網小客服總開關。2026-12-29 江江：官網客服關掉，朵拉主要出現在 Threads。
// false＝全站不插入「問問朵拉？」按鈕，/api/dora-chat 回 403、不呼叫模型。
// 只關不移除：程式、人設、問句記錄與後台都保留；要開回來把 false 改成 true 再上線。
export const DORA_SITE_CHAT_ON = false;
// 前端與後端都用這個判斷；Pages 環境變數 DORA_CHAT_WIDGET=off 也能整組關掉。
export const siteChatOn = (env) => DORA_SITE_CHAT_ON && (env || {}).DORA_CHAT_WIDGET !== "off";
