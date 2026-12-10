// Recibo de un abono (diseño «AB5»): vista previa con el mismo diseño del PDF y botones para compartirlo o guardarlo.
// Se abre encima de cualquier pestaña: desde el historial de abonos o desde el chat («Ver recibo»).
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { obtenerRecibo } from '../api';
import { useAtras } from '../componentes/navegacion';
import { Boton } from '../componentes/ui';
import { dinero, fechaLarga, mayuscula } from '../formato';
import { montoEnLetras } from '../letras';
import { A5, avance, compartirPDF, formaDePago, guardarPDF, htmlRecibo, iniciales, lineaTrabajador, n3 } from '../pdf';
import { colores, letras } from '../tema';

function Dato({ etiqueta, valor }) {
  return (
    <View style={estilos.dato}>
      <Text style={estilos.etiqueta}>{etiqueta}</Text>
      <Text style={estilos.datoValor}>{valor}</Text>
    </View>
  );
}

function Cifra({ etiqueta, valor, fuerte }) {
  return (
    <View style={[estilos.cifra, fuerte && estilos.cifraFuerte]}>
      <Text style={[estilos.etiqueta, fuerte && { color: '#7FD1C2' }]}>{etiqueta}</Text>
      <Text style={[estilos.cifraValor, fuerte && { color: colores.blanco }]}>{valor}</Text>
    </View>
  );
}

