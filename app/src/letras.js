// Monto en letras, como en los recibos formales: 18 -> "dieciocho dólares con 00/100"
const UNIDADES = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'];
const DIEZ_A_DIECINUEVE = ['diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve'];
const VEINTIS = ['veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

// «uno» se acorta a «un» delante de un sustantivo: «un dólar», «veintiún mil»
const acortar = (texto) => texto.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');

function hasta99(n) {
  if (n < 10) return UNIDADES[n];
  if (n < 20) return DIEZ_A_DIECINUEVE[n - 10];
  if (n < 30) return VEINTIS[n - 20];
  const u = n % 10;
  return DECENAS[Math.floor(n / 10)] + (u ? ` y ${UNIDADES[u]}` : '');
}

function hasta999(n) {
  if (n === 100) return 'cien';
  const c = Math.floor(n / 100);
  const resto = n % 100;
  return [CENTENAS[c], resto ? hasta99(resto) : ''].filter(Boolean).join(' ');
}

function entero(n) {
  if (n === 0) return 'cero';
  const miles = Math.floor(n / 1000);
  const resto = n % 1000;
  let texto = '';
  if (miles === 1) texto = 'mil';
  else if (miles > 1) texto = `${acortar(hasta999(miles))} mil`;
  if (resto) texto = `${texto} ${hasta999(resto)}`.trim();
  return texto;
}

export function montoEnLetras(valor) {
  const total = Math.round((Number(valor) || 0) * 100);
  const dolares = Math.floor(total / 100);
  const centavos = String(total % 100).padStart(2, '0');
  const palabras = acortar(entero(dolares));
  return `${palabras} ${dolares === 1 ? 'dólar' : 'dólares'} con ${centavos}/100`;
}
