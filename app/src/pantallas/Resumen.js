// Pantalla Resumen (diseño «Resumen»): ganancia, meta de ahorro, gastos por categoría y últimos movimientos
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { obtenerResumen } from '../api';
import Pantalla, { Tarjeta } from '../componentes/Pantalla';
import { Chip } from '../componentes/ui';
import { iconoCategoria } from '../componentes/iconos';
import DetalleMovimientos from './DetalleMovimientos';
import { dinero, mayuscula, mesYAno } from '../formato';
import { colores, letras } from '../tema';

const PERIODOS = [
  { id: 'hoy', titulo: 'Hoy', ganancia: 'Ganancia de hoy', frase: 'Hoy' },
  { id: 'semana', titulo: 'Semana', ganancia: 'Ganancia de la semana', frase: 'Esta semana' },
  { id: 'mes', titulo: 'Mes', ganancia: 'Ganancia del mes', frase: 'Este mes' },
];

export default function Resumen({ alVencerSesion }) {
  const [datos, setDatos] = useState(null);
  const [periodo, setPeriodo] = useState('semana');
  const [cargando, setCargando] = useState(true);
  const [refrescando, setRefrescando] = useState(false);
  const [error, setError] = useState('');
  // { tipo: 'gasto' | 'ingreso', categoria } cuando se toca Ingresos, Gastos o una categoría
  const [detalle, setDetalle] = useState(null);

  const cargar = useCallback(
    async (esRefresco) => {
      esRefresco ? setRefrescando(true) : setCargando(true);
      try {
        setDatos(await obtenerResumen());
        setError('');
      } catch (e) {
        if (e.estado === 401 || e.message === 'SIN_SESION') return alVencerSesion();
        setError(e.message);
      } finally {
        setCargando(false);
        setRefrescando(false);
      }
    },
    [alVencerSesion]
  );

  useEffect(() => {
    cargar(false);
  }, [cargar]);

  const info = PERIODOS.find((p) => p.id === periodo);
  const balance = datos?.balances?.[periodo];
  const meta = datos?.meta;
  const categorias = Object.entries(balance?.gastos_por_categoria || {}).sort((a, b) => b[1] - a[1]);
  const mayorGasto = categorias.length ? categorias[0][1] : 0;

  let frase = `${info.frase} todavía no hay movimientos. Cuéntale al agente lo que ganas y gastas.`;
  if (balance && (balance.ingresos || balance.gastos)) {
    if (balance.ganancia > 0) frase = `${info.frase} ganaste más de lo que gastaste.`;
    else if (balance.ganancia < 0) frase = `${info.frase} gastaste más de lo que ganaste. Revisa tus gastos.`;
    else frase = `${info.frase} quedaste a mano: ganaste lo mismo que gastaste.`;
  }

  if (detalle && balance) {
    return (
      <DetalleMovimientos
        tipo={detalle.tipo}
        categoria={detalle.categoria}
        desde={balance.desde}
        hasta={balance.hasta}
        rapido={periodo}
        alVencerSesion={alVencerSesion}
        alVolver={() => {
          setDetalle(null);
          cargar(true);
        }}
      />
    );
  }

  return (
    <Pantalla
      titulo="Resumen"
      cargando={cargando}
      error={error}
      alRecargar={cargar}
      refrescando={refrescando}
      arriba={
        <View style={estilos.periodos}>
          {PERIODOS.map((p) => (
            <Chip key={p.id} texto={p.titulo} activo={periodo === p.id} onPress={() => setPeriodo(p.id)} />
          ))}
        </View>
      }
    >
      {balance && (
        <>
          {/* Ganancia */}
          <View style={estilos.ganancia}>
            <Text style={estilos.gananciaTitulo}>{info.ganancia}</Text>
            <Text style={[estilos.gananciaValor, balance.ganancia < 0 && { color: '#FFB4AB' }]}>{dinero(balance.ganancia)}</Text>
            <View style={estilos.dosColumnas}>
              {[
                { tipo: 'ingreso', titulo: 'Ingresos', valor: balance.ingresos },
                { tipo: 'gasto', titulo: 'Gastos', valor: balance.gastos },
              ].map((c, i) => (
                <Pressable
                  key={c.tipo}
                  onPress={() => setDetalle({ tipo: c.tipo, categoria: null })}
                  style={({ pressed }) => [estilos.cajaClara, i === 0 && { marginRight: 10 }, pressed && { opacity: 0.7 }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={estilos.etiquetaClara}>{c.titulo}</Text>
                    <Text style={estilos.valorClaro}>{dinero(c.valor)}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colores.verdeClaro} />
                </Pressable>
              ))}
            </View>
          </View>

          {/* Gastos fijos: solo en la vista Mes */}
          {periodo === 'mes' && <GastosFijos fijos={balance.gastos_fijos} />}

          {/* Meta de ahorro */}
          <Tarjeta>
            <View style={estilos.filaEntre}>
              <Text style={estilos.subtitulo}>Meta de ahorro</Text>
              {meta?.meta_fecha ? <Text style={estilos.chipFecha}>{mesYAno(meta.meta_fecha)}</Text> : null}
            </View>
            {meta ? (
              <>
                <Text style={estilos.metaValor}>
                  {dinero(meta.ahorrado)} <Text style={estilos.metaDe}>de {dinero(meta.meta)}</Text>
                </Text>
                <View style={estilos.barraFondo}>
                  <View style={[estilos.barraMeta, { width: `${Math.min(100, (meta.ahorrado / meta.meta) * 100)}%` }]} />
                </View>
                <Text style={estilos.nota}>
                  {meta.falta === 0
                    ? '¡Cumpliste tu meta! 🎉'
                    : meta.semanas_estimadas
                      ? `A este ritmo la cumples en unas ${meta.semanas_estimadas} semanas. Te faltan ${dinero(meta.falta)}.`
                      : `Te faltan ${dinero(meta.falta)}. Aparta un poco de cada ganancia para empezar a avanzar.`}
                </Text>
              </>
            ) : (
              <Text style={estilos.nota}>Aún no tienes una meta. Ponla tocando ⚙️ en el chat.</Text>
            )}
          </Tarjeta>

          {/* Gastos por categoría */}
          <Tarjeta>
            <Text style={[estilos.subtitulo, { marginBottom: 10 }]}>Gastos por categoría</Text>
            {categorias.length ? (
              categorias.map(([nombre, monto]) => (
                <Pressable
                  key={nombre}
                  onPress={() => setDetalle({ tipo: 'gasto', categoria: nombre })}
                  style={({ pressed }) => [{ marginBottom: 12 }, pressed && { opacity: 0.6 }]}
                >
                  <View style={estilos.filaEntre}>
                    <View style={estilos.filaIcono}>
                      <Ionicons name={iconoCategoria(nombre)} size={16} color={colores.verde} />
                      <Text style={estilos.categoria}>{mayuscula(nombre)}</Text>
                    </View>
                    <View style={estilos.filaIcono}>
                      <Text style={estilos.categoriaValor}>{dinero(monto)}</Text>
                      <Ionicons name="chevron-forward" size={16} color={colores.gris} style={{ marginLeft: 4 }} />
                    </View>
                  </View>
                  <View style={estilos.barraFondo}>
                    <View style={[estilos.barraCategoria, { width: `${(monto / mayorGasto) * 100}%` }]} />
                  </View>
                </Pressable>
              ))
            ) : (
              <Text style={estilos.nota}>Sin gastos en este periodo.</Text>
            )}
          </Tarjeta>

          <Text style={estilos.pista}>Toca Ingresos, Gastos o una categoría para ver el detalle.</Text>

          <View style={estilos.frase}>
            <Ionicons name="sparkles" size={16} color={colores.verdeOscuro} />
            <Text style={estilos.textoFrase}>{frase}</Text>
          </View>

          {/* Últimos movimientos */}
          {datos.movimientos?.length ? (
            <Tarjeta>
              <Text style={[estilos.subtitulo, { marginBottom: 6 }]}>Últimos movimientos</Text>
              {datos.movimientos.map((m) => {
                const ingreso = m.tipo === 'ingreso';
                return (
                  <View key={m.id} style={estilos.movimiento}>
                    <View style={[estilos.icono, { backgroundColor: ingreso ? colores.verdeClaro : colores.rojoClaro }]}>
                      <Ionicons name={ingreso ? 'arrow-down' : 'arrow-up'} size={16} color={ingreso ? colores.verde : colores.rojo} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={estilos.concepto} numberOfLines={1}>{m.concepto}</Text>
                      <Text style={estilos.detalle}>{mayuscula(m.categoria)} · {m.fecha}</Text>
                    </View>
                    <Text style={[estilos.monto, { color: ingreso ? colores.verde : colores.rojo }]}>
                      {ingreso ? '+' : '−'}{dinero(m.monto)}
                    </Text>
                  </View>
                );
              })}
            </Tarjeta>
          ) : null}
        </>
      )}
    </Pantalla>
  );
}

// ¿La ganancia de los últimos 30 días alcanza para los gastos fijos que el trabajador puso en Configuración?
function GastosFijos({ fijos }) {
  if (!fijos) {
    return (
      <Tarjeta>
        <Text style={estilos.subtitulo}>Gastos fijos del mes</Text>
        <Text style={estilos.nota}>
          Pon tus gastos fijos (arriendo, luz, comida…) tocando ⚙️ en el chat y aquí verás si lo que ganas te alcanza.
        </Text>
      </Tarjeta>
    );
  }
  const avance = fijos.total ? Math.min(100, (fijos.cubierto / fijos.total) * 100) : 0;
  const listo = fijos.falta === 0;
  return (
    <Tarjeta>
      <View style={estilos.filaEntre}>
        <Text style={estilos.subtitulo}>Gastos fijos del mes</Text>
        <Text style={[estilos.chipFecha, !listo && estilos.chipFalta]}>{listo ? 'Cubiertos' : `${Math.floor(avance)} %`}</Text>
      </View>
      <Text style={estilos.metaValor}>
        {dinero(fijos.cubierto)} <Text style={estilos.metaDe}>de {dinero(fijos.total)}</Text>
      </Text>
      <View style={estilos.barraFondo}>
        <View style={[estilos.barraMeta, { width: `${avance}%` }]} />
      </View>
      <Text style={estilos.detalleFijos} numberOfLines={2}>
        {fijos.detalle.map((g) => `${g.concepto} ${dinero(g.monto)}`).join(' · ')}
      </Text>
      <Text style={estilos.nota}>
        {listo
          ? `Tu ganancia del mes ya cubre tus gastos fijos. Te sobran ${dinero(fijos.sobra)}.`
          : `Para cubrir tus gastos fijos te faltan ${dinero(fijos.falta)} de ganancia este mes.`}
      </Text>
    </Tarjeta>
  );
}

const estilos = StyleSheet.create({
  detalleFijos: { fontFamily: letras.normal, fontSize: 13, color: colores.gris, marginTop: 8 },
  chipFalta: { color: '#8A5A12', backgroundColor: '#FCE9C8' },
  periodos: { flexDirection: 'row', marginBottom: 8 },
  ganancia: { backgroundColor: colores.oscuro, borderRadius: 20, padding: 18, marginBottom: 14 },
  gananciaTitulo: { fontFamily: letras.media, fontSize: 14, color: colores.verdeClaro },
  gananciaValor: { fontFamily: letras.titulo, fontSize: 38, color: colores.blanco, marginTop: 2, marginBottom: 14 },
  dosColumnas: { flexDirection: 'row' },
  cajaClara: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#1C3A40', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12 },
  pista: { fontFamily: letras.normal, fontSize: 13, color: colores.gris, textAlign: 'center', marginTop: -4, marginBottom: 12 },
  etiquetaClara: { fontFamily: letras.normal, fontSize: 13, color: colores.verdeClaro },
  valorClaro: { fontFamily: letras.negrita, fontSize: 18, color: colores.blanco, marginTop: 2 },
  filaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  filaIcono: { flexDirection: 'row', alignItems: 'center' },
  subtitulo: { fontFamily: letras.subtitulo, fontSize: 17, color: colores.oscuro },
  chipFecha: { fontFamily: letras.media, fontSize: 12, color: colores.verdeOscuro, backgroundColor: colores.verdeClaro, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  metaValor: { fontFamily: letras.titulo, fontSize: 26, color: colores.oscuro, marginTop: 8 },
  metaDe: { fontFamily: letras.normal, fontSize: 15, color: colores.gris },
  barraFondo: { height: 10, backgroundColor: colores.arena, borderRadius: 5, marginTop: 8, overflow: 'hidden' },
  barraMeta: { height: 10, backgroundColor: colores.verde, borderRadius: 5 },
  barraCategoria: { height: 10, backgroundColor: '#E8A33D', borderRadius: 5 },
  nota: { fontFamily: letras.normal, fontSize: 14, color: colores.gris, marginTop: 10, lineHeight: 20 },
  categoria: { fontFamily: letras.media, fontSize: 15, color: colores.oscuro, marginLeft: 8 },
  categoriaValor: { fontFamily: letras.negrita, fontSize: 15, color: colores.oscuro },
  frase: { flexDirection: 'row', alignItems: 'center', backgroundColor: colores.verdeClaro, borderRadius: 14, padding: 12, marginBottom: 14 },
  textoFrase: { flex: 1, fontFamily: letras.media, fontSize: 14, color: colores.verdeOscuro, marginLeft: 8, lineHeight: 20 },
  movimiento: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: colores.crema },
  icono: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  concepto: { fontFamily: letras.media, fontSize: 15, color: colores.oscuro },
  detalle: { fontFamily: letras.normal, fontSize: 12.5, color: colores.gris, marginTop: 1 },
  monto: { fontFamily: letras.negrita, fontSize: 15, marginLeft: 8 },
});
