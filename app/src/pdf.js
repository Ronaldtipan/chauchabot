// PDF de recibos de abono, estados de cuenta y cotizaciones.
// Se arman en el celular con HTML (expo-print), sin gastar mensajes del agente ni usar internet.
// Llevan las mismas letras de la app (DM Sans y Space Grotesk) metidas dentro del PDF.
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';
import { dinero, fechaConAno, fechaLarga, hoyISO, mayuscula, numero } from './formato';
import { montoEnLetras } from './letras';

// Tamaños de página en puntos
export const A5 = { width: 420, height: 595 };
export const A4 = { width: 595, height: 842 };

const FORMAS_PAGO = { efectivo: 'Efectivo', transferencia: 'Transferencia', otro: 'Otro' };
export const formaDePago = (forma) => FORMAS_PAGO[forma] || 'Otro';

// Evita que un nombre o concepto con < > & rompa el HTML
const esc = (texto) =>
  String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const n3 = (n) => String(n || 0).padStart(3, '0');

// "0987654321" -> "098 765 4321"
export function telefono(t = '') {
  const d = String(t).replace(/\D/g, '');
  if (d.length === 10) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  if (d.length === 9) return `${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5)}`;
  return t;
}

export function lineaTrabajador(trabajador) {
  return [mayuscula(trabajador?.oficio || ''), telefono(trabajador?.telefono)].filter(Boolean).join(' · ');
}

// "Luis Andrade" -> "LA"
export const iniciales = (nombre = '') =>
  nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('') || 'C';

export const avance = (abonado, total) => (total > 0 ? Math.min(100, Math.round((abonado / total) * 100)) : 0);

// ---------- Letras de la app dentro del PDF ----------
let letrasCSS = null;
async function prepararLetras() {
  if (letrasCSS !== null) return letrasCSS;
  try {
    const lista = [
      ['DM Sans', 400, DMSans_400Regular],
      ['DM Sans', 700, DMSans_700Bold],
      ['Space Grotesk', 700, SpaceGrotesk_700Bold],
    ];
    const partes = [];
    for (const [familia, peso, modulo] of lista) {
      const [asset] = await Asset.loadAsync(modulo);
      const base64 = await new File(asset.localUri || asset.uri).base64();
      partes.push(`@font-face{font-family:'${familia}';font-weight:${peso};src:url(data:font/ttf;base64,${base64}) format('truetype');}`);
    }
    letrasCSS = partes.join('');
  } catch (e) {
    // Si no se pueden leer, el PDF sale con las letras del celular
    console.log('[pdf] sin las letras de la app:', e?.message);
    letrasCSS = '';
  }
  return letrasCSS;
}
const LUGAR_LETRAS = '/*LETRAS*/';

