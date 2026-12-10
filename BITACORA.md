# Bitácora de construcción de ChauchaBot

Plan de 7 días: APK (React Native + Expo) + servidor Python/FastAPI + Gemini + Firebase Firestore.

| Día | Meta |
| --- | --- |
| 1 | Servidor FastAPI + Gemini + Firestore: registrar ingresos y gastos, y ver el balance |
| 2 | Cotizador, cobros pendientes, meta de ahorro, y registro por foto o audio |
| 3 | App Expo: inicio de sesión, configuración inicial y chat; APK de prueba |
| 4 | Pantallas de Resumen, Cobros y Cotizaciones |
| 5 | Recordatorios de cobros (notificaciones locales) y PDF de la cotización |
| 6 | Servidor en línea, panel de administrador (/admin), APK final y pruebas con casos reales |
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

Estado: **Día 1 completado** el 9 de diciembre de 2026. El agente registró «Hoy me pagaron 40 por pintar y gasté 12 en materiales» en Firestore, calculó una ganancia de $28,00 y el código quedó en github.com/Ronaldtipan/chauchabot.

Concepto clave del día: **llamadas a funciones (function calling)**. Gemini no guarda nada por sí mismo: lee el mensaje, decide qué herramienta usar y con qué datos, y el servidor la ejecuta.

### Decisiones de diseño de la cotización (9 dic 2026, tarde)

- Una sola tabla de materiales, donde también entran trabajos con precio directo (por ejemplo, «Instalación de luz: 1 global, $200,00»).
- La mano de obra es un valor aparte y opcional: si el trabajador lo pone, se suma al total; si lo deja vacío, no aparece y la cotización queda como «Solo materiales».
- Se quitan los imprevistos, la forma de pago, las condiciones y el tiempo estimado.
- El PDF lleva datos del trabajador, cliente y trabajo, fechas de emisión y validez, tabla, subtotal de materiales, mano de obra (si hay), total y firmas.
- Las correcciones se hacen hablando con el agente: «cambia el cemento a 90 sacos», «quita la mano de obra», «me equivoqué, eran 45 y no 40». Para eso, en el Día 2 se suman herramientas para corregir o borrar movimientos y para editar cotizaciones; cada cambio genera el PDF de nuevo.
- Se actualizó la pantalla de Cotizaciones de la APK con este formato (N.º 004, total $3.403,00).

## Día 2: las funciones avanzadas

Meta: que el agente maneje el perfil y la meta de ahorro, corrija errores, controle los cobros pendientes, haga y edite cotizaciones, y entienda fotos de recibos y notas de voz.

Herramientas nuevas (19 en total):

| Grupo | Herramientas |
| --- | --- |
| Ingresos y gastos | registrar_movimiento, ver_balance, ver_ultimos_movimientos, corregir_movimiento, borrar_movimiento |
| Cobros | anotar_cobro, ver_cobros_pendientes, marcar_cobrado (registra el ingreso solo) |
| Perfil y meta | configurar_perfil, ver_perfil, apartar_ahorro, ver_meta |
| Cotizaciones | crear_cotizacion, listar_cotizaciones, ver_cotizacion, agregar_item, cambiar_item, quitar_item, poner_mano_obra |

Otros cambios:

- Ruta nueva `/chat-archivo` para enviar una foto o una nota de voz; el agente dice lo que entendió y pide confirmación antes de guardar.
- Cada mensaje lleva la fecha de hoy, para que el agente entienda «el viernes» o «la próxima semana».
- Nueva librería: `python-multipart` (para recibir archivos).

