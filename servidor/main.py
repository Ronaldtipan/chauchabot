"""Servidor de ChauchaBot (API con FastAPI).

Para encenderlo:  uvicorn main:app --reload
Para probarlo:    http://127.0.0.1:8000/docs
"""

import os

from dotenv import load_dotenv

load_dotenv()  # lee las claves del archivo .env antes de todo

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from agente import responder
from herramientas import db, hoy

app = FastAPI(title="ChauchaBot API", description="Agente financiero para trabajadores independientes")

# Permite que la app móvil se conecte al servidor
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

# Tipo de archivo según su extensión (las notas de voz de WhatsApp son .opus u .ogg)
TIPOS_POR_EXTENSION = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
    ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".opus": "audio/ogg",
    ".aac": "audio/aac", ".m4a": "audio/mp4", ".flac": "audio/flac",
    ".heic": "image/heic", ".heif": "image/heif",
}
TIPOS_PERMITIDOS = set(TIPOS_POR_EXTENSION.values()) | {"audio/mp3"}
TAMANO_MAXIMO = 15 * 1024 * 1024  # 15 MB



def tipo_por_contenido(datos: bytes) -> str:
    """Reconoce el tipo de archivo por sus primeros bytes (sirve cuando el archivo no tiene extensión)."""
    c = datos[:16]
    if c.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if c.startswith(b"\x89PNG"):
        return "image/png"
    if c[:4] == b"RIFF" and c[8:12] == b"WEBP":
        return "image/webp"
    if c[:4] == b"RIFF" and c[8:12] == b"WAVE":
        return "audio/wav"
    if c.startswith(b"OggS"):
        return "audio/ogg"
    if c.startswith(b"fLaC"):
        return "audio/flac"
    if c.startswith(b"ID3"):
        return "audio/mpeg"
    if len(c) > 1 and c[0] == 0xFF and (c[1] & 0xF6) == 0xF0:
        return "audio/aac"
    if len(c) > 1 and c[0] == 0xFF and (c[1] & 0xE0) == 0xE0:
        return "audio/mpeg"
    if c[4:8] == b"ftyp":
        return "image/heic" if c[8:12] in (b"heic", b"heix", b"heif", b"mif1") else "audio/mp4"
    if c.startswith(b"#!AMR"):
        return "audio/amr"
    return ""


# Cuántos mensajes puede enviar cada persona al día (se cambia en el archivo .env)
LIMITE_MENSAJES_DIA = int(os.getenv("LIMITE_MENSAJES_DIA", "40"))


class Mensaje(BaseModel):
    usuario_id: str
    mensaje: str


# ----------------------------------------------------------------------
# Límite diario por persona: cada usuario tiene su propio contador
# ----------------------------------------------------------------------

def contador_de_hoy(usuario_id: str):
    return db.collection("usuarios").document(usuario_id).collection("uso").document(hoy().isoformat())


def mensajes_usados(usuario_id: str) -> int:
    doc = contador_de_hoy(usuario_id).get()
    return doc.to_dict().get("mensajes", 0) if doc.exists else 0


def revisar_limite(usuario_id: str) -> None:
    if mensajes_usados(usuario_id) >= LIMITE_MENSAJES_DIA:
        raise HTTPException(
            status_code=429,
            detail=f"Ya usaste tus {LIMITE_MENSAJES_DIA} mensajes de hoy con el agente. "
                   "Mañana tendrás mensajes nuevos. Mientras tanto, puedes ver tu resumen, cobros y cotizaciones.",
        )


def sumar_mensaje(usuario_id: str) -> None:
    contador_de_hoy(usuario_id).set({"mensajes": mensajes_usados(usuario_id) + 1}, merge=True)


def error_del_agente(error: Exception) -> HTTPException:
    texto = str(error)
    if "RESOURCE_EXHAUSTED" in texto or "429" in texto:
        return HTTPException(
            status_code=503,
            detail="ChauchaBot llegó a su límite de uso por ahora. Intenta de nuevo más tarde.",
        )
    if "INVALID_ARGUMENT" in texto and ("mime" in texto.lower() or "audio" in texto.lower()):
        return HTTPException(
            status_code=400,
            detail="No pude escuchar ese audio. Prueba con una nota de voz de WhatsApp o un audio .mp3.",
        )
    return HTTPException(status_code=500, detail=f"Error del agente: {texto}")


# ----------------------------------------------------------------------
# Rutas
# ----------------------------------------------------------------------

@app.get("/")
def inicio():
    return {"estado": "ChauchaBot está funcionando"}


@app.get("/uso/{usuario_id}")
def uso(usuario_id: str):
    """Cuántos mensajes lleva hoy el usuario y cuántos le quedan."""
    usados = mensajes_usados(usuario_id)
    return {"mensajes_hoy": usados, "limite": LIMITE_MENSAJES_DIA, "quedan": max(0, LIMITE_MENSAJES_DIA - usados)}


@app.post("/chat")
def chat(datos: Mensaje):
    revisar_limite(datos.usuario_id)
    try:
        respuesta = responder(datos.usuario_id, datos.mensaje)
    except Exception as error:
        raise error_del_agente(error)
    sumar_mensaje(datos.usuario_id)
    return {"respuesta": respuesta}


@app.post("/chat-archivo")
async def chat_archivo(
    usuario_id: str = Form(...),
    archivo: UploadFile = File(...),
    mensaje: str = Form(""),
):
    """Recibe la foto de un recibo o una nota de voz, con un mensaje opcional."""
    revisar_limite(usuario_id)
    contenido = await archivo.read()
    if len(contenido) > TAMANO_MAXIMO:
        raise HTTPException(status_code=400, detail="El archivo pesa más de 15 MB.")
    # 1) el tipo que manda el celular, 2) la extensión del nombre, 3) los primeros bytes del archivo
    tipo = (archivo.content_type or "").lower()
    if tipo not in TIPOS_PERMITIDOS:
        extension = os.path.splitext(archivo.filename or "")[1].lower()
        tipo = TIPOS_POR_EXTENSION.get(extension) or tipo_por_contenido(contenido) or tipo
    print(f"[archivo:{usuario_id}] {archivo.filename} -> {tipo or 'desconocido'}", flush=True)
    if tipo == "audio/amr":
        raise HTTPException(status_code=400, detail="Ese audio está en formato AMR, que no se puede leer. Graba la nota de voz por WhatsApp o en .mp3.")
    if tipo not in TIPOS_PERMITIDOS:
        raise HTTPException(status_code=400, detail=f"Tipo de archivo no permitido: {tipo or 'desconocido'}. Envía una foto (JPG o PNG) o un audio (MP3, OGG, M4A o WAV).")
    if not mensaje:
        mensaje = "Te envío este archivo." if tipo.startswith("image/") else "Te envío una nota de voz."
    try:
        respuesta = responder(usuario_id, mensaje, contenido, tipo)
    except Exception as error:
        raise error_del_agente(error)
    sumar_mensaje(usuario_id)
    return {"respuesta": respuesta}
