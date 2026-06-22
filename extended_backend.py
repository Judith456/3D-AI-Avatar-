# extended_backend.py
import os
import re
import json
import PyPDF2
import docx
from io import BytesIO
from datetime import datetime

from fastapi import UploadFile, File, Form
from fastapi.responses import FileResponse
from pydantic import BaseModel
from openai import OpenAI
import edge_tts
from dotenv import load_dotenv
from typing import Optional

# 1. Import the original app and its dependencies
from backend import app, conversation_history, transcribe_audio
from clients import google_native_client

# 2. Import code-switching functions (with a safe fallback)
try:
    from codeswitch import segment_for_tts, merge_adjacent
except ImportError:
    print("⚠️ codeswitch module not found. Using basic fallback.")
    def segment_for_tts(text): 
        # Basic fallback: detect Japanese characters
        segments = []
        current_segment = ""
        current_lang = "english"
        
        for char in text:
            is_japanese = bool(re.match(r'[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]', char))
            detected_lang = "japanese" if is_japanese else "english"
            
            if detected_lang != current_lang and current_segment:
                segments.append((current_segment, current_lang))
                current_segment = ""
                current_lang = detected_lang
            
            current_segment += char
        
        if current_segment:
            segments.append((current_segment, current_lang))
        
        return segments
    
    def merge_adjacent(segs): return segs

load_dotenv()

# ==========================================
# 🆕 NEW CONSTANTS & CLIENTS
# ==========================================
nvidia_client = OpenAI(
    api_key=os.getenv("NVIDIA_API_KEY", ""),
    base_url="https://integrate.api.nvidia.com/v1"
)

uploaded_materials = []

VOICE_MAP = {
    "Japanese": "ja-JP-NanamiNeural",
    "English": "en-US-AriaNeural"
}
ENGLISH_VOICE = "en-US-AriaNeural"
JAPANESE_VOICE = "ja-JP-NanamiNeural"

NO_MARKDOWN_RULE = """
CRITICAL FORMATTING RULE:
DO NOT use any markdown formatting. Never use asterisks (*, **), underscores (_), or hash symbols (#).
Use plain text only.
"""

# ==========================================
# 🆕 HELPER FUNCTIONS
# ==========================================
def get_language_instruction(language: str) -> str:
    if language == "Japanese":
        return "You MUST respond ENTIRELY in Japanese. Write 100% in Japanese (Kanji, Hiragana, Katakana). Do NOT include English words."
    return "You MUST respond ENTIRELY in English. Write 100% in English. Do NOT include Japanese words."

def get_language_mixing_rule(learninglang: str) -> str:
    if learninglang == "Japanese":
        return """
        You are teaching Japanese to an English speaker.
        
        CRITICAL RULES:
        1. Write ALL explanations in clear, simple ENGLISH.
        2. When teaching Japanese words, use this EXACT format: [Japanese Characters] ([romaji])
           - Example: The word for hello is こんにちは (konnichiwa).
           - Example: Thank you is ありがとう (arigatou).
           - Example: Water is 水 (mizu).
        3. ALWAYS use actual Japanese characters (Kanji/Hiragana/Katakana) FIRST.
        4. NEVER use romaji alone without Japanese characters.
        5. The romaji in parentheses is just a pronunciation guide.
        6. NEVER use markdown formatting.
        """
    elif learninglang == "English":
        return """
        You are teaching English to a Japanese speaker.
        
        CRITICAL RULES:
        1. Write your main explanation in JAPANESE (using Kanji, Hiragana, Katakana).
        2. When teaching English words, use this EXACT format: [English word] ([Japanese translation])
           - Example: student (学生) は学校で勉強します。
           - Example: water (水) を飲みます。
           - Example: hiking (ハイキング) が好きです。
        3. The English word comes FIRST in English letters.
        4. The Japanese translation comes SECOND in parentheses.
        5. NEVER write Japanese words using romaji.
        6. NEVER use markdown formatting.
        """
    return ""

def clean_markdown(text: str) -> str:
    text = re.sub(r'\*+', '', text)
    text = re.sub(r'_+', '', text)
    text = re.sub(r'^#+\s*', '', text, flags=re.MULTILINE)
    return re.sub(r'\n{3,}', '\n\n', text).strip()

