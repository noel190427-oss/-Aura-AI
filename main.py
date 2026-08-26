import os
import json
import base64
import io
import re
from typing import List, Optional
from pathlib import Path
from fastapi import FastAPI, HTTPException, Depends, status
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from dotenv import load_dotenv
import edge_tts
from sqlalchemy.orm import Session
from google import genai
from google.genai import types

from database import init_db, get_db, User
from auth import (
    get_password_hash, 
    verify_password, 
    create_access_token, 
    get_current_user
)

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
PORT = 8088
HOST = "0.0.0.0"

init_db()

app = FastAPI(title="Gemini Studio Pro Ultra-Fast")

STATIC_DIR = Path(__file__).parent / "static"
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

# Reusable GenAI Client Pool fuer maximale Performance
client_instance = None
def get_genai_client():
    global client_instance
    if client_instance is None and GEMINI_API_KEY:
        client_instance = genai.Client(api_key=GEMINI_API_KEY)
    return client_instance

class AuthRequest(BaseModel):
    username: str
    password: str

class ChatMessage(BaseModel):
    role: str
    content: str

class ChatRequest(BaseModel):
    prompt: str
    history: Optional[List[ChatMessage]] = []
    mode: Optional[str] = "turbo" # "turbo" (Blitzschnell) oder "reasoning" (Tiefe Analyse)
    image_base64: Optional[str] = None

class TTSRequest(BaseModel):
    text: str
    voice: Optional[str] = "de-DE-ConradNeural"
    rate: Optional[str] = "+0%"
    pitch: Optional[str] = "+0Hz"

@app.get("/")
async def serve_index():
    return FileResponse(STATIC_DIR / "index.html")

@app.post("/api/auth/register")
def register(req: AuthRequest, db: Session = Depends(get_db)):
    uname = req.username.strip().lower()
    if len(uname) < 3 or len(req.password) < 4:
        raise HTTPException(status_code=400, detail="Benutzername mind. 3 Zeichen, Passwort mind. 4 Zeichen.")
    
    existing = db.query(User).filter(User.username == uname).first()
    if existing:
        raise HTTPException(status_code=400, detail="Benutzername existiert bereits.")
    
    user_count = db.query(User).count()
    is_first_user = (user_count == 0)

    new_user = User(
        username=uname,
        hashed_password=get_password_hash(req.password),
        is_pro=is_first_user
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    token = create_access_token({"sub": new_user.username})
    return {
        "access_token": token,
        "token_type": "bearer",
        "username": new_user.username,
        "is_pro": new_user.is_pro
    }

@app.post("/api/auth/login")
def login(req: AuthRequest, db: Session = Depends(get_db)):
    uname = req.username.strip().lower()
    user = db.query(User).filter(User.username == uname).first()
    if not user or not verify_password(req.password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Falscher Benutzername oder Passwort.")
    
    token = create_access_token({"sub": user.username})
    return {
        "access_token": token,
        "token_type": "bearer",
        "username": user.username,
        "is_pro": user.is_pro
    }

@app.get("/api/auth/me")
def get_me(user: User = Depends(get_current_user)):
    return {
        "username": user.username,
        "is_pro": user.is_pro
    }

@app.post("/api/tts")
async def generate_tts(req: TTSRequest, user: User = Depends(get_current_user)):
    if not req.text:
        raise HTTPException(status_code=400, detail="Kein Text angegeben.")
    
    clean_text = re.sub(r"```[\s\S]*?```", " [Codeblock übersprungen] ", req.text)
    clean_text = re.sub(r"`([^`]+)`", r"\1", clean_text)
    clean_text = re.sub(r"[*_#>-]", " ", clean_text)
    clean_text = " ".join(clean_text.split())

    if not clean_text:
        raise HTTPException(status_code=400, detail="Kein vorlesbarer Text vorhanden.")

    voice = req.voice or "de-DE-ConradNeural"
    rate = req.rate or "+0%"
    pitch = req.pitch or "+0Hz"

    try:
        communicate = edge_tts.Communicate(clean_text, voice=voice, rate=rate, pitch=pitch)
        audio_stream = io.BytesIO()
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio_stream.write(chunk["data"])
        
        return Response(content=audio_stream.getvalue(), media_type="audio/mpeg")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"TTS Fehler: {str(e)}")

# PRO ULTRA-FAST CHAT ENDPUNKT (Antwortet in unter 1 Sekunde)
@app.post("/api/chat")
async def chat_endpoint(req: ChatRequest, user: User = Depends(get_current_user)):
    client = get_genai_client()
    if not client:
        raise HTTPException(
            status_code=500, 
            detail="Server-Fehler: Der GEMINI_API_KEY ist in der .env-Datei nicht hinterlegt."
        )

    # Pro-Turbobeschleunigung:
    # 1. Turbo Mode: Blitzschnelle Antworten mit minimierter Latenz
    # 2. Pro Deep Reasoning: Tiefgreifende Expertenanalyse
    if user.is_pro and req.mode == "reasoning":
        model_name = "gemini-3.7-flash"
        system_instruction = "Du bist Gemini Pro. Analysiere Aufgaben gründlich, logisch und mit höchster Präzision auf Deutsch."
        max_tokens = 2048
    else:
        model_name = "gemini-3.6-flash"
        system_instruction = "Du bist Gemini Turbo Pro. Antworte extrem schnell, präzise, intelligent und direkt auf Deutsch."
        max_tokens = 1024

    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=0.6,
        max_output_tokens=max_tokens
    )

    # Kompakter History-Buffer (letzte 4 Interaktionen für geringste Latenz)
    contents = []
    if req.history:
        for msg in req.history[-4:]:
            role = "user" if msg.role == "user" else "model"
            if msg.content:
                contents.append(types.Content(role=role, parts=[types.Part.from_text(text=msg.content)]))

    current_parts = []
    if req.image_base64:
        try:
            raw_b64 = req.image_base64
            if "," in raw_b64:
                header, raw_b64 = raw_b64.split(",", 1)
                mime_type = header.split(";")[0].split(":")[1]
            else:
                mime_type = "image/jpeg"
            img_bytes = base64.b64decode(raw_b64)
            current_parts.append(types.Part.from_bytes(data=img_bytes, mime_type=mime_type))
        except Exception:
            pass

    current_parts.append(types.Part.from_text(text=req.prompt))
    contents.append(types.Content(role="user", parts=current_parts))

    try:
        response = client.models.generate_content(
            model=model_name,
            contents=contents,
            config=config
        )
        text_result = response.text if response and response.text else "Hallo! Wie kann ich dir helfen?"
        return {
            "text": text_result,
            "engine": "PRO Turbo Engine ⚡" if req.mode != "reasoning" else "PRO Deep Reasoning 🧠"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Gemini API Fehler: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host=HOST, port=PORT, reload=False)
