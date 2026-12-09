# Bitácora de construcción de ChauchaBot

Plan de 7 días: APK (React Native + Expo) + servidor Python/FastAPI + Gemini + Firebase Firestore.

| Día | Meta |
| --- | --- |
| 1 | Servidor FastAPI + Gemini + Firestore: registrar ingresos y gastos, y ver el balance |
| 2 | Cotizador, cobros pendientes, meta de ahorro, y registro por foto o audio |
| 3 | App Expo: inicio de sesión, configuración inicial y chat; APK de prueba |
| 4 | Pantallas de Resumen, Cobros y Cotizaciones |
| 5 | Recordatorios de cobros (notificaciones locales) y PDF de la cotización |
| 6 | Servidor en línea, APK final y pruebas con casos reales |
| 7 | Margen para errores, ensayo y video de respaldo |

## Día 1: el cerebro del agente

Meta: que el agente entienda un mensaje como «Hoy me pagaron 40 por pintar y gasté 12 en materiales», lo guarde en Firestore y responda con el balance.

| Paso | Acción | Captura para el informe |
| --- | --- | --- |
| 1 | Verificar Python, Node.js y Git | Terminal con las tres versiones |
| 2 | Crear la carpeta del proyecto y abrirla en VS Code | Estructura de carpetas |
| 3 | Crear la clave de Gemini en Google AI Studio | Pantalla de AI Studio con la clave creada (clave tapada) |
| 4 | Crear el proyecto en Firebase, la base Firestore y la clave de servicio | Firestore creado y vacío |
| 5 | Crear el entorno virtual e instalar las librerías | Terminal con la instalación terminada |
| 6 | Encender el servidor con uvicorn | Terminal con «Application startup complete» |
| 7 | Probar /chat desde /docs con dos mensajes | La respuesta del agente en /docs |
| 8 | Revisar los datos guardados en Firestore | Los movimientos dentro de usuarios › prueba1 › movimientos |
| 9 | Subir el proyecto a GitHub | Repositorio con el primer commit |

Archivos del día:

- `servidor/main.py`: la API, con la ruta `/chat`.
- `servidor/agente.py`: conecta Gemini con las herramientas y define cómo se comporta el agente.
- `servidor/herramientas.py`: las acciones `registrar_movimiento` y `ver_balance`, que guardan y leen en Firestore.
- `servidor/requirements.txt`: las librerías.
- `servidor/.env.ejemplo`: plantilla de las claves.
- `.gitignore`: evita subir las claves a GitHub.

Concepto clave del día: **llamadas a funciones (function calling)**. Gemini no guarda nada por sí mismo: lee el mensaje, decide qué herramienta usar y con qué datos, y el servidor la ejecuta.
