"""Herramientas de ChauchaBot: las acciones que el agente puede ejecutar.

Cada función recibe datos que Gemini extrae del mensaje del usuario y
trabaja sobre la base de datos Firebase Firestore.

Estructura en Firestore:
usuarios/{usuario_id}                  -> perfil (nombre, oficio, meta, ahorrado...)
usuarios/{usuario_id}/movimientos      -> ingresos y gastos
usuarios/{usuario_id}/cobros           -> dinero que le deben al trabajador
usuarios/{usuario_id}/ahorros          -> dinero apartado para la meta
usuarios/{usuario_id}/cotizaciones     -> cotizaciones (documento = número, ej. "001")
"""

import math
import os
from datetime import date, datetime, timedelta, timezone
from typing import Optional

import firebase_admin
from firebase_admin import credentials, firestore
from google.cloud.firestore_v1.base_query import FieldFilter
from pydantic import BaseModel, Field

# Conexión con Firebase (se hace una sola vez al iniciar el servidor)
if not firebase_admin._apps:
    cred = credentials.Certificate(os.getenv("FIREBASE_KEY", "firebase-key.json"))
    firebase_admin.initialize_app(cred)

db = firestore.client()

ZONA_ECUADOR = timezone(timedelta(hours=-5))
CATEGORIAS_GASTO = ["materiales", "transporte", "comida", "herramientas", "servicios", "otros"]
DIAS_VALIDEZ_COTIZACION = 15


def ahora() -> datetime:
    return datetime.now(ZONA_ECUADOR)


def hoy() -> date:
    return ahora().date()


def redondear(valor) -> float:
    return round(float(valor) + 1e-9, 2)


class ItemCotizacion(BaseModel):
    """Una línea de la cotización: un material o un trabajo con precio directo."""

    concepto: str = Field(description="Material o trabajo, por ejemplo 'Cemento' o 'Instalación de luz'.")
    cantidad: float = Field(description="Cantidad, por ejemplo 80. Para un trabajo cobrado directo usa 1.")
    unidad: str = Field(description="Unidad: sacos, u, m³, galones, rollo, metros, global, etc.")
    precio: float = Field(description="Precio unitario en dólares.")