| Paso | Prueba | Captura para el informe |
| --- | --- | --- |
| 1 | Reemplazar archivos e instalar `python-multipart` | Terminal con la instalación |
| 2 | Configurar el perfil y la meta por chat | Respuesta del agente |
| 3 | Registrar un ingreso y apartar el ahorro | Respuesta del agente |
| 4 | Corregir un monto equivocado | Respuesta del agente |
| 5 | Anotar un cobro, ver pendientes y marcarlo como pagado | Respuestas del agente |
| 6 | Crear la cotización de la casa y luego editarla | Respuestas del agente |
| 7 | Preguntar cuándo se cumple la meta | Respuesta del agente |
| 8 | Enviar la foto de un recibo y una nota de voz | Respuestas de /chat-archivo |
| 9 | Revisar en Firestore las colecciones nuevas | cobros, ahorros y cotizaciones |
| 10 | Subir el Día 2 a GitHub | Commit en GitHub |

### Problema encontrado en el Día 2

- Error **429 RESOURCE_EXHAUSTED**: se acabaron las solicitudes diarias gratuitas del modelo Gemini Flash (límite de 20 por día en ese modelo). Cada mensaje con herramientas gasta 2 o 3 solicitudes, porque el modelo pide la herramienta y luego responde con el resultado.
- Solución: cambiar `GEMINI_MODEL` en `.env` por un modelo Flash-Lite, que tiene su propio límite diario, y reiniciar el servidor. El límite se renueva cada día a la medianoche de Pacífico (3:00 a. m. en Ecuador).

### Control de uso (9 dic 2026)

- Límite diario **por persona** (`LIMITE_MENSAJES_DIA`, 40 por defecto): cada usuario tiene su propio contador en `usuarios/{id}/uso/{fecha}`. Si Luis llega a su límite, Carlos sigue usando el agente con normalidad.
- Ruta nueva `GET /uso/{usuario_id}`: cuántos mensajes lleva y cuántos le quedan hoy.
- Si Gemini se queda sin cuota, el usuario ve un mensaje amable en vez de un error técnico.
- Modelo por defecto: `gemini-3.5-flash-lite`.
- Límites gratuitos revisados en AI Studio (nivel gratuito, por proyecto):

  | Modelo | Por minuto (RPM) | Por día (RPD) |
  | --- | --- | --- |
  | Gemini 3.6 Flash (el de la prueba 2) | 5 | 20 |
  | Gemini 3.5 Flash Lite (el que usamos ahora) | 15 | 500 |

- Cálculo para 4 personas: 500 ÷ 3 solicitudes por mensaje ≈ 166 mensajes al día ÷ 4 ≈ **40 mensajes por persona**. Se configuró `LIMITE_MENSAJES_DIA=40`.
- El contador diario de Gemini se reinicia a las 3:00 a. m. (hora de Ecuador).
- Respaldo: Gemini 3.1 Flash Lite tiene otros 500 por día aparte, por si algún día se acaban.
- Decisión: por ahora **todos los usuarios tienen todas las funciones gratis** (fotos, audios, cotizaciones en PDF, cobros y meta). El único control es el límite diario de mensajes por persona. Los planes gratis y premium, y el cobro con el sistema de pagos de Google Play, se agregan cuando la app se publique en Play Store.

### Problema 2 encontrado en el Día 2: centavos de más en el perfil

- Al revisar Firestore se vio `meta_monto: 200.01` y `porcentaje_ahorro: 10.01`, aunque el usuario dijo 200 dólares y 10 %. Por eso el agente respondía «tu meta de $200,01».
- Causa: en la prueba 1 (todavía con Gemini 3.6 Flash) el modelo envió los números con 0,01 de más al llamar a `configurar_perfil`. El código guardaba lo que recibía.
- Primer intento: se agregó una regla a las instrucciones del agente («envía los números exactamente como los dijo el usuario»). El agente respondió «ya guardé tu meta de $200,00», pero en Firestore seguía 200.01: no bastaba con pedírselo.
- Solución definitiva en el código: la meta y el porcentaje ahora son **números enteros** en la herramienta `configurar_perfil`. Si el modelo intenta mandar 200.01, la herramienta lo rechaza y el modelo vuelve a intentar con 200.
- Además, la terminal del servidor ahora muestra cada herramienta que el agente decide usar y con qué datos (por ejemplo `usó configurar_perfil con {"meta_monto": 200, "porcentaje_ahorro": 10}`). Así se puede comprobar qué hizo el agente de verdad y no solo lo que dice.
- Lección: revisar la base de datos además de la respuesta del chat, porque un dato mal guardado no siempre se nota en la conversación.

