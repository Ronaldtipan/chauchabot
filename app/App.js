// ChauchaBot: app móvil. Decide qué pantalla mostrar según la sesión y el perfil.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk/600SemiBold';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';

import { obtenerCobros, obtenerPerfil } from './src/api';
import { alTocarRecordatorio, programarRecordatorios } from './src/recordatorios';
import Recibo from './src/pantallas/Recibo';
import { cerrarSesion, restaurarSesion } from './src/sesion';
import { Boton } from './src/componentes/ui';
import BarraInferior from './src/componentes/BarraInferior';
import { AreaSobreTeclado, useAlturaTeclado } from './src/componentes/teclado';
import Login from './src/pantallas/Login';
import Configuracion from './src/pantallas/Configuracion';
import Chat from './src/pantallas/Chat';
import Resumen from './src/pantallas/Resumen';
import Cobros from './src/pantallas/Cobros';
import Cotizaciones from './src/pantallas/Cotizaciones';
import { colores, letras } from './src/tema';

export default function App() {
  const [fuentesListas] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_700Bold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });
  // cargando | login | configuracion | app | sin_conexion
  const [pantalla, setPantalla] = useState('cargando');
  const [perfil, setPerfil] = useState(null);
  const [editando, setEditando] = useState(false);
  const [pestana, setPestana] = useState('chat');
  const [error, setError] = useState('');
  const [borrador, setBorrador] = useState('');
  // Recibo abierto encima de todo: { cobroId, abonoId }
  const [recibo, setRecibo] = useState(null);
  const teclado = useAlturaTeclado();

  const salir = useCallback(async () => {
    await cerrarSesion();
    setPerfil(null);
    setEditando(false);
    setRecibo(null);
    setPestana('chat');
    setPantalla('login');
  }, []);

  const limpiarBorrador = useCallback(() => setBorrador(''), []);
  const cerrarRecibo = useCallback(() => setRecibo(null), []);

  // Recordatorios de cobro: se actualizan al abrir la app y después de cada respuesta del agente
  const actualizarRecordatorios = useCallback(() => {
    obtenerCobros()
      .then((r) => programarRecordatorios(r.cobros || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (pantalla === 'app') actualizarRecordatorios();
  }, [pantalla, actualizarRecordatorios]);

  // Al tocar un recordatorio, se abre la pestaña Cobros
  useEffect(
    () =>
      alTocarRecordatorio(() => {
        setRecibo(null);
        setEditando(false);
        setPestana('cobros');
      }),
    []
  );

  const cargarPerfil = useCallback(async () => {
    setPantalla('cargando');
    try {
      const r = await obtenerPerfil();
      setPerfil(r.perfil);
      setPantalla(r.configurado ? 'app' : 'configuracion');
    } catch (e) {
      if (e.estado === 401 || e.message === 'SIN_SESION') return salir();
      setError(e.message);
      setPantalla('sin_conexion');
    }
  }, [salir]);

  // Botón «atrás» de Android: cierra la configuración o vuelve al chat antes de salir de la app.
  // Se registra una sola vez (lee el estado con una referencia): así las pantallas que se abren
  // encima (recibo, abonos, detalle) siempre responden primero.
  const estadoActual = useRef({});
  estadoActual.current = { editando, pantalla, pestana };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const { editando: abierta, pantalla: actual, pestana: activa } = estadoActual.current;
      if (abierta) {
        setEditando(false);
        return true;
      }
      if (actual === 'app' && activa !== 'chat') {
        setPestana('chat');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    restaurarSesion().then((s) => (s ? cargarPerfil() : setPantalla('login')));
  }, [cargarPerfil]);

  let contenido;
  if (!fuentesListas || pantalla === 'cargando') {
    contenido = (
      <View style={[estilos.centro, { backgroundColor: colores.oscuro }]}>
        <ActivityIndicator size="large" color={colores.verdeClaro} />
      </View>
    );
  } else if (pantalla === 'login') {
    contenido = <Login alEntrar={cargarPerfil} />;
  } else if (pantalla === 'sin_conexion') {
    contenido = (
      <View style={[estilos.centro, { padding: 28, backgroundColor: colores.crema }]}>
        <Ionicons name="cloud-offline-outline" size={56} color={colores.gris} />
        <Text style={estilos.titulo}>Sin conexión con el agente</Text>
        <Text style={estilos.texto}>{error}</Text>
        <Boton titulo="Reintentar" onPress={cargarPerfil} estilo={{ alignSelf: 'stretch', marginTop: 24 }} />
        <Boton titulo="Cerrar sesión" tipo="secundario" onPress={salir} estilo={{ alignSelf: 'stretch', marginTop: 12 }} />
      </View>
    );
  } else if (pantalla === 'configuracion') {
    contenido = (
      <Configuracion
        perfil={perfil || {}}
        esPrimeraVez
        alGuardar={(nuevo) => {
          setPerfil(nuevo);
          setPantalla('app');
        }}
        alCerrarSesion={salir}
      />
    );
  } else {
    contenido = (
      <View style={{ flex: 1 }}>
        {/* El chat queda siempre montado para no perder la conversación al cambiar de pestaña */}
        <View style={{ flex: 1, display: pestana === 'chat' ? 'flex' : 'none' }}>
          <Chat
            perfil={perfil}
            alAbrirConfiguracion={() => setEditando(true)}
            alVencerSesion={salir}
            borrador={borrador}
            alUsarBorrador={limpiarBorrador}
            alVerRecibo={setRecibo}
            alResponder={actualizarRecordatorios}
          />
        </View>
        {/* Estas pantallas se cargan de nuevo cada vez que se abren, así muestran lo último que hizo el agente */}
        {pestana === 'resumen' && <Resumen alVencerSesion={salir} />}
        {pestana === 'cobros' && <Cobros alVencerSesion={salir} alVerRecibo={setRecibo} />}
        {pestana === 'cotizar' && (
          <Cotizaciones
            alVencerSesion={salir}
            alCorregir={(texto) => {
              setBorrador(texto);
              setPestana('chat');
            }}
          />
        )}
        {/* Mientras el teclado está abierto se esconden las pestañas para dejarle espacio al chat */}
        {teclado === 0 && !editando && !recibo && <BarraInferior activa={pestana} alCambiar={setPestana} />}
        {recibo && (
          <Recibo cobroId={recibo.cobroId} abonoId={recibo.abonoId} alCerrar={cerrarRecibo} alVencerSesion={salir} />
        )}
        {editando && (
          <View style={StyleSheet.absoluteFill}>
            <Configuracion
              perfil={perfil || {}}
              esPrimeraVez={false}
              alGuardar={(nuevo) => {
                setPerfil(nuevo);
                setEditando(false);
              }}
              alCerrarSesion={salir}
              alVolver={() => setEditando(false)}
            />
          </View>
        )}
      </View>
    );
  }

  const encabezadoOscuro =
    pantalla === 'login' || pantalla === 'cargando' || (pantalla === 'app' && !editando && !recibo && pestana === 'chat');

  return (
    <SafeAreaProvider>
      <StatusBar style={encabezadoOscuro ? 'light' : 'dark'} />
      {/* Toda la app se encoge cuando aparece el teclado, para que no tape lo que se escribe */}
      <AreaSobreTeclado style={{ backgroundColor: colores.crema }}>{contenido}</AreaSobreTeclado>
    </SafeAreaProvider>
  );
}

const estilos = StyleSheet.create({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  titulo: { fontFamily: letras.titulo, fontSize: 22, color: colores.oscuro, marginTop: 16, textAlign: 'center' },
  texto: { fontFamily: letras.normal, fontSize: 15, color: colores.gris, marginTop: 8, textAlign: 'center', lineHeight: 22 },
});