def strip_pronunciation_guides(text: str, learning_lang: str) -> str:
    """
    Remove pronunciation guides to get clean text for TTS.
    For Japanese learning: Remove romaji in parentheses, keep Japanese characters.
    For English learning: Remove Japanese translations in parentheses, keep English words.
    """
    if learning_lang == "Japanese":
        # Remove romaji guides: こんにちは (konnichiwa) → こんにちは
        # Pattern: Japanese chars followed by space and (romaji)
        pattern = r'([\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3005-\u3007]+)\s*[\(（][^)）]*[a-zA-Z][^)）]*[\)）]'
        return re.sub(pattern, r'\1', text)
    
    elif learning_lang == "English":
        # Remove Japanese translation guides: student (学生) → student
        # Pattern: English word followed by space and (Japanese chars)
        pattern = r'([a-zA-Z]+)\s*[\(（][\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3005-\u3007]+[\)）]'
        return re.sub(pattern, r'\1', text)
    
    return text

async def synthesize_code_switched(text: str, output_path: str, learning_lang: str):
    """
    Generate code-switched audio by detecting language segments.
    """
    print(f"🎤 Synthesizing code-switched audio for: {text[:100]}...")
    
    # Use codeswitch module if available, otherwise use basic detection
    try:
        raw_segments = segment_for_tts(text)
        segments = merge_adjacent(raw_segments)
    except Exception as e:
        print(f"⚠️ codeswitch failed: {e}, using basic detection")
        segments = basic_language_detection(text)
    
    if not segments:
        segments = [(text, "english")]
    
    print(f"📊 Detected {len(segments)} segments: {segments}")

    chunk_paths = []
    for i, (segment_text, detected_lang) in enumerate(segments):
        if not segment_text.strip():
            continue
        
        # Clean the segment (remove extra spaces, punctuation-only segments)
        segment_text = segment_text.strip()
        if not re.search(r'\w', segment_text) and not re.search(r'[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]', segment_text):
            print(f"⏭️ Skipping punctuation-only segment: '{segment_text}'")
            continue
        
        # Determine voice based on detected language and learning context
        has_japanese_chars = bool(re.search(r'[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]', segment_text))
        
        if learning_lang == "Japanese":
            # When learning Japanese: Japanese chars = Japanese voice, English = English voice
            tts_voice = JAPANESE_VOICE if has_japanese_chars else ENGLISH_VOICE
        else:
            # When learning English: English words = English voice, Japanese = Japanese voice
            tts_voice = ENGLISH_VOICE if not has_japanese_chars else JAPANESE_VOICE
        
        chunk_path = f"static/_cs_chunk_{i}.mp3"
        
        try:
            # Add zero-width space to prevent TTS issues
            communicate = edge_tts.Communicate("\u200b" + segment_text, tts_voice)
            await communicate.save(chunk_path)
            chunk_paths.append(chunk_path)
            print(f"✅ Chunk {i} [{tts_voice}]: '{segment_text[:30]}...'")
        except Exception as e:
            print(f"⚠️ Chunk {i} FAILED: {e}")

    # Combine chunks
    if chunk_paths:
        try:
            from pydub import AudioSegment
            combined = AudioSegment.empty()
            for cp in chunk_paths:
                combined += AudioSegment.from_mp3(cp)
                try: os.remove(cp)
                except: pass
            combined.export(output_path, format="mp3")
            print(f"✅ Audio concatenated successfully")
        except Exception as e:
            print(f"⚠️ pydub failed ({e}), using raw concatenation")
            with open(output_path, "wb") as out_f:
                for cp in chunk_paths:
                    with open(cp, "rb") as in_f: 
                        out_f.write(in_f.read())
                    try: os.remove(cp)
                    except: pass
    else:
        # Fallback: use single voice
        print("⚠️ No chunks generated, using fallback")
        fallback_voice = JAPANESE_VOICE if learning_lang == "Japanese" else ENGLISH_VOICE
        communicate = edge_tts.Communicate("\u200b" + text, fallback_voice)
        await communicate.save(output_path)

def basic_language_detection(text: str):
    """
    Basic language detection when codeswitch module fails.
    """
    segments = []
    current_segment = ""
    current_lang = "english"
    
    for char in text:
        is_japanese = bool(re.match(r'[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]', char))
        detected_lang = "japanese" if is_japanese else "english"
        
        if detected_lang != current_lang and current_segment:
            segments.append((current_segment, current_lang))
            current_segment = ""
            current_lang = detected_lang
        
        current_segment += char
    
    if current_segment:
        segments.append((current_segment, current_lang))
    
    return segments

def extract_text_from_pdf(file_content: bytes) -> str:
    try:
        pdf_reader = PyPDF2.PdfReader(BytesIO(file_content))
        return "".join(page.extract_text() + "\n" for page in pdf_reader.pages).strip()
    except: return ""

