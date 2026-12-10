// Inicio de sesión con Firebase Authentication (correo y contraseña), usando su API REST.
// La sesión se guarda cifrada en el celular con expo-secure-store.
import * as SecureStore from 'expo-secure-store';
import { FIREBASE_API_KEY } from './config';

const CLAVE_GUARDADA = 'chauchabot_sesion';
const URL_CUENTAS = 'https://identitytoolkit.googleapis.com/v1/accounts';
const URL_TOKEN = 'https://securetoken.googleapis.com/v1/token';

// En memoria mientras la app está abierta
let sesion = null; // { uid, correo, refreshToken, idToken, expira }

const MENSAJES_ERROR = {
  EMAIL_EXISTS: 'Ya existe una cuenta con ese correo. Toca «Ingresar».',
  EMAIL_NOT_FOUND: 'No hay una cuenta con ese correo. Toca «Crear una cuenta».',
  INVALID_PASSWORD: 'La contraseña no es correcta.',
  INVALID_LOGIN_CREDENTIALS: 'El correo o la contraseña no son correctos.',
  INVALID_EMAIL: 'Ese correo no es válido.',
  WEAK_PASSWORD: 'La contraseña debe tener al menos 6 caracteres.',
  MISSING_PASSWORD: 'Escribe tu contraseña.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Demasiados intentos. Espera unos minutos y vuelve a probar.',
  USER_DISABLED: 'Esta cuenta está desactivada.',
  OPERATION_NOT_ALLOWED: 'El inicio con correo no está activado en Firebase.',
  API_KEY_INVALID: 'La clave de Firebase de la app no es correcta (revisa config.js).',
  RESET_PASSWORD_EXCEED_LIMIT: 'Ya pediste varios correos. Espera un rato antes de pedir otro.',
};

// Reglas para crear una contraseña segura
export const REGLAS_CONTRASENA = [
  { texto: 'Entre 6 y 12 caracteres', cumple: (c) => c.length >= 6 && c.length <= 12 },
  { texto: 'Una letra mayúscula', cumple: (c) => /[A-ZÁÉÍÓÚÑ]/.test(c) },
  { texto: 'Una letra minúscula', cumple: (c) => /[a-záéíóúñ]/.test(c) },
  { texto: 'Un número', cumple: (c) => /[0-9]/.test(c) },
];
export const MAXIMO_CONTRASENA = 12;
export const contrasenaValida = (c) => c.length <= MAXIMO_CONTRASENA && REGLAS_CONTRASENA.every((r) => r.cumple(c));

function traducirError(codigo = '') {
  const base = codigo.split(' ')[0].split(':')[0].trim();
  return MENSAJES_ERROR[base] || 'No se pudo iniciar sesión. Revisa tu conexión e intenta de nuevo.';
}

async function guardar(datos) {
  sesion = datos;
  // En el celular solo se guarda lo necesario para volver a entrar (no el token que vence)
  await SecureStore.setItemAsync(
    CLAVE_GUARDADA,
    JSON.stringify({ uid: datos.uid, correo: datos.correo, refreshToken: datos.refreshToken })
  );
}

async function entrarOCrear(accion, correo, contrasena) {
  let respuesta;
  try {
    respuesta = await fetch(`${URL_CUENTAS}:${accion}?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: correo.trim(), password: contrasena, returnSecureToken: true }),
    });
  } catch {
    throw new Error('Sin conexión a internet.');
  }
  const datos = await respuesta.json();
  if (!respuesta.ok) throw new Error(traducirError(datos?.error?.message));
  await guardar({
    uid: datos.localId,
    correo: datos.email,
    refreshToken: datos.refreshToken,
    idToken: datos.idToken,
    expira: Date.now() + Number(datos.expiresIn) * 1000,
  });
  return sesion;
}

export const ingresar = (correo, contrasena) => entrarOCrear('signInWithPassword', correo, contrasena);

export function crearCuenta(correo, contrasena) {
  if (!contrasenaValida(contrasena)) {
    return Promise.reject(new Error('La contraseña no cumple los requisitos de seguridad.'));
  }
  return entrarOCrear('signUp', correo, contrasena);
}

// Firebase manda al correo un enlace para crear una contraseña nueva
export async function recuperarContrasena(correo) {
  let respuesta;
  try {
    respuesta = await fetch(`${URL_CUENTAS}:sendOobCode?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestType: 'PASSWORD_RESET', email: correo.trim() }),
    });
  } catch {
    throw new Error('Sin conexión a internet.');
  }
  if (!respuesta.ok) {
    const datos = await respuesta.json().catch(() => ({}));
    const codigo = datos?.error?.message || '';
    // Por seguridad no se dice si el correo existe o no
    if (codigo.startsWith('EMAIL_NOT_FOUND')) return;
    throw new Error(traducirError(codigo));
  }
}

// Al abrir la app: recupera la sesión guardada (si hay)
export async function restaurarSesion() {
  const texto = await SecureStore.getItemAsync(CLAVE_GUARDADA);
  if (!texto) return null;
  sesion = { ...JSON.parse(texto), idToken: null, expira: 0 };
  return sesion;
}

export function sesionActual() {
  return sesion;
}

// Token para el servidor: si venció (dura 1 hora), pide uno nuevo a Firebase
export async function obtenerToken() {
  if (!sesion) throw new Error('SIN_SESION');
  if (sesion.idToken && Date.now() < sesion.expira - 60000) return sesion.idToken;
  let respuesta;
  try {
    respuesta = await fetch(`${URL_TOKEN}?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(sesion.refreshToken)}`,
    });
  } catch {
    throw new Error('Sin conexión a internet.');
  }
  const datos = await respuesta.json();
  if (!respuesta.ok) {
    await cerrarSesion();
    throw new Error('SIN_SESION');
  }
  await guardar({
    ...sesion,
    refreshToken: datos.refresh_token,
    idToken: datos.id_token,
    expira: Date.now() + Number(datos.expires_in) * 1000,
  });
  return sesion.idToken;
}

export async function cerrarSesion() {
  sesion = null;
  await SecureStore.deleteItemAsync(CLAVE_GUARDADA);
}