// ---------- Estilo común ----------
const ESTILOS = `
  ${LUGAR_LETRAS}
  @page { margin: 22px; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font-family: 'DM Sans', Roboto, Arial, sans-serif; color: #10292E; font-size: 11.5px; line-height: 1.35; }
  b, strong { font-weight: 700; }
  .t { font-family: 'Space Grotesk', 'DM Sans', Roboto, Arial, sans-serif; font-weight: 700; }
  .gris { color: #4E5A61; }
  .der { text-align: right; }
  .etq { font-size: 8.5px; letter-spacing: 1.3px; font-weight: 700; text-transform: uppercase; color: #4E5A61; }

  .banda { background: #10292E; color: #FFFFFF; border-radius: 14px; padding: 14px 16px;
           display: flex; justify-content: space-between; align-items: center; }
  .marca { display: flex; align-items: center; }
  .inicial { width: 40px; height: 40px; border-radius: 20px; background: #1F7A6D; color: #FFFFFF; font-size: 16px;
             display: flex; align-items: center; justify-content: center; margin-right: 11px; flex-shrink: 0; }
  .nombre { font-size: 17px; line-height: 1.15; }
  .linea { color: #BFD8D5; font-size: 10.5px; margin-top: 2px; }
  .doc { text-align: right; }
  .doc .tipo { font-size: 8.5px; letter-spacing: 1.6px; color: #7FD1C2; font-weight: 700; }
  .doc .num { font-size: 20px; margin-top: 1px; }
  .doc .fecha { color: #BFD8D5; font-size: 10px; margin-top: 1px; }

  .caja { background: #F7F5EF; border-radius: 12px; padding: 12px 14px; }
  .rejilla { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 16px; }
  .dato b { display: block; font-size: 12.5px; margin-top: 2px; }

  .barra { height: 8px; border-radius: 4px; background: #ECE8DC; overflow: hidden; margin: 6px 0 10px; }
  .barra div { height: 8px; border-radius: 4px; background: #1F7A6D; }
  .tres { display: flex; gap: 8px; }
  .tres > div { flex: 1; border-radius: 10px; padding: 8px 10px; background: #FFFFFF; border: 1px solid #ECE8DC; }
  .tres > div b { display: block; font-size: 14px; margin-top: 2px; }
  .tres > .fuerte { background: #10292E; border-color: #10292E; color: #FFFFFF; }
  .tres > .fuerte .etq { color: #7FD1C2; }

  .sello { display: inline-block; border: 2.5px solid #1F7A6D; color: #155A50; border-radius: 8px; padding: 5px 12px;
           font-weight: 700; letter-spacing: 2px; font-size: 12px; transform: rotate(-4deg); }

  .firmas { display: flex; justify-content: space-between; gap: 30px; margin-top: 30px; }
  .firmas > div { flex: 1; font-size: 10px; color: #4E5A61; }
  .firmas .raya { border-top: 1px solid #10292E; margin-bottom: 4px; }
  .firmas b { color: #10292E; font-size: 11px; }
  .pie { margin-top: 18px; padding-top: 8px; border-top: 1px solid #ECE8DC; display: flex; justify-content: space-between;
         font-size: 9px; color: #4E5A61; }
  .pie .logo { display: inline-flex; align-items: center; color: #155A50; font-weight: 700; }
  .pie .logo span { width: 14px; height: 14px; border-radius: 7px; background: #1F7A6D; color: #FFFFFF; font-size: 8px;
                    display: inline-flex; align-items: center; justify-content: center; margin-right: 5px; }

  table.lista { width: 100%; border-collapse: separate; border-spacing: 0; margin-top: 14px; }
  table.lista thead { display: table-header-group; }
  table.lista th { background: #10292E; color: #FFFFFF; font-size: 9px; letter-spacing: 0.8px; text-transform: uppercase;
                   text-align: left; padding: 8px 8px; }
  table.lista th:first-child { border-radius: 8px 0 0 8px; }
  table.lista th:last-child { border-radius: 0 8px 8px 0; }
  table.lista td { padding: 8px 8px; border-bottom: 1px solid #ECE8DC; vertical-align: top; }
  table.lista tr:nth-child(even) td { background: #F7F5EF; }
  table.lista tr { page-break-inside: avoid; }
  table.lista .der, table.lista th.der { text-align: right; }
`;

const pagina = (cuerpo) =>
  `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${ESTILOS}</style></head><body>${cuerpo}</body></html>`;

const banda = (trabajador, tipo, derecha) => `
  <div class="banda">
    <div class="marca">
      <div class="inicial t">${esc(iniciales(trabajador?.nombre))}</div>
      <div>
        <div class="nombre t">${esc(trabajador?.nombre || '')}</div>
        ${lineaTrabajador(trabajador) ? `<div class="linea">${esc(lineaTrabajador(trabajador))}</div>` : ''}
      </div>
    </div>
    <div class="doc"><div class="tipo">${tipo}</div>${derecha}</div>
  </div>`;

const pie = (texto) => `
  <div class="pie"><span>${texto}</span><span class="logo"><span>C</span>Hecho con ChauchaBot</span></div>`;

const firmas = (izquierda, derecha) => `
  <div class="firmas">
    <div><div class="raya"></div>${izquierda}</div>
    <div><div class="raya"></div>${derecha}</div>
  </div>`;