def crear_herramientas(usuario_id: str) -> list:
    """Devuelve las herramientas del agente para un usuario concreto."""

    usuario = db.collection("usuarios").document(usuario_id)
    movimientos = usuario.collection("movimientos")
    cobros = usuario.collection("cobros")
    ahorros = usuario.collection("ahorros")
    cotizaciones = usuario.collection("cotizaciones")

    def leer_perfil() -> dict:
        doc = usuario.get()
        return doc.to_dict() if doc.exists else {}

    # ------------------------------------------------------------------
    # Ingresos y gastos
    # ------------------------------------------------------------------

    def registrar_movimiento(tipo: str, monto: float, concepto: str, categoria: str) -> dict:
        """Registra un ingreso o un gasto del trabajador.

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

        categoria = (categoria or "otros").lower().strip()
        if tipo == "ingreso":
            categoria = "trabajo"
        elif categoria not in CATEGORIAS_GASTO:
            categoria = "otros"

        monto = redondear(monto)
        _, ref = movimientos.add({
            "tipo": tipo,
            "monto": monto,
            "concepto": concepto.strip(),
            "categoria": categoria,
            "fecha": ahora(),
        })
        return {"ok": True, "id": ref.id, "tipo": tipo, "monto": monto, "concepto": concepto, "categoria": categoria}

    def ver_balance(periodo: str) -> dict:
        """Calcula los ingresos, los gastos y la ganancia del trabajador en un periodo.

        Args:
            periodo: "hoy", "semana" (los últimos 7 días, contando hoy) o "mes" (los últimos 30 días, contando hoy).
        """
        inicio_hoy = ahora().replace(hour=0, minute=0, second=0, microsecond=0)
        periodo = (periodo or "semana").lower().strip()
        if periodo == "hoy":
            desde = inicio_hoy
        elif periodo == "mes":
            desde = inicio_hoy - timedelta(days=29)
        else:
            periodo = "semana"
            desde = inicio_hoy - timedelta(days=6)

        ingresos = 0.0
        gastos = 0.0
        por_categoria = {}
        for doc in movimientos.where(filter=FieldFilter("fecha", ">=", desde)).stream():
            m = doc.to_dict()
            if m["tipo"] == "ingreso":
                ingresos += m["monto"]
            else:
                gastos += m["monto"]
                por_categoria[m["categoria"]] = redondear(por_categoria.get(m["categoria"], 0) + m["monto"])

        return {
            "periodo": periodo,
            "desde": desde.date().isoformat(),
            "hasta": hoy().isoformat(),
            "ingresos": redondear(ingresos),
            "gastos": redondear(gastos),
            "ganancia": redondear(ingresos - gastos),
            "gastos_por_categoria": por_categoria,
        }

    def ver_ultimos_movimientos(cantidad: int) -> dict:
        """Muestra los últimos ingresos y gastos registrados, con su id. Úsala antes de corregir o borrar uno.

        Args:
            cantidad: cuántos movimientos mostrar, por ejemplo 5.
        """
        cantidad = max(1, min(int(cantidad or 5), 20))
        consulta = movimientos.order_by("fecha", direction=firestore.Query.DESCENDING).limit(cantidad)
        lista = []
        for doc in consulta.stream():
            m = doc.to_dict()
            lista.append({
                "id": doc.id,
                "tipo": m["tipo"],
                "monto": m["monto"],
                "concepto": m["concepto"],
                "categoria": m["categoria"],
                "fecha": m["fecha"].astimezone(ZONA_ECUADOR).strftime("%d/%m/%Y %H:%M"),
            })
        return {"movimientos": lista}

    def ver_movimientos_entre(desde: str, hasta: str, tipo: Optional[str] = None, categoria: Optional[str] = None) -> dict:
        """Muestra los ingresos y gastos entre dos fechas, con sus totales y los gastos por categoría.
        Úsala cuando el usuario pregunte por fechas exactas, por ejemplo "¿cuánto gasté en pasajes del 1 al 15?".

        Args:
            desde: primera fecha, en formato AAAA-MM-DD.
            hasta: última fecha (incluida), en formato AAAA-MM-DD.
            tipo: "ingreso" o "gasto" para ver solo uno de los dos; vacío para ver ambos.
            categoria: para ver una sola categoría de gasto (materiales, transporte, comida, herramientas, servicios, otros).
        """
        try:
            fecha_desde, fecha_hasta = date.fromisoformat(desde), date.fromisoformat(hasta)
        except (TypeError, ValueError):
            return {"ok": False, "error": "Las fechas deben tener el formato AAAA-MM-DD."}
        if fecha_desde > fecha_hasta:
            fecha_desde, fecha_hasta = fecha_hasta, fecha_desde
        if (fecha_hasta - fecha_desde).days > 366:
            return {"ok": False, "error": "El rango no puede pasar de un año."}
        inicio = datetime.combine(fecha_desde, datetime.min.time(), ZONA_ECUADOR)
        fin = datetime.combine(fecha_hasta + timedelta(days=1), datetime.min.time(), ZONA_ECUADOR)
        consulta = movimientos.where(filter=FieldFilter("fecha", ">=", inicio)).where(filter=FieldFilter("fecha", "<", fin))

        tipo = (tipo or "").lower().strip() or None
        categoria = (categoria or "").lower().strip() or None
        lista, ingresos, gastos, por_categoria = [], 0.0, 0.0, {}
        for doc in consulta.stream():
            m = doc.to_dict()
            if tipo and m["tipo"] != tipo:
                continue
            if categoria and m["categoria"] != categoria:
                continue
            if m["tipo"] == "ingreso":
                ingresos += m["monto"]
            else:
                gastos += m["monto"]
                por_categoria[m["categoria"]] = redondear(por_categoria.get(m["categoria"], 0) + m["monto"])
            fecha = m["fecha"].astimezone(ZONA_ECUADOR)
            lista.append({"id": doc.id, "tipo": m["tipo"], "monto": m["monto"], "concepto": m["concepto"],
                          "categoria": m["categoria"], "dia": fecha.date().isoformat(), "hora": fecha.strftime("%H:%M"),
                          "_orden": fecha.isoformat()})
        lista.sort(key=lambda x: x.pop("_orden"), reverse=True)
        return {
            "ok": True, "desde": fecha_desde.isoformat(), "hasta": fecha_hasta.isoformat(),
            "ingresos": redondear(ingresos), "gastos": redondear(gastos), "ganancia": redondear(ingresos - gastos),
            "cantidad": len(lista), "gastos_por_categoria": por_categoria, "movimientos": lista[:200],
        }

    def corregir_movimiento(
        movimiento_id: str,
        monto: Optional[float] = None,
        concepto: Optional[str] = None,
        tipo: Optional[str] = None,
        categoria: Optional[str] = None,
    ) -> dict:
        """Corrige un ingreso o gasto ya registrado. Solo cambia los datos que se envían.

        Args:
            movimiento_id: id del movimiento (sale de ver_ultimos_movimientos).
            monto: nuevo monto en dólares, si cambia.
            concepto: nueva descripción, si cambia.
            tipo: "ingreso" o "gasto", si cambia.
            categoria: nueva categoría, si cambia.
        """
        ref = movimientos.document(movimiento_id)
        doc = ref.get()
        if not doc.exists:
            return {"ok": False, "error": "No encontré ese movimiento."}

        cambios = {}
        if monto is not None:
            if float(monto) <= 0:
                return {"ok": False, "error": "El monto debe ser mayor que cero."}
            cambios["monto"] = redondear(monto)
        if concepto:
            cambios["concepto"] = concepto.strip()
        if tipo:
            tipo = tipo.lower().strip()
            if tipo not in ("ingreso", "gasto"):
                return {"ok": False, "error": "El tipo debe ser 'ingreso' o 'gasto'."}
            cambios["tipo"] = tipo
            if tipo == "ingreso":
                cambios["categoria"] = "trabajo"
        if categoria and cambios.get("tipo", doc.to_dict()["tipo"]) == "gasto":
            categoria = categoria.lower().strip()
            cambios["categoria"] = categoria if categoria in CATEGORIAS_GASTO else "otros"
        if not cambios:
            return {"ok": False, "error": "No me dijiste qué cambiar."}

        antes = doc.to_dict()
        ref.update(cambios)
        return {"ok": True, "antes": {k: antes[k] for k in ("tipo", "monto", "concepto", "categoria")}, "cambios": cambios}

    def borrar_movimiento(movimiento_id: str) -> dict:
        """Borra un ingreso o gasto registrado por error.

        Args:
            movimiento_id: id del movimiento (sale de ver_ultimos_movimientos).
        """
        ref = movimientos.document(movimiento_id)
        doc = ref.get()
        if not doc.exists:
            return {"ok": False, "error": "No encontré ese movimiento."}
        borrado = doc.to_dict()
        ref.delete()
        return {"ok": True, "borrado": {k: borrado[k] for k in ("tipo", "monto", "concepto", "categoria")}}

    # ------------------------------------------------------------------
    # Cobros pendientes
    # ------------------------------------------------------------------

    def mismo_nombre(a: str, b: str) -> bool:
        return " ".join((a or "").lower().split()) == " ".join((b or "").lower().split())

    def anotar_cobro(cliente: str, concepto: str, monto: float, fecha_cobro: str = "", repetido: bool = False) -> dict:
        """Anota una deuda NUEVA: dinero que un cliente le debe al trabajador.
        No sirve para corregir un cobro que ya existe: para eso usa corregir_cobro.

        Args:
            cliente: nombre del cliente, por ejemplo "Don Luis".
            concepto: por qué le debe, por ejemplo "arreglo de puerta".
            monto: valor en dólares.
            fecha_cobro: fecha acordada para cobrar en formato AAAA-MM-DD, o vacío si no hay fecha.
            repetido: déjalo en false. Ponlo en true solo si el usuario confirmó que es OTRA deuda
                del mismo cliente por el mismo monto.
        """
        if monto is None or float(monto) <= 0:
            return {"ok": False, "error": "El monto debe ser mayor que cero."}
        if fecha_cobro:
            try:
                date.fromisoformat(fecha_cobro)
            except ValueError:
                return {"ok": False, "error": "La fecha debe tener el formato AAAA-MM-DD."}
        if not repetido:
            for doc in cobros.where(filter=FieldFilter("estado", "==", "pendiente")).stream():
                c = doc.to_dict()
                if mismo_nombre(c.get("cliente"), cliente) and abs(c.get("monto", 0) - redondear(monto)) < 0.005:
                    return {
                        "ok": False,
                        "error": "Ya hay un cobro pendiente igual. NO se anotó nada.",
                        "cobro_existente": {"id": doc.id, "cliente": c["cliente"], "concepto": c["concepto"], "monto": c["monto"]},
                        "que_hacer": "Si el usuario quiere cambiar ese cobro, usa corregir_cobro con su id. "
                                     "Si confirma que es otra deuda distinta, vuelve a llamar con repetido=true.",
                    }
        _, ref = cobros.add({
            "cliente": cliente.strip(),
            "concepto": concepto.strip(),
            "monto": redondear(monto),
            "fecha_cobro": fecha_cobro or "",
            "estado": "pendiente",
            "creado": ahora(),
        })
        return {"ok": True, "id": ref.id, "cliente": cliente, "monto": redondear(monto), "fecha_cobro": fecha_cobro}

    def ver_cobros_pendientes() -> dict:
        """Muestra a quién hay que cobrarle, cuánto y cuándo, con el total que le deben al trabajador."""
        lista = []
        total = 0.0
        for doc in cobros.where(filter=FieldFilter("estado", "==", "pendiente")).stream():
            c = doc.to_dict()
            aviso = "sin fecha"
            if c.get("fecha_cobro"):
                dias = (date.fromisoformat(c["fecha_cobro"]) - hoy()).days
                if dias == 0:
                    aviso = "vence hoy"
                elif dias < 0:
                    aviso = f"atrasado {-dias} días"
                else:
                    aviso = f"faltan {dias} días"
            total += c["monto"]
            lista.append({"id": doc.id, "cliente": c["cliente"], "concepto": c["concepto"],
                          "monto": c["monto"], "fecha_cobro": c.get("fecha_cobro", ""), "aviso": aviso})
        lista.sort(key=lambda x: x["fecha_cobro"] or "9999-12-31")
        return {"total_pendiente": redondear(total), "cobros": lista}

    def cambiar_fecha_cobro(cobro_id: str, fecha_cobro: str) -> dict:
        """Cambia la fecha en que el cliente va a pagar un cobro pendiente.

        Args:
            cobro_id: id del cobro (sale de ver_cobros_pendientes).
            fecha_cobro: nueva fecha en formato AAAA-MM-DD, o vacío para dejarlo sin fecha.
        """
        if fecha_cobro:
            try:
                date.fromisoformat(fecha_cobro)
            except ValueError:
                return {"ok": False, "error": "La fecha debe tener el formato AAAA-MM-DD."}
        ref = cobros.document(cobro_id)
        doc = ref.get()
        if not doc.exists:
            return {"ok": False, "error": "No encontré ese cobro."}
        c = doc.to_dict()
        if c["estado"] != "pendiente":
            return {"ok": False, "error": "Ese cobro ya está pagado."}
        ref.update({"fecha_cobro": fecha_cobro or ""})
        return {"ok": True, "cliente": c["cliente"], "monto": c["monto"], "fecha_cobro": fecha_cobro or ""}

    def corregir_cobro(cobro_id: str, cliente: Optional[str] = None, concepto: Optional[str] = None,
                       monto: Optional[float] = None) -> dict:
        """Corrige un cobro pendiente que ya existe: el cliente, el concepto o el monto.
        Solo cambia los datos que se envían. Úsala siempre que el usuario corrija un cobro,
        en vez de anotar uno nuevo.

        Args:
            cobro_id: id del cobro (sale de ver_cobros_pendientes o de anotar_cobro).
            cliente: nuevo nombre del cliente, o vacío para no cambiarlo.
            concepto: nuevo concepto, o vacío para no cambiarlo.
            monto: nuevo valor en dólares, o vacío para no cambiarlo.
        """
        ref = cobros.document(cobro_id)
        doc = ref.get()
        if not doc.exists:
            return {"ok": False, "error": "No encontré ese cobro."}
        antes = doc.to_dict()
        if antes["estado"] != "pendiente":
            return {"ok": False, "error": "Ese cobro ya está pagado; no se puede corregir."}
        cambios = {}
        if cliente and cliente.strip():
            cambios["cliente"] = cliente.strip()
        if concepto and concepto.strip():
            cambios["concepto"] = concepto.strip()
        if monto is not None:
            if float(monto) <= 0:
                return {"ok": False, "error": "El monto debe ser mayor que cero."}
            cambios["monto"] = redondear(monto)
        if not cambios:
            return {"ok": False, "error": "No me dijiste qué cambiar."}
        ref.update(cambios)
        despues = {**antes, **cambios}
        campos = ("cliente", "concepto", "monto")
        return {"ok": True, "antes": {k: antes[k] for k in campos}, "ahora": {k: despues[k] for k in campos}}

    def borrar_cobro(cobro_id: str) -> dict:
        """Borra un cobro pendiente anotado por error o repetido. No registra ningún ingreso.

        Args:
            cobro_id: id del cobro (sale de ver_cobros_pendientes).
        """
        ref = cobros.document(cobro_id)
        doc = ref.get()
        if not doc.exists:
            return {"ok": False, "error": "No encontré ese cobro."}
        c = doc.to_dict()
        if c["estado"] != "pendiente":
            return {"ok": False, "error": "Ese cobro ya está pagado; no se puede borrar."}
        ref.delete()
        return {"ok": True, "borrado": {k: c[k] for k in ("cliente", "concepto", "monto")}}

    def marcar_cobrado(cobro_id: str) -> dict:
        """Marca un cobro como pagado y registra automáticamente el ingreso.

        Args:
            cobro_id: id del cobro (sale de ver_cobros_pendientes).
        """
        ref = cobros.document(cobro_id)
        doc = ref.get()
        if not doc.exists:
            return {"ok": False, "error": "No encontré ese cobro."}
        c = doc.to_dict()
        if c["estado"] == "cobrado":
            return {"ok": False, "error": "Ese cobro ya estaba marcado como pagado."}
        ref.update({"estado": "cobrado", "fecha_pago": ahora()})
        ingreso = registrar_movimiento("ingreso", c["monto"], f"Cobro a {c['cliente']}: {c['concepto']}", "trabajo")
        return {"ok": True, "cliente": c["cliente"], "monto": c["monto"], "ingreso_registrado": ingreso["ok"]}

    # ------------------------------------------------------------------
    # Perfil y meta de ahorro
    # ------------------------------------------------------------------

    def configurar_perfil(
        nombre: Optional[str] = None,
        oficio: Optional[str] = None,
        telefono: Optional[str] = None,
        meta_monto: Optional[int] = None,
        meta_fecha: Optional[str] = None,
        porcentaje_ahorro: Optional[int] = None,
    ) -> dict:
        """Guarda o actualiza los datos del trabajador. Solo cambia los datos que se envían.

        Args:
            nombre: nombre del trabajador.
            oficio: a qué se dedica, por ejemplo "pintor" o "albañil".
            telefono: teléfono para sus cotizaciones.
            meta_monto: cuánto quiere ahorrar, en dólares enteros, tal como lo dijo (por ejemplo 200).
            meta_fecha: para cuándo quiere lograrlo, en formato AAAA-MM-DD.
            porcentaje_ahorro: qué porcentaje de cada ganancia quiere apartar, en número entero (por ejemplo 10).
        """
        cambios = {}
        if nombre:
            cambios["nombre"] = nombre.strip()
        if oficio:
            cambios["oficio"] = oficio.strip()
        if telefono:
            cambios["telefono"] = telefono.strip()
        if meta_monto is not None:
            cambios["meta_monto"] = int(round(float(meta_monto)))
        if meta_fecha:
            cambios["meta_fecha"] = meta_fecha
        if porcentaje_ahorro is not None:
            cambios["porcentaje_ahorro"] = int(round(float(porcentaje_ahorro)))
        if not cambios:
            return {"ok": False, "error": "No hay datos para guardar."}
        usuario.set(cambios, merge=True)
        return {"ok": True, "perfil": {**leer_perfil()}}

    def ver_perfil() -> dict:
        """Muestra los datos guardados del trabajador: nombre, oficio, teléfono, meta y porcentaje de ahorro."""
        perfil = leer_perfil()
        return {"perfil": perfil, "configurado": bool(perfil.get("nombre"))}

    def apartar_ahorro(monto: float) -> dict:
        """Registra dinero que el trabajador aparta para su meta de ahorro.

        Args:
            monto: valor en dólares que aparta.
        """
        if monto is None or float(monto) <= 0:
            return {"ok": False, "error": "El monto debe ser mayor que cero."}
        monto = redondear(monto)
        ahorros.add({"monto": monto, "fecha": ahora()})
        ahorrado = redondear(leer_perfil().get("ahorrado", 0) + monto)
        usuario.set({"ahorrado": ahorrado}, merge=True)
        return {"ok": True, "apartado": monto, "ahorrado_total": ahorrado}

    def ver_meta() -> dict:
        """Muestra cuánto lleva ahorrado el trabajador, cuánto le falta y en cuántas semanas cumpliría su meta."""
        perfil = leer_perfil()
        meta = perfil.get("meta_monto")
        ahorrado = perfil.get("ahorrado", 0)
        if not meta:
            return {"ok": False, "error": "Todavía no hay una meta de ahorro configurada."}

        desde = ahora() - timedelta(days=28)
        registros = [d.to_dict() for d in ahorros.where(filter=FieldFilter("fecha", ">=", desde)).stream()]
        if registros:
            primera = min(r["fecha"] for r in registros)
            semanas = max(1.0, (ahora() - primera).days / 7)
            promedio = redondear(sum(r["monto"] for r in registros) / semanas)
        else:
            promedio = 0.0

        falta = redondear(max(0, meta - ahorrado))
        resultado = {"meta": meta, "meta_fecha": perfil.get("meta_fecha", ""), "ahorrado": ahorrado,
                     "falta": falta, "promedio_semanal": promedio}
        if falta == 0:
            resultado["mensaje"] = "Meta cumplida."
        elif promedio > 0:
            semanas_faltan = math.ceil(falta / promedio)
            resultado["semanas_estimadas"] = semanas_faltan
            resultado["fecha_estimada"] = (hoy() + timedelta(weeks=semanas_faltan)).isoformat()
        return resultado

    # ------------------------------------------------------------------
    # Cotizaciones
    # ------------------------------------------------------------------

    def recalcular(datos: dict) -> dict:
        items = []
        materiales = 0.0
        for it in datos["items"]:
            subtotal = redondear(it["cantidad"] * it["precio"])
            materiales += subtotal
            items.append({**it, "subtotal": subtotal})
        mano_obra = datos.get("mano_obra") or None
        datos["items"] = items
        datos["mano_obra"] = redondear(mano_obra) if mano_obra else None
        datos["subtotal_materiales"] = redondear(materiales)
        datos["total"] = redondear(materiales + (mano_obra or 0))
        datos["tipo"] = "Materiales y mano de obra" if mano_obra else "Solo materiales"
        if not items and mano_obra:
            datos["tipo"] = "Solo mano de obra"
        return datos

    def resumen(datos: dict) -> dict:
        return {
            "numero": datos["numero"], "cliente": datos["cliente"], "trabajo": datos["trabajo"],
            "tipo": datos["tipo"],
            "items": [f'{i["concepto"]}: {i["cantidad"]:g} {i["unidad"]} x ${i["precio"]:.2f} = ${i["subtotal"]:.2f}'
                      for i in datos["items"]],
            "subtotal_materiales": datos["subtotal_materiales"],
            "mano_obra": datos["mano_obra"] if datos["mano_obra"] else "no incluida",
            "total": datos["total"], "valida_hasta": datos["valida_hasta"],
        }

    def buscar_cotizacion(numero: int):
        ref = cotizaciones.document(f"{int(numero):03d}")
        doc = ref.get()
        return ref, (doc.to_dict() if doc.exists else None)

    def crear_cotizacion(cliente: str, trabajo: str, items: list[ItemCotizacion],
                         mano_obra: Optional[float] = None) -> dict:
        """Crea una cotización nueva con su lista de materiales y, si el trabajador quiere, la mano de obra.

        Args:
            cliente: nombre del cliente, por ejemplo "Sra. Andrade".
            trabajo: descripción del trabajo, por ejemplo "Construcción de casa de una planta".
            items: materiales y trabajos con precio directo (por ejemplo instalación de luz como 1 global).
            mano_obra: valor total de la mano de obra en dólares, o vacío si no se incluye.
        """
        lista = [i.model_dump() if hasattr(i, "model_dump") else dict(i) for i in items]
        if not lista and not mano_obra:
            return {"ok": False, "error": "La cotización necesita al menos un material o la mano de obra."}
        numero = int(leer_perfil().get("ultimo_numero_cotizacion", 0)) + 1
        usuario.set({"ultimo_numero_cotizacion": numero}, merge=True)
        emitida = hoy()
        datos = recalcular({
            "numero": numero,
            "cliente": cliente.strip(),
            "trabajo": trabajo.strip(),
            "items": lista,
            "mano_obra": mano_obra,
            "fecha_emision": emitida.isoformat(),
            "valida_hasta": (emitida + timedelta(days=DIAS_VALIDEZ_COTIZACION)).isoformat(),
            "estado": "lista para enviar",
            "creado": ahora(),
        })
        cotizaciones.document(f"{numero:03d}").set(datos)
        return {"ok": True, "cotizacion": resumen(datos)}

    def listar_cotizaciones() -> dict:
        """Muestra las últimas cotizaciones del trabajador (número, cliente, trabajo y total)."""
        consulta = cotizaciones.order_by("numero", direction=firestore.Query.DESCENDING).limit(10)
        return {"cotizaciones": [
            {"numero": d["numero"], "cliente": d["cliente"], "trabajo": d["trabajo"], "total": d["total"], "tipo": d["tipo"]}
            for d in (doc.to_dict() for doc in consulta.stream())
        ]}

    def ver_cotizacion(numero: int) -> dict:
        """Muestra el detalle completo de una cotización.

        Args:
            numero: número de la cotización, por ejemplo 4.
        """
        _, datos = buscar_cotizacion(numero)
        if not datos:
            return {"ok": False, "error": f"No existe la cotización N.º {int(numero):03d}."}
        return {"ok": True, "cotizacion": resumen(datos)}

    def agregar_item(numero: int, concepto: str, cantidad: float, unidad: str, precio: float) -> dict:
        """Agrega un material o trabajo a una cotización que ya existe.

        Args:
            numero: número de la cotización.
            concepto: material o trabajo que se agrega.
            cantidad: cantidad.
            unidad: unidad (sacos, u, global, etc.).
            precio: precio unitario en dólares.
        """
        ref, datos = buscar_cotizacion(numero)
        if not datos:
            return {"ok": False, "error": f"No existe la cotización N.º {int(numero):03d}."}
        datos["items"].append({"concepto": concepto.strip(), "cantidad": float(cantidad),
                               "unidad": unidad.strip(), "precio": float(precio)})
        datos = recalcular(datos)
        ref.set(datos)
        return {"ok": True, "cotizacion": resumen(datos)}

    def cambiar_item(numero: int, concepto: str, cantidad: Optional[float] = None, precio: Optional[float] = None,
                     unidad: Optional[str] = None, nuevo_concepto: Optional[str] = None) -> dict:
        """Cambia la cantidad, el precio, la unidad o el nombre de un material de una cotización.

        Args:
            numero: número de la cotización.
            concepto: nombre (o parte del nombre) del material que se cambia, por ejemplo "cemento".
            cantidad: nueva cantidad, si cambia.
            precio: nuevo precio unitario, si cambia.
            unidad: nueva unidad, si cambia.
            nuevo_concepto: nuevo nombre del material, si cambia.
        """
        ref, datos = buscar_cotizacion(numero)
        if not datos:
            return {"ok": False, "error": f"No existe la cotización N.º {int(numero):03d}."}
        coincidencias = [i for i in datos["items"] if concepto.lower().strip() in i["concepto"].lower()]
        if len(coincidencias) != 1:
            return {"ok": False, "error": "No encontré ese material o hay varios parecidos.",
                    "materiales": [i["concepto"] for i in datos["items"]]}
        item = coincidencias[0]
        if cantidad is not None:
            item["cantidad"] = float(cantidad)
        if precio is not None:
            item["precio"] = float(precio)
        if unidad:
            item["unidad"] = unidad.strip()
        if nuevo_concepto:
            item["concepto"] = nuevo_concepto.strip()
        datos = recalcular(datos)
        ref.set(datos)
        return {"ok": True, "cotizacion": resumen(datos)}

    def quitar_item(numero: int, concepto: str) -> dict:
        """Quita un material o trabajo de una cotización.

        Args:
            numero: número de la cotización.
            concepto: nombre (o parte del nombre) del material que se quita.
        """
        ref, datos = buscar_cotizacion(numero)
        if not datos:
            return {"ok": False, "error": f"No existe la cotización N.º {int(numero):03d}."}
        coincidencias = [i for i in datos["items"] if concepto.lower().strip() in i["concepto"].lower()]
        if len(coincidencias) != 1:
            return {"ok": False, "error": "No encontré ese material o hay varios parecidos.",
                    "materiales": [i["concepto"] for i in datos["items"]]}
        datos["items"].remove(coincidencias[0])
        datos = recalcular(datos)
        ref.set(datos)
        return {"ok": True, "cotizacion": resumen(datos)}

    def poner_mano_obra(numero: int, monto: float) -> dict:
        """Pone, cambia o quita la mano de obra de una cotización. Con monto 0 se quita.

        Args:
            numero: número de la cotización.
            monto: valor total de la mano de obra en dólares; 0 para quitarla.
        """
        ref, datos = buscar_cotizacion(numero)
        if not datos:
            return {"ok": False, "error": f"No existe la cotización N.º {int(numero):03d}."}
        datos["mano_obra"] = float(monto) if monto and float(monto) > 0 else None
        datos = recalcular(datos)
        ref.set(datos)
        return {"ok": True, "cotizacion": resumen(datos)}

    return [
        registrar_movimiento, ver_balance, ver_ultimos_movimientos, ver_movimientos_entre, corregir_movimiento, borrar_movimiento,
        anotar_cobro, ver_cobros_pendientes, corregir_cobro, borrar_cobro, cambiar_fecha_cobro, marcar_cobrado,
        configurar_perfil, ver_perfil, apartar_ahorro, ver_meta,
        crear_cotizacion, listar_cotizaciones, ver_cotizacion, agregar_item, cambiar_item, quitar_item, poner_mano_obra,
    ]
