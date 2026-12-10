"""Servidor de ChauchaBot (API con FastAPI).

Para encenderlo (y que el celular lo vea en el mismo Wi-Fi):
    uvicorn main:app --reload --host 0.0.0.0
Para probarlo:    http://127.0.0.1:8000/docs
"""

import os
from datetime import date
from typing import Optional

from dotenv import load_dotenv

load_dotenv()  # lee las claves del archivo .env antes de todo

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from firebase_admin import auth as firebase_auth
from pydantic import BaseModel, Field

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

# Cuántos mensajes puede enviar cada persona al día (se cambia en el archivo .env)
LIMITE_MENSAJES_DIA = int(os.getenv("LIMITE_MENSAJES_DIA", "40"))

# Con MODO_PRUEBAS=1 se puede probar desde /docs escribiendo un usuario_id, sin iniciar sesión.
# En el servidor en línea (Día 6) se pone MODO_PRUEBAS=0 para que solo entre quien inició sesión.
MODO_PRUEBAS = os.getenv("MODO_PRUEBAS", "1") == "1"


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


# ----------------------------------------------------------------------
# Quién es el usuario: la app manda su sesión de Firebase en cada pedido
# ----------------------------------------------------------------------

def usuario_actual(authorization: Optional[str], usuario_id: Optional[str] = None) -> tuple:
    """Devuelve (uid, correo). Con sesión: lo saca del token de Firebase. Sin sesión: solo en modo pruebas."""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        try:
            # check_revoked=True: si la cuenta se borró o se desactivó en Firebase, la sesión deja de servir al instante
            datos = firebase_auth.verify_id_token(token, check_revoked=True)
        except Exception:
            raise HTTPException(status_code=401, detail="Tu sesión venció. Vuelve a iniciar sesión.")
        return datos["uid"], datos.get("email")
    if MODO_PRUEBAS and usuario_id:
        return usuario_id, None
    raise HTTPException(status_code=401, detail="Inicia sesión para usar ChauchaBot.")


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


def sumar_mensaje(usuario_id: str) -> int:
    """Suma un mensaje al contador de hoy y devuelve cuántos le quedan."""
    usados = mensajes_usados(usuario_id) + 1
    contador_de_hoy(usuario_id).set({"mensajes": usados}, merge=True)
    return max(0, LIMITE_MENSAJES_DIA - usados)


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
    print(f"[error del agente] {texto}", flush=True)
    return HTTPException(status_code=500, detail="El agente tuvo un problema. Intenta de nuevo en un momento.")


# ----------------------------------------------------------------------
# Datos que llegan de la app
# ----------------------------------------------------------------------

class Mensaje(BaseModel):
    mensaje: str
    usuario_id: Optional[str] = None  # solo para probar desde /docs


LETRAS = r"^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' .-]+$"


class GastoFijo(BaseModel):
    concepto: str = Field(min_length=2, max_length=30)
    monto: float = Field(gt=0, le=10000)


class Perfil(BaseModel):
    nombre: str = Field(min_length=2, max_length=40, pattern=LETRAS)
    oficio: str = Field(min_length=3, max_length=30, pattern=LETRAS)
    # Ecuador: celular de 10 dígitos (09...) o fijo de 9 dígitos (02... a 07...)
    telefono: Optional[str] = Field(default=None, pattern=r"^(09\d{8}|0[2-7]\d{7})$")
    meta_monto: Optional[int] = Field(default=None, ge=1, le=100000)
    meta_fecha: Optional[str] = None  # AAAA-MM-DD
    porcentaje_ahorro: Optional[int] = Field(default=None, ge=0, le=100)
    gastos_fijos: list[GastoFijo] = Field(default=[], max_length=10)


# ----------------------------------------------------------------------
# Rutas
# ----------------------------------------------------------------------

@app.get("/")
def inicio():
    return {"estado": "ChauchaBot está funcionando"}


