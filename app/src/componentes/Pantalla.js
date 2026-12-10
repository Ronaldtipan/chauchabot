// Esqueleto común de Resumen, Cobros y Cotizar: título, carga, error y «jalar para actualizar»
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Boton } from './ui';
import { colores, letras } from '../tema';

export default function Pantalla({ titulo, cargando, error, alRecargar, refrescando, children, arriba, encima }) {
  const margen = useSafeAreaInsets();

  let contenido;
  if (cargando) {
    contenido = (
      <View style={estilos.centro}>
        <ActivityIndicator size="large" color={colores.verde} />
      </View>
    );
  } else if (error) {
    contenido = (
      <View style={estilos.centro}>
        <Ionicons name="cloud-offline-outline" size={48} color={colores.gris} />
        <Text style={estilos.error}>{error}</Text>
        <Boton titulo="Reintentar" onPress={() => alRecargar(false)} estilo={{ alignSelf: 'stretch', marginTop: 18 }} />
      </View>
    );
  } else {
    contenido = children;
  }

  return (
    // El margen de arriba va fuera del ScrollView: así, al bajar, el contenido no pasa por debajo de la hora y la batería
    <View style={{ flex: 1, backgroundColor: colores.crema, paddingTop: margen.top }}>
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingTop: 16, paddingBottom: 32, flexGrow: 1 }}
        refreshControl={
          <RefreshControl refreshing={!!refrescando} onRefresh={() => alRecargar(true)} colors={[colores.verde]} />
        }
      >
        {encima}
        <Text style={estilos.titulo}>{titulo}</Text>
        {arriba}
        {contenido}
      </ScrollView>
    </View>
  );
}

// Tarjeta blanca con bordes redondeados
export function Tarjeta({ children, estilo }) {
  return <View style={[estilos.tarjeta, estilo]}>{children}</View>;
}

const estilos = StyleSheet.create({
  titulo: { fontFamily: letras.titulo, fontSize: 28, color: colores.oscuro, marginBottom: 14 },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  error: { fontFamily: letras.media, fontSize: 15, color: colores.gris, textAlign: 'center', marginTop: 12, lineHeight: 22 },
  tarjeta: { backgroundColor: colores.blanco, borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: colores.arena },
});