export default function Recibo({ cobroId, abonoId, alCerrar, alVencerSesion }) {
  const margen = useSafeAreaInsets();
  const [recibo, setRecibo] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState('');

  useAtras(alCerrar);

  useEffect(() => {
    obtenerRecibo(cobroId, abonoId)
      .then(setRecibo)
      .catch((e) => {
        if (e.estado === 401 || e.message === 'SIN_SESION') return alVencerSesion();
        setError(e.message);
      });
  }, [cobroId, abonoId, alVencerSesion]);

  async function hacer(accion, tipo) {
    setOcupado(tipo);
    try {
      await accion();
    } catch (e) {
      Alert.alert('No se pudo crear el PDF', e.message);
    } finally {
      setOcupado('');
    }
  }

  const compartir = () =>
    hacer(
      () =>
        compartirPDF(htmlRecibo(recibo), `Recibo ${n3(recibo.numero)} ${recibo.cliente}`, {
          tamano: A5,
          titulo: `Recibo para ${recibo.cliente}`,
        }),
      'compartir'
    );
  const guardar = () => hacer(() => guardarPDF(htmlRecibo(recibo), A5), 'guardar');

  let contenido;
  if (error) {
    contenido = <Text style={estilos.error}>{error}</Text>;
  } else if (!recibo) {
    contenido = <ActivityIndicator size="large" color={colores.verde} style={{ marginTop: 60 }} />;
  } else {
    const porcentaje = avance(recibo.abonado_hasta, recibo.total);
    const linea = lineaTrabajador(recibo.trabajador);
    contenido = (
      <>
        <Text style={estilos.subtitulo}>Así le llega el PDF a {recibo.cliente}.</Text>
        <View style={estilos.papel}>
          {/* Banda oscura con los datos del trabajador */}
          <View style={estilos.banda}>
            <View style={estilos.inicial}>
              <Text style={estilos.textoInicial}>{iniciales(recibo.trabajador?.nombre)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={estilos.nombre} numberOfLines={1}>
                {recibo.trabajador?.nombre}
              </Text>
              {linea ? (
                <Text style={estilos.linea} numberOfLines={1}>
                  {linea}
                </Text>
              ) : null}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={estilos.tipo}>RECIBO DE ABONO</Text>
              <Text style={estilos.numero}>N.º {n3(recibo.numero)}</Text>
            </View>
          </View>

          <View style={[estilos.filaEntre, { marginTop: 14 }]}>
            <View style={{ flex: 1 }}>
              <Text style={estilos.etiqueta}>RECIBÍ DE</Text>
              <Text style={estilos.cliente}>{recibo.cliente}</Text>
            </View>
            {recibo.saldo <= 0 ? <Text style={estilos.sello}>PAGADO</Text> : null}
          </View>

          <View style={estilos.cantidad}>
            <Text style={[estilos.etiqueta, { color: colores.verdeOscuro }]}>LA CANTIDAD DE</Text>
            <Text style={estilos.monto}>{dinero(recibo.monto)}</Text>
            <Text style={estilos.enLetras}>Son: {montoEnLetras(recibo.monto)}</Text>
          </View>

          <View style={estilos.rejilla}>
            <Dato etiqueta="POR EL TRABAJO" valor={mayuscula(recibo.concepto)} />
            <Dato etiqueta="FECHA" valor={fechaLarga(recibo.fecha)} />
            <Dato etiqueta="FORMA DE PAGO" valor={formaDePago(recibo.forma_pago)} />
            {recibo.nota ? <Dato etiqueta="NOTA" valor={mayuscula(recibo.nota)} /> : null}
          </View>

          <View style={estilos.caja}>
            <View style={estilos.filaEntre}>
              <Text style={estilos.etiqueta}>AVANCE DEL PAGO</Text>
              <Text style={estilos.porcentaje}>{porcentaje} %</Text>
            </View>
            <View style={estilos.barra}>
              <View style={[estilos.relleno, { width: `${porcentaje}%` }]} />
            </View>
            <View style={estilos.cifras}>
              <Cifra etiqueta="TOTAL" valor={dinero(recibo.total)} />
              <Cifra etiqueta="ABONADO" valor={dinero(recibo.abonado_hasta)} />
              <Cifra etiqueta="SALDO" valor={dinero(recibo.saldo)} fuerte />
            </View>
          </View>

          <View style={estilos.firmas}>
            <View style={{ flex: 1, marginRight: 18 }}>
              <View style={estilos.raya} />
              <Text style={estilos.pie}>Recibí conforme</Text>
              <Text style={estilos.firmaNombre} numberOfLines={1}>
                {recibo.trabajador?.nombre}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={estilos.raya} />
              <Text style={estilos.pie}>Entregué conforme</Text>
              <Text style={estilos.firmaNombre} numberOfLines={1}>
                {recibo.cliente}
              </Text>
            </View>
          </View>
          <View style={[estilos.filaEntre, estilos.lineaPie]}>
            <Text style={estilos.pie}>Hecho con ChauchaBot</Text>
            <Text style={estilos.pie}>{fechaLarga(recibo.fecha)}</Text>
          </View>
        </View>

        <Boton titulo="Compartir por WhatsApp" onPress={compartir} cargando={ocupado === 'compartir'} deshabilitado={!!ocupado} />
        <Boton
          titulo="Guardar PDF"
          tipo="secundario"
          onPress={guardar}
          cargando={ocupado === 'guardar'}
          deshabilitado={!!ocupado}
          estilo={{ marginTop: 10 }}
        />
        <Text style={estilos.consejo}>
          «Compartir» abre WhatsApp u otra app: tú eliges al cliente y lo envías. «Guardar PDF» abre la ventana de impresión:
          elige «Guardar como PDF».
        </Text>
      </>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colores.crema, paddingTop: margen.top }]}>
      <ScrollView contentContainerStyle={[estilos.contenido, { paddingBottom: 24 + margen.bottom }]}>
        <Pressable onPress={alCerrar} style={estilos.volver} hitSlop={10}>
          <Ionicons name="arrow-back" size={20} color={colores.oscuro} />
          <Text style={estilos.textoVolver}>Volver</Text>
        </Pressable>
        <Text style={estilos.titulo}>Recibo para el cliente</Text>
        {contenido}
      </ScrollView>
    </View>
  );
}

