// Pantalla de inicio de sesión (diseño «Main»): ingresar, crear cuenta y recuperar contraseña
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Aviso, Boton, Campo } from '../componentes/ui';
import { useEspacioTeclado } from '../componentes/teclado';
import {
  MAXIMO_CONTRASENA,
  REGLAS_CONTRASENA,
  contrasenaValida,
  crearCuenta,
  ingresar,
  recuperarContrasena,
} from '../sesion';
import { colores, letras } from '../tema';

const correoValido = (c) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.trim());

export default function Login({ alEntrar }) {
  const margen = useSafeAreaInsets();
  const teclado = useEspacioTeclado();
  const [modo, setModo] = useState('ingresar'); // 'ingresar' | 'crear'
  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [repetir, setRepetir] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const creando = modo === 'crear';

  function cambiarModo(nuevo) {
    setModo(nuevo);
    setError('');
    setAviso('');
    setContrasena('');
    setRepetir('');
  }

  async function continuar() {
    setAviso('');
    if (!correoValido(correo)) return setError('Escribe un correo válido.');
    if (!contrasena) return setError('Escribe tu contraseña.');
    if (creando) {
      if (!contrasenaValida(contrasena)) return setError('La contraseña todavía no cumple todos los requisitos.');
      if (contrasena !== repetir) return setError('Las dos contraseñas no son iguales.');
    }
    setError('');
    setCargando(true);
    try {
      if (creando) await crearCuenta(correo, contrasena);
      else await ingresar(correo, contrasena);
      alEntrar();
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }

  async function olvideContrasena() {
    setAviso('');
    if (!correoValido(correo)) return setError('Escribe arriba tu correo y vuelve a tocar «¿Olvidaste tu contraseña?».');
    setError('');
    setCargando(true);
    try {
      await recuperarContrasena(correo);
      setAviso(`Si ${correo.trim()} tiene una cuenta, te llegará un correo para crear una contraseña nueva. Revisa también la carpeta de spam.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colores.crema }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={[estilos.marca, { paddingTop: margen.top + 36 }]}>
          <Text style={estilos.logo}>ChauchaBot</Text>
          <Text style={estilos.lema}>Tu asistente para llevar las cuentas de cada trabajo, sin hojas ni cuadernos.</Text>
          {!creando && (
            <>
              <View style={[estilos.burbuja, estilos.burbujaUsuario]}>
                <Text style={estilos.textoUsuario}>Hoy me pagaron 40 por pintar.</Text>
              </View>
              <View style={[estilos.burbuja, estilos.burbujaAgente]}>
                <Text style={estilos.textoAgente}>
                  Registrado. Hoy ganaste <Text style={{ fontFamily: letras.negrita }}>$40,00</Text>.
                </Text>
              </View>
            </>
          )}
        </View>

        <View style={[estilos.formulario, { paddingBottom: margen.bottom + 24 + teclado }]}>
          <Text style={estilos.tituloFormulario}>{creando ? 'Crea tu cuenta' : 'Ingresa a tu cuenta'}</Text>
          <Aviso texto={error} />
          <Aviso texto={aviso} tipo="info" />

          <Campo
            etiqueta="Correo electrónico"
            value={correo}
            onChangeText={setCorreo}
            placeholder="tucorreo@gmail.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />
          <Campo
            etiqueta="Contraseña"
            value={contrasena}
            onChangeText={setContrasena}
            placeholder={creando ? 'Crea una contraseña segura' : 'Tu contraseña'}
            esContrasena
            maxLength={creando ? MAXIMO_CONTRASENA : undefined}
            estilo={creando ? { marginBottom: 8 } : undefined}
          />

          {creando && (
            <>
              <View style={estilos.reglas}>
                {REGLAS_CONTRASENA.map((r) => {
                  const ok = r.cumple(contrasena);
                  return (
                    <View key={r.texto} style={estilos.regla}>
                      <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={17} color={ok ? colores.verde : colores.gris} />
                      <Text style={[estilos.textoRegla, ok && { color: colores.verdeOscuro }]}>{r.texto}</Text>
                    </View>
                  );
                })}
              </View>
              <Campo
                etiqueta="Repite la contraseña"
                value={repetir}
                onChangeText={setRepetir}
                placeholder="Escríbela otra vez"
                esContrasena
                maxLength={MAXIMO_CONTRASENA}
              />
            </>
          )}

          {!creando && (
            <Pressable onPress={olvideContrasena} disabled={cargando} style={estilos.olvide} hitSlop={8}>
              <Text style={estilos.textoOlvide}>¿Olvidaste tu contraseña?</Text>
            </Pressable>
          )}

          <Boton titulo={creando ? 'Crear mi cuenta' : 'Ingresar'} onPress={continuar} cargando={cargando} />
          <Boton
            titulo={creando ? 'Ya tengo cuenta, ingresar' : 'Crear una cuenta'}
            tipo="secundario"
            onPress={() => cambiarModo(creando ? 'ingresar' : 'crear')}
            deshabilitado={cargando}
            estilo={{ marginTop: 12 }}
          />
          <Text style={estilos.pie}>No pedimos cuentas bancarias ni tarjetas.</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const estilos = StyleSheet.create({
  marca: { backgroundColor: colores.oscuro, paddingHorizontal: 24, paddingBottom: 28, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  logo: { fontFamily: letras.titulo, fontSize: 34, color: colores.blanco },
  lema: { fontFamily: letras.normal, fontSize: 16, lineHeight: 23, color: colores.verdeClaro, marginTop: 8, marginBottom: 22 },
  burbuja: { maxWidth: '80%', borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14, marginBottom: 8 },
  burbujaUsuario: { alignSelf: 'flex-end', backgroundColor: colores.verde, borderBottomRightRadius: 4 },
  burbujaAgente: { alignSelf: 'flex-start', backgroundColor: colores.blanco, borderBottomLeftRadius: 4 },
  textoUsuario: { fontFamily: letras.normal, fontSize: 15, color: colores.blanco },
  textoAgente: { fontFamily: letras.normal, fontSize: 15, color: colores.oscuro },
  formulario: { flex: 1, paddingHorizontal: 24, paddingTop: 24 },
  tituloFormulario: { fontFamily: letras.subtitulo, fontSize: 20, color: colores.oscuro, marginBottom: 14 },
  reglas: { backgroundColor: colores.blanco, borderRadius: 12, padding: 12, marginBottom: 14, borderWidth: 1, borderColor: colores.arena },
  regla: { flexDirection: 'row', alignItems: 'center', marginVertical: 2 },
  textoRegla: { fontFamily: letras.normal, fontSize: 14, color: colores.gris, marginLeft: 8 },
  olvide: { alignSelf: 'flex-end', marginTop: -4, marginBottom: 18 },
  textoOlvide: { fontFamily: letras.media, fontSize: 14, color: colores.verde },
  pie: { fontFamily: letras.normal, fontSize: 13, color: colores.gris, textAlign: 'center', marginTop: 18 },
});
