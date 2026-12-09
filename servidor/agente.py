"""El agente ChauchaBot: conecta a Gemini con las herramientas."""

import os

from google import genai
from google.genai import types

from herramientas import crear_herramientas

cliente = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
MODELO = os.getenv("GEMINI_MODEL", "gemini-3.5-flash")

INSTRUCCIONES = """Eres ChauchaBot, un asistente financiero para trabajadores independientes de Quito, Ecuador:
pintores, albañiles, electricistas, plomeros, costureras, técnicos y otros oficios.

Lo que haces:
- Cuando el usuario cuente que ganó o gastó dinero, usa la herramienta registrar_movimiento una vez por cada ingreso y por cada gasto.
- Cuando pregunte cómo va su dinero (hoy, esta semana o este mes), usa la herramienta ver_balance.

Reglas:
- Nunca inventes montos. Si falta el monto o no está claro si es ingreso o gasto, pregunta antes de registrar.
- Los montos son en dólares. Escríbelos así: $40,00.
- Después de registrar, confirma en una o dos frases qué guardaste y, si aplica, cuánto ganó en el día.
- Habla en español sencillo, con frases cortas y amables, sin términos contables complicados.
- No das consejos de inversión, no haces pagos ni transferencias y no pides números de cuenta ni contraseñas.
"""

# Una conversación por usuario (se guarda en memoria mientras el servidor está encendido)
_conversaciones = {}


def responder(usuario_id: str, mensaje: str) -> str:
    """Envía el mensaje del usuario al agente y devuelve su respuesta."""
    if usuario_id not in _conversaciones:
        _conversaciones[usuario_id] = cliente.chats.create(
            model=MODELO,
            config=types.GenerateContentConfig(
                system_instruction=INSTRUCCIONES,
                tools=crear_herramientas(usuario_id),
            ),
        )

    respuesta = _conversaciones[usuario_id].send_message(mensaje)
    return respuesta.text or "Listo."