// ---------- Recibo de UN abono, para el cliente ----------
export function htmlRecibo(r) {
  const porcentaje = avance(r.abonado_hasta, r.total);
  const pagado = r.saldo <= 0;
  return pagina(`
    ${banda(r.trabajador, 'RECIBO DE ABONO', `<div class="num t">N.º ${n3(r.numero)}</div>`)}

    <div style="display:flex; justify-content:space-between; align-items:flex-end; margin-top:16px;">
      <div>
        <div class="etq">Recibí de</div>
        <div class="t" style="font-size:18px; margin-top:2px;">${esc(r.cliente)}</div>
      </div>
      ${pagado ? '<div class="sello">PAGADO</div>' : ''}
    </div>

    <div style="margin-top:12px; background:#DCEFEA; border-radius:12px; padding:12px 14px;">
      <div class="etq" style="color:#155A50;">La cantidad de</div>
      <div class="t" style="font-size:30px; line-height:1.1; margin-top:2px;">${dinero(r.monto)}</div>
      <div style="font-size:11px; color:#155A50; margin-top:3px;">Son: ${esc(montoEnLetras(r.monto))}</div>
    </div>

    <div class="rejilla" style="margin-top:12px;">
      <div class="dato"><span class="etq">Por el trabajo</span><b>${esc(mayuscula(r.concepto))}</b></div>
      <div class="dato"><span class="etq">Fecha</span><b>${esc(fechaLarga(r.fecha))}</b></div>
      <div class="dato"><span class="etq">Forma de pago</span><b>${esc(formaDePago(r.forma_pago))}</b></div>
      ${r.nota ? `<div class="dato"><span class="etq">Nota</span><b>${esc(mayuscula(r.nota))}</b></div>` : ''}
    </div>

    <div class="caja" style="margin-top:14px;">
      <div style="display:flex; justify-content:space-between;"><span class="etq">Avance del pago</span><b>${porcentaje} %</b></div>
      <div class="barra"><div style="width:${porcentaje}%"></div></div>
      <div class="tres">
        <div><span class="etq">Total</span><b>${dinero(r.total)}</b></div>
        <div><span class="etq">Abonado</span><b>${dinero(r.abonado_hasta)}</b></div>
        <div class="fuerte"><span class="etq">Saldo</span><b>${dinero(r.saldo)}</b></div>
      </div>
    </div>

    ${firmas(`Recibí conforme<br><b>${esc(r.trabajador?.nombre || '')}</b>`, `Entregué conforme<br><b>${esc(r.cliente)}</b>`)}
    ${pie(`Abonado hasta el ${esc(fechaLarga(r.fecha))}`)}`);
}

// ---------- Estado de cuenta: todos los abonos de un cobro ----------
export function htmlEstadoCuenta({ cobro, abonos, trabajador }) {
  const porcentaje = avance(cobro.abonado, cobro.total);
  const pagado = cobro.saldo <= 0;
  const filas = abonos
    .map(
      (a) => `<tr><td><b>${n3(a.numero)}</b></td><td>${esc(fechaConAno(a.fecha))}</td><td>${esc(formaDePago(a.forma_pago))}</td>
              <td class="gris">${esc(mayuscula(a.nota || ''))}</td><td class="der"><b>${dinero(a.monto)}</b></td></tr>`
    )
    .join('');
  return pagina(`
    ${banda(trabajador, 'ESTADO DE CUENTA', `<div class="num t" style="font-size:15px;">${esc(cobro.cliente)}</div><div class="fecha">${esc(fechaLarga(hoyISO()))}</div>`)}

    <div style="display:flex; justify-content:space-between; align-items:center; margin-top:16px;">
      <div>
        <div class="etq">Trabajo</div>
        <div class="t" style="font-size:18px; margin-top:2px;">${esc(mayuscula(cobro.concepto))}</div>
      </div>
      ${pagado ? '<div class="sello">PAGADO</div>' : ''}
    </div>

    <div class="caja" style="margin-top:12px;">
      <div style="display:flex; justify-content:space-between;"><span class="etq">Avance del pago</span><b>${porcentaje} %</b></div>
      <div class="barra"><div style="width:${porcentaje}%"></div></div>
      <div class="tres">
        <div><span class="etq">Total del trabajo</span><b>${dinero(cobro.total)}</b></div>
        <div><span class="etq">Total abonado</span><b>${dinero(cobro.abonado)}</b></div>
        <div class="fuerte"><span class="etq">Saldo pendiente</span><b>${dinero(cobro.saldo)}</b></div>
      </div>
    </div>

    <table class="lista">
      <thead><tr><th>Recibo</th><th>Fecha</th><th>Forma de pago</th><th>Nota</th><th class="der">Valor</th></tr></thead>
      <tbody>${filas || '<tr><td colspan="5" class="gris">Todavía no hay abonos.</td></tr>'}</tbody>
    </table>
    <div style="display:flex; justify-content:flex-end; margin-top:8px;">
      <div style="min-width:46%; display:flex; justify-content:space-between; padding:8px 10px; border-radius:8px; background:#DCEFEA;">
        <b style="color:#155A50;">Total abonado</b><b class="t" style="font-size:14px;">${dinero(cobro.abonado)}</b>
      </div>
    </div>

    ${firmas(`Firma<br><b>${esc(trabajador?.nombre || '')}</b>`, `Firma del cliente<br><b>${esc(cobro.cliente)}</b>`)}
    ${pie(`Estado de cuenta al ${esc(fechaLarga(hoyISO()))}`)}`);
}

