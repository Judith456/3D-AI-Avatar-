import asyncio
"""
import base64
import json
import os
import io
from fastapi import FastAPI, UploadFile, File, WebSocket, WebSocketDisconnect, Form
"""

import os
import re

from fastapi import FastAPI, UploadFile, File

from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from openai import OpenAI

"""

from typing import Optional
import edge_tts
from dotenv import load_dotenv

from google.genai import types

# ==========================================
# 🔗 SHARED CLIENTS (now centralized in clients.py)
# ==========================================
from clients import (
    groq_stt_client,
    google_native_client,
    get_llm_client,
    PYDUB_AVAILABLE,
)

try:
    from pydub import AudioSegment
except ImportError:
    pass

# ==========================================
# 🌐 LIVE TRANSLATION ROUTER (new, separate feature)
# ==========================================
from live_translation import router as live_translation_router
"""
from google import genai
import edge_tts
from dotenv import load_dotenv

from codeswitch import segment_for_tts, merge_adjacent

load_dotenv()
print("API KEY:", os.getenv("NVIDIA_API_KEY"))

app = FastAPI()

# 🧠 CONFIGURATION SWITCH: Set this to "groq" or "gemini" to alternate transcription providers!
TRANSCRIPTION_PROVIDER = "groq"

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount the live translation websocket routes (/live_translation/{room_id}/{role})
app.include_router(live_translation_router)

# Ensure the static asset directory exists
os.makedirs("static", exist_ok=True)

"""
# ==========================================
# 🧠 1. LOAD MODEL CONFIGURATION
# ==========================================
try:
    with open("models_config.json", "r") as f:
        MODELS_CONFIG = json.load(f)
except FileNotFoundError:
    print("⚠️ models_config.json not found. Using fallback defaults.")
    MODELS_CONFIG = {
        "available_models": [{"id": "nvidia/meta/llama-3.1-70b-instruct", "name": "Llama 3.1 (NVIDIA)", "provider": "nvidia"}],
        "default_model": "nvidia/meta/llama-3.1-70b-instruct"
    }

# ==========================================
# 🧠 2. ENDPOINT: Get list of models for the UI Dropdown
# ==========================================
@app.get("/models")
async def get_available_models():
    return {
        "models": MODELS_CONFIG["available_models"],
        "default": MODELS_CONFIG["default_model"]
    }

# ==========================================
# CONVERSATION MEMORY
# ==========================================
conversation_history = [
    {
        "role": "system",
        "content": "You are a helpful AI avatar. CRITICAL RULE: You must ALWAYS answer in clear, simple English, regardless of what language the user speaks to you."
"""
nvidia_client = OpenAI(
    api_key=os.getenv("NVIDIA_API_KEY", ""),
    base_url="https://integrate.api.nvidia.com/v1"
)

google_native_client = genai.Client(
    api_key=os.getenv("GEMINI_API_KEY")
)

conversation_history = [
    {
        "role": "system",
        "content": "You are a helpful AI avatar."

    }
]

class AskRequest(BaseModel):
    text: str
    persona: str = "Tutor"
    """

    model_id: str = None
    """

    language: str = "English"
    tutormode: str = "general"
    learninglang: str = "Japanese"

VOICE_MAP = {
    "Japanese": "ja-JP-NanamiNeural",
    "English": "en-US-AriaNeural"
}

ENGLISH_VOICE = "en-US-AriaNeural"
JAPANESE_VOICE = "ja-JP-NanamiNeural"

NO_MARKDOWN_RULE = """
CRITICAL FORMATTING RULE: 
DO NOT use any markdown formatting. Never use asterisks (*, **), underscores (_), or hash symbols (#) for bolding, italics, or headers. 
Use plain text only. Use capitalization or spacing for emphasis if needed.
"""

def get_language_instruction(language: str) -> str:
    if language == "Japanese":
        return """
        You MUST respond in Japanese.
        - Write 90% in Japanese (Kanji, Hiragana, Katakana)
        - You may use English words ONLY for technical terms, proper nouns, or words that don't have a natural Japanese equivalent
        - Example: プログラミング (programming), コンピューター (computer)
        """
    else:
        return """
        You MUST respond in English.
        - Write entirely in English
        - You may use Japanese words only when teaching or explaining Japanese concepts
        """

