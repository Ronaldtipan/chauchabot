// Historial de abonos de un cobro (diseño «AB3»): saldo, cada abono con su recibo y el estado de cuenta en PDF.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { borrarAbono, obtenerAbonos } from '../api';
import { useAtras } from '../componentes/navegacion';
import { Aviso, Boton } from '../componentes/ui';
import { dinero, fechaConDia, fechaCorta, mayuscula } from '../formato';
import { compartirPDF, formaDePago, htmlEstadoCuenta } from '../pdf';
import { colores, letras } from '../tema';

const ICONO_FORMA = { efectivo: 'cash-outline', transferencia: 'swap-horizontal', otro: 'card-outline' };

export default function HistorialAbonos({ cobroId, mensajeInicial, alVolver, alAbonar, alVerRecibo, alVencerSesion }) {
  const margen = useSafeAreaInsets();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState(mensajeInicial || '');
  const [refrescando, setRefrescando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useAtras(alVolver);

  const cargar = useCallback(
    async (esRefresco) => {
      if (esRefresco) setRefrescando(true);
      try {
        setDatos(await obtenerAbonos(cobroId));
        setError('');
      } catch (e) {
        if (e.estado === 401 || e.message === 'SIN_SESION') return alVencerSesion();
        setError(e.message);
      } finally {
        setRefrescando(false);
      }
    },
    [cobroId, alVencerSesion]
  );

  useEffect(() => {
    cargar(false);
  }, [cargar]);

  function confirmarBorrar(abono) {
    Alert.alert(
      'Borrar abono',
      `¿Borrar el abono de ${dinero(abono.monto)} del ${fechaCorta(abono.fecha)}? También se quita de tus ingresos. Úsalo solo si fue un error.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Sí, borrar',
          style: 'destructive',
          onPress: async () => {
            setOcupado(true);
            try {
              await borrarAbono(cobroId, abono.id);
              setMensaje(`Listo: borré el abono de ${dinero(abono.monto)}.`);
              await cargar(true);
            } catch (e) {
              if (e.estado === 401 || e.message === 'SIN_SESION') return alVencerSesion();
              Alert.alert('No se pudo borrar', e.message);
            } finally {
              setOcupado(false);
            }
          },
        },
      ]
    );
  }

  async function estadoDeCuenta() {
    setOcupado(true);
    try {
      await compartirPDF(htmlEstadoCuenta(datos), `Estado de cuenta ${datos.cobro.cliente}`, {
        titulo: `Estado de cuenta de ${datos.cobro.cliente}`,
      });
    } catch (e) {
      Alert.alert('No se pudo crear el PDF', e.message);
    } finally {
      setOcupado(false);
    }
  }

  const cobro = datos?.cobro;
  const abonos = datos?.abonos || [];
  const avance = cobro ? Math.min(100, Math.round((cobro.abonado / cobro.total) * 100)) : 0;
  const pagado = cobro && cobro.saldo <= 0;

  let contenido;
  if (error) {
    contenido = (
      <View style={estilos.centro}>
        <Ionicons name="cloud-offline-outline" size={44} color={colores.gris} />
        <Text style={estilos.error}>{error}</Text>
        <Boton titulo="Reintentar" onPress={() => cargar(false)} estilo={{ alignSelf: 'stretch', marginTop: 16 }} />
      </View>
    );
  } else if (!datos) {
    contenido = <ActivityIndicator size="large" color={colores.verde} style={{ marginTop: 60 }} />;
  } else {
    contenido = (
      <>
        <Text style={estilos.titulo} numberOfLines={1}>
          {cobro.cliente}
        </Text>
        <Text style={estilos.subtitulo}>
          {mayuscula(cobro.concepto)}
          {cobro.fecha_cobro && !pagado ? ` · cobrar el ${fechaConDia(cobro.fecha_cobro).toLowerCase()}` : ''}
        </Text>

        <Aviso texto={mensaje} tipo="info" />

        <View style={estilos.saldo}>
          <Text style={estilos.saldoEtiqueta}>{pagado ? 'Trabajo pagado completo' : 'Saldo pendiente'}</Text>
          <Text style={estilos.saldoValor}>{dinero(pagado ? cobro.total : cobro.saldo)}</Text>
          <View style={estilos.barra}>
            <View style={[estilos.relleno, { width: `${avance}%` }]} />
          </View>
          <View style={[estilos.filaEntre, { marginTop: 8 }]}>
            <Text style={estilos.saldoDetalle}>
              Abonado <Text style={{ fontFamily: letras.negrita, color: colores.blanco }}>{dinero(cobro.abonado)}</Text> de{' '}
              {dinero(cobro.total)}
            </Text>
            <Text style={estilos.saldoDetalle}>{avance} %</Text>
          </View>
        </View>

        <Text style={estilos.seccion}>Abonos ({abonos.length})</Text>
        <View style={estilos.lista}>
          {abonos.length === 0 ? (
            <Text style={estilos.vacio}>Todavía no hay abonos.</Text>
          ) : (
            abonos
              .slice()
              .reverse()
              .map((a, i) => (
                <Pressable
                  key={a.id}
                  onLongPress={() => confirmarBorrar(a)}
                  disabled={ocupado}
                  style={({ pressed }) => [estilos.fila, i > 0 && estilos.filaBorde, pressed && { opacity: 0.7 }]}
                >
                  <View style={estilos.icono}>
                    <Ionicons name={ICONO_FORMA[a.forma_pago] || 'card-outline'} size={20} color={colores.verde} />
                  </View>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={estilos.montoAbono}>+{dinero(a.monto)}</Text>
                    <Text style={estilos.detalleAbono} numberOfLines={1}>
                      {fechaCorta(a.fecha)} · {formaDePago(a.forma_pago)}
                      {a.nota ? ` · ${a.nota}` : ''}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => alVerRecibo({ cobroId, abonoId: a.id })}
                    style={({ pressed }) => [estilos.botonRecibo, pressed && { opacity: 0.6 }]}
                    accessibilityLabel={`Ver el recibo del abono de ${dinero(a.monto)}`}
                  >
                    <Ionicons name="document-text-outline" size={16} color={colores.verdeOscuro} />
                    <Text style={estilos.textoRecibo}>Recibo</Text>
                  </Pressable>
                </Pressable>
              ))
          )}
        </View>
        {abonos.length > 0 ? (
          <Text style={estilos.consejo}>Toca «Recibo» para mandárselo al cliente. Mantén presionado un abono para borrarlo.</Text>
        ) : null}

        <View style={estilos.botones}>
          <Boton
            titulo="Estado de cuenta"
            tipo="secundario"
            onPress={estadoDeCuenta}
            cargando={ocupado}
            estilo={{ flex: 1, marginRight: pagado ? 0 : 10 }}
          />
          {!pagado && (
            <Boton
              titulo="Registrar abono"
              onPress={() =>
                alAbonar({ id: cobro.id, cliente: cobro.cliente, concepto: cobro.concepto, monto: cobro.total, abonado: cobro.abonado, saldo: cobro.saldo })
              }
              estilo={{ flex: 1 }}
            />
          )}
        </View>
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colores.crema, paddingTop: margen.top }}>
      <ScrollView
        contentContainerStyle={estilos.contenido}
        refreshControl={<RefreshControl refreshing={refrescando} onRefresh={() => cargar(true)} colors={[colores.verde]} />}
      >
        <Pressable onPress={alVolver} style={estilos.volver} hitSlop={10}>
          <Ionicons name="arrow-back" size={20} color={colores.oscuro} />
          <Text style={estilos.textoVolver}>Cobros</Text>
        </Pressable>
        {contenido}
      </ScrollView>
    </View>
  );
}

const estilos = StyleSheet.create({
  contenido: { padding: 20, paddingTop: 16, paddingBottom: 32, flexGrow: 1 },
  volver: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginBottom: 10 },
  textoVolver: { fontFamily: letras.media, fontSize: 15, color: colores.oscuro, marginLeft: 8 },
  titulo: { fontFamily: letras.titulo, fontSize: 28, color: colores.oscuro },
  subtitulo: { fontFamily: letras.normal, fontSize: 14.5, color: colores.gris, marginTop: 2, marginBottom: 14 },
  saldo: { backgroundColor: colores.oscuro, borderRadius: 20, padding: 18, marginBottom: 16 },
  saldoEtiqueta: { fontFamily: letras.media, fontSize: 14, color: colores.verdeClaro },
  saldoValor: { fontFamily: letras.titulo, fontSize: 36, color: colores.blanco, marginTop: 2 },
  barra: { height: 8, borderRadius: 4, backgroundColor: '#2A4A50', marginTop: 10, overflow: 'hidden' },
  relleno: { height: 8, borderRadius: 4, backgroundColor: '#7FD1C2' },
  saldoDetalle: { fontFamily: letras.normal, fontSize: 13.5, color: colores.verdeClaro },
  filaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  seccion: { fontFamily: letras.subtitulo, fontSize: 17, color: colores.oscuro, marginBottom: 8 },
  lista: { backgroundColor: colores.blanco, borderRadius: 18, borderWidth: 1, borderColor: colores.arena, paddingHorizontal: 14 },
  fila: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  filaBorde: { borderTopWidth: 1, borderTopColor: colores.arena },
  icono: { width: 42, height: 42, borderRadius: 21, backgroundColor: colores.verdeClaro, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  montoAbono: { fontFamily: letras.negrita, fontSize: 16, color: colores.verdeOscuro },
  detalleAbono: { fontFamily: letras.normal, fontSize: 13, color: colores.gris, marginTop: 1 },
  botonRecibo: { flexDirection: 'row', alignItems: 'center', height: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: colores.verde },
  textoRecibo: { fontFamily: letras.negrita, fontSize: 14, color: colores.verdeOscuro, marginLeft: 6 },
  vacio: { fontFamily: letras.normal, fontSize: 14.5, color: colores.gris, paddingVertical: 18, textAlign: 'center' },
  consejo: { fontFamily: letras.normal, fontSize: 13, color: colores.gris, marginTop: 8, lineHeight: 18 },
  botones: { flexDirection: 'row', marginTop: 16 },
  centro: { alignItems: 'center', paddingVertical: 50 },
  error: { fontFamily: letras.media, fontSize: 15, color: colores.gris, textAlign: 'center', marginTop: 10 },
});
