"""Herramientas de ChauchaBot: las acciones que el agente puede ejecutar.

Cada función recibe datos que Gemini extrae del mensaje del usuario y
trabaja sobre la base de datos Firebase Firestore.
"""

import os
from datetime import datetime, timedelta, timezone

import firebase_admin
from firebase_admin import credentials, firestore
from google.cloud.firestore_v1.base_query import FieldFilter

# Conexión con Firebase (se hace una sola vez al iniciar el servidor)
if not firebase_admin._apps:
    cred = credentials.Certificate(os.getenv("FIREBASE_KEY", "firebase-key.json"))
    firebase_admin.initialize_app(cred)

db = firestore.client()

# Hora de Ecuador (UTC-5)
ZONA_ECUADOR = timezone(timedelta(hours=-5))

CATEGORIAS_GASTO = ["materiales", "transporte", "comida", "herramientas", "servicios", "otros"]


def crear_herramientas(usuario_id: str) -> list:
    """Devuelve las herramientas del agente para un usuario concreto."""

    movimientos = db.collection("usuarios").document(usuario_id).collection("movimientos")

    def registrar_movimiento(tipo: str, monto: float, concepto: str, categoria: str) -> dict:
        """Registra un ingreso o un gasto del trabajador en la base de datos.

        Args:
            tipo: "ingreso" si el trabajador recibió dinero, o "gasto" si pagó algo.
            monto: valor en dólares, siempre mayor que cero.
            concepto: descripción corta, por ejemplo "pintura de casa" o "clavos y cemento".
            categoria: para ingresos usa "trabajo"; para gastos usa materiales, transporte, comida, herramientas, servicios u otros.
        """
        tipo = tipo.lower().strip()
        if tipo not in ("ingreso", "gasto"):
            return {"ok": False, "error": "El tipo debe ser 'ingreso' o 'gasto'."}
        if monto is None or float(monto) <= 0:
            return {"ok": False, "error": "El monto debe ser mayor que cero."}

        categoria = categoria.lower().strip()
        if tipo == "ingreso":
            categoria = "trabajo"
        elif categoria not in CATEGORIAS_GASTO:
            categoria = "otros"

        monto = round(float(monto), 2)
        movimientos.add({
            "tipo": tipo,
            "monto": monto,
            "concepto": concepto.strip(),
            "categoria": categoria,
            "fecha": datetime.now(ZONA_ECUADOR),
        })
        return {"ok": True, "tipo": tipo, "monto": monto, "concepto": concepto, "categoria": categoria}

    def ver_balance(periodo: str) -> dict:
        """Calcula los ingresos, los gastos y la ganancia del trabajador en un periodo.

        Args:
            periodo: "hoy", "semana" (últimos 7 días) o "mes" (últimos 30 días).
        """
        ahora = datetime.now(ZONA_ECUADOR)
        periodo = (periodo or "semana").lower().strip()
        if periodo == "hoy":
            desde = ahora.replace(hour=0, minute=0, second=0, microsecond=0)
        elif periodo == "mes":
            desde = ahora - timedelta(days=30)
        else:
            periodo = "semana"
            desde = ahora - timedelta(days=7)

        ingresos = 0.0
        gastos = 0.0
        por_categoria = {}
        for doc in movimientos.where(filter=FieldFilter("fecha", ">=", desde)).stream():
            m = doc.to_dict()
            if m["tipo"] == "ingreso":
                ingresos += m["monto"]
            else:
                gastos += m["monto"]
                por_categoria[m["categoria"]] = round(por_categoria.get(m["categoria"], 0) + m["monto"], 2)

        return {
            "periodo": periodo,
            "ingresos": round(ingresos, 2),
            "gastos": round(gastos, 2),
            "ganancia": round(ingresos - gastos, 2),
            "gastos_por_categoria": por_categoria,
        }

    return [registrar_movimiento, ver_balance]
