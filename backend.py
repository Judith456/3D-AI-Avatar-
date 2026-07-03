import asyncio
import os
import re
import json
import uuid

from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from openai import OpenAI
from google import genai
import edge_tts
from dotenv import load_dotenv

from codeswitch import segment_for_tts, merge_adjacent

load_dotenv()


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

groq_client = OpenAI(
    api_key=os.getenv("GROQ_API_KEY", ""),
    base_url="https://api.groq.com/openai/v1"
)

google_native_client = genai.Client(
    api_key=os.getenv("GEMINI_API_KEY")
)

class AskRequest(BaseModel):
    text: str
    persona: str = "Tutor"
    language: str = "English"
    tutormode: str = "general"
    learninglang: str = "Japanese"
    scenario: str = "none"
    conversation_history: list = []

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

# ==========================================
# SCENARIOS
# ==========================================
SCENARIOS = {
    "introduction": {
        "label": "👋 Introduce Yourself",
        "system_prompt": """SCENARIO: You are meeting the user for the first time. Guide them through
introducing themselves in {target_language} — their name, where they're from, and something about
themselves. Ask simple, encouraging follow-up questions to keep the conversation flowing naturally.""",
        "opening_line": {
            "Japanese": "こんにちは！(Konnichiwa!) お名前は何ですか？ (What is your name?)",
            "English": "Hello! Nice to meet you. What is your name?"
        }
    },
    "restaurant": {
        "label": "🍜 Order at a Restaurant",
        "system_prompt": """SCENARIO: You are a friendly waiter at a restaurant. The user is a customer
practicing {target_language}. Greet them, offer a couple of simple menu items, take their order, ask
about drinks, and close the interaction naturally. Stay fully in character as the waiter throughout.""",
        "opening_line": {
            "Japanese": "いらっしゃいませ！(Irasshaimase!) 何名様ですか？ (How many people, today?)",
            "English": "Welcome in! Table for how many today?"
        }
    }
}

