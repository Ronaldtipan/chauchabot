// Piezas de interfaz que se repiten en varias pantallas
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colores, letras } from '../tema';

export function Boton({ titulo, onPress, tipo = 'principal', cargando = false, deshabilitado = false, estilo }) {
  const principal = tipo === 'principal';
  return (
    <Pressable
      onPress={onPress}
      disabled={cargando || deshabilitado}
      style={({ pressed }) => [
        estilos.boton,
        principal ? estilos.botonPrincipal : estilos.botonSecundario,
        (pressed || deshabilitado) && { opacity: 0.7 },
        estilo,
      ]}
    >
      {cargando ? (
        <ActivityIndicator color={principal ? colores.blanco : colores.verde} />
      ) : (
        <Text style={[estilos.textoBoton, { color: principal ? colores.blanco : colores.verdeOscuro }]}>{titulo}</Text>
      )}
    </Pressable>
  );
}

// esContrasena: oculta lo escrito y muestra el «ojito» para verlo u ocultarlo
// error: texto en rojo debajo del campo cuando el dato no es válido
export function Campo({ etiqueta, estilo, esContrasena = false, secureTextEntry, error, ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={[{ marginBottom: 14 }, estilo]}>
      {etiqueta ? <Text style={estilos.etiqueta}>{etiqueta}</Text> : null}
      <View>
        <TextInput
          placeholderTextColor={colores.gris}
          style={[estilos.campo, esContrasena && { paddingRight: 48 }, error && { borderColor: colores.rojo, borderWidth: 1.5 }]}
          {...props}
          secureTextEntry={esContrasena ? !visible : secureTextEntry}
          autoCapitalize={esContrasena ? 'none' : props.autoCapitalize}
          autoCorrect={esContrasena ? false : props.autoCorrect}
        />
        {esContrasena && (
          <Pressable
            onPress={() => setVisible((v) => !v)}
            style={estilos.ojito}
            hitSlop={10}
            accessibilityLabel={visible ? 'Ocultar contraseña' : 'Ver contraseña'}
          >
            <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={22} color={colores.gris} />
          </Pressable>
        )}
      </View>
      {error ? <Text style={estilos.errorCampo}>{error}</Text> : null}
    </View>
  );
}

export function Chip({ texto, activo, onPress }) {
  return (
    <Pressable onPress={onPress} style={[estilos.chip, activo && estilos.chipActivo]}>
      <Text style={[estilos.textoChip, activo && { color: colores.blanco }]}>{texto}</Text>
    </Pressable>
  );
}

export function Aviso({ texto, tipo = 'error' }) {
  if (!texto) return null;
  const error = tipo === 'error';
  return (
    <View style={[estilos.aviso, { backgroundColor: error ? colores.rojoClaro : colores.ambar }]}>
      <Text style={[estilos.textoAviso, { color: error ? colores.rojo : colores.ambarTexto }]}>{texto}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  boton: { height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  botonPrincipal: { backgroundColor: colores.verde },
  botonSecundario: { backgroundColor: colores.blanco, borderWidth: 1.5, borderColor: colores.verde },
  textoBoton: { fontFamily: letras.negrita, fontSize: 16 },
  etiqueta: { fontFamily: letras.media, fontSize: 14, color: colores.oscuro, marginBottom: 6 },
  campo: {
    backgroundColor: colores.blanco,
    borderWidth: 1,
    borderColor: colores.arena,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 50,
    fontFamily: letras.normal,
    fontSize: 16,
    color: colores.oscuro,
  },
  errorCampo: { fontFamily: letras.media, fontSize: 13, color: colores.rojo, marginTop: 4 },
  ojito: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: colores.blanco,
    borderWidth: 1,
    borderColor: colores.arena,
    marginRight: 8,
    marginBottom: 8,
  },
  chipActivo: { backgroundColor: colores.verde, borderColor: colores.verde },
  textoChip: { fontFamily: letras.media, fontSize: 14, color: colores.oscuro },
  aviso: { borderRadius: 12, padding: 12, marginBottom: 14 },
  textoAviso: { fontFamily: letras.media, fontSize: 14, lineHeight: 20 },
});
