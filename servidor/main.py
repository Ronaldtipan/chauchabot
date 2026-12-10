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
from firebase_admin import firestore
from pydantic import BaseModel, Field

from agente import responder, tomar_recibos
from herramientas import FORMAS_PAGO, crear_herramientas, datos_recibo, datos_trabajador, db, hoy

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
            detail="Por hoy se acabó el uso gratis de la inteligencia artificial. Vuelve a escribir más tarde "
            "(se renueva a las 3:00 a. m.). Mientras tanto puedes usar Resumen, Cobros y Cotizar.",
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
    # recibos: abonos que el agente registró en este mensaje (la app muestra el botón «Ver recibo»)
    return {"respuesta": respuesta, "quedan": quedan, "recibos": tomar_recibos(uid)}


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
    return {"respuesta": respuesta, "quedan": quedan, "recibos": tomar_recibos(uid)}


# ----------------------------------------------------------------------
# Pantallas Resumen, Cobros y Cotizar (Día 4).
# Leen los datos directo de la base de datos: no usan al agente ni gastan mensajes.
# ----------------------------------------------------------------------

def herramientas_de(uid: str) -> dict:
    """Las mismas herramientas del agente, para usarlas sin pasar por Gemini."""
    return {h.__name__: h for h in crear_herramientas(uid)}