### Problema 3 encontrado en el Día 2: audio sin extensión

- La foto del recibo funcionó: el agente leyó el comprobante ($20,00), preguntó antes de registrar y, al responder «Sí», usó `registrar_movimiento`.
- El audio falló con «Tipo de archivo no permitido: application/octet-stream». El archivo de la grabadora se llamaba `voice_09-12-2026_18-04-45`, **sin extensión** (.mp3, .m4a…), y el navegador no supo qué tipo era.
- Solución: el servidor ahora reconoce el tipo de archivo por sus **primeros bytes** (la «firma» de cada formato: JPG, PNG, WEBP, HEIC, MP3, M4A, OGG, WAV, AAC, FLAC), aunque no tenga extensión. Se probó con 9 formatos sin extensión y todos se reconocieron.
- La terminal muestra qué tipo detectó (`[archivo:prueba1] voice_... -> audio/...`). Si llega un formato que Gemini no puede escuchar, el usuario recibe un mensaje claro en vez de un error técnico.

---

## Día 3 (9 dic 2026): app móvil con Expo

### Qué se construyó

| Parte | Qué hace |
| --- | --- |
| `app/` (Expo SDK 58, React Native) | App Android con 3 pantallas: inicio de sesión, configuración inicial y chat. Abajo tiene las pestañas Chat, Resumen, Cobros y Cotizar (las tres últimas se construyen en el Día 4). |
| Inicio de sesión | Firebase Authentication con correo y contraseña, usando su API REST desde la app. La sesión se guarda cifrada en el celular con `expo-secure-store` y el token se renueva solo cada hora. |
| Configuración inicial | Nombre, oficio, teléfono, meta de ahorro (monto y fecha con calendario), porcentaje a apartar y gastos fijos del mes. Se guarda con `PUT /perfil`. |
| Chat | Texto, foto de recibos (cámara o galería) y notas de voz grabadas en AAC. Muestra negritas y viñetas, respuestas rápidas «Sí / No» cuando el agente pregunta algo y cuántos mensajes quedan en el día. |
| Servidor (`main.py`) | Cada pedido de la app trae el token de Firebase; el servidor lo verifica con `firebase-admin` y usa el `uid` como usuario. Rutas nuevas: `GET /perfil`, `PUT /perfil`, `GET /uso`. Con `MODO_PRUEBAS=1` se sigue pudiendo probar desde /docs con un `usuario_id`. |

### Decisiones

- **Seguridad:** la app nunca manda el `usuario_id` por su cuenta; el servidor lo saca del token verificado, así nadie puede leer los datos de otra persona cambiando un número.
- **Sin librerías pesadas:** la navegación entre pantallas se hace con el estado de React (sin librería de navegación) y el inicio de sesión con la API REST de Firebase (sin el SDK de Firebase en la app).
- **Teclado:** mientras se escribe se esconden las pestañas de abajo para dejarle espacio al chat (ver «Problema 1 del Día 3»).
- **Conexión en pruebas:** el servidor se enciende con `--host 0.0.0.0` y la app usa la IP de la compu en el mismo Wi-Fi (`app/src/config.js`, que no se sube a GitHub).
- **Seguridad del inicio de sesión:** al crear la cuenta, la contraseña debe tener entre 6 y 12 caracteres, una mayúscula, una minúscula y un número (la app muestra una lista que se va marcando) y hay que repetirla. Hay «ojito» para ver u ocultar la contraseña y la opción «¿Olvidaste tu contraseña?», que hace que Firebase envíe un correo para crear una nueva.