def get_language_mixing_rule(learninglang: str) -> str:
    if learninglang == "Japanese":
        return """
        You are teaching Japanese to an English speaker.
        
        CRITICAL RULES:
        1. Write ALL explanations in clear, simple ENGLISH.
        2. When introducing a Japanese word, write it as: [Japanese Characters] ([romaji])
           Example: The word for water is 水 (mizu).
        3. NEVER write Japanese words using only Romaji.
        4. NEVER use markdown formatting.
        """
    
    elif learninglang == "English":
        return """
        You are teaching English to a Japanese speaker.
        
        CRITICAL RULES:
        1. Write ALL explanations in clear, simple JAPANESE.
        2. When introducing an English word, write it as: [English Word] ([Japanese Translation])
           Example: The word for water is water (水).
        3. The main text must be in Japanese, with English words embedded.
        4. NEVER use markdown formatting.
        """
    
    return ""

def clean_markdown(text: str) -> str:
    text = re.sub(r'\*+', '', text)
    text = re.sub(r'_+', '', text)
    text = re.sub(r'^#+\s*', '', text, flags=re.MULTILINE)
    text = re.sub(r'\n{3,}', '\n\n', text)
    return text.strip()

def strip_pronunciation_guides(text: str, target_language: str) -> str:
    if target_language == "Japanese":
        pattern = r'([\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3005-\u3007])\s*[\(（]([^)）]*[a-zA-Z][^)）]*)[\)）]'
        return re.sub(pattern, r'\1', text)
    
    elif target_language == "English":
        pattern = r'([a-zA-Z]+)\s*[\(（]([^)）]*[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3005-\u3007][^)）]*)[\)）]'
        return re.sub(pattern, r'\1', text)
    
    return text

async def synthesize_code_switched(text: str, output_path: str):
    raw_segments = segment_for_tts(text)
    segments = merge_adjacent(raw_segments)

    if not segments:
        segments = [(text, "english")]

    chunk_paths = []
    for i, (segment_text, voice) in enumerate(segments):
        if voice is None or not segment_text.strip():
            continue
            
        if not re.search(r'\w', segment_text):
            print(f"⏭️ Skipping TTS for punctuation-only segment: '{segment_text}'")
            continue
            
        jp_chars = len(re.findall(r'[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]', segment_text))
        
        if jp_chars > 0:
            tts_voice = JAPANESE_VOICE
            print(f"🛡️ Safety Check: Using Japanese voice for: '{segment_text[:30]}...'")
        else:
            tts_voice = ENGLISH_VOICE
            print(f"🛡️ Safety Check: Using English voice for: '{segment_text[:30]}...'")
            
        chunk_path = f"static/_cs_chunk_{i}.mp3"
        tts_text = "\u200b" + segment_text
        
        try:
            communicate = edge_tts.Communicate(tts_text, tts_voice)
            await communicate.save(chunk_path)
            chunk_paths.append(chunk_path)
            print(f"✅ Chunk {i} generated with {tts_voice}")
        except Exception as e:
            print(f"⚠️ Chunk {i} FAILED: {e}")

    if not chunk_paths:
        print("⚠️ All segments failed. Falling back to full text with Japanese voice.")
        chunk_path = f"static/_cs_chunk_fallback.mp3"
        communicate = edge_tts.Communicate("\u200b" + text, JAPANESE_VOICE)
        try:
            await communicate.save(chunk_path)
            chunk_paths.append(chunk_path)
        except Exception as e:
            print(f"❌ Fallback TTS also failed: {e}")
            return

    try:
        from pydub import AudioSegment
        combined = AudioSegment.empty()
        for chunk_path in chunk_paths:
            combined += AudioSegment.from_mp3(chunk_path)
            try: os.remove(chunk_path)
            except Exception: pass
        combined.export(output_path, format="mp3")
        print("✅ Audio concatenated using pydub")
    except Exception as e:
        print(f"⚠️ pydub failed ({e}). Using raw byte concatenation.")
        with open(output_path, "wb") as out_file:
            for chunk_path in chunk_paths:
                with open(chunk_path, "rb") as chunk_file:
                    out_file.write(chunk_file.read())
                try: os.remove(chunk_path)
                except PermissionError: pass
                except Exception: pass