def get_scenario_instruction(scenario_key: str, learning_lang: str) -> str:
    if not scenario_key or scenario_key not in SCENARIOS:
        return ""
    base = SCENARIOS[scenario_key]["system_prompt"].format(target_language=learning_lang)
    correction_rule = """
CORRECTION RULE: If the user makes a grammar or vocabulary mistake, briefly and gently correct it
using this exact format: (Correction: [correct form]) — then continue the roleplay naturally in character.
Keep corrections to one short line. Do not break character to give long grammar lectures.
"""
    return base + correction_rule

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
        # Match any parenthesis that contains ONLY Latin characters, spaces, and basic punctuation.
        # \s* removes the leading space so we don't leave awkward gaps.
        # [^)）\u3040-\u309F...] ensures we don't accidentally strip legitimate Japanese text inside parentheses.
        pattern = r'\s*[\(（][^)）\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]*[a-zA-Z][^)）\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]*[\)）]'
        return re.sub(pattern, '', text)
    
    elif target_language == "English":
        # For English, just remove any parenthesis that contains at least one Japanese character.
        pattern = r'\s*[\(（][^)）]*[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF][^)）]*[\)）]'
        return re.sub(pattern, '', text)
    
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
    if request.scenario and request.scenario != "none":
        print(f"🎬 Scenario: {request.scenario}")

    # Code-switching ONLY in Language Learning mode
    is_code_switching = (persona == "Tutor" and tutor_mode == "language")
    
    # Build the system prompt
    if persona == "Tutor":
        if tutor_mode == "language":
            mixing_rule = get_language_mixing_rule(learning_lang)
            scenario_instruction = get_scenario_instruction(request.scenario, learning_lang)
            system_prompt = f"""
            You are a Friendly, Patient AI Language Tutor.
            Use simple words and encouraging explanations.
            {NO_MARKDOWN_RULE}
            {mixing_rule}
            {scenario_instruction}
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

        # Use the history passed from the frontend
    current_history = request.conversation_history.copy()
    
    # If it's the first message, initialize with the system prompt
    if not current_history or current_history[0]["role"] != "system":
        current_history.insert(0, {"role": "system", "content": system_prompt})
    else:
        # Update the system prompt in case the persona/mode changed
        current_history[0] = {"role": "system", "content": system_prompt}
        
    # Add the new user message
    current_history.append({"role": "user", "content": user_text})


    # ==========================================
    # THREE-WAY FALLBACK: Gemini -> NVIDIA -> Groq
    # ==========================================
    try:
        prompt = ""
        for msg in current_history:  # <--- CHANGED to current_history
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
                messages=current_history  # <--- CHANGED to current_history
            )
            text_response = response_en.choices[0].message.content
            print("✅ NVIDIA response generated")
        except Exception as fallback_error:
            print(f"⚠️ NVIDIA fallback also failed: {fallback_error}")
            print("🔄 Falling back to Groq Llama 3.3 70B")

            try:
                response_groq = groq_client.chat.completions.create(
                    model="llama-3.3-70b-versatile",
                    messages=current_history  # <--- CHANGED to current_history
                )
                text_response = response_groq.choices[0].message.content
                print("✅ Groq response generated")
            except Exception as groq_error:
                print(f"❌ Groq fallback also failed: {groq_error}")
                text_response = "I'm sorry, all my AI models are currently unavailable. Please try again in a few minutes!"

    text_response = clean_markdown(text_response)
    current_history.append({"role": "assistant", "content": text_response})  # <--- CHANGED to current_history

    # Keep history manageable to prevent hitting token limits on long chats
    # Keeps the System Prompt (index 0) + the last 20 messages
    if len(current_history) > 21:
        current_history = [current_history[0]] + current_history[-20:]
    
    # Generate a unique ID for this specific response
    response_id = str(uuid.uuid4())
    
    audio_url_en = None
    audio_url_ja = None

    if is_code_switching:
        tts_text = strip_pronunciation_guides(text_response, learning_lang)
        print(f"🎤 Stripped text for TTS: {tts_text[:100]}...")
        
        # Use the unique ID in the filename and URL
        audio_file_ja = f"static/avatar_reply_{response_id}_ja.mp3"
        audio_url_ja = f"http://localhost:8000/audio/{response_id}/ja"
        
        for attempt in range(3):
            try:
                await synthesize_code_switched(
                    tts_text, 
                    output_path=audio_file_ja
                )
                if os.path.exists(audio_file_ja):
                    print(f"🔊 {learning_lang} (code-switched) audio generated!")
                    break
            except Exception as e:
                print(f"⚠️ {learning_lang} TTS failed (Attempt {attempt + 1}): {e}")
                
        if attempt == 2:
            print(f"❌ {learning_lang} TTS completely failed.")
            audio_url_ja = None # Clear URL if it failed
            
        return {
            "text_en": text_response,
            "text_ja": text_response,
            "response_language": "mixed",
            "translation_available": True,
            "audio_url_en": None,
            "audio_url_ja": audio_url_ja,
            "response_id": response_id # Send the ID to the frontend
        }
    else:
        target_voice = VOICE_MAP.get(response_language, ENGLISH_VOICE)
        lang_code = "en" if response_language == "English" else "ja"
        
        # Use the unique ID in the filename and URL
        audio_file = f"static/avatar_reply_{response_id}_{lang_code}.mp3"
        audio_url = f"http://localhost:8000/audio/{response_id}/{lang_code}"
        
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
        "audio_url_ja": audio_url_ja,
        "response_id": response_id, # Send the ID to the frontend
        "conversation_history": current_history
    }

# ==========================================
# SCENARIO START
# ==========================================
class ScenarioStartRequest(BaseModel):
    scenario: str
    learninglang: str = "Japanese"

@app.post("/scenario/start")
async def start_scenario(request: ScenarioStartRequest):
    if request.scenario not in SCENARIOS:
        return {"error": "invalid_scenario"}

    # Generate unique ID for the scenario opening
    response_id = str(uuid.uuid4())

    opening = SCENARIOS[request.scenario]["opening_line"].get(
        request.learninglang, SCENARIOS[request.scenario]["opening_line"]["Japanese"]
    )

    # 1. Build the system prompt for the scenario
    scenario_instruction = get_scenario_instruction(request.scenario, request.learninglang)
    system_prompt = f"""
    You are a Friendly, Patient AI Language Tutor.
    {NO_MARKDOWN_RULE}
    {get_language_mixing_rule(request.learninglang)}
    {scenario_instruction}
    """

    # 2. Build the initial history for this scenario (Stateless!)
    initial_history = [
        {"role": "system", "content": system_prompt},
        {"role": "assistant", "content": opening}
    ]

    # 3. Generate the TTS audio
    tts_text = strip_pronunciation_guides(opening, request.learninglang)
    audio_url_ja = None
    
    # Use the unique ID in the filename
    audio_file_ja = f"static/avatar_reply_{response_id}_ja.mp3"
    
    try:
        await synthesize_code_switched(tts_text, output_path=audio_file_ja)
        if os.path.exists(audio_file_ja):
            audio_url_ja = f"http://localhost:8000/audio/{response_id}/ja"
    except Exception as e:
        print(f"⚠️ Scenario opening TTS failed: {e}")

    # 4. Return the response, including the initial history for the frontend
    return {
        "text_en": opening,
        "text_ja": opening,
        "response_language": "mixed",
        "audio_url_en": None,
        "audio_url_ja": audio_url_ja,
        "response_id": response_id,
        "conversation_history": initial_history
    }


# ADD THIS NEW DYNAMIC ENDPOINT:
@app.get("/audio/{response_id}/{lang}")
async def get_audio(response_id: str, lang: str):
    # Security check to ensure 'lang' is only 'en' or 'ja'
    if lang not in ["en", "ja"]:
        return {"error": "Invalid language code."}
    
    file_path = f"static/avatar_reply_{response_id}_{lang}.mp3"
    if not os.path.exists(file_path):
        return {"error": "Audio not available."}
    
    return FileResponse(file_path, media_type="audio/mpeg")

# ==========================================
# TRANSCRIBE: NVIDIA -> Groq fallback
# ==========================================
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

    # Gemini -> Groq fallback for quiz generation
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