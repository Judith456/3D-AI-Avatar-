"""
Script-based code-switching for the AI Avatar TTS pipeline.

THE OLD APPROACH (header/dash/paren parsing) failed because it depended on
the model perfectly following a rigid template. Free-form prose responses
(e.g. "how are you" answered conversationally) had no headers to anchor on,
so the whole response fell into a single "mixed" bucket and got voiced
incorrectly.

THE NEW APPROACH detects language by actual Unicode script, which works
regardless of how the model formats its response:

  - Runs of Hiragana / Katakana / Kanji  -> spoken with the Japanese voice.
  - Romaji immediately following a Japanese-script word, when wrapped in
    quotes right after it (e.g. 元気 ("Genki")) -> SILENCED. It's a reading
    aid for the human, not something we want spoken (it would just be the
    Japanese voice mispronouncing Latin letters, or the English voice
    saying "Genki" in an English accent -- neither is useful).
  - Everything else (English prose, explanations) -> spoken with the
    English voice.

This requires the model's output to actually contain Japanese characters
next to any romaji it gives. We enforce that via the system prompt
(see PROMPT_FORMAT_RULES below) for every persona, not just Teacher.
"""

import re

# --- Unicode ranges for Japanese script ---
_HIRAGANA = (0x3040, 0x309F)
_KATAKANA = (0x30A0, 0x30FF)
_KANJI = (0x4E00, 0x9FFF)
_FULLWIDTH_PUNCT = (0xFF00, 0xFFEF)


def _is_japanese_char(ch: str) -> bool:
    cp = ord(ch)
    return (
        _HIRAGANA[0] <= cp <= _HIRAGANA[1]
        or _KATAKANA[0] <= cp <= _KATAKANA[1]
        or _KANJI[0] <= cp <= _KANJI[1]
        or _FULLWIDTH_PUNCT[0] <= cp <= _FULLWIDTH_PUNCT[1]
    )


def _has_japanese(s: str) -> bool:
    return any(_is_japanese_char(ch) for ch in s)


# Matches a Japanese-script word/phrase immediately followed by a
# quoted romaji gloss, e.g.:   元気 ("Genki")   or   元気 "Genki"
# Group 1 = the Japanese script, Group 2 = the quoted romaji (to silence).
_JP_THEN_ROMAJI = re.compile(
    r'([\u3040-\u30FF\u4E00-\u9FFF\uFF00-\uFFEF]+)'   # Japanese script run
    r'\s*'
    r'(?:\(\s*)?'                                     # optional opening paren
    r'(["\u201C][^"\u201D]*["\u201D])'                # quoted romaji
    r'(?:\s*\))?'                                      # optional closing paren
)

# A standalone Japanese-script run (not necessarily followed by romaji).
_JP_RUN = re.compile(r'[\u3040-\u30FF\u4E00-\u9FFF\uFF00-\uFFEF]+')


def segment_for_tts(text: str):
    """
    Walk `text` and return an ordered list of (segment_text, voice) tuples,
    voice in {"japanese", "english", None}. None means "silent, skip it"
    (used for muted romaji glosses).

    This is purely script-driven -- no dependence on headers, dashes, or
    a specific template -- so it degrades gracefully on free-form prose.
    """
    segments = []
    pos = 0

    # First pass: find JP-script-followed-by-quoted-romaji pairs and mute
    # the romaji part. Everything else gets handled by simple script
    # detection in the second pass over the remaining gaps.
    last_end = 0
    matches = list(_JP_THEN_ROMAJI.finditer(text))

    if not matches:
        # No JP+romaji pairs found. Fall back to plain script detection
        # over the whole string.
        return _segment_plain(text)

    for m in matches:
        # Text before this match: plain script detection.
        gap = text[last_end:m.start()]
        segments.extend(_segment_plain(gap))

        jp_text = m.group(1)
        romaji_text = m.group(2)

        segments.append((jp_text, "japanese"))
        segments.append((romaji_text, None))  # muted, not spoken

        last_end = m.end()

    # Trailing text after the final match.
    tail = text[last_end:]
    segments.extend(_segment_plain(tail))

    return segments


def _segment_plain(text: str):
    """Script-detection only: split into contiguous JP-script vs other runs."""
    if not text:
        return []

    segments = []
    pos = 0
    for m in _JP_RUN.finditer(text):
        if m.start() > pos:
            before = text[pos:m.start()]
            if before.strip():
                segments.append((before, "english"))
        segments.append((m.group(0), "japanese"))
        pos = m.end()

    if pos < len(text):
        rest = text[pos:]
        if rest.strip():
            segments.append((rest, "english"))

    return segments


def has_japanese_script(text: str) -> bool:
    """
    Returns True if `text` contains at least one real Japanese character.
    Used to verify that a translation call actually produced usable
    Japanese script rather than empty quotes or romaji-only output
    (a known failure mode for general-purpose models not optimized for
    Japanese, e.g. base Llama 3.1).
    """
    return _has_japanese(text)


def merge_adjacent(segments):
    """
    Merge consecutive segments that share the same voice, to avoid making a
    separate tiny TTS call per word. Muted (None-voice) segments are simply
    dropped -- they never reach TTS -- and dropping them first means two
    Japanese-script runs separated only by a muted romaji gloss (e.g.
    今日 "kyou" 元気 "genki" ですか) end up adjacent and merge into one
    flowing Japanese utterance instead of three choppy fragments.
    """
    if not segments:
        return []

    # Drop muted segments entirely before merging.
    spoken = [(t, v) for t, v in segments if v is not None]

    merged = []
    for seg_text, voice in spoken:
        if not seg_text.strip():
            continue
        if merged and merged[-1][1] == voice:
            merged[-1][0] = (merged[-1][0] + " " + seg_text).strip()
        else:
            merged.append([seg_text.strip(), voice])

    return [(t, v) for t, v in merged if t]