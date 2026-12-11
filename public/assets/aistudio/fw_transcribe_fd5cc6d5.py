"""faster-whisper fallback: python fw_transcribe.py <media> <out.json> [lang] [model] -> {duration, text, words:[{w,s,e}]}"""
import json
import sys

from faster_whisper import WhisperModel

media, out = sys.argv[1], sys.argv[2]
lang = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] else None
size = sys.argv[4] if len(sys.argv) > 4 else "small"
model = WhisperModel(size, device="auto", compute_type="auto")
segments, info = model.transcribe(media, language=lang, word_timestamps=True, vad_filter=True)
words, text = [], []
for seg in segments:
    text.append(seg.text.strip())
    for w in seg.words or []:
        if w.word.strip():
            words.append({"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)})
with open(out, "w", encoding="utf-8") as f:
    json.dump({"duration": round(info.duration, 3), "language": info.language, "text": " ".join(text), "words": words}, f, ensure_ascii=False)
