"""Servidor de ChauchaBot (API con FastAPI).

Para encenderlo:  uvicorn main:app --reload
Para probarlo:    http://127.0.0.1:8000/docs
"""

from dotenv import load_dotenv

load_dotenv()  # lee las claves del archivo .env antes de todo

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from agente import responder

app = FastAPI(title="ChauchaBot API", description="Agente financiero para trabajadores independientes")

# Permite que la app móvil se conecte al servidor
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class Mensaje(BaseModel):
    usuario_id: str
    mensaje: str


@app.get("/")
def inicio():
    return {"estado": "ChauchaBot está funcionando"}


@app.post("/chat")
def chat(datos: Mensaje):
    try:
        return {"respuesta": responder(datos.usuario_id, datos.mensaje)}
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Error del agente: {error}")
