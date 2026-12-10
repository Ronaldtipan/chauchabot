// Chat con el agente (diseño «Chat»): texto, foto de recibos y notas de voz
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import {
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { enviarArchivo, enviarMensaje, obtenerUso } from '../api';
import TextoAgente from '../componentes/TextoAgente';
import { useEspacioTeclado } from '../componentes/teclado';
import { colores, letras } from '../tema';

// Notas de voz en AAC: formato liviano que Gemini entiende
const OPCIONES_AUDIO = {
  extension: '.aac',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 64000,
  android: { extension: '.aac', outputFormat: 'aac_adts', audioEncoder: 'aac', sampleRate: 16000 },
  ios: { extension: '.m4a', outputFormat: 'aac ', audioQuality: 96, sampleRate: 16000 },
  web: {},
};

// Los botones «Sí / No» solo aparecen cuando el agente pide confirmar algo,
// no en preguntas abiertas como «¿Te puedo ayudar con algo más?» o «¿Cuánto cobraste?»
function pideConfirmacion(texto = '') {
  const pregunta = texto.slice(texto.lastIndexOf('¿')).toLowerCase();
  if (!texto.includes('¿')) return false;
  if (/algo más|en qué más|qué más|ayudar|ayudo|otro movimiento|otra cosa/.test(pregunta)) return false;
  if (/,[^,]*\bo\b/.test(pregunta)) return false; // varias opciones: «ver, modificar o crear»
  if (/^¿\s*(qué|cuál|cuáles|cuánto|cuánta|cuántos|cuántas|cuándo|dónde|quién|quiénes|cómo|para qué|por qué|a quién)\b/.test(pregunta)) return false;
  return true;
}

let siguienteId = 1;
const nuevoId = () => String(siguienteId++);
const minutos = (seg) => `${Math.floor(seg / 60)}:${String(Math.floor(seg % 60)).padStart(2, '0')}`;

// Botones «Ver recibo» de los abonos que el agente registró en esa respuesta
function BotonesRecibo({ recibos, alVerRecibo }) {
  if (!recibos?.length) return null;
  return (
    <View style={estilos.recibos}>
      {recibos.map((r) => (
        <Pressable
          key={r.abono_id}
          onPress={() => alVerRecibo({ cobroId: r.cobro_id, abonoId: r.abono_id })}
          style={({ pressed }) => [estilos.botonRecibo, pressed && { opacity: 0.7 }]}
          accessibilityLabel={`Ver el recibo de ${r.cliente}`}
        >
          <Ionicons name="document-text-outline" size={16} color={colores.blanco} />
          <Text style={estilos.textoBotonRecibo}>
            Ver recibo{recibos.length > 1 ? ` de ${r.cliente}` : ''}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function Burbuja({ item, alVerRecibo }) {
  if (item.de === 'aviso') {
    return (
      <View style={estilos.aviso}>
        <Ionicons name="alert-circle" size={18} color={colores.ambarTexto} />
        <Text style={estilos.textoAviso}>{item.texto}</Text>
      </View>
    );
  }
  const mio = item.de === 'yo';
  return (
    <View style={[estilos.burbuja, mio ? estilos.burbujaMia : estilos.burbujaAgente]}>
      {item.imagen ? <Image source={{ uri: item.imagen }} style={estilos.foto} /> : null}
      {item.audio ? (
        <View style={estilos.audio}>
          <Ionicons name="mic" size={18} color={colores.blanco} />
          <View style={estilos.ondas} />
          <Text style={estilos.textoMio}>{minutos(item.audio)}</Text>
        </View>
      ) : null}
      {item.texto ? (
        mio ? <Text style={estilos.textoMio}>{item.texto}</Text> : <TextoAgente texto={item.texto} />
      ) : null}
      {!mio ? <BotonesRecibo recibos={item.recibos} alVerRecibo={alVerRecibo} /> : null}
    </View>
  );
}

export default function Chat({ perfil, alAbrirConfiguracion, alVencerSesion, borrador, alUsarBorrador, alVerRecibo, alResponder }) {
  const margen = useSafeAreaInsets();
  const teclado = useEspacioTeclado();
  const [mensajes, setMensajes] = useState([
    {
      id: nuevoId(),
      de: 'agente',
      texto: `¡Hola, ${perfil?.nombre || 'amigo'}! Cuéntame qué ganaste o gastaste hoy, quién te debe, o pídeme una cotización. También puedes mandarme la **foto de un recibo** o una **nota de voz**.`,
    },
  ]);
  const [texto, setTexto] = useState('');
  const [esperando, setEsperando] = useState(false);
  const [quedan, setQuedan] = useState(null);
  const grabadora = useAudioRecorder(OPCIONES_AUDIO);
  const estadoGrabadora = useAudioRecorderState(grabadora, 250);
  const [grabando, setGrabando] = useState(false);
  const lista = useRef(null);
  const entrada = useRef(null);

  // Texto que llega desde otra pantalla (por ejemplo, «Corregir en el chat» de una cotización)
  useEffect(() => {
    if (!borrador) return;
    setTexto(borrador);
    alUsarBorrador?.();
    setTimeout(() => entrada.current?.focus(), 300);
  }, [borrador, alUsarBorrador]);

  useEffect(() => {
    obtenerUso()
      .then((u) => setQuedan(u.quedan))
      .catch(() => {});
  }, []);

  const agregar = (mensaje) => setMensajes((anteriores) => [...anteriores, { id: nuevoId(), ...mensaje }]);

  // Envía al servidor y muestra la respuesta del agente
  async function conversar(pedido) {
    setEsperando(true);
    try {
      const r = await pedido();
      agregar({ de: 'agente', texto: r.respuesta, recibos: r.recibos || [] });
      if (typeof r.quedan === 'number') setQuedan(r.quedan);
      alResponder?.(); // por ejemplo, para actualizar los recordatorios de cobro
    } catch (e) {
      if (e.estado === 401 || e.message === 'SIN_SESION') return alVencerSesion();
      if (e.estado === 429) setQuedan(0);
      agregar({ de: 'aviso', texto: e.message });
    } finally {
      setEsperando(false);
    }
  }

  function enviarTexto(contenido = texto) {
    const limpio = contenido.trim();
    if (!limpio || esperando) return;
    setTexto('');
    agregar({ de: 'yo', texto: limpio });
    conversar(() => enviarMensaje(limpio));
  }

  async function elegirFoto(origen) {
    let resultado;
    if (origen === 'camara') {
      const permiso = await ImagePicker.requestCameraPermissionsAsync();
      if (!permiso.granted) return Alert.alert('Sin permiso', 'Necesito la cámara para tomar la foto del recibo.');
      resultado = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6 });
    } else {
      resultado = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    }
    if (resultado.canceled) return;
    const foto = resultado.assets[0];
    const acompanante = texto.trim();
    setTexto('');
    agregar({ de: 'yo', imagen: foto.uri, texto: acompanante });
    conversar(() =>
      enviarArchivo(
        { uri: foto.uri, nombre: foto.fileName || 'recibo.jpg', tipo: foto.mimeType || 'image/jpeg' },
        acompanante
      )
    );
  }

  function preguntarFoto() {
    if (esperando) return;
    Alert.alert('Foto de un recibo', '¿De dónde la tomo?', [
      { text: 'Cámara', onPress: () => elegirFoto('camara') },
      { text: 'Galería', onPress: () => elegirFoto('galeria') },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  }

  async function empezarGrabacion() {
    if (esperando) return;
    const permiso = await requestRecordingPermissionsAsync();
    if (!permiso.granted) return Alert.alert('Sin permiso', 'Necesito el micrófono para grabar tu nota de voz.');
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await grabadora.prepareToRecordAsync();
    grabadora.record();
    setGrabando(true);
  }

  async function terminarGrabacion(enviar) {
    const segundos = (estadoGrabadora.durationMillis || 0) / 1000;
    await grabadora.stop();
    setGrabando(false);
    await setAudioModeAsync({ allowsRecording: false });
    const uri = grabadora.uri;
    if (!enviar || !uri) return;
    if (segundos < 1) return Alert.alert('Muy corto', 'Mantén la grabación al menos un segundo.');
    agregar({ de: 'yo', audio: segundos });
    conversar(() => enviarArchivo({ uri, nombre: 'nota_de_voz.aac', tipo: 'audio/aac' }));
  }

  const ultimo = mensajes[mensajes.length - 1];
  const mostrarRespuestasRapidas = !esperando && !grabando && ultimo?.de === 'agente' && mensajes.length > 1 && pideConfirmacion(ultimo.texto);

  return (
    <View style={{ flex: 1, backgroundColor: colores.crema }}>
      {/* Encabezado */}
      <View style={[estilos.encabezado, { paddingTop: margen.top + 10 }]}>
        <View style={estilos.avatar}>
          <Text style={estilos.letraAvatar}>C</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={estilos.nombre}>ChauchaBot</Text>
          <Text style={estilos.estado}>
            {esperando ? 'Escribiendo…' : quedan === null ? 'Tu asistente financiero' : `Te quedan ${quedan} mensajes hoy`}
          </Text>
        </View>
        <Pressable onPress={alAbrirConfiguracion} hitSlop={12}>
          <Ionicons name="settings-outline" size={24} color={colores.blanco} />
        </Pressable>
      </View>

      {/* Conversación: lista invertida, así lo más nuevo queda siempre abajo y a la vista */}
      <FlatList
        ref={lista}
        inverted
        data={[...mensajes].reverse()}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => <Burbuja item={item} alVerRecibo={alVerRecibo} />}
        contentContainerStyle={{ padding: 16 }}
        ListHeaderComponent={
          esperando ? (
            <View style={[estilos.burbuja, estilos.burbujaAgente, { flexDirection: 'row', alignItems: 'center' }]}>
              <ActivityIndicator size="small" color={colores.verde} />
              <Text style={estilos.textoEspera}>  Pensando…</Text>
            </View>
          ) : null
        }
        ListFooterComponent={<Text style={estilos.dia}>Hoy</Text>}
        keyboardShouldPersistTaps="handled"
      />

      {/* Respuestas rápidas cuando el agente pregunta algo */}
      {mostrarRespuestasRapidas && (
        <View style={estilos.rapidas}>
          {['Sí', 'No'].map((r) => (
            <Pressable key={r} onPress={() => enviarTexto(r)} style={estilos.rapida}>
              <Text style={estilos.textoRapida}>{r}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Barra para escribir */}
      <View style={[estilos.barra, { paddingBottom: teclado ? teclado + 8 : 8 }]}>
        {grabando ? (
          <>
            <Pressable onPress={() => terminarGrabacion(false)} style={estilos.botonIcono} hitSlop={8}>
              <Ionicons name="trash-outline" size={24} color={colores.rojo} />
            </Pressable>
            <View style={estilos.grabando}>
              <View style={estilos.puntoRojo} />
              <Text style={estilos.textoGrabando}>Grabando… {minutos((estadoGrabadora.durationMillis || 0) / 1000)}</Text>
            </View>
            <Pressable onPress={() => terminarGrabacion(true)} style={estilos.botonEnviar}>
              <Ionicons name="send" size={20} color={colores.blanco} />
            </Pressable>
          </>
        ) : (
          <>
            <Pressable onPress={preguntarFoto} style={estilos.botonIcono} hitSlop={8}>
              <Ionicons name="camera-outline" size={26} color={colores.verde} />
            </Pressable>
            <TextInput
              ref={entrada}
              style={estilos.entrada}
              value={texto}
              onChangeText={setTexto}
              placeholder="Mensaje"
              placeholderTextColor={colores.gris}
              multiline
            />
            {texto.trim() ? (
              <Pressable onPress={() => enviarTexto()} style={[estilos.botonEnviar, esperando && { opacity: 0.5 }]} disabled={esperando}>
                <Ionicons name="send" size={20} color={colores.blanco} />
              </Pressable>
            ) : (
              <Pressable onPress={empezarGrabacion} style={[estilos.botonEnviar, esperando && { opacity: 0.5 }]} disabled={esperando}>
                <Ionicons name="mic" size={22} color={colores.blanco} />
              </Pressable>
            )}
          </>
        )}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  encabezado: { backgroundColor: colores.oscuro, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 14 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colores.verde, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  letraAvatar: { fontFamily: letras.titulo, fontSize: 20, color: colores.blanco },
  nombre: { fontFamily: letras.titulo, fontSize: 19, color: colores.blanco },
  estado: { fontFamily: letras.normal, fontSize: 13, color: colores.verdeClaro, marginTop: 1 },
  dia: { alignSelf: 'center', fontFamily: letras.media, fontSize: 12, color: colores.gris, backgroundColor: colores.arena, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 10, marginBottom: 12, overflow: 'hidden' },
  burbuja: { maxWidth: '84%', borderRadius: 18, paddingVertical: 10, paddingHorizontal: 14, marginBottom: 10 },
  burbujaMia: { alignSelf: 'flex-end', backgroundColor: colores.verde, borderBottomRightRadius: 4 },
  burbujaAgente: { alignSelf: 'flex-start', backgroundColor: colores.blanco, borderBottomLeftRadius: 4 },
  recibos: { marginTop: 10, gap: 8 },
  botonRecibo: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colores.oscuro },
  textoBotonRecibo: { fontFamily: letras.negrita, fontSize: 14, color: colores.blanco, marginLeft: 8 },
  textoMio: { fontFamily: letras.normal, fontSize: 15.5, lineHeight: 22, color: colores.blanco },
  textoEspera: { fontFamily: letras.normal, fontSize: 14, color: colores.gris },
  foto: { width: 200, height: 200, borderRadius: 12, marginBottom: 6 },
  audio: { flexDirection: 'row', alignItems: 'center', minWidth: 150 },
  ondas: { flex: 1, height: 3, backgroundColor: colores.verdeClaro, marginHorizontal: 10, borderRadius: 2 },
  aviso: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: colores.ambar, borderRadius: 12, padding: 12, marginBottom: 10 },
  textoAviso: { flex: 1, fontFamily: letras.media, fontSize: 14, lineHeight: 20, color: colores.ambarTexto, marginLeft: 8 },
  rapidas: { flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 6 },
  rapida: { borderWidth: 1.5, borderColor: colores.verde, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 7, marginRight: 8, backgroundColor: colores.blanco },
  textoRapida: { fontFamily: letras.negrita, fontSize: 14, color: colores.verdeOscuro },
  barra: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 10, paddingTop: 8, backgroundColor: colores.blanco, borderTopWidth: 1, borderTopColor: colores.arena },
  botonIcono: { width: 44, height: 46, alignItems: 'center', justifyContent: 'center' },
  entrada: { flex: 1, minHeight: 46, maxHeight: 120, backgroundColor: colores.crema, borderRadius: 23, paddingHorizontal: 16, paddingVertical: 11, fontFamily: letras.normal, fontSize: 16, color: colores.oscuro, marginHorizontal: 4 },
  botonEnviar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colores.verde, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  grabando: { flex: 1, height: 46, flexDirection: 'row', alignItems: 'center', backgroundColor: colores.rojoClaro, borderRadius: 23, paddingHorizontal: 16, marginHorizontal: 4 },
  puntoRojo: { width: 10, height: 10, borderRadius: 5, backgroundColor: colores.rojo, marginRight: 10 },
  textoGrabando: { fontFamily: letras.media, fontSize: 15, color: colores.rojo },
});
