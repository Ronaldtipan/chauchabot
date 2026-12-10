// Configuración inicial del trabajador (diseño «Configuración»).
// También se abre desde el chat (botón ⚙️) para cambiar los datos.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { guardarPerfil } from '../api';
import { Aviso, Boton, Campo, Chip } from '../componentes/ui';
import { useEspacioTeclado } from '../componentes/teclado';
import { colores, letras } from '../tema';

const OFICIOS = ['Pintura', 'Albañilería', 'Electricidad', 'Costura', 'Otro'];
const PORCENTAJES = [5, 10, 15, 20];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MAXIMO_META = 100000;
const MAXIMO_GASTO = 10000;
const MAXIMO_GASTOS = 10;

// ---------- Reglas de validación ----------
const SOLO_LETRAS = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' .-]+$/;
const contarLetras = (t) => (t.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g) || []).length;

function validarNombre(n) {
  const t = n.trim();
  if (!t) return 'Escribe tu nombre.';
  if (!SOLO_LETRAS.test(t)) return 'Usa solo letras, sin números ni símbolos.';
  if (contarLetras(t) < 2 || t.length > 40) return 'El nombre debe tener entre 2 y 40 letras.';
  return '';
}
function validarOficio(oficio, otro) {
  if (!oficio) return 'Elige a qué te dedicas.';
  if (oficio !== 'Otro') return '';
  const t = otro.trim();
  if (!t) return 'Escribe a qué te dedicas.';
  if (!SOLO_LETRAS.test(t) || contarLetras(t) < 3 || t.length > 30) return 'Usa solo letras (entre 3 y 30).';
  return '';
}
function validarTelefono(t) {
  if (!t) return '';
  if (/^09\d{8}$/.test(t) || /^0[2-7]\d{7}$/.test(t)) return '';
  return 'Celular de 10 dígitos (09…) o fijo de 9 dígitos (02…).';
}

