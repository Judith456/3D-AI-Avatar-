import asyncio
import os
import re
import json

from fastapi import Form
from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from openai import OpenAI
from google import genai
import edge_tts
from dotenv import load_dotenv

from codeswitch import segment_for_tts, merge_adjacent

load_dotenv()
print("API KEY:", os.getenv("NVIDIA_API_KEY"))

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

os.makedirs("static", exist_ok=True)

# ==========================================
# CLIENTS
# ==========================================
nvidia_client = OpenAI(
    api_key=os.getenv("NVIDIA_API_KEY", ""),
    base_url="https://integrate.api.nvidia.com/v1"
)

google_native_client = genai.Client(
    api_key=os.getenv("GEMINI_API_KEY")
)

groq_client = OpenAI(
    api_key=os.getenv("GROQ_API_KEY", ""),
    base_url="https://api.groq.com/openai/v1"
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
        You MUST respond ENTIRELY in Japanese.
        - Write 100% in Japanese (Kanji, Hiragana, Katakana)
        - Do NOT include any English words or phrases unless absolutely necessary for technical terms
        - Use only Japanese characters for all content
        """
    else:
        return """
        You MUST respond ENTIRELY in English.
        - Write 100% in English
        - Do NOT include any Japanese words or phrases
        - Use only English for all content
        """

def get_language_mixing_rule(learninglang: str) -> str:
    if learninglang == "Japanese":
        return """
        You are teaching Japanese to an English speaker.
        
ABSOLUTELY CRITICAL RULES - READ CAREFULLY:
1. Write ALL explanations in clear, simple ENGLISH.
2. When introducing ANY Japanese word or phrase, you MUST write it as: [Japanese Characters] ([romaji])
   
   CORRECT EXAMPLES:
   - The number one is 一 (ichi).
   - Good morning is おはよう (ohayou).
   - Thank you is ありがとう (arigatou).
   - Water is 水 (mizu).
   
   WRONG EXAMPLES:
   - The number one is 1 (ichi). ❌
   - The number one is １ (ichi). ❌
   - Good morning is ohayou. ❌
   - Thank you is arigatou. ❌

3. NEVER use Arabic numerals (1, 2, 3) or full-width numerals (１, ２, ３) for Japanese numbers.
   ALWAYS use Japanese numerals: 一, 二, 三, 四, 五, 六, 七, 八, 九, 十
   
4. The format must ALWAYS be: [Japanese script] ([romaji])
   - Japanese script FIRST
   - Romaji in parentheses AFTER
   
5. The text-to-speech system REQUIRES actual Japanese characters to pronounce correctly.

6. NEVER use markdown formatting.

Remember: ALWAYS provide the Japanese script (Kanji/Kana) first, then romaji in parentheses!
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

@app.post("/ask")
async def ask_avatar(request: AskRequest):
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

    # Code-switching ONLY in Language Learning mode
    is_code_switching = (persona == "Tutor" and tutor_mode == "language")
    
    # Build the system prompt
    if persona == "Tutor":
        if tutor_mode == "language":
            mixing_rule = get_language_mixing_rule(learning_lang)
            system_prompt = f"""
            You are a Friendly, Patient AI Language Tutor.
            Use simple words and encouraging explanations.
            {NO_MARKDOWN_RULE}
            {mixing_rule}
            """
        else:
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
            print(f"⚠️ NVIDIA fallback also failed: {fallback_error}")
            print("🔄 Falling back to Groq Llama 3.3 70B")

            try:
                response_groq = groq_client.chat.completions.create(
                    model="llama-3.3-70b-versatile",
                    messages=conversation_history
                )
                text_response = response_groq.choices[0].message.content
                print("✅ Groq response generated")
            except Exception as groq_error:
                print(f"❌ Groq fallback also failed: {groq_error}")
                text_response = "I'm sorry, all my AI models are currently unavailable. Please try again in a few minutes!"

    text_response = clean_markdown(text_response)
    conversation_history.append({"role": "assistant", "content": text_response})

    audio_url_en = None
    audio_url_ja = None

    if is_code_switching:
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
        "response_language": response_language,
        "translation_available": True,
        "audio_url_en": audio_url_en,
        "audio_url_ja": audio_url_ja
    }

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