@app.get("/resumen")
def ver_resumen(authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Ingresos, gastos y ganancia de hoy, la semana y el mes; meta de ahorro y últimos movimientos."""
    uid, _ = usuario_actual(authorization, usuario_id)
    h = herramientas_de(uid)
    doc = db.collection("usuarios").document(uid).get()
    perfil = doc.to_dict() if doc.exists else {}
    meta = h["ver_meta"]()
    return {
        "balances": {periodo: h["ver_balance"](periodo) for periodo in ("hoy", "semana", "mes")},
        "meta": None if meta.get("ok") is False else meta,
        "porcentaje_ahorro": perfil.get("porcentaje_ahorro"),
        "movimientos": h["ver_ultimos_movimientos"](10)["movimientos"],
    }


@app.get("/cobros")
def ver_cobros(authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Cobros pendientes, ordenados por fecha, con el total que le deben al trabajador."""
    uid, _ = usuario_actual(authorization, usuario_id)
    return herramientas_de(uid)["ver_cobros_pendientes"]()


@app.post("/cobros/{cobro_id}/cobrado")
def cobro_pagado(cobro_id: str, authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Marca un cobro como pagado y registra el ingreso (lo mismo que hace el agente)."""
    uid, _ = usuario_actual(authorization, usuario_id)
    resultado = herramientas_de(uid)["marcar_cobrado"](cobro_id)
    if not resultado.get("ok"):
        raise HTTPException(status_code=400, detail=resultado.get("error", "No se pudo marcar el cobro."))
    return resultado


class NuevaFecha(BaseModel):
    fecha_cobro: Optional[str] = None  # AAAA-MM-DD, o vacío para dejarlo sin fecha


@app.put("/cobros/{cobro_id}/fecha")
def cambiar_fecha(cobro_id: str, datos: NuevaFecha, authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Cambia la fecha de pago de un cobro desde la app, sin gastar mensajes del agente."""
    uid, _ = usuario_actual(authorization, usuario_id)
    resultado = herramientas_de(uid)["cambiar_fecha_cobro"](cobro_id, datos.fecha_cobro or "")
    if not resultado.get("ok"):
        raise HTTPException(status_code=400, detail=resultado.get("error", "No se pudo cambiar la fecha."))
    return resultado


class CobroEditado(BaseModel):
    cliente: str = Field(min_length=2, max_length=40)
    concepto: str = Field(min_length=2, max_length=60)
    monto: float = Field(gt=0, le=100000)


@app.put("/cobros/{cobro_id}")
def editar_cobro(cobro_id: str, datos: CobroEditado, authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Corrige el cliente, el concepto o el monto de un cobro desde la app (sin gastar mensajes)."""
    uid, _ = usuario_actual(authorization, usuario_id)
    resultado = herramientas_de(uid)["corregir_cobro"](cobro_id, datos.cliente, datos.concepto, datos.monto)
    if not resultado.get("ok"):
        raise HTTPException(status_code=400, detail=resultado.get("error", "No se pudo corregir el cobro."))
    return resultado


@app.delete("/cobros/{cobro_id}")
def eliminar_cobro(cobro_id: str, authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Borra un cobro pendiente anotado por error (sin gastar mensajes)."""
    uid, _ = usuario_actual(authorization, usuario_id)
    resultado = herramientas_de(uid)["borrar_cobro"](cobro_id)
    if not resultado.get("ok"):
        raise HTTPException(status_code=400, detail=resultado.get("error", "No se pudo borrar el cobro."))
    return resultado


class NuevoAbono(BaseModel):
    monto: float = Field(gt=0, le=100000)
    fecha: Optional[str] = None  # AAAA-MM-DD; vacío = hoy
    forma_pago: str = Field(default="efectivo", pattern="^(" + "|".join(FORMAS_PAGO) + ")$")
    nota: str = Field(default="", max_length=60)


@app.post("/cobros/{cobro_id}/abonos")
def nuevo_abono(cobro_id: str, datos: NuevoAbono, authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Registra un abono desde la app (sin gastar mensajes). También suma el ingreso."""
    uid, _ = usuario_actual(authorization, usuario_id)
    resultado = herramientas_de(uid)["registrar_abono"](cobro_id, datos.monto, datos.fecha or "", datos.forma_pago, datos.nota)
    if not resultado.get("ok"):
        raise HTTPException(status_code=400, detail=resultado.get("error", "No se pudo registrar el abono."))
    return resultado


@app.get("/cobros/{cobro_id}/abonos")
def lista_abonos(cobro_id: str, authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Historial de abonos de un cobro, con los datos del trabajador para el estado de cuenta en PDF."""
    uid, _ = usuario_actual(authorization, usuario_id)
    resultado = herramientas_de(uid)["ver_abonos"](cobro_id)
    if not resultado.get("ok"):
        raise HTTPException(status_code=404, detail=resultado.get("error", "No encontré ese cobro."))
    resultado["trabajador"] = datos_trabajador(uid)
    return resultado


@app.delete("/cobros/{cobro_id}/abonos/{abono_id}")
def eliminar_abono(cobro_id: str, abono_id: str, authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Borra un abono registrado por error y quita su ingreso."""
    uid, _ = usuario_actual(authorization, usuario_id)
    resultado = herramientas_de(uid)["borrar_abono"](cobro_id, abono_id)
    if not resultado.get("ok"):
        raise HTTPException(status_code=400, detail=resultado.get("error", "No se pudo borrar el abono."))
    return resultado


@app.get("/cobros/{cobro_id}/abonos/{abono_id}/recibo")
def recibo_abono(cobro_id: str, abono_id: str, authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Datos del recibo de un abono; la app arma el PDF con ellos."""
    uid, _ = usuario_actual(authorization, usuario_id)
    datos = datos_recibo(uid, cobro_id, abono_id)
    if not datos:
        raise HTTPException(status_code=404, detail="No encontré ese abono.")
    return datos


@app.get("/movimientos")
def ver_movimientos(
    desde: str,
    hasta: str,
    tipo: Optional[str] = None,
    categoria: Optional[str] = None,
    authorization: Optional[str] = Header(None),
    usuario_id: Optional[str] = None,
):
    """Ingresos y gastos entre dos fechas (AAAA-MM-DD), con totales y gastos por categoría."""
    uid, _ = usuario_actual(authorization, usuario_id)
    resultado = herramientas_de(uid)["ver_movimientos_entre"](desde, hasta, tipo, categoria)
    if not resultado.get("ok"):
        raise HTTPException(status_code=400, detail=resultado.get("error", "No se pudieron leer los movimientos."))
    return resultado


@app.get("/cotizaciones")
def ver_cotizaciones(authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Lista de cotizaciones, de la más nueva a la más antigua."""
    uid, _ = usuario_actual(authorization, usuario_id)
    consulta = (
        db.collection("usuarios").document(uid).collection("cotizaciones")
        .order_by("numero", direction=firestore.Query.DESCENDING).limit(50)
    )
    campos = ("numero", "cliente", "trabajo", "total", "tipo", "fecha_emision", "valida_hasta")
    return {"cotizaciones": [{c: d.get(c) for c in campos} for d in (doc.to_dict() for doc in consulta.stream())]}


@app.get("/cotizaciones/{numero}")
def ver_una_cotizacion(numero: int, authorization: Optional[str] = Header(None), usuario_id: Optional[str] = None):
    """Detalle completo de una cotización: materiales, mano de obra y total."""
    uid, _ = usuario_actual(authorization, usuario_id)
    doc = db.collection("usuarios").document(uid).collection("cotizaciones").document(f"{numero:03d}").get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail=f"No existe la cotización N.º {numero:03d}.")
    datos = doc.to_dict()
    datos.pop("creado", None)  # fecha interna, no hace falta en la app
    datos["trabajador"] = datos_trabajador(uid)  # para el encabezado del PDF
    return datos

