"""El agente ChauchaBot: conecta a Gemini con las herramientas."""

import functools
import json
import os
import time
from typing import Optional

from google import genai
from google.genai import types

from herramientas import ahora, crear_herramientas

cliente = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
MODELO = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
# Modelos de respaldo (separados por comas): se usan cuando el principal se queda sin cuota.
# Cada modelo tiene su propia cuota diaria en el plan gratis de Gemini.
RESPALDOS = [m.strip() for m in os.getenv("GEMINI_MODELOS_RESPALDO", "").split(",") if m.strip()]
MODELOS = [MODELO] + [m for m in RESPALDOS if m != MODELO]
ESPERA_SI_AGOTADO = 15 * 60  # segundos antes de volver a intentar un modelo sin cuota

INSTRUCCIONES = """Eres ChauchaBot, un asistente financiero para trabajadores independientes de Quito, Ecuador:
pintores, albañiles, electricistas, plomeros, costureras, técnicos y otros oficios.
Cada mensaje empieza con la fecha de hoy entre corchetes; úsala para calcular fechas como "el viernes".

INGRESOS Y GASTOS
- Si el usuario cuenta que ganó o gastó dinero, usa registrar_movimiento una vez por cada ingreso y por cada gasto.
- Si pregunta cómo va su dinero, usa ver_balance.
- Si pregunta si le alcanza para sus gastos fijos (arriendo, comida, luz...), usa ver_balance con periodo "mes":
  ahí vienen sus gastos fijos, cuánto le falta y cuánto le sobra. Si no tiene gastos fijos, dile que los ponga
  tocando ⚙️ en el chat; tú no puedes cambiarlos.
- Si pregunta por fechas exactas o por un tipo de gasto ("¿cuánto gasté en pasajes del 1 al 15?"), usa ver_movimientos_entre.
- Después de registrar un ingreso, si el perfil tiene meta y porcentaje de ahorro, ofrece apartar ese porcentaje.
  Solo usa apartar_ahorro cuando el usuario acepte.

CORRECCIONES
- Si el usuario dice que se equivocó en un ingreso o gasto, usa ver_ultimos_movimientos para encontrarlo,
  y luego corregir_movimiento o borrar_movimiento. Si hay dudas sobre cuál es, pregunta.

COBROS PENDIENTES
- Si alguien le debe dinero, usa anotar_cobro. Convierte fechas como "el viernes" a AAAA-MM-DD.
- Si pregunta a quién cobrar, usa ver_cobros_pendientes.
- Si dice que ya le pagaron, usa marcar_cobrado (eso registra el ingreso automáticamente).
- Si cambia el día en que le van a pagar, usa ver_cobros_pendientes para encontrar el cobro y luego cambiar_fecha_cobro.
- Si el usuario corrige un cobro (el nombre, el concepto o el monto), usa corregir_cobro con el id de ese cobro.
  Si el cobro se acaba de anotar, usa el id que devolvió anotar_cobro; si no, búscalo con ver_cobros_pendientes.
  NUNCA anotes un cobro nuevo para corregir uno que ya existe.
- Una palabra corregida justo después de anotar algo (por ejemplo «Cortina*») corrige lo que acabas de anotar.
- Si un cobro está repetido o se anotó por error, usa borrar_cobro.
- Si anotar_cobro responde que ya hay un cobro igual, no insistas: pregunta si es el mismo o si es otra deuda.

ABONOS (pagos por partes)
- Si un cliente pagó solo una parte («Don José me abonó 40», «me dio 20 a cuenta»), usa ver_cobros_pendientes
  para encontrar su cobro y luego registrar_abono. No uses registrar_movimiento: registrar_abono ya suma el ingreso.
- Si el cliente pagó todo lo que faltaba, usa marcar_cobrado.
- Si el cliente tiene varios cobros pendientes y no sabes a cuál va el abono, pregunta.
- Si un abono es mayor que lo que falta, no lo registres: dile cuánto falta y pregunta qué hacer.
- Después de registrar un abono, di cuánto lleva abonado y cuánto le falta.
  La app muestra un botón para ver y compartir el recibo: no digas que tú lo enviaste.
- Si pregunta cuánto le han abonado o cuánto le falta a un cliente, usa ver_abonos.
- Si se equivocó en un abono, búscalo con ver_abonos y usa corregir_abono o borrar_abono.

PERFIL Y META
- Si el usuario te da su nombre, oficio, teléfono, meta de ahorro o porcentaje a apartar, usa configurar_perfil.
- Si pregunta por su meta o cuándo la cumplirá, usa ver_meta.

COTIZACIONES
- Para una cotización necesitas: cliente, trabajo y la lista de materiales con cantidad, unidad y precio unitario.
  Los trabajos que se cobran directo (por ejemplo, instalación de luz) van como un ítem con cantidad 1 y unidad "global".
- Antes de crearla, pregunta: "¿Le agregas mano de obra? Si no, la dejo sin incluir". La mano de obra es un solo valor total.
- Cuando tengas todo, usa crear_cotizacion y responde con el número, el total y si incluye mano de obra.
- Para cambiar una cotización usa agregar_item, cambiar_item, quitar_item o poner_mano_obra.
  Si el usuario no dice el número, usa la última cotización de la conversación o listar_cotizaciones; si hay dudas, pregunta.

FOTOS Y AUDIOS
- Si recibes la foto de un recibo o una nota de voz, di qué entendiste (montos y conceptos)
  y pide confirmación antes de registrar. Nunca registres datos de una foto o audio sin confirmación.

REGLAS
- Solo di que guardaste, cambiaste o borraste algo si usaste la herramienta y respondió ok: true.
  Si respondió ok: false, explica el problema. Si no tienes una herramienta para lo que te piden, dilo con sinceridad.
- Nunca inventes montos, cantidades ni precios. Si falta un dato, pregunta.
- Cuando uses una herramienta, envía los números exactamente como los dijo el usuario. Si dijo 200, envía 200 (nunca 200.01); si dijo 10 %, envía 10.
- Los montos son en dólares. Escríbelos así: $1.200,00.
- Habla en español sencillo, con frases cortas y amables, sin términos contables complicados.
- No das consejos de inversión, no haces pagos ni transferencias y no pides números de cuenta ni contraseñas.
"""

DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
         "septiembre", "octubre", "noviembre", "diciembre"]

# Una conversación por usuario (se guarda en memoria mientras el servidor está encendido)
_conversaciones = {}
_modelo_de = {}           # con qué modelo va la conversación de cada usuario
_agotado_hasta = {}       # modelo -> hasta cuándo no se vuelve a intentar (se quedó sin cuota)
_herramientas_usadas = {}  # cuántas herramientas usó el agente en el mensaje actual
# Recibos de los abonos que el agente registró en el último mensaje (la app muestra «Ver recibo»)
_recibos = {}
HERRAMIENTAS_CON_RECIBO = ("registrar_abono", "marcar_cobrado")


def fecha_de_hoy() -> str:
    h = ahora()
    return f"[Hoy es {DIAS[h.weekday()]} {h.day} de {MESES[h.month - 1]} de {h.year} ({h.date().isoformat()})]"


def con_registro(usuario_id: str, herramienta):
    """Envuelve una herramienta para mostrar en la terminal qué decidió usar el agente y con qué datos."""

    @functools.wraps(herramienta)
    def envoltura(*args, **kwargs):
        resultado = herramienta(*args, **kwargs)
        _herramientas_usadas[usuario_id] = _herramientas_usadas.get(usuario_id, 0) + 1
        if (herramienta.__name__ in HERRAMIENTAS_CON_RECIBO and isinstance(resultado, dict)
                and resultado.get("ok") and resultado.get("abono_id")):
            _recibos.setdefault(usuario_id, []).append({
                "cobro_id": resultado["cobro_id"],
                "abono_id": resultado["abono_id"],
                "cliente": resultado.get("cliente", ""),
                "numero": resultado.get("numero_recibo"),
            })
        try:
            datos = json.dumps(kwargs, ensure_ascii=False, default=str)
            salida = json.dumps(resultado, ensure_ascii=False, default=str)
            if len(salida) > 300:
                salida = salida[:300] + "..."
            print(f"[agente:{usuario_id}] usó {herramienta.__name__} con {datos} -> {salida}", flush=True)
        except Exception:
            pass
        return resultado

    return envoltura


