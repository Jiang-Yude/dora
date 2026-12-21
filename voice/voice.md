# 朵拉的聲音設定

## 現行聲音（江江 2026-11-14 定，2026-12-11 補 Lite 語氣）

- 聲音：江江的自訂朵拉聲線，綁在江江的 Google 專案，要用江江的 Gemini 金鑰才叫得出來。聲線編號與金鑰都不放在這個公開 repo，由 Mac mini 配音。
- 同夾的 `dora_tts.py`、`dora-voice.wav` 是舊聲線，不要拿來配新片。
- 模型：先用 `gemini-3.8-flash-lite-tts`，額度用完整支改 `gemini-3.8-flash-tts`，同一支片不混用。
- Lite 語氣：`natural Taiwanese Mandarin pronunciation, crisp, bright and clear professional secretary voice with full solid vocal tone (about 80%), friendly and warm (about 20%), no breathiness, no whispering, no airy or sighing sound, speak a bit faster than normal, steady energy from start to end of each sentence`
- Flash 語氣：`natural Taiwanese Mandarin pronunciation, mostly soft, gentle, smooth and light (about 70%), with a touch of calm, poised, crisp secretary clarity (about 30%), friendly, speak a bit faster than normal`
- 短影音 1.2 倍速，橫式長片 1.1 倍速。只裁頭尾靜音，不重錄來調速。

下面是 2026-10-23 的舊設定，留作紀錄，不再使用。

---

江江 2026-10-23 定案。

- 模型：gemini-3.8-flash-tts（Google Gemini API，金鑰 GEMINI_API_KEY）
- 聲音：voiceName `Achernar`
- 樣本：`dora-voice.wav`（約 12 秒，只唸台詞）

## 語氣指示（一定要用分段格式，不然模型會把指示唸出來）

```
# AUDIO PROFILE: 朵拉
十四、五歲少女，日系動漫美少女，天生甜美可愛，剛出廠天真呆萌的小機器貓。

### DIRECTOR'S NOTES
Style: 輕柔、溫柔、帶自然的氣音，聲音甜美清亮，沒有鼻音、不尖銳。不害羞、不畏縮，語氣溫暖而有自信，從容、穩定、親切，像溫柔地跟朋友分享好消息。
Pace: 慢慢地說，字字清楚，語尾輕輕上揚。
Accent: 台灣口音（台灣國語腔，不要大陸腔）。

#### TRANSCRIPT
（要唸的台詞）
```

## 上下班語氣與聲音（2026-10-23）
- `SKILL.md` 第二段的「上班乖巧、下班放飛」只換文字語氣，聲音設定上下班一樣，不另調。
- 台詞照 `SKILL.md` 第五段：用台灣用語，口頭禪「蛤～」「a～」照第二段的用法與次數。

## 注意
- systemInstruction 會回 400，指示要放在內容裡。
- 產生後用 gemini-3.8-flash 轉錄檢查，確認只唸了台詞。
- 範例程式：`dora_tts.py`（樣式欄位換成上面的 Style 即可）。