def extract_text_from_docx(file_content: bytes) -> str:
    try:
        doc = docx.Document(BytesIO(file_content))
        return "\n".join(p.text for p in doc.paragraphs).strip()
    except: return ""

# ==========================================
# 🔄 OVERRIDE EXISTING ENDPOINTS (FIXED)
# ==========================================
routes_to_remove = [
    r for r in app.router.routes 
    if getattr(r, "path", None) in ["/ask", "/ask_audio", "/audio_en", "/audio_ja"]
]

for r in routes_to_remove:
    app.router.routes.remove(r)

# ==========================================
# 🆕 NEW /ask ENDPOINT
# ==========================================
class ExtendedAskRequest(BaseModel):
    text: str
    persona: str = "Tutor"
    model_id: str = None
    language: str = "English"
    tutormode: str = "general"
    learninglang: str = "Japanese"

@app.post("/ask")
async def extended_ask_avatar(request: ExtendedAskRequest):
    user_text = request.text
    persona = request.persona
    response_language = request.language
    tutor_mode = request.tutormode
    learning_lang = request.learninglang
    
    print(f"🧠 User asked: {user_text}")
    print(f"🎯 Response Language: {response_language}")
    print(f"🎭 Persona: {persona}")
    print(f"📚 Tutor Mode: {tutor_mode}")
    if tutor_mode == "language":
        print(f"🌍 Learning: {learning_lang}")

    is_code_switching = (persona == "Tutor" and tutor_mode == "language")
    
    if persona == "Tutor":
        if tutor_mode == "language":
            system_prompt = f"You are a Friendly, Patient AI Language Tutor.\n{NO_MARKDOWN_RULE}\n{get_language_mixing_rule(learning_lang)}"
        else:
            materials_context = ""
            if uploaded_materials:
                materials_context = "\n\nUPLOADED COURSE MATERIALS:\n"
                for i, m in enumerate(uploaded_materials, 1):
                    materials_context += f"--- Material {i}: {m['name']} ---\n{m['content'][:2000]}\n\n"
                materials_context += "\nPrioritize information from these materials."
            system_prompt = f"You are a Friendly, Patient AI Education Assistant.\n{get_language_instruction(response_language)}\n{NO_MARKDOWN_RULE}\n{materials_context}"
    elif persona == "Business":
        system_prompt = f"You are a Professional Business Assistant.\n{get_language_instruction(response_language)}\n{NO_MARKDOWN_RULE}"
    elif persona == "Casual":
        system_prompt = f"You are a Friendly Casual Companion.\n{get_language_instruction(response_language)}\n{NO_MARKDOWN_RULE}"
    else:
        system_prompt = "You are a helpful AI assistant."

    conversation_history[0] = {"role": "system", "content": system_prompt}
    conversation_history.append({"role": "user", "content": user_text})

    try:
        prompt = "\n".join(f"{m['role'].upper()}: {m['content']}" for m in conversation_history)
        response = google_native_client.models.generate_content(model="gemini-2.5-flash", contents=prompt)
        text_response = response.text
        print("✅ Gemini response generated")
    except Exception as e:
        print(f"⚠️ Gemini failed: {e}. Falling back to NVIDIA.")
        try:
            resp = nvidia_client.chat.completions.create(model="meta/llama-3.3-70b-instruct", messages=conversation_history)
            text_response = resp.choices[0].message.content
            print("✅ NVIDIA response generated")
        except Exception as e2:
            text_response = "I'm sorry, both AI models are currently unavailable."

    text_response = clean_markdown(text_response)
    print(f"📝 Cleaned response: {text_response[:200]}...")
    conversation_history.append({"role": "assistant", "content": text_response})

    audio_url_en, audio_url_ja = None, None

    if is_code_switching:
        # Strip pronunciation guides for TTS
        tts_text = strip_pronunciation_guides(text_response, learning_lang)
        print(f"🎤 Stripped text for TTS: {tts_text[:100]}...")
        
        try:
            await synthesize_code_switched(tts_text, "static/avatar_reply_ja.mp3", learning_lang)
            audio_url_ja = "http://localhost:8000/audio_ja"
            print("✅ Code-switched audio generated")
        except Exception as e:
            print(f"❌ Code-switched TTS failed: {e}")
        
        return {
            "text_en": text_response, 
            "text_ja": text_response,
            "response_language": "mixed", 
            "translation_available": True,
            "audio_url_en": None, 
            "audio_url_ja": audio_url_ja
        }
    else:
        target_voice = VOICE_MAP.get(response_language, ENGLISH_VOICE)
        audio_file = "static/avatar_reply_en.mp3" if response_language == "English" else "static/avatar_reply_ja.mp3"
        audio_url = "http://localhost:8000/audio_en" if response_language == "English" else "http://localhost:8000/audio_ja"
        
        try:
            communicate = edge_tts.Communicate("\u200b" + text_response, target_voice)
            await communicate.save(audio_file)
            if response_language == "English": 
                audio_url_en = audio_url
            else: 
                audio_url_ja = audio_url
            print(f"✅ {response_language} audio generated")
        except Exception as e:
            print(f"⚠️ TTS failed: {e}")

    return {
        "text_en": text_response if response_language == "English" else "",
        "text_ja": text_response if response_language == "Japanese" else "",
        "response_language": response_language,
        "translation_available": True,
        "audio_url_en": audio_url_en,
        "audio_url_ja": audio_url_ja
    }

