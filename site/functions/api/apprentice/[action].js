// 朵拉拜師日記後端入口：/api/apprentice/{login|callback|me|logout|note|show|hide|member}
import { handleApprentice } from "../../_lib/apprentice.mjs";
export const onRequest = (context) => handleApprentice(context, String(context.params.action || ""));
