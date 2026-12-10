// Pantalla Cotizar (diseño «Cotizaciones»): lista de cotizaciones y el detalle de cada una
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { obtenerCotizacion, obtenerCotizaciones } from '../api';
import Pantalla, { Tarjeta } from '../componentes/Pantalla';
import { Boton } from '../componentes/ui';
import { dinero, fechaCorta, numero } from '../formato';
import { compartirPDF, guardarPDF, htmlCotizacion, n3 } from '../pdf';
import { colores, letras } from '../tema';

function Detalle({ resumen, alVolver, alCorregir, alVencerSesion }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState('');

  useEffect(() => {
    obtenerCotizacion(resumen.numero)
      .then(setDatos)
      .catch((e) => {
        if (e.estado === 401 || e.message === 'SIN_SESION') return alVencerSesion();
        setError(e.message);
      });
  }, [resumen.numero, alVencerSesion]);

  // El PDF se arma en el celular con los datos de la cotización (no gasta mensajes del agente)
  async function hacerPDF(tipo) {
    if (!datos) return;
    setOcupado(tipo);
    try {
      const html = htmlCotizacion(datos);
      if (tipo === 'enviar') {
        await compartirPDF(html, `Cotizacion ${n3(datos.numero)} ${datos.cliente}`, {
          titulo: `Cotización para ${datos.cliente}`,
        });
      } else {
        await guardarPDF(html);
      }
    } catch (e) {
      Alert.alert('No se pudo crear el PDF', e.message);
    } finally {
      setOcupado('');
    }
  }

  return (
    <View>
      <Pressable onPress={alVolver} style={estilos.volver} hitSlop={10}>
        <Ionicons name="arrow-back" size={20} color={colores.oscuro} />
        <Text style={estilos.textoVolver}>Todas las cotizaciones</Text>
      </Pressable>

      <Tarjeta>
        <View style={estilos.filaEntre}>
          <Text style={estilos.numero}>N.º {n3(resumen.numero)}</Text>
          <Text style={estilos.tipo}>{resumen.tipo}</Text>
        </View>
        <Text style={estilos.trabajo}>{resumen.trabajo}</Text>
        <Text style={estilos.cliente}>Cliente: {resumen.cliente}</Text>

        {!datos && !error && <ActivityIndicator color={colores.verde} style={{ marginVertical: 24 }} />}
        {error ? <Text style={[estilos.cliente, { color: colores.rojo, marginTop: 12 }]}>{error}</Text> : null}

        {datos && (
          <>
            <View style={estilos.separador} />
            {datos.items.map((item, i) => (
              <View key={i} style={estilos.item}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={estilos.itemConcepto}>{item.concepto}</Text>
                  <Text style={estilos.itemCantidad}>
                    ({numero(item.cantidad)} {item.unidad}) × {dinero(item.precio)}
                  </Text>
                </View>
                <Text style={estilos.itemSubtotal}>{dinero(item.subtotal)}</Text>
              </View>
            ))}
            <View style={estilos.separador} />
            <View style={estilos.filaTotal}>
              <Text style={estilos.etiquetaTotal}>Materiales</Text>
              <Text style={estilos.valorTotal}>{dinero(datos.subtotal_materiales)}</Text>
            </View>
            {datos.mano_obra ? (
              <View style={estilos.filaTotal}>
                <Text style={estilos.etiquetaTotal}>Mano de obra</Text>
                <Text style={estilos.valorTotal}>{dinero(datos.mano_obra)}</Text>
              </View>
            ) : null}
            <View style={[estilos.filaTotal, estilos.filaGranTotal]}>
              <Text style={estilos.granTotalEtiqueta}>Total</Text>
              <Text style={estilos.granTotal}>{dinero(datos.total)}</Text>
            </View>
            <Text style={estilos.validez}>
              Emitida el {fechaCorta(datos.fecha_emision)} · válida hasta el {fechaCorta(datos.valida_hasta)}
            </Text>
          </>
        )}
      </Tarjeta>

      <View style={estilos.botones}>
        <Boton
          titulo="Enviar al cliente"
          tipo="secundario"
          onPress={() => hacerPDF('enviar')}
          cargando={ocupado === 'enviar'}
          deshabilitado={!datos || !!ocupado}
          estilo={{ flex: 1, marginRight: 10 }}
        />
        <Boton
          titulo="Descargar PDF"
          onPress={() => hacerPDF('guardar')}
          cargando={ocupado === 'guardar'}
          deshabilitado={!datos || !!ocupado}
          estilo={{ flex: 1 }}
        />
      </View>
      <Text style={estilos.ayudaPDF}>
        «Enviar al cliente» abre WhatsApp u otra app con el PDF. «Descargar PDF» abre la ventana de impresión: elige «Guardar como
        PDF».
      </Text>

      <View style={estilos.consejo}>
        <Text style={estilos.textoConsejo}>
          ¿Te equivocaste o te faltó algo? Díselo al agente: «cambia el cemento a 90 sacos» o «quita la mano de obra».
        </Text>
        <Pressable onPress={() => alCorregir(`En la cotización N.º ${n3(resumen.numero)}, `)} style={estilos.botonChat}>
          <Ionicons name="chatbubble-ellipses-outline" size={18} color={colores.verdeOscuro} />
          <Text style={estilos.textoBotonChat}>Corregir en el chat</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function Cotizaciones({ alCorregir, alVencerSesion }) {
  const [lista, setLista] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [refrescando, setRefrescando] = useState(false);
  const [error, setError] = useState('');
  const [abierta, setAbierta] = useState(null);

  const cargar = useCallback(
    async (esRefresco) => {
      esRefresco ? setRefrescando(true) : setCargando(true);
      try {
        const r = await obtenerCotizaciones();
        setLista(r.cotizaciones || []);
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

  return (
    <Pantalla titulo="Cotizaciones" cargando={cargando} error={error} alRecargar={cargar} refrescando={refrescando}>
      {abierta ? (
        <Detalle resumen={abierta} alVolver={() => setAbierta(null)} alCorregir={alCorregir} alVencerSesion={alVencerSesion} />
      ) : lista.length === 0 ? (
        <Tarjeta estilo={{ alignItems: 'center', paddingVertical: 28 }}>
          <Ionicons name="document-text-outline" size={40} color={colores.verde} />
          <Text style={estilos.vacioTitulo}>Aún no tienes cotizaciones</Text>
          <Text style={estilos.vacioTexto}>Pídele una al agente: «Hazme una cotización para la Sra. Andrade…»</Text>
        </Tarjeta>
      ) : (
        lista.map((c) => (
          <Pressable key={c.numero} onPress={() => setAbierta(c)}>
            {({ pressed }) => (
              <Tarjeta estilo={pressed && { opacity: 0.7 }}>
                <View style={estilos.filaEntre}>
                  <Text style={estilos.numero}>N.º {n3(c.numero)}</Text>
                  <Text style={estilos.tipo}>{c.tipo}</Text>
                </View>
                <View style={[estilos.filaEntre, { marginTop: 8, alignItems: 'flex-end' }]}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={estilos.trabajoLista} numberOfLines={2}>{c.trabajo}</Text>
                    <Text style={estilos.cliente}>Cliente: {c.cliente}</Text>
                    <Text style={estilos.validez}>Emitida el {fechaCorta(c.fecha_emision)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={estilos.totalLista}>{dinero(c.total)}</Text>
                    <Ionicons name="chevron-forward" size={18} color={colores.gris} />
                  </View>
                </View>
              </Tarjeta>
            )}
          </Pressable>
        ))
      )}
    </Pantalla>
  );
}

const estilos = StyleSheet.create({
  volver: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  textoVolver: { fontFamily: letras.media, fontSize: 15, color: colores.oscuro, marginLeft: 8 },
  filaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  numero: { fontFamily: letras.negrita, fontSize: 13, color: colores.blanco, backgroundColor: colores.oscuro, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, overflow: 'hidden' },
  tipo: { fontFamily: letras.media, fontSize: 12.5, color: colores.verdeOscuro, backgroundColor: colores.verdeClaro, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  trabajo: { fontFamily: letras.titulo, fontSize: 21, color: colores.oscuro, marginTop: 12 },
  trabajoLista: { fontFamily: letras.subtitulo, fontSize: 17, color: colores.oscuro },
  cliente: { fontFamily: letras.normal, fontSize: 14.5, color: colores.gris, marginTop: 2 },
  separador: { height: 1, backgroundColor: colores.arena, marginVertical: 12 },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  itemConcepto: { fontFamily: letras.media, fontSize: 15, color: colores.oscuro },
  itemCantidad: { fontFamily: letras.normal, fontSize: 13, color: colores.gris, marginTop: 1 },
  itemSubtotal: { fontFamily: letras.negrita, fontSize: 15, color: colores.oscuro },
  filaTotal: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  etiquetaTotal: { fontFamily: letras.normal, fontSize: 15, color: colores.gris },
  valorTotal: { fontFamily: letras.media, fontSize: 15, color: colores.oscuro },
  filaGranTotal: { marginTop: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: colores.arena },
  granTotalEtiqueta: { fontFamily: letras.subtitulo, fontSize: 18, color: colores.oscuro },
  granTotal: { fontFamily: letras.titulo, fontSize: 24, color: colores.verde },
  totalLista: { fontFamily: letras.titulo, fontSize: 20, color: colores.verde, marginBottom: 4 },
  validez: { fontFamily: letras.normal, fontSize: 12.5, color: colores.gris, marginTop: 8 },
  botones: { flexDirection: 'row', marginBottom: 8 },
  ayudaPDF: { fontFamily: letras.normal, fontSize: 12.5, color: colores.gris, lineHeight: 18, marginBottom: 14 },
  consejo: { backgroundColor: colores.ambar, borderRadius: 14, padding: 14 },
  textoConsejo: { fontFamily: letras.media, fontSize: 14, color: colores.ambarTexto, lineHeight: 20 },
  botonChat: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginTop: 10, backgroundColor: colores.blanco, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  textoBotonChat: { fontFamily: letras.negrita, fontSize: 14, color: colores.verdeOscuro, marginLeft: 6 },
  vacioTitulo: { fontFamily: letras.subtitulo, fontSize: 17, color: colores.oscuro, marginTop: 10 },
  vacioTexto: { fontFamily: letras.normal, fontSize: 14, color: colores.gris, textAlign: 'center', marginTop: 6, lineHeight: 20 },
});