@app.get("/perfil")
def ver_perfil(authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Datos del trabajador. 'configurado' indica si ya llenó la configuración inicial."""
    uid, correo = usuario_actual(authorization, usuario_id)
    doc = db.collection("usuarios").document(uid).get()
    perfil = doc.to_dict() if doc.exists else {}
    return {"configurado": bool(perfil.get("nombre")), "perfil": perfil, "correo": correo}


@app.put("/perfil")
def guardar_perfil(datos: Perfil, authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Guarda la configuración inicial (o los cambios) del trabajador."""
    uid, correo = usuario_actual(authorization, usuario_id)
    if datos.meta_fecha:
        try:
            date.fromisoformat(datos.meta_fecha)
        except ValueError:
            raise HTTPException(status_code=400, detail="La fecha de la meta debe tener el formato AAAA-MM-DD.")
    cambios = datos.model_dump()
    cambios["nombre"] = cambios["nombre"].strip()
    cambios["oficio"] = cambios["oficio"].strip()
    if correo:
        cambios["correo"] = correo
    db.collection("usuarios").document(uid).set(cambios, merge=True)
    doc = db.collection("usuarios").document(uid).get()
    return {"ok": True, "perfil": doc.to_dict()}


@app.get("/uso")
def mi_uso(authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Cuántos mensajes lleva hoy el usuario y cuántos le quedan."""
    uid, _ = usuario_actual(authorization, usuario_id)
    usados = mensajes_usados(uid)
    return {"mensajes_hoy": usados, "limite": LIMITE_MENSAJES_DIA, "quedan": max(0, LIMITE_MENSAJES_DIA - usados)}


@app.get("/uso/{usuario_id}")
def uso(usuario_id: str, authorization: Optional[str] = Header(None)):
    """Igual que /uso, para probar desde /docs con un usuario_id."""
    return mi_uso(authorization, usuario_id)


@app.post("/chat")
def chat(datos: Mensaje, authorization: Optional[str] = Header(None)):
    uid, _ = usuario_actual(authorization, datos.usuario_id)
    revisar_limite(uid)
    try:
        respuesta = responder(uid, datos.mensaje)
    except Exception as error:
        raise error_del_agente(error)
    quedan = sumar_mensaje(uid)
    return {"respuesta": respuesta, "quedan": quedan}


@app.post("/chat-archivo")
async def chat_archivo(
    archivo: UploadFile = File(...),
    mensaje: str = Form(""),
    usuario_id: Optional[str] = Form(None),
    authorization: Optional[str] = Header(None),
):
    """Recibe la foto de un recibo o una nota de voz, con un mensaje opcional."""
    uid, _ = usuario_actual(authorization, usuario_id)
    revisar_limite(uid)
    contenido = await archivo.read()
    if len(contenido) > TAMANO_MAXIMO:
        raise HTTPException(status_code=400, detail="El archivo pesa más de 15 MB.")
    # 1) el tipo que manda el celular, 2) la extensión del nombre, 3) los primeros bytes del archivo
    tipo = (archivo.content_type or "").lower()
    if tipo not in TIPOS_PERMITIDOS:
        extension = os.path.splitext(archivo.filename or "")[1].lower()
        tipo = TIPOS_POR_EXTENSION.get(extension) or tipo_por_contenido(contenido) or tipo
    print(f"[archivo:{uid}] {archivo.filename} -> {tipo or 'desconocido'}", flush=True)
    if tipo == "audio/amr":
        raise HTTPException(status_code=400, detail="Ese audio está en formato AMR, que no se puede leer. Graba la nota de voz por WhatsApp o en .mp3.")
    if tipo not in TIPOS_PERMITIDOS:
        raise HTTPException(status_code=400, detail=f"Tipo de archivo no permitido: {tipo or 'desconocido'}. Envía una foto (JPG o PNG) o un audio (MP3, OGG, M4A o WAV).")
    if not mensaje:
        mensaje = "Te envío este archivo." if tipo.startswith("image/") else "Te envío una nota de voz."
    try:
        # el agente tarda unos segundos: se ejecuta aparte para no frenar a los demás usuarios
        respuesta = await run_in_threadpool(responder, uid, mensaje, contenido, tipo)
    except Exception as error:
        raise error_del_agente(error)
    quedan = sumar_mensaje(uid)
    return {"respuesta": respuesta, "quedan": quedan}
