// Conexión con el servidor del agente (FastAPI)
import { API_URL } from './config';
import { obtenerToken } from './sesion';

export class ErrorServidor extends Error {
  constructor(mensaje, estado) {
    super(mensaje);
    this.estado = estado; // 401 = sin sesión, 429 = sin mensajes hoy, 0 = sin conexión
  }
}

const SIN_CONEXION = 'No me pude conectar con el servidor. Revisa que esté encendido y que estés en el mismo Wi-Fi.';
const TARDO_MUCHO = 'El agente tardó demasiado en responder. Intenta de nuevo.';

function errorDeRespuesta(estado, datos) {
  if (estado === 422) return new ErrorServidor('Algunos datos no son válidos. Revísalos e intenta de nuevo.', estado);
  const detalle = typeof datos?.detail === 'string' ? datos.detail : 'Algo salió mal. Intenta de nuevo.';
  return new ErrorServidor(detalle, estado);
}

// Mensajes de texto y datos (JSON)
async function pedir(ruta, { metodo = 'GET', cuerpo, espera = 90000 } = {}) {
  const token = await obtenerToken();
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), espera);
  let respuesta;
  try {
    respuesta = await fetch(`${API_URL}${ruta}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: control.signal,
    });
  } catch (e) {
    console.log(`[api] ${metodo} ${ruta} falló:`, e?.message);
    throw new ErrorServidor(control.signal.aborted ? TARDO_MUCHO : SIN_CONEXION, 0);
  } finally {
    clearTimeout(reloj);
  }
  let datos = {};
  try {
    datos = await respuesta.json();
  } catch {
    // respuesta sin JSON
  }
  if (!respuesta.ok) throw errorDeRespuesta(respuesta.status, datos);
  return datos;
}

// Fotos y notas de voz.
// Se usa XMLHttpRequest y no fetch: el fetch de Expo (SDK 58) no acepta archivos del celular
// en el formato { uri, name, type }, y el XMLHttpRequest de React Native sí.
async function subirArchivo(ruta, formulario, espera = 120000) {
  const token = await obtenerToken();
  return new Promise((resolver, rechazar) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}${ruta}`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.timeout = espera;
    xhr.onload = () => {
      let datos = {};
      try {
        datos = JSON.parse(xhr.responseText);
      } catch {
        // respuesta sin JSON
      }
      if (xhr.status >= 200 && xhr.status < 300) resolver(datos);
      else rechazar(errorDeRespuesta(xhr.status, datos));
    };
    xhr.onerror = () => {
      console.log(`[api] POST ${ruta} falló al subir el archivo`);
      rechazar(new ErrorServidor(SIN_CONEXION, 0));
    };
    xhr.ontimeout = () => rechazar(new ErrorServidor(TARDO_MUCHO, 0));
    xhr.send(formulario);
  });
}

export const obtenerPerfil = () => pedir('/perfil');
export const guardarPerfil = (perfil) => pedir('/perfil', { metodo: 'PUT', cuerpo: perfil });
export const obtenerUso = () => pedir('/uso');
export const enviarMensaje = (mensaje) => pedir('/chat', { metodo: 'POST', cuerpo: { mensaje } });

// Pantallas Resumen, Cobros y Cotizar (no gastan mensajes del agente)
export const obtenerResumen = () => pedir('/resumen');
export const obtenerCobros = () => pedir('/cobros');
export const marcarCobrado = (id) => pedir(`/cobros/${encodeURIComponent(id)}/cobrado`, { metodo: 'POST' });
export const cambiarFechaCobro = (id, fecha) =>
  pedir(`/cobros/${encodeURIComponent(id)}/fecha`, { metodo: 'PUT', cuerpo: { fecha_cobro: fecha || null } });
export const editarCobro = (id, { cliente, concepto, monto }) =>
  pedir(`/cobros/${encodeURIComponent(id)}`, { metodo: 'PUT', cuerpo: { cliente, concepto, monto } });
export const borrarCobro = (id) => pedir(`/cobros/${encodeURIComponent(id)}`, { metodo: 'DELETE' });

// Abonos: pagos por partes de un cobro
const rutaAbonos = (cobroId) => `/cobros/${encodeURIComponent(cobroId)}/abonos`;
export const registrarAbono = (cobroId, { monto, fecha, forma_pago, nota }) =>
  pedir(rutaAbonos(cobroId), { metodo: 'POST', cuerpo: { monto, fecha, forma_pago, nota } });
export const obtenerAbonos = (cobroId) => pedir(rutaAbonos(cobroId));
export const borrarAbono = (cobroId, abonoId) =>
  pedir(`${rutaAbonos(cobroId)}/${encodeURIComponent(abonoId)}`, { metodo: 'DELETE' });
export const obtenerRecibo = (cobroId, abonoId) => pedir(`${rutaAbonos(cobroId)}/${encodeURIComponent(abonoId)}/recibo`);
// Ingresos y gastos entre dos fechas (AAAA-MM-DD); tipo y categoría son opcionales
export function obtenerMovimientos({ desde, hasta, tipo, categoria }) {
  const partes = { desde, hasta, tipo, categoria };
  const consulta = Object.entries(partes)
    .filter(([, valor]) => valor)
    .map(([clave, valor]) => `${clave}=${encodeURIComponent(valor)}`)
    .join('&');
  return pedir(`/movimientos?${consulta}`);
}
export const obtenerCotizaciones = () => pedir('/cotizaciones');
export const obtenerCotizacion = (numero) => pedir(`/cotizaciones/${numero}`);

// Foto o nota de voz: { uri, nombre, tipo }
export function enviarArchivo({ uri, nombre, tipo }, mensaje = '') {
  // Android necesita la ruta con «file://» adelante
  const ruta = /^[a-z]+:\/\//i.test(uri) ? uri : `file://${uri}`;
  const formulario = new FormData();
  formulario.append('archivo', { uri: ruta, name: nombre, type: tipo });
  formulario.append('mensaje', mensaje);
  return subirArchivo('/chat-archivo', formulario);
}