# ==========================================
# 🆕 NEW /ask_audio ENDPOINT
# ==========================================
@app.post("/ask_audio")
async def extended_ask_avatar_audio(
    audio: UploadFile = File(...),
    persona: str = Form("Tutor"),
    model_id: Optional[str] = Form(None),
    language: str = Form("English"),
    tutormode: str = Form("general"),
    learninglang: str = Form("Japanese")
):
    transcription_result = await transcribe_audio(audio)
    if transcription_result.get("error"):
        return transcription_result

    transcribed_text = transcription_result.get("text")
    if not transcribed_text:
        return {"error": "Audio transcription returned no text."}

    ask_request = ExtendedAskRequest(
        text=transcribed_text, persona=persona, model_id=model_id,
        language=language, tutormode=tutormode, learninglang=learninglang
    )
    response = await extended_ask_avatar(ask_request)
    response["transcribed_text"] = transcribed_text
    return response

# ==========================================
# 🆕 NEW AUDIO ENDPOINTS
# ==========================================
@app.get("/audio_en")
async def get_audio_en():
    if not os.path.exists("static/avatar_reply_en.mp3"):
        return {"error": "English audio not available."}
    return FileResponse("static/avatar_reply_en.mp3", media_type="audio/mpeg")

@app.get("/audio_ja")
async def get_audio_ja():
    if not os.path.exists("static/avatar_reply_ja.mp3"):
        return {"error": "Audio not available."}
    return FileResponse("static/avatar_reply_ja.mp3", media_type="audio/mpeg")

# ==========================================
# 🆕 NEW QUIZ ENDPOINT
# ==========================================
class QuizRequest(BaseModel):
    persona: str = "Tutor"
    language: str = "English"
    tutormode: str = "general"
    learninglang: str = "Japanese"
    conversation_history: list = []

@app.post("/quiz")
async def generate_quiz(request: QuizRequest):
    quiz_prompt = "Generate 5 multiple choice quiz questions based on the conversation history. Return ONLY a JSON array of objects with 'question', 'options', 'correct', 'explanation'."
    context = "\n".join(f"{m['role']}: {m['content']}" for m in request.conversation_history[-10:])
    try:
        resp = google_native_client.models.generate_content(model="gemini-2.5-flash", contents=f"{quiz_prompt}\n\n{context}")
        text = resp.text.strip()
        if '[' in text and ']' in text:
            return {"questions": json.loads(text[text.find('['):text.rfind(']')+1])}
        return {"questions": []}
    except Exception as e:
        return {"questions": []}

# ==========================================
# 🆕 NEW MATERIALS ENDPOINTS
# ==========================================
@app.post("/upload")
async def upload_material(file: UploadFile = File(...)):
    content = await file.read()
    ext = file.filename.lower().split('.')[-1]
    
    if ext == "pdf": text = extract_text_from_pdf(content)
    elif ext in ["docx", "doc"]: text = extract_text_from_docx(content)
    elif ext == "txt": text = content.decode('utf-8')
    else: return {"error": "Unsupported format."}
    
    if not text: return {"error": "Could not extract text."}
    
    uploaded_materials.append({
        "name": file.filename, "type": ext, 
        "content": text, "upload_time": datetime.now().isoformat()
    })
    return {"success": True, "filename": file.filename, "char_count": len(text)}

@app.get("/materials")
async def get_materials():
    return {"materials": [{"name": m["name"], "type": m["type"], "char_count": len(m["content"])} for m in uploaded_materials]}

@app.delete("/materials/{index}")
async def delete_material(index: int):
    if 0 <= index < len(uploaded_materials):
        return {"success": True, "deleted": uploaded_materials.pop(index)["name"]}
    return {"error": "Invalid index"}

@app.delete("/materials")
async def clear_materials():
    count = len(uploaded_materials)
    uploaded_materials.clear()
    return {"success": True, "cleared": count}