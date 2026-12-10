# ChauchaBot

**Agente de inteligencia artificial para las finanzas de trabajadores independientes** de Quito: pintores, albañiles, electricistas, costureras y otros oficios.

El trabajador le escribe, le manda una foto de un recibo o una nota de voz, y el agente registra sus ingresos y gastos, le recuerda quién le debe, le ayuda a ahorrar y le arma cotizaciones en PDF.

Proyecto de la asignatura **Introducción a la Inteligencia Artificial**, Tecnología Superior en Desarrollo de Software, Instituto Superior Tecnológico Mayor Pedro Traversari (ISTPET), 2026. Aporta al **ODS 8: Trabajo decente y crecimiento económico**.

## Qué puede hacer

| Función | Ejemplo |
| --- | --- |
| Registrar ingresos y gastos | «Hoy me pagaron 40 por pintar y gasté 12 en materiales» |
| Leer fotos y notas de voz | Foto de un recibo o audio «gasté 5 en pasajes» (pide confirmación antes de guardar) |
| Ver cómo va el dinero | Resumen de hoy, la semana o el mes, con detalle por categoría y filtro de fechas |
| Cobros pendientes | «Don Luis me debe 30, me paga el viernes» |
| Abonos con recibo | «Don José me abonó 40»: registra el abono, dice cuánto falta y genera el recibo en PDF |
| Recordatorios | Aviso en el celular el día en que un cliente debe pagar |
| Meta de ahorro | Aparta un porcentaje de cada ganancia y calcula cuándo se cumple la meta |
| Cotizaciones | Materiales, mano de obra y total, en PDF para enviar por WhatsApp |

## Cómo funciona

```
App Android (React Native + Expo)
        │  token de sesión (Firebase Authentication)
        ▼
Servidor (Python + FastAPI)
        │
        ├── Agente: Gemini con «function calling»
        │      el modelo decide qué herramienta usar (27 herramientas)
        │
        └── Base de datos: Firebase Firestore
```

- El **agente** recibe el mensaje, decide qué herramienta usar (por ejemplo `registrar_movimiento`, `anotar_cobro` o `registrar_abono`), la ejecuta y responde en español sencillo.
- Las pantallas **Resumen, Cobros y Cotizar** usan las mismas herramientas pero sin pasar por Gemini, así que **no gastan mensajes**.
- Los **PDF** (recibos, estados de cuenta y cotizaciones) se arman en el celular.

## Tecnologías

| Parte | Tecnología |
| --- | --- |
| Modelo de IA | Google Gemini (`gemini-3.5-flash-lite`) con la librería `google-genai` |
| Servidor | Python, FastAPI, Uvicorn |
| Base de datos y cuentas | Firebase Firestore y Firebase Authentication (`firebase-admin`) |
| App móvil | React Native con Expo SDK 58 |
| PDF y compartir | `expo-print`, `expo-sharing` |
| Recordatorios | `expo-notifications` (notificaciones locales) |
| Instalador | EAS Build (APK) |

## Estructura

```
chauchabot/
├── servidor/
│   ├── main.py           # rutas de la API: /chat, /perfil, /resumen, /cobros, /cotizaciones…
│   ├── agente.py         # instrucciones del agente y conexión con Gemini
│   ├── herramientas.py   # las herramientas que el agente puede usar (Firestore)
│   ├── requirements.txt
│   └── .env.ejemplo      # copia como .env y pon tus claves
├── app/
│   ├── App.js
│   ├── src/
│   │   ├── pantallas/    # Login, Configuración, Chat, Resumen, Cobros, Cotizar…
│   │   ├── componentes/
│   │   ├── api.js        # conexión con el servidor
│   │   ├── pdf.js        # recibos, estados de cuenta y cotizaciones en PDF
│   │   └── config.ejemplo.js  # copia como config.js
│   └── eas.json          # perfil para armar la APK
└── BITACORA.md           # cómo se construyó, día por día, con problemas y soluciones
```

## Cómo ejecutarlo

### 1. Servidor

Necesitas Python 3, una clave de Gemini (Google AI Studio) y un proyecto de Firebase con Firestore.

```bash
cd servidor
python -m venv venv
venv\Scripts\activate          # en Windows
pip install -r requirements.txt
```

1. Copia `.env.ejemplo` como `.env` y pon tu clave de Gemini.
2. Descarga la clave de servicio de Firebase (Configuración del proyecto → Cuentas de servicio) y guárdala como `firebase-key.json` dentro de `servidor/`.
3. Enciende el servidor:

```bash
uvicorn main:app --reload --host 0.0.0.0
```

La documentación de la API queda en `http://localhost:8000/docs`.

### 2. App

Necesitas Node.js y la app **Expo Go** en el celular.

```bash
cd app
npm install
```

1. Copia `src/config.ejemplo.js` como `src/config.js`.
2. En `API_URL` pon la IPv4 de tu computadora (comando `ipconfig`) con el puerto 8000.
3. En `FIREBASE_API_KEY` pon la «Clave de API web» de Firebase.
4. Inicia la app y escanea el código QR con Expo Go:

```bash
npx expo start --tunnel
```

Para armar la APK: `npx eas-cli@latest build -p android --profile preview`.

## Seguridad

- Las claves (`.env`, `firebase-key.json` y `app/src/config.js`) **no se suben** a GitHub.
- La clave de Gemini solo está en el servidor, nunca en la app.
- El servidor verifica el token de Firebase en cada pedido: cada usuario solo ve sus propios datos.
- Cada usuario tiene un límite de mensajes al día, para cuidar la cuota gratuita de Gemini.
- El agente solo puede decir que guardó algo si la herramienta lo confirmó, y el servidor bloquea los cobros repetidos.

## Avance

| Día | Qué se hizo | Estado |
| --- | --- | --- |
| 1 | Servidor del agente con Gemini y Firestore | Completado |
| 2 | Cobros, meta de ahorro, cotizaciones, fotos, audios y límite diario | Completado |
| 3 | App móvil: inicio de sesión, configuración, chat y APK de prueba | Completado |
| 4 | Pantallas de Resumen, Cobros y Cotizar, con detalle por fechas | Completado |
| 5 | Abonos con recibo en PDF, cotización en PDF y recordatorios | En pruebas |
| 6 | Servidor en línea, panel de administrador y APK final | Pendiente |
| 7 | Ensayo y video de respaldo | Pendiente |

El detalle de cada día, con los problemas encontrados y cómo se resolvieron, está en [BITACORA.md](BITACORA.md).

## Autor

**Ronald Santiago Tipán Cajamarca**, estudiante de 4.º semestre de Desarrollo de Software, ISTPET (Quito, Ecuador).