# ==========================================
# 🧠 3. ENDPOINT: Text Chat Ask Route
# ==========================================
@app.post("/ask")
async def ask_avatar(request: AskRequest):
    user_text = request.text
    """

    print(f"🧠 User asked: {user_text}")

    personas = {
        "Tutor": "You are a Friendly, Patient AI Tutor. Use simple words, be encouraging, and use emojis occasionally. CRITICAL RULE: You must ALWAYS answer in clear, simple English.",
        "Business": "You are a Professional, Polite AI Business Assistant. Use formal vocabulary, be concise, and focus on facts and efficiency. CRITICAL RULE: You must ALWAYS answer in clear, professional English.",
        "Casual": "You are a Casual, Friendly AI Companion. Speak like a friend, use slang occasionally, and be very relaxed. CRITICAL RULE: You must ALWAYS answer in clear, simple English."
    }

    selected_persona = personas.get(request.persona, personas["Tutor"])
    conversation_history[0] = {"role": "system", "content": selected_persona}
    print(f"🎭 Avatar is now acting as: {request.persona}")

    conversation_history.append({"role": "user", "content": user_text})

    selected_model = request.model_id or MODELS_CONFIG["default_model"]
    client, model_name = get_llm_client(selected_model)
    print(f"🤖 Using Model: {model_name}")

    try:
        response_en = client.chat.completions.create(
            model=model_name,
            messages=conversation_history
        )
        text_en = response_en.choices[0].message.content
        print(f"✅ English Answer: {text_en}")

        conversation_history.append({"role": "assistant", "content": text_en})

        response_ja = client.chat.completions.create(
            model=model_name,
            messages=[
                {"role": "system", "content": "You are a professional translator. Translate the following text to natural, polite Japanese. Only output the Japanese text, nothing else."},
                {"role": "user", "content": text_en}
            ]
        )
        text_ja = response_ja.choices[0].message.content
        print(f"✅ Japanese Translation: {text_ja}")

    except Exception as e:
        print(f"❌ LLM Error: {e}")
        return {"error": f"Failed to generate response with model {model_name}."}

    for attempt in range(3):
        try:
            communicate_en = edge_tts.Communicate(text_en, "en-US-AriaNeural")
            await communicate_en.save("static/avatar_reply_en.mp3")
            print("🔊 English audio generated!")
            break
        except Exception as e:
            print(f"⚠️ English TTS failed (Attempt {attempt + 1}). Retrying...")
            if attempt == 2:
                return {"error": "Voice generation failed. Please try again."}

    for attempt in range(3):
        try:
            communicate_ja = edge_tts.Communicate(text_ja, "ja-JP-NanamiNeural")
            await communicate_ja.save("static/avatar_reply_ja.mp3")
            print("🔊 Japanese audio generated!")
            break
        except Exception as e:
            print(f"⚠️ Japanese TTS failed (Attempt {attempt + 1}). Retrying...")
            if attempt == 2:
                return {"error": "Voice generation failed. Please try again."}

"""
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

    # Determine if we should use code-switching
    is_code_switching = (persona == "Tutor" and tutor_mode == "language")
    
    # Build the system prompt
    if persona == "Tutor":
        if tutor_mode == "language":
            # Language Learning Mode
            mixing_rule = get_language_mixing_rule(learning_lang)
            system_prompt = f"""
            You are a Friendly, Patient AI Language Tutor.
            Use simple words and encouraging explanations.
            {NO_MARKDOWN_RULE}
            {mixing_rule}
            """
        else:
            # General Knowledge Mode
            lang_instruction = get_language_instruction(response_language)
            system_prompt = f"""
            You are a Friendly, Patient AI Education Assistant.
            
            Your capabilities:
            - Answer general knowledge questions (math, science, history, etc.)
            - Provide clear, simple explanations
            - Give examples and context
            - Help with homework and guide learning
            
            {lang_instruction}
            {NO_MARKDOWN_RULE}
            """
    elif persona == "Business":
        lang_instruction = get_language_instruction(response_language)
        system_prompt = f"""
        You are a Professional Business Assistant.
        Be concise, formal and efficient.
        {lang_instruction}
        {NO_MARKDOWN_RULE}
        """
    elif persona == "Casual":
        lang_instruction = get_language_instruction(response_language)
        system_prompt = f"""
        You are a Friendly Casual Companion.
        Speak naturally like a friend.
        {lang_instruction}
        {NO_MARKDOWN_RULE}
        """
    else:
        system_prompt = "You are a helpful AI assistant."

    conversation_history[0] = {"role": "system", "content": system_prompt}
    conversation_history.append({"role": "user", "content": user_text})

    try:
        prompt = ""
        for msg in conversation_history:
            role = msg["role"].upper()
            prompt += f"{role}: {msg['content']}\n"

        response = google_native_client.models.generate_content(
            model="gemini-2.5-flash", 
            contents=prompt
        )
        text_response = response.text
        print("✅ Gemini response generated")

    except Exception as e:
        print(f"⚠️ Gemini failed: {e}")
        print("🔄 Falling back to NVIDIA Llama 3.3 70B")

        try:
            response_en = nvidia_client.chat.completions.create(
                model="meta/llama-3.3-70b-instruct", 
                messages=conversation_history
            )
            text_response = response_en.choices[0].message.content
            print("✅ NVIDIA response generated")
        except Exception as fallback_error:
            print(f"❌ NVIDIA fallback also failed: {fallback_error}")
            text_response = "I'm sorry, both my primary and backup AI models are currently unavailable. Please try again in a few minutes!"

    text_response = clean_markdown(text_response)
    conversation_history.append({"role": "assistant", "content": text_response})

    audio_url_en = None
    audio_url_ja = None

    if is_code_switching:
        # Language Learning Mode: Use code-switching
        tts_text = strip_pronunciation_guides(text_response, learning_lang)
        print(f"🎤 Stripped text for TTS: {tts_text[:100]}...")
        
        for attempt in range(3):
            try:
                await synthesize_code_switched(
                    tts_text, 
                    output_path="static/avatar_reply_ja.mp3"
                )
                if os.path.exists("static/avatar_reply_ja.mp3"):
                    print(f"🔊 {learning_lang} (code-switched) audio generated!")
                    audio_url_ja = "http://localhost:8000/audio_ja"
                    break
            except Exception as e:
                print(f"⚠️ {learning_lang} TTS failed (Attempt {attempt + 1}): {e}")
                
        if attempt == 2:
            print(f"❌ {learning_lang} TTS completely failed.")
            
        return {
            "text_en": text_response,
            "text_ja": text_response,   # Same text triggers mixed mode display
            "translation_available": True,
            "audio_url_en": None,  # No separate English audio in code-switching mode
            "audio_url_ja": audio_url_ja
        }
    else:
        # Single Language Mode: Use the selected response language
        target_voice = VOICE_MAP.get(response_language, ENGLISH_VOICE)
        audio_file = "static/avatar_reply_en.mp3" if response_language == "English" else "static/avatar_reply_ja.mp3"
        audio_url = "http://localhost:8000/audio_en" if response_language == "English" else "http://localhost:8000/audio_ja"
        
        for attempt in range(3):
            try:
                communicate = edge_tts.Communicate("\u200b" + text_response, target_voice)
                await communicate.save(audio_file)
                print(f"🔊 {response_language} audio generated!")
                if response_language == "English":
                    audio_url_en = audio_url
                else:
                    audio_url_ja = audio_url
                break
            except Exception as e:
                print(f"⚠️ {response_language} TTS failed (Attempt {attempt + 1}): {e}")
                
        if attempt == 2:
            print(f"❌ {response_language} TTS completely failed.")


    return {
        "text_en": text_response if response_language == "English" else "",
        "text_ja": text_response if response_language == "Japanese" else "",
        "translation_available": True,
        "audio_url_en": audio_url_en,
        "audio_url_ja": audio_url_ja
    }