const estilos = StyleSheet.create({
  contenido: { padding: 20, paddingTop: 16 },
  volver: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginBottom: 10 },
  textoVolver: { fontFamily: letras.media, fontSize: 15, color: colores.oscuro, marginLeft: 8 },
  titulo: { fontFamily: letras.titulo, fontSize: 28, color: colores.oscuro },
  subtitulo: { fontFamily: letras.normal, fontSize: 14.5, color: colores.gris, marginTop: 2, marginBottom: 14 },
  error: { fontFamily: letras.media, fontSize: 15, color: colores.rojo, marginTop: 20 },
  papel: { backgroundColor: colores.blanco, borderRadius: 16, borderWidth: 1, borderColor: colores.arena, padding: 14, marginBottom: 16, elevation: 2 },
  filaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  banda: { flexDirection: 'row', alignItems: 'center', backgroundColor: colores.oscuro, borderRadius: 12, padding: 12 },
  inicial: { width: 36, height: 36, borderRadius: 18, backgroundColor: colores.verde, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  textoInicial: { fontFamily: letras.titulo, fontSize: 14, color: colores.blanco },
  nombre: { fontFamily: letras.titulo, fontSize: 16, color: colores.blanco },
  linea: { fontFamily: letras.normal, fontSize: 11.5, color: '#BFD8D5' },
  tipo: { fontFamily: letras.negrita, fontSize: 8.5, letterSpacing: 1.4, color: '#7FD1C2' },
  numero: { fontFamily: letras.titulo, fontSize: 17, color: colores.blanco },
  etiqueta: { fontFamily: letras.negrita, fontSize: 9.5, letterSpacing: 1.1, color: colores.gris },
  cliente: { fontFamily: letras.titulo, fontSize: 18, color: colores.oscuro, marginTop: 2 },
  sello: { fontFamily: letras.negrita, fontSize: 12, letterSpacing: 2, color: colores.verdeOscuro, borderWidth: 2, borderColor: colores.verde, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, transform: [{ rotate: '-4deg' }] },
  cantidad: { backgroundColor: colores.verdeClaro, borderRadius: 12, padding: 12, marginTop: 12 },
  monto: { fontFamily: letras.titulo, fontSize: 30, color: colores.oscuro, marginTop: 2 },
  enLetras: { fontFamily: letras.normal, fontSize: 12.5, color: colores.verdeOscuro, marginTop: 2 },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 },
  dato: { width: '50%', paddingRight: 8, marginTop: 6 },
  datoValor: { fontFamily: letras.negrita, fontSize: 13.5, color: colores.oscuro, marginTop: 1 },
  caja: { backgroundColor: colores.crema, borderRadius: 12, padding: 12, marginTop: 14 },
  porcentaje: { fontFamily: letras.negrita, fontSize: 13, color: colores.oscuro },
  barra: { height: 8, borderRadius: 4, backgroundColor: colores.arena, marginVertical: 8, overflow: 'hidden' },
  relleno: { height: 8, borderRadius: 4, backgroundColor: colores.verde },
  cifras: { flexDirection: 'row', gap: 6 },
  cifra: { flex: 1, backgroundColor: colores.blanco, borderRadius: 10, borderWidth: 1, borderColor: colores.arena, padding: 8 },
  cifraFuerte: { backgroundColor: colores.oscuro, borderColor: colores.oscuro },
  cifraValor: { fontFamily: letras.titulo, fontSize: 14, color: colores.oscuro, marginTop: 2 },
  firmas: { flexDirection: 'row', marginTop: 26 },
  raya: { height: 1, backgroundColor: colores.oscuro, marginBottom: 4 },
  firmaNombre: { fontFamily: letras.negrita, fontSize: 12, color: colores.oscuro },
  lineaPie: { borderTopWidth: 1, borderTopColor: colores.arena, marginTop: 14, paddingTop: 8 },
  pie: { fontFamily: letras.normal, fontSize: 11, color: colores.gris },
  consejo: { fontFamily: letras.normal, fontSize: 13, color: colores.gris, marginTop: 12, lineHeight: 18 },
});