// ---------- Ayudas para los números ----------
const soloDigitos = (t, max) => t.replace(/\D/g, '').slice(0, max);
// Montos con hasta 2 decimales: acepta coma o punto
function montoConDecimales(t) {
  const limpio = t.replace(/[^0-9.,]/g, '').replace(',', '.');
  const [entero = '', ...resto] = limpio.split('.');
  const decimales = resto.join('').slice(0, 2);
  return (entero.slice(0, 5) + (limpio.includes('.') ? `.${decimales}` : '')).replace('.', ',');
}
const aNumero = (texto) => {
  const limpio = String(texto).replace(',', '.');
  return limpio === '' || limpio === '.' ? null : Number(limpio);
};
const aTexto = (n) => (n === null || n === undefined ? '' : String(n).replace('.', ','));
const fechaBonita = (iso) => {
  if (!iso) return '';
  const [a, m, d] = iso.split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
};
const aISO = (fecha) =>
  `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;

export default function Configuracion({ perfil = {}, esPrimeraVez, alGuardar, alCerrarSesion, alVolver }) {
  const margen = useSafeAreaInsets();
  const teclado = useEspacioTeclado();
  const oficioGuardado = perfil.oficio || '';
  const oficioConocido = OFICIOS.find((o) => o.toLowerCase() === oficioGuardado.toLowerCase());

  const [nombre, setNombre] = useState(perfil.nombre || '');
  const [oficio, setOficio] = useState(oficioConocido || (oficioGuardado ? 'Otro' : ''));
  const [otroOficio, setOtroOficio] = useState(oficioConocido ? '' : oficioGuardado);
  const [telefono, setTelefono] = useState(perfil.telefono || '');
  const [metaMonto, setMetaMonto] = useState(perfil.meta_monto ? String(perfil.meta_monto) : '');
  const [metaFecha, setMetaFecha] = useState(perfil.meta_fecha || '');
  const [porcentaje, setPorcentaje] = useState(perfil.porcentaje_ahorro ?? 10);
  const [gastos, setGastos] = useState(
    (perfil.gastos_fijos || []).map((g) => ({ concepto: g.concepto, monto: aTexto(g.monto) }))
  );
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  // Al corregir un campo se quita su error
  const limpiarError = (clave) => setErrores((e) => ({ ...e, [clave]: '' }));

  function elegirFecha() {
    const manana = new Date();
    manana.setDate(manana.getDate() + 1);
    const enCincoAnos = new Date(manana.getFullYear() + 5, manana.getMonth(), manana.getDate());
    DateTimePickerAndroid.open({
      value: metaFecha ? new Date(`${metaFecha}T12:00:00`) : new Date(manana.getFullYear(), manana.getMonth() + 3, 1),
      mode: 'date',
      minimumDate: manana,
      maximumDate: enCincoAnos,
      onValueChange: (_evento, fecha) => {
        if (fecha) {
          setMetaFecha(aISO(fecha));
          limpiarError('metaFecha');
        }
      },
    });
  }

  const cambiarGasto = (i, campo, valor) => {
    setGastos((lista) => lista.map((g, j) => (j === i ? { ...g, [campo]: valor } : g)));
    limpiarError(`gasto${i}${campo}`);
  };

  function validarTodo() {
    const e = {};
    e.nombre = validarNombre(nombre);
    e.oficio = validarOficio(oficio, otroOficio);
    e.telefono = validarTelefono(telefono);
    const monto = aNumero(metaMonto);
    if (monto !== null && (monto < 1 || monto > MAXIMO_META)) e.metaMonto = `Entre $1 y $${MAXIMO_META.toLocaleString('es-EC')}.`;
    if (monto !== null && !metaFecha) e.metaFecha = 'Elige para cuándo.';
    if (monto === null && metaFecha) e.metaMonto = 'Pon cuánto quieres ahorrar.';
    gastos.forEach((g, i) => {
      const vacio = !g.concepto.trim() && !g.monto;
      if (vacio) return; // las filas vacías se ignoran
      const c = g.concepto.trim();
      if (c.length < 2 || c.length > 30) e[`gasto${i}concepto`] = 'Entre 2 y 30 letras.';
      const m = aNumero(g.monto);
      if (m === null || m <= 0 || m > MAXIMO_GASTO) e[`gasto${i}monto`] = `De $0,01 a $${MAXIMO_GASTO.toLocaleString('es-EC')}.`;
    });
    return e;
  }

  async function guardar() {
    const e = validarTodo();
    setErrores(e);
    if (Object.values(e).some(Boolean)) {
      setError('Revisa los campos marcados en rojo.');
      return;
    }
    const monto = aNumero(metaMonto);
    setError('');
    setGuardando(true);
    try {
      const respuesta = await guardarPerfil({
        nombre: nombre.trim().replace(/\s+/g, ' '),
        oficio: oficio === 'Otro' ? otroOficio.trim() : oficio,
        telefono: telefono || null,
        meta_monto: monto === null ? null : Math.round(monto),
        meta_fecha: metaFecha || null,
        porcentaje_ahorro: porcentaje,
        gastos_fijos: gastos
          .filter((g) => g.concepto.trim() && aNumero(g.monto) !== null)
          .map((g) => ({ concepto: g.concepto.trim(), monto: aNumero(g.monto) })),
      });
      alGuardar(respuesta.perfil);
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colores.crema }}>
      <ScrollView
        contentContainerStyle={{ padding: 24, paddingTop: margen.top + 20, paddingBottom: margen.bottom + 32 + teclado }}
        keyboardShouldPersistTaps="handled"
      >
        {!esPrimeraVez && (
          <Pressable onPress={alVolver} style={estilos.volver} hitSlop={12}>
            <Ionicons name="arrow-back" size={22} color={colores.oscuro} />
            <Text style={estilos.textoVolver}>Volver al chat</Text>
          </Pressable>
        )}
        <Text style={estilos.antetitulo}>{esPrimeraVez ? 'CONFIGURACIÓN INICIAL' : 'TUS DATOS'}</Text>
        <Text style={estilos.titulo}>Cuéntanos de ti</Text>
        <Text style={estilos.subtitulo}>
          {esPrimeraVez ? 'El agente lo pregunta una sola vez.' : 'Cambia lo que necesites y guarda.'}
        </Text>

        <Aviso texto={error} />

        <Campo
          etiqueta="¿Cómo te llamas?"
          value={nombre}
          onChangeText={(t) => {
            setNombre(t);
            limpiarError('nombre');
          }}
          placeholder="Tu nombre"
          autoCapitalize="words"
          maxLength={40}
          error={errores.nombre}
        />

        <Text style={estilos.etiqueta}>¿A qué te dedicas?</Text>
        <View style={estilos.fila}>
          {OFICIOS.map((o) => (
            <Chip
              key={o}
              texto={o}
              activo={oficio === o}
              onPress={() => {
                setOficio(o);
                limpiarError('oficio');
              }}
            />
          ))}
        </View>
        {oficio === 'Otro' ? (
          <Campo
            value={otroOficio}
            onChangeText={(t) => {
              setOtroOficio(t);
              limpiarError('oficio');
            }}
            placeholder="Por ejemplo: plomería"
            maxLength={30}
            estilo={{ marginTop: 4 }}
            error={errores.oficio}
          />
        ) : errores.oficio ? (
          <Text style={estilos.errorSuelto}>{errores.oficio}</Text>
        ) : null}

        <Campo
          etiqueta="Tu teléfono (sale en tus cotizaciones)"
          value={telefono}
          onChangeText={(t) => {
            setTelefono(soloDigitos(t, 10));
            limpiarError('telefono');
          }}
          placeholder="Opcional. Ej.: 0991234567"
          keyboardType="number-pad"
          maxLength={10}
          estilo={{ marginTop: 10 }}
          error={errores.telefono}
        />

        <Text style={estilos.seccion}>Tu meta de ahorro</Text>
        <View style={estilos.dosColumnas}>
          <Campo
            etiqueta="Monto ($)"
            value={metaMonto}
            onChangeText={(t) => {
              setMetaMonto(soloDigitos(t, 6));
              limpiarError('metaMonto');
            }}
            placeholder="200"
            keyboardType="number-pad"
            maxLength={6}
            estilo={{ flex: 1, marginRight: 10 }}
            error={errores.metaMonto}
          />
          <View style={{ flex: 1.3, marginBottom: 14 }}>
            <Text style={estilos.etiqueta}>Para cuándo</Text>
            <Pressable onPress={elegirFecha} style={[estilos.selectorFecha, errores.metaFecha && estilos.selectorError]}>
              <Text style={[estilos.textoFecha, !metaFecha && { color: colores.gris }]} numberOfLines={1}>
                {metaFecha ? fechaBonita(metaFecha) : 'Elegir fecha'}
              </Text>
              <Ionicons name="calendar-outline" size={18} color={colores.verde} />
            </Pressable>
            {errores.metaFecha ? <Text style={estilos.errorSuelto}>{errores.metaFecha}</Text> : null}
          </View>
        </View>

        <Text style={estilos.etiqueta}>¿Cuánto apartar de cada ganancia?</Text>
        <View style={estilos.fila}>
          {PORCENTAJES.map((p) => (
            <Chip key={p} texto={`${p} %`} activo={porcentaje === p} onPress={() => setPorcentaje(p)} />
          ))}
        </View>

        <Text style={[estilos.seccion, { marginBottom: 4 }]}>Gastos fijos del mes</Text>
        <Text style={estilos.ayuda}>Lo que pagas cada mes sí o sí. En Resumen › Mes verás si lo que ganas te alcanza.</Text>
        {gastos.map((g, i) => (
          <View key={i} style={estilos.filaGasto}>
            <Campo
              value={g.concepto}
              onChangeText={(v) => cambiarGasto(i, 'concepto', v)}
              placeholder="Arriendo"
              maxLength={30}
              estilo={{ flex: 1.4, marginRight: 8 }}
              error={errores[`gasto${i}concepto`]}
            />
            <Campo
              value={g.monto}
              onChangeText={(v) => cambiarGasto(i, 'monto', montoConDecimales(v))}
              placeholder="150"
              keyboardType="decimal-pad"
              maxLength={8}
              estilo={{ flex: 1, marginRight: 8 }}
              error={errores[`gasto${i}monto`]}
            />
            <Pressable
              onPress={() => {
                setGastos((l) => l.filter((_, j) => j !== i));
                setErrores({});
              }}
              hitSlop={10}
              style={{ paddingTop: 14 }}
            >
              <Ionicons name="close-circle" size={24} color={colores.gris} />
            </Pressable>
          </View>
        ))}
        {gastos.length < MAXIMO_GASTOS && (
          <Pressable onPress={() => setGastos((l) => [...l, { concepto: '', monto: '' }])} style={{ marginBottom: 28 }}>
            <Text style={estilos.agregar}>+ Agregar {gastos.length ? 'otro ' : ''}gasto</Text>
          </Pressable>
        )}

        <Boton titulo={esPrimeraVez ? 'Empezar a usar ChauchaBot' : 'Guardar cambios'} onPress={guardar} cargando={guardando} />
        <Pressable onPress={alCerrarSesion} style={{ marginTop: 22, alignItems: 'center' }}>
          <Text style={estilos.cerrar}>Cerrar sesión</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const estilos = StyleSheet.create({
  volver: { flexDirection: 'row', alignItems: 'center', marginBottom: 18 },
  textoVolver: { fontFamily: letras.media, fontSize: 15, color: colores.oscuro, marginLeft: 8 },
  antetitulo: { fontFamily: letras.negrita, fontSize: 12, letterSpacing: 1.2, color: colores.verde },
  titulo: { fontFamily: letras.titulo, fontSize: 28, color: colores.oscuro, marginTop: 6 },
  subtitulo: { fontFamily: letras.normal, fontSize: 15, color: colores.gris, marginTop: 4, marginBottom: 22 },
  etiqueta: { fontFamily: letras.media, fontSize: 14, color: colores.oscuro, marginBottom: 8 },
  seccion: { fontFamily: letras.subtitulo, fontSize: 18, color: colores.oscuro, marginTop: 14, marginBottom: 12 },
  fila: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  dosColumnas: { flexDirection: 'row', alignItems: 'flex-start' },
  selectorFecha: {
    height: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.arena,
    backgroundColor: colores.blanco,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectorError: { borderColor: colores.rojo, borderWidth: 1.5 },
  textoFecha: { fontFamily: letras.normal, fontSize: 15, color: colores.oscuro, flex: 1, marginRight: 6 },
  errorSuelto: { fontFamily: letras.media, fontSize: 13, color: colores.rojo, marginTop: 4, marginBottom: 8 },
  filaGasto: { flexDirection: 'row', alignItems: 'flex-start' },
  agregar: { fontFamily: letras.negrita, fontSize: 15, color: colores.verde },
  ayuda: { fontFamily: letras.normal, fontSize: 13.5, color: colores.gris, lineHeight: 19, marginBottom: 12 },
  cerrar: { fontFamily: letras.media, fontSize: 15, color: colores.rojo },
});
