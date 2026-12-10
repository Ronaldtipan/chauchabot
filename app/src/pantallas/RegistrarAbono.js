// Registrar un abono (diseño «AB2»): cuánto pagó el cliente, cuándo, cómo y una nota que sale en el recibo.
// No usa al agente: no gasta mensajes.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { registrarAbono } from '../api';
import { useAtras } from '../componentes/navegacion';
import { Aviso, Boton, Campo, Chip } from '../componentes/ui';
import { aISO, aNumero, dinero, fechaConAno, hoyISO, montoConDecimales } from '../formato';
import { colores, letras } from '../tema';

const FORMAS = [
  { valor: 'efectivo', texto: 'Efectivo' },
  { valor: 'transferencia', texto: 'Transferencia' },
];

export default function RegistrarAbono({ cobro, alVolver, alGuardado, alVencerSesion }) {
  const margen = useSafeAreaInsets();
  const [monto, setMonto] = useState('');
  const [fecha, setFecha] = useState(hoyISO());
  const [forma, setForma] = useState('efectivo');
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  useAtras(() => {
    if (!guardando) alVolver();
  });

  const saldo = cobro.saldo;
  const valor = aNumero(monto);
  const quedaria = Math.round((saldo - valor) * 100) / 100;
  const esHoy = fecha === hoyISO();
  // Botones rápidos: montos redondos menores que lo que falta, y «Todo»
  const rapidos = [10, 20, 50, 100].filter((v) => v < saldo).slice(-3);

  function elegirFecha() {
    DateTimePickerAndroid.open({
      value: new Date(`${fecha}T12:00:00`),
      mode: 'date',
      maximumDate: new Date(),
      onValueChange: (_evento, elegida) => elegida && setFecha(aISO(elegida)),
    });
  }

  async function guardar() {
    if (!(valor > 0)) return setError('Escribe cuánto te abonó.');
    if (valor > saldo + 0.001) return setError(`El abono no puede pasar de lo que falta: ${dinero(saldo)}.`);
    setError('');
    setGuardando(true);
    try {
      const r = await registrarAbono(cobro.id, { monto: valor, fecha, forma_pago: forma, nota: nota.trim() });
      alGuardado(r);
    } catch (e) {
      if (e.estado === 401 || e.message === 'SIN_SESION') return alVencerSesion();
      setError(e.message);
      setGuardando(false);
    }
  }

  let resumen = '';
  if (valor > 0 && valor <= saldo + 0.001) {
    resumen =
      quedaria > 0
        ? `Quedará un saldo de ${dinero(quedaria)} y se suman ${dinero(valor)} a tus ingresos${esHoy ? ' de hoy' : ''}.`
        : `Con este abono, ${cobro.cliente} termina de pagar. Se suman ${dinero(valor)} a tus ingresos.`;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colores.crema, paddingTop: margen.top }}>
      <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        <Pressable onPress={alVolver} style={estilos.volver} hitSlop={10} disabled={guardando}>
          <Ionicons name="arrow-back" size={20} color={colores.oscuro} />
          <Text style={estilos.textoVolver}>Cobros</Text>
        </Pressable>
        <Text style={estilos.titulo}>Registrar abono</Text>

        <View style={estilos.tarjeta}>
          <View style={estilos.filaEntre}>
            <Text style={estilos.cliente} numberOfLines={1}>
              {cobro.cliente}
            </Text>
            <Text style={estilos.saldo}>
              Falta <Text style={estilos.saldoValor}>{dinero(saldo)}</Text>
            </Text>
          </View>
          <Text style={estilos.concepto}>
            {cobro.concepto} · total {dinero(cobro.monto)}
          </Text>
          <View style={estilos.barra}>
            <View style={[estilos.relleno, { width: `${Math.min(100, (cobro.abonado / cobro.monto) * 100)}%` }]} />
          </View>
        </View>

        <Text style={estilos.etiqueta}>¿Cuánto te abonó?</Text>
        <View style={[estilos.cajaMonto, error && !(valor > 0 && valor <= saldo + 0.001) && { borderColor: colores.rojo }]}>
          <Text style={estilos.signo}>$</Text>
          <TextInput
            value={monto}
            onChangeText={(t) => {
              setMonto(montoConDecimales(t));
              setError('');
            }}
            keyboardType="decimal-pad"
            placeholder="0,00"
            placeholderTextColor={colores.gris}
            maxLength={9}
            style={estilos.entradaMonto}
            accessibilityLabel="Monto del abono"
          />
        </View>
        <View style={estilos.chips}>
          {rapidos.map((v) => (
            <Chip key={v} texto={dinero(v).replace(',00', '')} activo={valor === v} onPress={() => setMonto(String(v))} />
          ))}
          <Chip
            texto={`Todo (${dinero(saldo)})`}
            activo={valor === saldo}
            onPress={() => setMonto(String(saldo).replace('.', ','))}
          />
        </View>

        <View style={estilos.filaDos}>
          <View style={{ flex: 1, marginRight: 10 }}>
            <Text style={estilos.etiqueta}>Fecha</Text>
            <Pressable onPress={elegirFecha} style={estilos.selector} accessibilityLabel="Cambiar la fecha del abono">
              <Text style={estilos.textoSelector}>{esHoy ? 'Hoy' : fechaConAno(fecha)}</Text>
              <Ionicons name="calendar-outline" size={18} color={colores.verde} />
            </Pressable>
          </View>
          <View style={{ flex: 1.4 }}>
            <Text style={estilos.etiqueta}>¿Cómo te pagó?</Text>
            <View style={estilos.segmentos}>
              {FORMAS.map((f) => (
                <Pressable
                  key={f.valor}
                  onPress={() => setForma(f.valor)}
                  style={[estilos.segmento, forma === f.valor && estilos.segmentoActivo]}
                  accessibilityState={{ selected: forma === f.valor }}
                >
                  <Text style={[estilos.textoSegmento, forma === f.valor && estilos.textoSegmentoActivo]} numberOfLines={1}>
                    {f.texto}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        <Campo
          etiqueta="Nota (opcional, sale en el recibo)"
          value={nota}
          onChangeText={setNota}
          placeholder="Ej.: segundo abono"
          maxLength={60}
        />

        {resumen ? (
          <View style={estilos.resumen}>
            <Text style={estilos.textoResumen}>{resumen}</Text>
          </View>
        ) : null}
        <Aviso texto={error} />

        <Boton titulo="Guardar abono" onPress={guardar} cargando={guardando} estilo={{ marginTop: 6 }} />
      </ScrollView>
    </View>
  );
}

const estilos = StyleSheet.create({
  contenido: { padding: 20, paddingTop: 16, paddingBottom: 32 },
  volver: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginBottom: 10 },
  textoVolver: { fontFamily: letras.media, fontSize: 15, color: colores.oscuro, marginLeft: 8 },
  titulo: { fontFamily: letras.titulo, fontSize: 28, color: colores.oscuro, marginBottom: 14 },
  tarjeta: { backgroundColor: colores.blanco, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: colores.arena, marginBottom: 18 },
  filaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cliente: { flex: 1, fontFamily: letras.subtitulo, fontSize: 18, color: colores.oscuro, marginRight: 10 },
  saldo: { fontFamily: letras.normal, fontSize: 13.5, color: colores.gris },
  saldoValor: { fontFamily: letras.negrita, fontSize: 16, color: colores.oscuro },
  concepto: { fontFamily: letras.normal, fontSize: 14, color: colores.gris, marginTop: 2 },
  barra: { height: 6, borderRadius: 3, backgroundColor: colores.arena, marginTop: 10, overflow: 'hidden' },
  relleno: { height: 6, borderRadius: 3, backgroundColor: colores.verde },
  etiqueta: { fontFamily: letras.media, fontSize: 14, color: colores.oscuro, marginBottom: 6 },
  cajaMonto: { flexDirection: 'row', alignItems: 'center', height: 58, borderRadius: 14, borderWidth: 1.5, borderColor: colores.verde, backgroundColor: colores.blanco, paddingHorizontal: 14 },
  signo: { fontFamily: letras.titulo, fontSize: 24, color: colores.gris, marginRight: 6 },
  entradaMonto: { flex: 1, fontFamily: letras.titulo, fontSize: 24, color: colores.oscuro, paddingVertical: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, marginBottom: 18 },
  filaDos: { flexDirection: 'row', marginBottom: 14 },
  selector: { height: 50, borderRadius: 12, borderWidth: 1, borderColor: colores.arena, backgroundColor: colores.blanco, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
  textoSelector: { fontFamily: letras.normal, fontSize: 15, color: colores.oscuro },
  segmentos: { height: 50, flexDirection: 'row', borderRadius: 12, borderWidth: 1, borderColor: colores.arena, backgroundColor: colores.blanco, overflow: 'hidden' },
  segmento: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segmentoActivo: { backgroundColor: colores.verdeClaro },
  textoSegmento: { fontFamily: letras.normal, fontSize: 13.5, color: colores.oscuro },
  textoSegmentoActivo: { fontFamily: letras.negrita, color: colores.verdeOscuro },
  resumen: { backgroundColor: colores.ambar, borderRadius: 14, padding: 12, marginBottom: 10 },
  textoResumen: { fontFamily: letras.media, fontSize: 14, lineHeight: 20, color: colores.ambarTexto },
});