@app.post("/ask_audio")
async def ask_avatar_audio(
    audio: UploadFile = File(...),
    persona: str = Form("Tutor"),
    model_id: Optional[str] = Form(None)
):
    transcription_result = await transcribe_audio(audio)
    if transcription_result.get("error"):
        return transcription_result

    transcribed_text = transcription_result.get("text")
    if not transcribed_text:
        return {"error": "Audio transcription returned no text."}

    ask_request = AskRequest(text=transcribed_text, persona=persona, model_id=model_id)
    response = await ask_avatar(ask_request)
    response["transcribed_text"] = transcribed_text
    return response

# ==========================================
# 🧠 4. AUDIO STREAM SERVERS (STATIC READS)
# ==========================================
@app.get("/audio_en")
async def get_audio_en():
    if not os.path.exists("static/avatar_reply_en.mp3"):
        return {"error": "English audio not available."}
    return FileResponse("static/avatar_reply_en.mp3", media_type="audio/mpeg")

@app.get("/audio_ja")
async def get_audio_ja():
    if not os.path.exists("static/avatar_reply_ja.mp3"):
        return {"error": "Audio not available for this response."}
    return FileResponse("static/avatar_reply_ja.mp3", media_type="audio/mpeg")
"""
<<<<<<< HEAD
@app.get("/interview_audio_en")
async def get_interview_audio_en():
    return FileResponse("static/interview_reply_en.mp3", media_type="audio/mpeg")

@app.get("/interview_audio_ja")
async def get_interview_audio_ja():
    return FileResponse("static/interview_reply_ja.mp3", media_type="audio/mpeg")

# 🌐 NEW: serves the per-message audio files generated by live_translation.py
@app.get("/translation_audio/{filename}")
async def get_translation_audio(filename: str):
    return FileResponse(f"static/{filename}", media_type="audio/mpeg")

# ==========================================
# 🧠 5. UPLOAD AUDIO FOR TRANSCRIPTION (REST API)
# ==========================================

"""