### Problema 1 encontrado en el Día 3: espacio en blanco al abrir el teclado

- Al escribir en el chat aparecía un espacio en blanco grande entre la caja de texto y el teclado, y la conversación quedaba casi tapada.
- Causa: se asumió que en Android (pantalla de borde a borde) la ventana no se achica con el teclado y se agregó a mano un espacio del alto del teclado. En el celular real Android **sí** achica la ventana, así que el espacio quedaba doble.
- Solución: en Android ya no se agrega espacio extra (solo en iOS). Además, la conversación ahora es una lista invertida: lo más nuevo queda siempre abajo y a la vista, aunque la pantalla se achique.
- Lección: lo que dice la documentación general no reemplaza probar en el celular real.

### Problema 2 encontrado en el Día 3: la foto y el audio no se enviaban

- Los mensajes de texto funcionaban, pero al mandar una foto o una nota de voz la app decía «No me pude conectar con el servidor», y en la terminal del servidor no llegaba nada.
- Causa: en Expo SDK 58, la función `fetch` de la app es la de Expo, y esa versión **no acepta archivos del celular** en el formato `{ uri, name, type }` que usa React Native; fallaba antes de salir del celular. (Se encontró leyendo el código de Expo: «`uri` is not supported for React Native's FormData».)
- Solución: para subir archivos la app usa `XMLHttpRequest`, que sí es el de React Native y sí acepta ese formato. Los mensajes de texto siguen con `fetch`.

### Problema 3 encontrado en el Día 3: se podía guardar cualquier dato

- En la configuración se podía escribir un teléfono de 19 dígitos, un nombre con números o montos sin límite, y se guardaban igual.
- Solución en la app: cada campo se revisa antes de guardar y, si algo está mal, se marca en rojo con el motivo. Nombre y oficio: solo letras (2 a 40). Teléfono: solo números, celular de 10 dígitos (09…) o fijo de 9 (02… a 07…). Meta: de $1 a $100.000, y si hay monto debe haber fecha (y al revés). Gastos fijos: hasta 10, con monto de $0,01 a $10.000 y máximo 2 decimales. Los campos numéricos no dejan escribir letras.
- Solución en el servidor: las mismas reglas se revisan otra vez en `PUT /perfil` (con Pydantic), por si alguien intenta saltarse la app.

### Problema 4 encontrado en el Día 3: una cuenta borrada seguía entrando

- Se borró una cuenta en Firebase Authentication, pero la app que ya tenía la sesión abierta seguía funcionando.
- Causa: el token de sesión dura 1 hora y el servidor solo revisaba que la firma del token fuera válida, no que la cuenta siguiera existiendo.
- Solución: el servidor ahora verifica el token con `check_revoked=True`, que también confirma que la cuenta exista y no esté desactivada. Si se borra la cuenta, la app vuelve al inicio de sesión en el siguiente mensaje.
- Nota: los datos del usuario (Firestore) y su cuenta (Authentication) se borran por separado; en el Día 6 el panel de administrador tendrá un botón que borra las dos cosas juntas.

### Pruebas del Día 3 en el celular

- Inicio de sesión, creación de cuenta (con reglas de contraseña), configuración inicial con validaciones y chat: funcionan.
- Foto de un recibo y nota de voz desde la app: funcionan (después de los arreglos de los problemas 1 a 4).

### APK de prueba (EAS Build)

- `app/eas.json`: el perfil `preview` arma una **APK** instalable (`buildType: apk`); el perfil `production` queda para la versión de Google Play.
- `.easignore` (en la raíz del repositorio): le dice a EAS qué no subir. Se excluye la carpeta `servidor/` y las claves; sí se sube `app/src/config.js`, que la APK necesita.
- Comando: `npx eas-cli@latest build -p android --profile preview` (se arma en la nube de Expo y al final da un enlace para descargar la APK).
- Esta APK de prueba usa la IP de la compu, así que solo funciona en el mismo Wi-Fi y con el servidor encendido. La versión para los demás usuarios usará el servidor en línea (Día 6).

---

## Día 4 (9 dic 2026): pantallas Resumen, Cobros y Cotizar

### Qué se construyó

| Parte | Qué hace |
| --- | --- |
| Servidor: `GET /resumen` | Ingresos, gastos y ganancia de hoy, la semana y el mes; gastos por categoría; meta de ahorro con fecha estimada; últimos 10 movimientos. |
| Servidor: `GET /cobros` y `POST /cobros/{id}/cobrado` | Cobros pendientes con su aviso, y marcar uno como pagado (registra el ingreso solo). |
| Servidor: `GET /cotizaciones` y `GET /cotizaciones/{numero}` | Lista de cotizaciones y el detalle con cada material, la mano de obra y el total. |
| App: Resumen | Botones Hoy / Semana / Mes, tarjeta de ganancia, barra de avance de la meta, barras de gastos por categoría, una frase que resume el periodo y los últimos movimientos. |
| App: Cobros | Total que le deben, una tarjeta por cliente con su estado (atrasado, vence hoy, mañana o la fecha) y el botón «Marcar cobrado» con confirmación. |
| App: Cotizar | Lista de cotizaciones; al tocar una se ve el detalle como en el diseño, y el botón «Corregir en el chat» abre el chat con «En la cotización N.º 001, » ya escrito. |
| App: chat | Los botones «Sí / No» ahora salen solo cuando el agente pide confirmar algo, no en preguntas abiertas como «¿Te puedo ayudar con algo más?». |

### Decisiones

- Estas pantallas **no usan al agente ni gastan mensajes**: el servidor llama directo a las mismas herramientas que usa Gemini (`ver_balance`, `ver_meta`, `ver_cobros_pendientes`, `marcar_cobrado`…). Así la información es la misma que ve el agente y no se duplica código.
- Cada pantalla se vuelve a cargar al abrirla y se puede actualizar jalando hacia abajo, así siempre muestra lo último que se hizo en el chat.
- «Descargar PDF» y «Enviar al cliente» quedan visibles, pero se activan en el Día 5.

### Día 4, segunda parte: detalle de ingresos y gastos, y fecha de los cobros

- **Diseño:** se hicieron 3 opciones (A: pestañas, B: tocar para ver el detalle, C: movimientos por día). El estudiante eligió la **B** y pidió un **filtro de fechas** («desde» y «hasta»). Las 4 pantallas quedaron en el lienzo de diseños.
- **Resumen:** ahora «Ingresos», «Gastos» y cada categoría se pueden tocar y abren el detalle.
- **Detalle:** botones Hoy / Semana / Mes, fechas «Desde» y «Hasta» con el calendario del celular y, en gastos, botones por categoría. Gastos sin categoría muestra cuánto fue a cada una (con su porcentaje); una categoría muestra cada gasto por día; ingresos muestra cada trabajo con su fecha.
- **Cobros:** al tocar la fecha de un cobro se puede cambiar o quitar, sin usar el chat (no gasta mensajes).
- **Servidor:** rutas nuevas `GET /movimientos?desde=&hasta=&tipo=&categoria=` y `PUT /cobros/{id}/fecha`.
- **El chat sigue haciendo todo:** las dos cosas nuevas también son herramientas del agente (`ver_movimientos_entre` y `cambiar_fecha_cobro`), así que se puede preguntar «¿cuánto gasté en pasajes del 1 al 15?» o decir «Don José me paga el lunes» y el agente lo hace.
- **Ajuste:** «semana» y «mes» ahora cuentan días completos (los últimos 7 o 30 días, contando hoy), para que el total del Resumen y el del detalle salgan iguales.


### Problema 5 (Día 4): el agente duplicaba cobros y decía que los había corregido

- **Qué pasó:** se anotaron 2 cobros (Sra. Carmen $80 y «Corina» $200, que era «cortina»). Al corregir «Cortina*» y luego «es la misma señora Carmen», el agente respondió «ya cambié», pero en la pantalla Cobros aparecieron **5 cobros por $760** en vez de 2 por $280.
- **Causa:** el agente no tenía ninguna herramienta para corregir ni borrar un cobro. Como solo podía usar `anotar_cobro`, anotaba uno nuevo cada vez y además decía que lo había corregido.
- **Solución:**
  - Herramientas nuevas `corregir_cobro` (cambia cliente, concepto o monto) y `borrar_cobro` (para cobros repetidos o anotados por error).
  - `anotar_cobro` ya no anota un cobro si hay otro pendiente del mismo cliente por el mismo monto; responde con el cobro que ya existe y le dice al agente que lo corrija. Solo lo anota si el usuario confirma que es otra deuda (`repetido=true`).
  - Reglas nuevas para el agente: usar `corregir_cobro` y nunca anotar uno nuevo para corregir; y **solo decir que guardó, cambió o borró algo si la herramienta respondió `ok: true`**.
  - En la app, cada cobro tiene un botón ⋮ para **corregir** o **borrar** sin gastar mensajes (rutas `PUT /cobros/{id}` y `DELETE /cobros/{id}`).
  - La tarjeta del total ahora dice «5 cobros» en vez de «5 clientes», porque un mismo cliente puede tener varios cobros.
  - Las pantallas Resumen, Cobros y Cotizar ya no pasan por debajo de la hora y la batería al bajar.
- **Prueba:** con el mismo caso de las capturas, ahora quedan 2 cobros de la Sra. Carmen por $280.

## Día 5 (9 dic 2026): abonos con recibo, PDF de cotizaciones y recordatorios de cobro

### Diseño

- El estudiante pidió poder registrar **abonos** (pagos por partes) y tener **comprobantes**. Se hicieron mockups en el lienzo de diseños (fila «Abonos»): Cobros con saldo, Registrar abono, Historial, Abono desde el chat y Recibo para el cliente.
- Primero se propuso guardar también la **foto** del comprobante del cliente, pero el estudiante decidió quitarla. Quedó solo el **recibo en PDF** que el trabajador le manda al cliente, con una nota opcional. (Además, guardar fotos en Firebase Storage exige el plan de pago Blaze.)

### Qué se construyó

| Parte | Qué hace |
| --- | --- |
| Servidor: abonos | Cada cobro guarda `abonado` y sus abonos en `cobros/{id}/abonos` (monto, fecha, forma de pago, nota, número de recibo). Cada abono registra su ingreso; si se completa el total, el cobro queda pagado. |
| Agente: 4 herramientas nuevas | `registrar_abono`, `ver_abonos`, `corregir_abono` y `borrar_abono` (27 herramientas en total). «Don José me abonó 40» registra el abono y responde cuánto falta. |
| «Pagó todo» | `marcar_cobrado` ahora registra lo que faltaba como el **último abono**, así también tiene recibo. |
| Servidor: rutas | `POST/GET /cobros/{id}/abonos`, `DELETE /cobros/{id}/abonos/{abono}` y `GET …/recibo`. `/chat` devuelve `recibos` para mostrar el botón «Ver recibo». |
| App: Cobros | Cada cobro muestra lo que falta, una barra de avance y «Ver N abonos». Botones «Registrar abono» y «Pagó todo». |
| App: Registrar abono | Monto con botones rápidos y «Todo», fecha, efectivo o transferencia, y nota. No deja pasar del saldo. |
| App: Historial | Saldo, lista de abonos con su botón «Recibo», estado de cuenta en PDF y borrar un abono (manteniéndolo presionado). |
| App: Recibo | Vista previa del recibo y botones «Compartir por WhatsApp» y «Guardar PDF». Se abre desde el historial o desde el chat. |
| App: Cotizar | «Enviar al cliente» y «Descargar PDF» ya funcionan. |
| App: recordatorios | Un aviso en el celular a las 8:00 del día en que un cliente debe pagar. Al tocarlo se abre Cobros. |

### Decisiones

- **Los PDF se arman en el celular** (expo-print) con los datos que da el servidor: no gastan mensajes del agente ni necesitan guardar archivos en la nube.
- **El número de recibo es uno solo por trabajador** (001, 002…), aunque los abonos sean de clientes distintos, como en un talonario.
- **Lo abonado en cada recibo se cuenta hasta ese abono**: el recibo de un abono viejo muestra el saldo que había ese día, no el de hoy.
- **El agente no envía el WhatsApp**: la app abre el menú «Compartir» y el trabajador elige al cliente. Una app normal no puede enviar mensajes de WhatsApp sin que el usuario lo confirme.
- **Los recordatorios son notificaciones locales**: las programa el propio celular, sin servidor. Funcionan en Expo Go; las notificaciones push desde un servidor ya no funcionan en Expo Go desde el SDK 53.
- **El botón «atrás»** ahora cierra primero lo que esté encima (recibo, abono, historial). Para eso, cada pantalla que se abre encima registra su botón «atrás» una sola vez.
- **Un cobro con abonos no se puede borrar ni bajar de lo ya abonado**: primero se borran los abonos que fueron un error.

### Pruebas

- **Servidor sin internet, con Firestore falsa:**
  - Don José, $200, con abonos de $50 (hace 5 días), $30 y $40: los recibos 1, 2 y 3 muestran $50, $80 y $120 abonados, y el cobro queda en $80.
  - Se bloquean un abono de $81 (pasa del saldo), una fecha futura y una forma de pago inválida.
  - «Pagó todo» registra $75 como recibo 4 y el cobro sale de la lista.
  - Borrar un abono devuelve el cobro a pendiente y quita su ingreso. Al final, la suma de los ingresos ($170) es igual a lo abonado.
  - Las pruebas de los días 4 y del problema 5 siguen pasando.
- **App:** ESLint sin errores y `expo export` correcto. Los 4 PDF se revisaron como imagen.

### Día 5, segunda parte: PDF con más estilo

- Los tres PDF (recibo de abono, estado de cuenta y cotización) tienen un diseño nuevo, con los colores de la app:
  - una banda oscura arriba con la inicial, el nombre, el oficio y el teléfono del trabajador, y el tipo y número del documento;
  - el monto grande y **en letras** («Son: dieciocho dólares con 00/100»), como en los recibos formales;
  - una barra de avance del pago con el total, lo abonado y el saldo;
  - el sello «PAGADO» cuando el saldo llega a $0;
  - líneas de firma para el trabajador y el cliente.
- La cotización tiene la tabla con encabezado oscuro y filas alternadas, el total en un recuadro verde y las condiciones (tipo, moneda y validez).
- **Los PDF llevan las mismas letras de la app** (DM Sans y Space Grotesk): se leen del celular con `expo-asset` y se meten dentro del PDF. Si no se pueden leer, el PDF sale con las letras del celular.
- La vista previa del recibo en la app tiene el mismo diseño que el PDF.
- `letras.js` convierte el monto a palabras (un dólar, veintiún, ciento un, mil…). Se probó con 34 montos.
- Se revisó que cada PDF ocupe una sola hoja: el recibo en A5 y el estado de cuenta y la cotización en A4.

## Día 6 (10 dic 2026): servidor en internet y APK final

### Servidor en Render

- El servidor se subió a **Render** (plan gratis) desde GitHub: https://chauchabot.onrender.com
  - Root Directory `servidor`; se instala con `pip install -r requirements.txt` y arranca con `uvicorn main:app --host 0.0.0.0 --port $PORT`.
  - Las claves van como variables de entorno en Render, nunca en GitHub. `firebase-key.json` va como «Secret File» en `/etc/secrets/`.
  - `MODO_PRUEBAS=0`: en internet nadie entra sin iniciar sesión.
  - Con «Auto-Deploy» activado, cada `git push` actualiza el servidor solo.
  - El plan gratis se apaga después de 15 minutos sin uso y tarda unos 50 segundos en volver: abrir la dirección antes de presentar.
- `requirements.txt` se guardó con `pip freeze` (versiones exactas). PowerShell lo había guardado en UTF-16 y se pasó a UTF-8.
- La app apunta a la dirección de Render. Se armó el APK con EAS y se probó **sin Wi-Fi, con datos móviles**.

### Problema 6: el teclado tapaba el chat en el APK

- **Qué pasó:** en el APK, al escribir, el teclado tapaba la conversación y lo que se escribía. En Expo Go no pasaba.
- **Causa:** en Expo Go la pantalla se achica sola cuando sale el teclado, pero en el APK la app ocupa toda la pantalla (*edge-to-edge*) y no se achica.
- **Solución:** `AreaSobreTeclado` mide dónde empieza el teclado y cuánto tapa, y sube el contenido justo eso. Si la pantalla ya se achicó, no tapa nada y no se sube nada; así funciona en los dos casos. Se usa una vez para toda la app y otra en la ventana «Corregir cobro».

### Problema 7: «llegó a su límite» con mensajes disponibles

- **Qué pasó:** la app decía que quedaban 37 mensajes, pero el agente respondió que se llegó al límite.
- **Causa:** no era el límite de 40 mensajes de ChauchaBot, sino la **cuota diaria gratis de Gemini** (500 pedidos por modelo, para todo el proyecto). Se gastó con todas las pruebas del día; cada mensaje que usa herramientas ocupa 2 o 3 pedidos. Se renueva a la medianoche del Pacífico (3:00 a. m. en Ecuador).
- **Solución:**
  - **Modelos de respaldo** (`GEMINI_MODELOS_RESPALDO`): si el modelo principal se queda sin cuota, el agente sigue con otro modelo, que tiene su propia cuota, y se lleva el texto de la conversación. A los 15 minutos vuelve a probar el principal.
  - **No repite un mensaje que ya guardó algo:** si el agente alcanzó a usar una herramienta antes de quedarse sin cuota, no lo intenta con otro modelo, para no guardar dos veces.
  - El aviso ahora explica que se acabó el uso gratis de la IA por hoy, a qué hora se renueva y que Resumen, Cobros y Cotizar siguen funcionando.
- **Prueba:** con un Gemini falso se probó:
  - el cambio de modelo cuando se acaba la cuota;
  - que se salta un modelo de respaldo que no existe;
  - la vuelta al principal;
  - que no se repite un mensaje después de usar una herramienta;
  - que un error que no es de cuota no cambia de modelo;
  - el caso de todos los modelos sin cuota.

### Gastos fijos del mes con uso

- **Qué pasaba:** en «Cuéntanos de ti» se pedían los gastos fijos (transporte, comida, arriendo…), pero no se usaban en ningún lado.
- **Ahora:**
  - En **Resumen › Mes** hay una tarjeta «Gastos fijos del mes» que compara la ganancia de los últimos 30 días con el total de gastos fijos: cuánto ya está cubierto, una barra de avance y cuánto falta o cuánto sobra.
  - El agente responde «¿ya cubrí mis gastos del mes?» con `ver_balance("mes")`, que ahora trae ese cálculo. No se agregó una herramienta nueva (siguen siendo 27).
  - Los gastos fijos no se restan de la ganancia, para no contar dos veces lo que el trabajador ya anota en el chat; solo se comparan.
- **Prueba:** sin gastos fijos (no sale el cálculo), ganancia menor, mayor y negativa, datos guardados mal, y la ruta `/resumen`.
