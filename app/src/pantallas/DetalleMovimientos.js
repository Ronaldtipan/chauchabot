// Detalle de ingresos o gastos entre dos fechas (diseños B2, B3 y B4).
// Se abre desde el Resumen al tocar «Ingresos», «Gastos» o una categoría.
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { obtenerMovimientos } from '../api';
import Pantalla, { Tarjeta } from '../componentes/Pantalla';
import { Chip } from '../componentes/ui';
import { iconoCategoria } from '../componentes/iconos';
import { aISO, dinero, fechaConAno, fechaConDia, fechaCorta, hoyISO, mayuscula, rangoTexto, sumarDias } from '../formato';
import { colores, letras } from '../tema';

const RAPIDOS = [
  { id: 'hoy', titulo: 'Hoy', dias: 0 },
  { id: 'semana', titulo: 'Semana', dias: 6 },
  { id: 'mes', titulo: 'Mes', dias: 29 },
];

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export default function DetalleMovimientos({ tipo, categoria: categoriaInicial, desde, hasta, rapido, alVolver, alVencerSesion }) {
  const [rango, setRango] = useState({ desde, hasta, rapido });
  // categoría elegida dentro de esta pantalla (si vino desde «Todos», «atrás» vuelve a «Todos»)
  const [categoria, setCategoria] = useState(categoriaInicial || null);
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [refrescando, setRefrescando] = useState(false);
  const [error, setError] = useState('');

  const esGasto = tipo === 'gasto';
  const vieneDeTodos = esGasto && !categoriaInicial && !!categoria;

  const volver = useCallback(() => {
    if (vieneDeTodos) setCategoria(null);
    else alVolver();
  }, [vieneDeTodos, alVolver]);

  // Botón «atrás» de Android
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      volver();
      return true;
    });
    return () => sub.remove();
  }, [volver]);

  const cargar = useCallback(
    async (esRefresco) => {
      esRefresco ? setRefrescando(true) : setCargando(true);
      try {
        // Se piden todos los movimientos del tipo; la categoría se filtra aquí para tener los totales de cada una
        setDatos(await obtenerMovimientos({ desde: rango.desde, hasta: rango.hasta, tipo }));
        setError('');
      } catch (e) {
        if (e.estado === 401 || e.message === 'SIN_SESION') return alVencerSesion();
        setError(e.message);
      } finally {
        setCargando(false);
        setRefrescando(false);
      }
    },
    [rango.desde, rango.hasta, tipo, alVencerSesion]
  );

  useEffect(() => {
    cargar(false);
  }, [cargar]);

  function elegirRapido(r) {
    const hoy = hoyISO();
    setRango({ desde: sumarDias(hoy, -r.dias), hasta: hoy, rapido: r.id });
  }

  function elegirFecha(cual) {
    const actual = rango[cual];
    DateTimePickerAndroid.open({
      value: new Date(`${actual}T12:00:00`),
      mode: 'date',
      maximumDate: cual === 'desde' ? new Date(`${rango.hasta}T12:00:00`) : new Date(),
      minimumDate: cual === 'hasta' ? new Date(`${rango.desde}T12:00:00`) : undefined,
      onValueChange: (_evento, fecha) => {
        if (fecha) setRango((r) => ({ ...r, [cual]: aISO(fecha), rapido: null }));
      },
    });
  }

  // ---------- Cálculos ----------
  const movimientos = (datos?.movimientos || []).filter((m) => !categoria || m.categoria === categoria);
  const total = esGasto
    ? categoria
      ? movimientos.reduce((s, m) => s + m.monto, 0)
      : datos?.gastos || 0
    : datos?.ingresos || 0;
  const categorias = Object.entries(datos?.gastos_por_categoria || {}).sort((a, b) => b[1] - a[1]);
  const totalGastos = datos?.gastos || 0;
  const porcentaje = (monto) => (totalGastos ? Math.round((monto / totalGastos) * 100) : 0);
  const cuantos = (cat) => (datos?.movimientos || []).filter((m) => m.categoria === cat).length;

  const titulo = esGasto ? (categoria ? mayuscula(categoria) : 'Gastos') : 'Ingresos';
  let subtitulo = plural(movimientos.length, 'ingreso', 'ingresos');
  if (esGasto) {
    subtitulo = plural(movimientos.length, 'gasto', 'gastos');
    if (categoria) subtitulo += ` · ${porcentaje(total)} % de todo lo que gastaste`;
  }

  // Gastos de una categoría, agrupados por día
  const porDia = [];
  movimientos.forEach((m) => {
    const ultimo = porDia[porDia.length - 1];
    if (ultimo && ultimo.dia === m.dia) ultimo.lista.push(m);
    else porDia.push({ dia: m.dia, lista: [m] });
  });

  return (
    <Pantalla
      titulo={titulo}
      cargando={cargando && !datos}
      error={error}
      alRecargar={cargar}
      refrescando={refrescando}
      encima={
        <Pressable onPress={volver} style={estilos.volver} hitSlop={10}>
          <Ionicons name="arrow-back" size={20} color={colores.oscuro} />
          <Text style={estilos.textoVolver}>{vieneDeTodos ? 'Gastos' : 'Resumen'}</Text>
        </Pressable>
      }
      arriba={
        <View>
          <View style={estilos.fila}>
            {RAPIDOS.map((r) => (
              <Chip key={r.id} texto={r.titulo} activo={rango.rapido === r.id} onPress={() => elegirRapido(r)} />
            ))}
          </View>
          <View style={estilos.rango}>
            {['desde', 'hasta'].map((cual) => (
              <View key={cual} style={{ flex: 1 }}>
                <Text style={estilos.etiqueta}>{cual === 'desde' ? 'Desde' : 'Hasta'}</Text>
                <Pressable onPress={() => elegirFecha(cual)} style={estilos.campoFecha}>
                  <Text style={estilos.textoFecha}>{fechaConAno(rango[cual])}</Text>
                  <Ionicons name="calendar-outline" size={18} color={colores.verde} />
                </Pressable>
              </View>
            ))}
          </View>
          {esGasto && categorias.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
              <Chip texto="Todos" activo={!categoria} onPress={() => setCategoria(null)} />
              {categorias.map(([nombre]) => (
                <Chip key={nombre} texto={mayuscula(nombre)} activo={categoria === nombre} onPress={() => setCategoria(nombre)} />
              ))}
            </ScrollView>
          )}
        </View>
      }
    >
      {datos && (
        <>
          <View style={estilos.total}>
            <Text style={estilos.totalTitulo}>
              {titulo} {rangoTexto(rango.desde, rango.hasta)}
            </Text>
            <Text style={estilos.totalValor}>{dinero(total)}</Text>
            <Text style={estilos.totalSub}>{subtitulo}</Text>
          </View>

          {movimientos.length === 0 ? (
            <Tarjeta estilo={{ alignItems: 'center', paddingVertical: 26 }}>
              <Ionicons name="calendar-outline" size={34} color={colores.gris} />
              <Text style={estilos.vacio}>No hay {esGasto ? 'gastos' : 'ingresos'} en estas fechas.</Text>
            </Tarjeta>
          ) : esGasto && !categoria ? (
            // B2: gastos por categoría
            <Tarjeta>
              <Text style={estilos.seccion}>Por categoría</Text>
              {categorias.map(([nombre, monto]) => (
                <Pressable key={nombre} onPress={() => setCategoria(nombre)} style={estilos.filaCategoria}>
                  <Ionicons name={iconoCategoria(nombre)} size={18} color={colores.verde} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={estilos.nombre}>{mayuscula(nombre)}</Text>
                    <Text style={estilos.detalle}>
                      {plural(cuantos(nombre), 'gasto', 'gastos')} · {porcentaje(monto)} %
                    </Text>
                  </View>
                  <Text style={estilos.monto}>{dinero(monto)}</Text>
                  <Ionicons name="chevron-forward" size={18} color={colores.gris} />
                </Pressable>
              ))}
            </Tarjeta>
          ) : esGasto ? (
            // B3: gastos de una categoría, por día
            porDia.map((grupo) => (
              <Tarjeta key={grupo.dia} estilo={{ paddingVertical: 12 }}>
                <Text style={estilos.dia}>{fechaConDia(grupo.dia)}</Text>
                {grupo.lista.map((m) => (
                  <View key={m.id} style={estilos.filaMovimiento}>
                    <Text style={estilos.concepto} numberOfLines={1}>{m.concepto}</Text>
                    <Text style={[estilos.monto, { color: colores.rojo }]}>{dinero(m.monto)}</Text>
                  </View>
                ))}
              </Tarjeta>
            ))
          ) : (
            // B4: ingresos
            <Tarjeta estilo={{ paddingVertical: 6 }}>
              {movimientos.map((m, i) => (
                <View key={m.id} style={[estilos.filaIngreso, i > 0 && estilos.borde]}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={estilos.nombre} numberOfLines={1}>{m.concepto}</Text>
                    <Text style={estilos.detalle}>{fechaCorta(m.dia)} · {m.hora}</Text>
                  </View>
                  <Text style={[estilos.monto, { color: colores.verde }]}>+{dinero(m.monto)}</Text>
                </View>
              ))}
            </Tarjeta>
          )}
        </>
      )}
    </Pantalla>
  );
}