@app.post("/transcribe")
async def transcribe_audio(audio: UploadFile = File(...)):
    print(f"📁 Received audio file: {audio.filename}")
    file_path = f"static/{audio.filename}"

    audio_content = await audio.read()
    with open(file_path, "wb") as f:
        """
<<<<<<< HEAD
        f.write(audio_content)

    try:
        normalized_bytes = audio_content
        if PYDUB_AVAILABLE:
            try:
                audio_stream = io.BytesIO(audio_content)
                audio_segment = AudioSegment.from_file(audio_stream)
                wav_io = io.BytesIO()
                audio_segment.export(wav_io, format="wav", parameters=["-ac", "1", "-ar", "16000"])
                normalized_bytes = wav_io.getvalue()
                print("🎵 Post-transcribe: Normalization Completed.")
            except Exception as e:
                print(f"⚠️ Post-transcribe normalization bypassed: {e}")

        if TRANSCRIPTION_PROVIDER == "groq":
            audio_file = io.BytesIO(normalized_bytes)
            audio_file.name = "input.wav"
            transcript = groq_stt_client.audio.transcriptions.create(
                model="whisper-large-v3",
                file=audio_file,
                prompt="Technical interview context, manufacturing, drugs, business terms."
            )
            transcribed_text = transcript.text.strip()
        else:
            response = google_native_client.models.generate_content(
                model="gemini-2.0-flash",
                contents=[
                    types.Part.from_bytes(data=normalized_bytes, mime_type="audio/wav"),
                    "Provide a direct, raw transcription of this audio. Output only the transcribed text, nothing else."
                ]
            )
            transcribed_text = response.text.strip()

        print(f"✅ Transcribed: {transcribed_text}")
        return {"text": transcribed_text}
    except Exception as e:
        print(f"❌ Transcription Error: {e}")
        return {"error": f"Transcription failed: {str(e)}"}

# ==========================================
# 🧠 6. CONNECTION MANAGER FOR AVATAR-CHAT WEBSOCKET
# ==========================================
class ConnectionManager:
    def __init__(self):
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
        print("🟢 A user joined the interview room!")

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
            print("🔴 A user left the interview room.")

    async def broadcast(self, message: str):
        for connection in self.active_connections[:]:
            try:
                await connection.send_text(message)
            except Exception:
                print("⚠️ Found a dead connection. Removing it automatically.")
                self.disconnect(connection)

manager = ConnectionManager()

# ==========================================
# 🌉 7. AVATAR CHAT WEBSOCKET (UNCHANGED — kept for backward compatibility)
# ==========================================
@app.websocket("/interview_room/{client_id}")
async def websocket_endpoint(websocket: WebSocket, client_id: int):
    await manager.connect(websocket)

    try:
        while True:
            data = await websocket.receive()
            message_type = data.get("type")

            if message_type == "websocket.disconnect":
                print(f"🔴 Client #{client_id} sent disconnect event.")
                break

            if "text" in data:
                print(f"📩 Received Text from Client {client_id}: {data['text']}")
                await manager.broadcast(f"Client #{client_id} says: {data['text']}")
                continue

            if "bytes" in data:
                complete_audio_bytes = data["bytes"]

                try:
                    print(f"🎤 Processing complete audio file ({len(complete_audio_bytes)} bytes)...")

                    normalized_audio_bytes = complete_audio_bytes
                    if PYDUB_AVAILABLE:
                        try:
                            audio_stream = io.BytesIO(complete_audio_bytes)
                            audio_segment = AudioSegment.from_file(audio_stream)
                            wav_io = io.BytesIO()
                            audio_segment.export(wav_io, format="wav", parameters=["-ac", "1", "-ar", "16000"])
                            normalized_audio_bytes = wav_io.getvalue()
                            print("🎵 Normalization: Converted raw container stream to robust WAV format.")
                        except Exception as conversion_error:
                            print(f"⚠️ Automatic WAV conversion bypassed ({conversion_error}). Using baseline data.")

                    spoken_text = ""

                    if TRANSCRIPTION_PROVIDER == "groq":
                        audio_file = io.BytesIO(normalized_audio_bytes)
                        audio_file.name = "input.wav"
                        transcript = groq_stt_client.audio.transcriptions.create(
                            model="whisper-large-v3",
                            file=audio_file,
                            prompt="Technical interview conversation."
                        )
                        spoken_text = transcript.text.strip()
                    else:
                        for attempt in range(3):
                            try:
                                response_stt = google_native_client.models.generate_content(
                                    model="gemini-2.0-flash",
                                    contents=[
                                        types.Part.from_bytes(data=normalized_audio_bytes, mime_type="audio/wav"),
                                        "Accurately transcribe this audio."
                                    ]
                                )
                                spoken_text = response_stt.text.strip() if response_stt.text else ""
                                break
                            except Exception as e:
                                if "503" in str(e) and attempt < 2:
                                    await asyncio.sleep(1)
                                    continue
                                raise e

                    if not spoken_text or len(spoken_text) < 2:
                        print("🤫 Stream evaluated as empty. Dropping.")
                        continue

                    print(f"📝 Full Sentence Transcribed: {spoken_text}")

                    client, model_name = get_llm_client("nvidia/meta/llama-3.1-70b-instruct")

                    system_instruction = (
                        "You are an expert AI Interpreter and Interviewer. "
                        "The user is speaking (possibly in Luganda, English, or another language). "
                        "YOUR TASKS:\n"
                        "1. Understand the user's intent and translate it into natural English.\n"
                        "2. Formulate a helpful, professional response in English.\n"
                        "3. Translate your English response into natural, polite, professional Japanese.\n"
                        "CRITICAL: You MUST respond ONLY with a raw JSON object. Do not include markdown.\n"
                        "Format: {'user_translation': 'English translation of user input', 'response_en': 'Your response in English', 'response_ja': 'Your response in Japanese'}"
                    )

                    combined_response = client.chat.completions.create(
                        model=model_name,
                        response_format={"type": "json_object"},
                        messages=[
                            {"role": "system", "content": system_instruction},
                            {"role": "user", "content": spoken_text}
                        ]
                    )

                    raw_content = combined_response.choices[0].message.content.strip()
                    parsed_payload = json.loads(raw_content)

                    user_english_text = parsed_payload.get("user_translation", spoken_text)
                    response_en = parsed_payload.get("response_en", "I understand.")
                    response_ja = parsed_payload.get("response_ja", "わかりました。")

                    print(f"🇬🇧 User Translation: {user_english_text}")
                    print(f"🇬🇧 AI Response (EN): {response_en}")
                    print(f"🇯🇵 AI Response (JA): {response_ja}")

                    tts_path_en = "static/interview_reply_en.mp3"
                    tts_path_ja = "static/interview_reply_ja.mp3"

                    communicate_en = edge_tts.Communicate(response_en, "en-US-AriaNeural")
                    await communicate_en.save(tts_path_en)

                    communicate_ja = edge_tts.Communicate(response_ja, "ja-JP-NanamiNeural")
                    await communicate_ja.save(tts_path_ja)

                    response_payload = json.dumps({
                        "type": "ai_response",
                        "user_translation": user_english_text,
                        "text_en": response_en,
                        "text_ja": response_ja,
                        "audio_url_en": "http://localhost:8000/interview_audio_en",
                        "audio_url_ja": "http://localhost:8000/interview_audio_ja"
                    })
                    await websocket.send_text(response_payload)

                except WebSocketDisconnect:
                    print(f"🔴 Client #{client_id} disconnected during send.")
                    break
                except Exception as e:
                    print(f"❌ AI Pipeline Error (Caught safely): {e}")
                    continue

    except WebSocketDisconnect:
        print(f"🔴 Client #{client_id} disconnected normally.")

    finally:
        manager.disconnect(websocket)
        """

        f.write(await audio.read())

    with open(file_path, "rb") as f:
        transcript = nvidia_client.audio.transcriptions.create(
            model="whisper-1",
            file=f
        )
    print(f"✅ Transcribed: {transcript.text}")
    return {"text": transcript.text}


