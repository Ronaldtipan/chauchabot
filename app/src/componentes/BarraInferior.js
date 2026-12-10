// Pestañas de abajo: Chat, Resumen, Cobros y Cotizar (diseño «Chat»)
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, letras } from '../tema';

export const PESTANAS = [
  { id: 'chat', titulo: 'Chat', icono: 'chatbubble-ellipses' },
  { id: 'resumen', titulo: 'Resumen', icono: 'pie-chart' },
  { id: 'cobros', titulo: 'Cobros', icono: 'wallet' },
  { id: 'cotizar', titulo: 'Cotizar', icono: 'document-text' },
];

export default function BarraInferior({ activa, alCambiar }) {
  const margen = useSafeAreaInsets();
  return (
    <View style={[estilos.barra, { paddingBottom: margen.bottom + 6 }]}>
      {PESTANAS.map((p) => {
        const sel = p.id === activa;
        return (
          <Pressable key={p.id} onPress={() => alCambiar(p.id)} style={estilos.pestana}>
            <Ionicons name={sel ? p.icono : `${p.icono}-outline`} size={23} color={sel ? colores.verde : colores.gris} />
            <Text style={[estilos.texto, { color: sel ? colores.verde : colores.gris }]}>{p.titulo}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const estilos = StyleSheet.create({
  barra: { flexDirection: 'row', backgroundColor: colores.blanco, borderTopWidth: 1, borderTopColor: colores.arena, paddingTop: 8 },
  pestana: { flex: 1, alignItems: 'center' },
  texto: { fontFamily: letras.media, fontSize: 12, marginTop: 2 },
});