const estilos = StyleSheet.create({
  volver: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, alignSelf: 'flex-start' },
  textoVolver: { fontFamily: letras.media, fontSize: 15, color: colores.oscuro, marginLeft: 8 },
  fila: { flexDirection: 'row', flexWrap: 'wrap' },
  rango: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  etiqueta: { fontFamily: letras.media, fontSize: 12.5, color: colores.gris, marginBottom: 4 },
  campoFecha: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.arena,
    backgroundColor: colores.blanco,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  textoFecha: { fontFamily: letras.media, fontSize: 14.5, color: colores.oscuro },
  total: { backgroundColor: colores.oscuro, borderRadius: 20, padding: 18, marginBottom: 14 },
  totalTitulo: { fontFamily: letras.media, fontSize: 14, color: colores.verdeClaro },
  totalValor: { fontFamily: letras.titulo, fontSize: 36, color: colores.blanco, marginTop: 2 },
  totalSub: { fontFamily: letras.normal, fontSize: 13.5, color: colores.verdeClaro, marginTop: 2 },
  seccion: { fontFamily: letras.negrita, fontSize: 13.5, color: colores.verdeOscuro, marginBottom: 4 },
  filaCategoria: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: 1, borderTopColor: colores.crema },
  nombre: { fontFamily: letras.media, fontSize: 15, color: colores.oscuro },
  detalle: { fontFamily: letras.normal, fontSize: 12.5, color: colores.gris, marginTop: 1 },
  monto: { fontFamily: letras.negrita, fontSize: 15, color: colores.oscuro, marginHorizontal: 6 },
  dia: { fontFamily: letras.negrita, fontSize: 13.5, color: colores.verdeOscuro, marginBottom: 4 },
  filaMovimiento: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 9, borderTopWidth: 1, borderTopColor: colores.crema },
  concepto: { flex: 1, fontFamily: letras.normal, fontSize: 15, color: colores.oscuro, marginRight: 10 },
  filaIngreso: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  borde: { borderTopWidth: 1, borderTopColor: colores.crema },
  vacio: { fontFamily: letras.media, fontSize: 15, color: colores.gris, marginTop: 10 },
});
