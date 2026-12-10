// Formatos para mostrar dinero, números y fechas como se usan en Ecuador
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_CORTOS = ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sept.', 'oct.', 'nov.', 'dic.'];
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

const conPuntos = (entero) => entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// 1200 -> "$1.200,00"
export function dinero(valor) {
  const n = Number(valor) || 0;
  const [entero, decimales] = Math.abs(n).toFixed(2).split('.');
  return `${n < 0 ? '−' : ''}$${conPuntos(entero)},${decimales}`;
}

// 1500 -> "1.500" · 2.5 -> "2,5"
export function numero(valor) {
  const n = Number(valor) || 0;
  const [entero, decimales] = String(Math.round(n * 100) / 100).split('.');
  return conPuntos(entero) + (decimales ? `,${decimales}` : '');
}

const aFecha = (iso) => new Date(`${iso}T12:00:00`);

// "2026-12-11" -> "11 dic."
export const fechaCorta = (iso) => (iso ? `${aFecha(iso).getDate()} ${MESES_CORTOS[aFecha(iso).getMonth()]}` : '');

// "2026-12-11" -> "Viernes 11 de dic."
export const fechaConDia = (iso) => {
  const f = aFecha(iso);
  return `${DIAS[f.getDay()]} ${f.getDate()} de ${MESES_CORTOS[f.getMonth()]}`;
};

// "2027-03-31" -> "Marzo 2027"
export const mesYAno = (iso) => {
  if (!iso) return '';
  const f = aFecha(iso);
  const mes = MESES[f.getMonth()];
  return `${mes.charAt(0).toUpperCase()}${mes.slice(1)} ${f.getFullYear()}`;
};

// Días que faltan desde hoy (negativo si ya pasó)
export function diasHasta(iso) {
  const hoy = new Date();
  const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const [a, m, d] = iso.split('-').map(Number);
  return Math.round((new Date(a, m - 1, d) - inicioHoy) / 86400000);
}

export const mayuscula = (t = '') => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

// Date -> "2026-12-09"
export const aISO = (fecha) =>
  `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;

export const hoyISO = () => aISO(new Date());

// "2026-12-09" + (-6) -> "2026-12-03"
export function sumarDias(iso, dias) {
  const f = aFecha(iso);
  f.setDate(f.getDate() + dias);
  return aISO(f);
}

// "2026-12-03", "2026-12-09" -> "del 3 al 9 de dic."
export function rangoTexto(desde, hasta) {
  if (!desde || !hasta) return '';
  const a = aFecha(desde);
  const b = aFecha(hasta);
  if (desde === hasta) return `el ${b.getDate()} de ${MESES_CORTOS[b.getMonth()]}`;
  const mismoAno = a.getFullYear() === b.getFullYear();
  if (mismoAno && a.getMonth() === b.getMonth()) return `del ${a.getDate()} al ${b.getDate()} de ${MESES_CORTOS[b.getMonth()]}`;
  const inicio = `${a.getDate()} de ${MESES_CORTOS[a.getMonth()]}${mismoAno ? '' : ` de ${a.getFullYear()}`}`;
  return `del ${inicio} al ${b.getDate()} de ${MESES_CORTOS[b.getMonth()]}${mismoAno ? '' : ` de ${b.getFullYear()}`}`;
}

// "2026-12-09" -> "9 de diciembre de 2026"
export const fechaLarga = (iso) => {
  if (!iso) return '';
  const f = aFecha(iso);
  return `${f.getDate()} de ${MESES[f.getMonth()]} de ${f.getFullYear()}`;
};

// Lo que se escribe en un campo de dinero: solo números, con coma y hasta 2 decimales ("40,5")
export function montoConDecimales(texto, maxEnteros = 6) {
  const limpio = texto.replace(/[^0-9.,]/g, '').replace(',', '.');
  const [entero = '', ...resto] = limpio.split('.');
  const decimales = resto.join('').slice(0, 2);
  return (entero.slice(0, maxEnteros) + (limpio.includes('.') ? `.${decimales}` : '')).replace('.', ',');
}

// "40,5" -> 40.5
export const aNumero = (texto) => Number(String(texto ?? '').replace(',', '.')) || 0;

// "2026-12-09" -> "9 dic. 2026"
export const fechaConAno = (iso) => (iso ? `${aFecha(iso).getDate()} ${MESES_CORTOS[aFecha(iso).getMonth()]} ${aFecha(iso).getFullYear()}` : '');