class QuizRequest(BaseModel):
    persona: str = "Tutor"
    language: str = "English"
    tutormode: str = "general"
    learninglang: str = "Japanese"
    conversation_history: list = []

@app.post("/quiz")
async def generate_quiz(request: QuizRequest):
    print(f"📝 Generating quiz for {request.persona} in {request.language}")
    
    # Build quiz generation prompt
    if request.tutormode == "language":
        if request.learninglang == "Japanese":
            quiz_prompt = f"""
Generate 5 multiple choice quiz questions to test the user's understanding of Japanese.

Based on the conversation history, create questions about:
- Vocabulary they learned
- Grammar patterns
- Common phrases
- Cultural context

Format each question as JSON with:
- "question": The question text
- "options": Array of 4 possible answers
- "correct": Index of correct answer (0-3)
- "explanation": Brief explanation of the correct answer

Return ONLY a JSON array of questions. Example:
[
  {{
    "question": "What is the Japanese word for 'water'?",
    "options": ["火 (hi)", "水 (mizu)", "木 (ki)", "土 (tsuchi)"],
    "correct": 1,
    "explanation": "水 (mizu) means water in Japanese."
  }}
]
"""
        else:  # Learning English
            quiz_prompt = f"""
Generate 5 multiple choice quiz questions to test the user's understanding of English.

Based on the conversation history, create questions about:
- English vocabulary
- Grammar patterns
- Common phrases
- Pronunciation

Format each question as JSON with:
- "question": The question text (in Japanese)
- "options": Array of 4 possible answers
- "correct": Index of correct answer (0-3)
- "explanation": Brief explanation in Japanese

Return ONLY a JSON array of questions.
"""
    else:  # General Knowledge
        if request.language == "Japanese":
            quiz_prompt = f"""
Generate 5 multiple choice quiz questions in Japanese to test general knowledge.

Based on the conversation history, create questions about the topics discussed.

Format each question as JSON with:
- "question": The question text in Japanese
- "options": Array of 4 possible answers in Japanese
- "correct": Index of correct answer (0-3)
- "explanation": Brief explanation in Japanese

Return ONLY a JSON array of questions.
"""
        else:  # English
            quiz_prompt = f"""
Generate 5 multiple choice quiz questions in English to test general knowledge.

Based on the conversation history, create questions about the topics discussed.

Format each question as JSON with:
- "question": The question text
- "options": Array of 4 possible answers
- "correct": Index of correct answer (0-3)
- "explanation": Brief explanation

Return ONLY a JSON array of questions.
"""

    # Add conversation context
    conversation_context = ""
    for msg in request.conversation_history[-10:]:
        if msg.get('role') == 'user':
            conversation_context += f"User: {msg.get('content', '')}\n"
        elif msg.get('role') == 'assistant':
            conversation_context += f"Assistant: {msg.get('content', '')}\n"
    
    full_prompt = f"{quiz_prompt}\n\nConversation History:\n{conversation_context}"
    
    try:
        response = google_native_client.models.generate_content(
            model="gemini-2.5-flash",
            contents=full_prompt
        )
        
        # Parse JSON response
        import json
        response_text = response.text.strip()
        
        # Extract JSON array from response
        if '[' in response_text and ']' in response_text:
            start = response_text.find('[')
            end = response_text.rfind(']') + 1
            json_str = response_text[start:end]
            questions = json.loads(json_str)
            
            print(f"✅ Generated {len(questions)} quiz questions")
            return {"questions": questions}
        else:
            print("⚠️ No JSON array found in response")
            return {"questions": []}
            
    except Exception as e:
        print(f"❌ Quiz generation failed: {e}")
        return {"questions": []}