// ---------- Cotización para el cliente ----------
export function htmlCotizacion(c) {
  const filas = (c.items || [])
    .map(
      (i, n) => `<tr><td class="gris">${n + 1}</td><td><b>${esc(i.concepto)}</b></td><td class="der">${esc(numero(i.cantidad))}</td>
              <td>${esc(i.unidad)}</td><td class="der">${dinero(i.precio)}</td><td class="der"><b>${dinero(i.subtotal)}</b></td></tr>`
    )
    .join('');
  return pagina(`
    ${banda(c.trabajador, 'COTIZACIÓN', `<div class="num t">N.º ${n3(c.numero)}</div>`)}

    <div class="caja rejilla" style="margin-top:14px; grid-template-columns: 1.3fr 1fr;">
      <div class="dato"><span class="etq">Cliente</span><b>${esc(c.cliente)}</b></div>
      <div class="dato"><span class="etq">Fecha</span><b>${esc(fechaLarga(c.fecha_emision))}</b></div>
      <div class="dato"><span class="etq">Trabajo</span><b>${esc(mayuscula(c.trabajo))}</b></div>
      <div class="dato"><span class="etq">Válida hasta</span><b>${esc(fechaLarga(c.valida_hasta))}</b></div>
    </div>

    <table class="lista">
      <thead><tr><th>#</th><th>Concepto</th><th class="der">Cant.</th><th>Unidad</th><th class="der">P. unitario</th><th class="der">Subtotal</th></tr></thead>
      <tbody>${filas}</tbody>
    </table>

    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:18px; margin-top:12px;">
      <div style="flex:1; font-size:10px;" class="gris">
        <div class="etq" style="margin-bottom:4px;">Condiciones</div>
        <div>• ${esc(c.tipo || 'Cotización')}.</div>
        <div>• Valores en dólares de los Estados Unidos.</div>
        <div>• Esta cotización es válida hasta el ${esc(fechaLarga(c.valida_hasta))}.</div>
      </div>
      <div style="width:48%;">
        <div style="display:flex; justify-content:space-between; padding:5px 10px;"><span class="gris">Materiales</span><b>${dinero(c.subtotal_materiales)}</b></div>
        ${c.mano_obra ? `<div style="display:flex; justify-content:space-between; padding:5px 10px;"><span class="gris">Mano de obra</span><b>${dinero(c.mano_obra)}</b></div>` : ''}
        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px; padding:10px 12px; border-radius:10px; background:#1F7A6D; color:#FFFFFF;">
          <b style="letter-spacing:1px;">TOTAL</b><span class="t" style="font-size:20px;">${dinero(c.total)}</span>
        </div>
        <div style="font-size:9.5px; color:#155A50; margin-top:4px; text-align:right;">Son: ${esc(montoEnLetras(c.total))}</div>
      </div>
    </div>

    ${firmas(`Firma<br><b>${esc(c.trabajador?.nombre || '')}</b>`, `Aceptado por el cliente<br><b>${esc(c.cliente)}</b>`)}
    ${pie(`Cotización N.º ${n3(c.numero)} · ${esc(fechaLarga(c.fecha_emision))}`)}`);
}

// ---------- Crear, compartir y guardar ----------

// Nombre del archivo sin tildes ni símbolos: "Recibo 012 Don José" -> "Recibo_012_Don_Jose"
const nombreArchivo = (texto) =>
  String(texto || 'documento')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50) || 'documento';

async function conLetras(html) {
  return html.replace(LUGAR_LETRAS, await prepararLetras());
}

async function crearPDF(html, nombre, tamano) {
  const { uri } = await Print.printToFileAsync({ html: await conLetras(html), ...tamano });
  // Se le pone un nombre claro, así el cliente ve «Recibo_012_Don_Jose.pdf» en WhatsApp
  try {
    const destino = new File(Paths.cache, `${nombreArchivo(nombre)}.pdf`);
    await new File(uri).move(destino, { overwrite: true });
    return destino.uri;
  } catch (e) {
    console.log('[pdf] no se pudo renombrar el archivo:', e?.message);
    return uri;
  }
}

// Abre el menú de «Compartir» del celular (WhatsApp, Gmail, Drive…) con el PDF
export async function compartirPDF(html, nombre, { tamano = A4, titulo = 'Compartir PDF' } = {}) {
  const uri = await crearPDF(html, nombre, tamano);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Este celular no permite compartir archivos.');
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: titulo, UTI: 'com.adobe.pdf' });
}

// Abre la ventana de impresión del celular, donde se puede elegir «Guardar como PDF»
export async function guardarPDF(html, tamano = A4) {
  await Print.printAsync({ html: await conLetras(html), ...tamano });
}
