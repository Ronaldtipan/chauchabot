// Pantallas que se construyen en el Día 4
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, letras } from '../tema';

const TEXTOS = {
  resumen: { icono: 'pie-chart-outline', titulo: 'Resumen', texto: 'Aquí verás cuánto ganaste y gastaste en la semana y en el mes.' },
  cobros: { icono: 'wallet-outline', titulo: 'Cobros', texto: 'Aquí verás quién te debe, cuánto y desde cuándo.' },
  cotizar: { icono: 'document-text-outline', titulo: 'Cotizaciones', texto: 'Aquí verás tus cotizaciones y podrás descargarlas en PDF.' },
};

export default function Proximamente({ pestana }) {
  const margen = useSafeAreaInsets();
  const t = TEXTOS[pestana];
  return (
    <View style={[estilos.fondo, { paddingTop: margen.top + 20 }]}>
      <Text style={estilos.titulo}>{t.titulo}</Text>
      <View style={estilos.centro}>
        <View style={estilos.circulo}>
          <Ionicons name={t.icono} size={40} color={colores.verde} />
        </View>
        <Text style={estilos.texto}>{t.texto}</Text>
        <Text style={estilos.nota}>Muy pronto. Mientras tanto, pídeselo al agente en el chat.</Text>
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: colores.crema, paddingHorizontal: 24 },
  titulo: { fontFamily: letras.titulo, fontSize: 28, color: colores.oscuro },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 60 },
  circulo: { width: 88, height: 88, borderRadius: 44, backgroundColor: colores.verdeClaro, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  texto: { fontFamily: letras.media, fontSize: 16, color: colores.oscuro, textAlign: 'center', lineHeight: 23 },
  nota: { fontFamily: letras.normal, fontSize: 14, color: colores.gris, textAlign: 'center', marginTop: 10 },
});