@app.post("/transcribe")
async def transcribe_audio(audio: UploadFile = File(...), language: str = Form(None)):
    print(f"📁 Received audio file: {audio.filename} (language hint: {language})")
    file_path = f"static/{audio.filename}"
    
    with open(file_path, "wb") as f:
        f.write(await audio.read())

    def build_kwargs(model):
        kwargs = {"model": model}
        if language:
            kwargs["language"] = language
        return kwargs

    # Try NVIDIA first
    try:
        with open(file_path, "rb") as f:
            transcript = nvidia_client.audio.transcriptions.create(file=f, **build_kwargs("whisper-1"))
        print(f"✅ Transcribed via NVIDIA: {transcript.text}")
        return {"text": transcript.text}
    except Exception as e:
        print(f"⚠️ NVIDIA transcription failed: {e}")
        print("🔄 Falling back to Groq Whisper")

    # Fallback: Groq
    try:
        with open(file_path, "rb") as f:
            transcript = groq_client.audio.transcriptions.create(file=f, **build_kwargs("whisper-large-v3-turbo"))
        print(f"✅ Transcribed via Groq: {transcript.text}")
        return {"text": transcript.text}
    except Exception as e:
        print(f"❌ Groq transcription also failed: {e}")
        return {"text": "", "error": "All transcription providers failed. Please try again."}

class QuizRequest(BaseModel):
    persona: str = "Tutor"
    language: str = "English"
    tutormode: str = "general"
    learninglang: str = "Japanese"
    conversation_history: list = []

@app.post("/quiz")
async def generate_quiz(request: QuizRequest):
    print(f"📝 Generating quiz for {request.persona} in {request.language}")
    
    if request.tutormode == "language":
        if request.learninglang == "Japanese":
            quiz_prompt = """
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
  {
    "question": "What is the Japanese word for 'water'?",
    "options": ["火 (hi)", "水 (mizu)", "木 (ki)", "土 (tsuchi)"],
    "correct": 1,
    "explanation": "水 (mizu) means water in Japanese."
  }
]
"""
        else:
            quiz_prompt = """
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
    else:
        if request.language == "Japanese":
            quiz_prompt = """
Generate 5 multiple choice quiz questions in Japanese to test general knowledge.

Based on the conversation history, create questions about the topics discussed.

Format each question as JSON with:
- "question": The question text in Japanese
- "options": Array of 4 possible answers in Japanese
- "correct": Index of correct answer (0-3)
- "explanation": Brief explanation in Japanese

Return ONLY a JSON array of questions.
"""
        else:
            quiz_prompt = """
Generate 5 multiple choice quiz questions in English to test general knowledge.

Based on the conversation history, create questions about the topics discussed.

Format each question as JSON with:
- "question": The question text
- "options": Array of 4 possible answers
- "correct": Index of correct answer (0-3)
- "explanation": Brief explanation

Return ONLY a JSON array of questions.
"""

    conversation_context = ""
    for msg in request.conversation_history[-10:]:
        if msg.get('role') == 'user':
            conversation_context += f"User: {msg.get('content', '')}\n"
        elif msg.get('role') == 'assistant':
            conversation_context += f"Assistant: {msg.get('content', '')}\n"

    if not conversation_context.strip():
        return {"questions": [], "error": "no_history"}

    full_prompt = f"""{quiz_prompt}

    IMPORTANT: Base every question STRICTLY on the specific facts, vocabulary, and topics
    that appear in the conversation below. Do NOT invent generic questions unrelated to
    this conversation. Quote or reference specific things the user asked about or was told.

    Conversation History:
    {conversation_context}"""
    
    try:
        response = google_native_client.models.generate_content(
            model="gemini-2.5-flash",
            contents=full_prompt
        )
        response_text = response.text.strip()
        print("✅ Quiz generated via Gemini")

    except Exception as e:
        print(f"⚠️ Gemini quiz generation failed: {e}")
        print("🔄 Falling back to Groq")

        try:
            response_groq = groq_client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                messages=[{"role": "user", "content": full_prompt}]
            )
            response_text = response_groq.choices[0].message.content.strip()
            print("✅ Quiz generated via Groq")
        except Exception as groq_error:
            print(f"❌ Groq quiz fallback also failed: {groq_error}")
            return {"questions": [], "error": "quiz_generation_failed"}

    try:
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
        print(f"❌ Quiz JSON parsing failed: {e}")
        return {"questions": []}