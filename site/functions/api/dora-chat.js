// 朵拉小客服對話端點：POST /api/dora-chat → {reply, sources}
import { handleChat } from "../_lib/chat-core.mjs";
import { siteChatOn } from "../_lib/chat-switch.mjs";

const closed = () => new Response(
  JSON.stringify({ reply: "朵拉的官網客服先休息，最近的動態在 Threads @dora.aicat。", sources: [], error: "disabled" }),
  { status: 403, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } },
);

export const onRequestPost = (context) => (siteChatOn(context.env) ? handleChat(context) : closed());