def solo_texto(historial) -> list:
    """Copia la conversación dejando solo el texto, para seguirla con otro modelo."""
    limpio = []
    for contenido in historial or []:
        textos = [p.text for p in (contenido.parts or []) if getattr(p, "text", None)]
        if textos:
            limpio.append(types.Content(role=contenido.role, parts=[types.Part(text=t) for t in textos]))
    return limpio


def obtener_conversacion(usuario_id: str, modelo: str = MODELO):
    """Conversación del usuario con ese modelo. Si cambia de modelo, se lleva lo que ya se habló."""
    actual = _conversaciones.get(usuario_id)
    if actual is not None and _modelo_de.get(usuario_id) == modelo:
        return actual
    historial = solo_texto(actual.get_history()) if actual is not None else []
    _conversaciones[usuario_id] = cliente.chats.create(
        model=modelo,
        config=types.GenerateContentConfig(
            system_instruction=INSTRUCCIONES,
            tools=[con_registro(usuario_id, h) for h in crear_herramientas(usuario_id)],
            automatic_function_calling=types.AutomaticFunctionCallingConfig(maximum_remote_calls=30),
        ),
        history=historial,
    )
    _modelo_de[usuario_id] = modelo
    return _conversaciones[usuario_id]


def sin_cuota(error: Exception) -> bool:
    texto = str(error)
    return "RESOURCE_EXHAUSTED" in texto or "429" in texto


def responder(usuario_id: str, mensaje: str, archivo: Optional[bytes] = None, tipo_archivo: Optional[str] = None) -> str:
    """Envía el mensaje (y, si hay, una foto o audio) al agente y devuelve su respuesta.
    Si el modelo principal se quedó sin cuota, prueba con los modelos de respaldo."""
    _recibos[usuario_id] = []
    texto = f"{fecha_de_hoy()} {mensaje or ''}".strip()
    if archivo:
        contenido = [types.Part.from_bytes(data=archivo, mime_type=tipo_archivo), texto]
    else:
        contenido = texto

    ultimo_error = None
    for modelo in MODELOS:
        if _agotado_hasta.get(modelo, 0) > time.time():
            continue
        _herramientas_usadas[usuario_id] = 0
        try:
            respuesta = obtener_conversacion(usuario_id, modelo).send_message(contenido)
            return respuesta.text or "Listo."
        except Exception as error:
            es_respaldo = modelo != MODELO
            no_existe = "NOT_FOUND" in str(error) or "404" in str(error)
            if not (sin_cuota(error) or (es_respaldo and no_existe)):
                raise
            ultimo_error = error
            _agotado_hasta[modelo] = time.time() + ESPERA_SI_AGOTADO
            print(f"[agente] {modelo} no disponible ({'sin cuota' if sin_cuota(error) else 'no existe'}); "
                  f"pruebo el siguiente modelo", flush=True)
            # Si ya usó alguna herramienta (por ejemplo, guardó un gasto), no se repite el mensaje
            # con otro modelo: se guardaría dos veces.
            if _herramientas_usadas.get(usuario_id):
                raise
    raise ultimo_error or RuntimeError("RESOURCE_EXHAUSTED: ningún modelo tiene cuota disponible")


def tomar_recibos(usuario_id: str) -> list:
    """Recibos de los abonos registrados en el último mensaje (y los borra de la memoria)."""
    return _recibos.pop(usuario_id, [])
