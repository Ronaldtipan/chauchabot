// Pantalla Cobros (diseño «AB1»): quién debe, cuánto le falta y sus abonos.
// Desde aquí se registra un abono, se marca «Pagó todo», se cambia la fecha, se corrige o se borra un cobro,
// todo sin gastar mensajes del agente.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { borrarCobro, cambiarFechaCobro, editarCobro, marcarCobrado, obtenerCobros } from '../api';
import Pantalla, { Tarjeta } from '../componentes/Pantalla';
import { AreaSobreTeclado } from '../componentes/teclado';
import { Aviso, Boton, Campo } from '../componentes/ui';
import { aISO, aNumero, diasHasta, dinero, fechaConDia, montoConDecimales } from '../formato';
import { programarRecordatorios } from '../recordatorios';
import { colores, letras } from '../tema';
import HistorialAbonos from './HistorialAbonos';
import RegistrarAbono from './RegistrarAbono';

const COLORES_ESTADO = {
  rojo: { fondo: colores.rojoClaro, texto: colores.rojo },
  ambar: { fondo: colores.ambar, texto: colores.ambarTexto },
  verde: { fondo: colores.verdeClaro, texto: colores.verdeOscuro },
  gris: { fondo: colores.arena, texto: colores.gris },
};

function estadoCobro(fecha) {
  if (!fecha) return { texto: 'Sin fecha', tipo: 'gris' };
  const dias = diasHasta(fecha);
  if (dias < 0) return { texto: `Atrasado ${-dias} ${dias === -1 ? 'día' : 'días'}`, tipo: 'rojo' };
  if (dias === 0) return { texto: 'Vence hoy', tipo: 'ambar' };
  if (dias === 1) return { texto: 'Mañana', tipo: 'verde' };
  return { texto: fechaConDia(fecha), tipo: 'verde' };
}

function validarCobro({ cliente, concepto, monto }, abonado) {
  const errores = {};
  const numero = aNumero(monto);
  if (cliente.trim().length < 2) errores.cliente = 'Escribe el nombre del cliente.';
  if (concepto.trim().length < 2) errores.concepto = 'Escribe por qué te debe.';
  if (!(numero > 0)) errores.monto = 'Escribe un monto mayor que $0.';
  else if (numero > 100000) errores.monto = 'El monto máximo es $100.000.';
  else if (numero < abonado) errores.monto = `Ya te abonó ${dinero(abonado)}; el total no puede ser menor.`;
  return { errores, numero };
}

// Tarjeta de un cobro, con su avance si ya tiene abonos
function TarjetaCobro({ c, ocupado, marcando, alMenu, alFecha, alAbonar, alPagarTodo, alVerAbonos }) {
  const estado = estadoCobro(c.fecha_cobro);
  const color = COLORES_ESTADO[estado.tipo];
  const tieneAbonos = c.abonos > 0;
  const avance = Math.min(100, Math.round((c.abonado / c.monto) * 100));
  return (
    <Tarjeta>
      <View style={estilos.filaEntre}>
        <Text style={estilos.cliente} numberOfLines={1}>
          {c.cliente}
        </Text>
        <View style={{ alignItems: 'flex-end' }}>
          {tieneAbonos ? <Text style={estilos.etiquetaSaldo}>Falta</Text> : null}
          <Text style={estilos.monto}>{dinero(c.saldo)}</Text>
        </View>
        <Pressable
          onPress={alMenu}
          disabled={ocupado}
          hitSlop={10}
          accessibilityLabel={`Corregir o borrar el cobro de ${c.cliente}`}
          style={({ pressed }) => [estilos.botonMenu, pressed && { backgroundColor: colores.arena }]}
        >
          <Ionicons name="ellipsis-vertical" size={20} color={colores.gris} />
        </Pressable>
      </View>
      <Text style={estilos.concepto}>
        {c.concepto}
        {tieneAbonos ? ` · total ${dinero(c.monto)}` : ''}
      </Text>

      {tieneAbonos ? (
        <>
          <View style={estilos.barra}>
            <View style={[estilos.relleno, { width: `${avance}%` }]} />
          </View>
          <View style={[estilos.filaEntre, { marginTop: 5 }]}>
            <Text style={estilos.abonado}>
              Abonado <Text style={{ fontFamily: letras.negrita, color: colores.verdeOscuro }}>{dinero(c.abonado)}</Text>
            </Text>
            <Text style={estilos.abonado}>{avance} %</Text>
          </View>
        </>
      ) : null}

      <View style={[estilos.filaEntre, { marginTop: 12 }]}>
        <Pressable
          onPress={alFecha}
          disabled={ocupado}
          accessibilityLabel={`Cambiar la fecha de cobro de ${c.cliente}`}
          style={({ pressed }) => [estilos.estado, { backgroundColor: color.fondo }, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="calendar-outline" size={15} color={color.texto} />
          <Text style={[estilos.textoEstado, { color: color.texto }]}>{estado.texto}</Text>
        </Pressable>
        {tieneAbonos ? (
          <Pressable onPress={alVerAbonos} style={estilos.verAbonos} hitSlop={6}>
            <Text style={estilos.textoVerAbonos}>Ver {c.abonos === 1 ? '1 abono' : `${c.abonos} abonos`}</Text>
            <Ionicons name="chevron-forward" size={18} color={colores.verde} />
          </Pressable>
        ) : null}
      </View>

      <View style={[estilos.filaEntre, { marginTop: 10 }]}>
        <Pressable
          onPress={alAbonar}
          disabled={ocupado}
          style={({ pressed }) => [estilos.boton, estilos.botonLleno, (pressed || ocupado) && { opacity: 0.7 }]}
        >
          <Ionicons name="add" size={18} color={colores.blanco} />
          <Text style={[estilos.textoBoton, { color: colores.blanco }]}>Registrar abono</Text>
        </Pressable>
        <Pressable
          onPress={alPagarTodo}
          disabled={ocupado}
          style={({ pressed }) => [estilos.boton, estilos.botonBorde, (pressed || ocupado) && { opacity: 0.7 }]}
        >
          {marcando ? (
            <ActivityIndicator size="small" color={colores.verde} />
          ) : (
            <Text style={[estilos.textoBoton, { color: colores.verdeOscuro }]}>Pagó todo</Text>
          )}
        </Pressable>
      </View>
    </Tarjeta>
  );
}

export default function Cobros({ alVencerSesion, alVerRecibo }) {
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [refrescando, setRefrescando] = useState(false);
  const [error, setError] = useState('');
  const [marcando, setMarcando] = useState(null);
  const [mensaje, setMensaje] = useState('');
  // Pantalla abierta encima de la lista: { tipo: 'abonar', cobro } o { tipo: 'historial', cobroId, mensaje }
  const [vista, setVista] = useState(null);
  // Formulario para corregir un cobro
  const [editando, setEditando] = useState(null);
  const [formulario, setFormulario] = useState({ cliente: '', concepto: '', monto: '' });
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(
    async (esRefresco) => {
      esRefresco ? setRefrescando(true) : setCargando(true);
      try {
        const r = await obtenerCobros();
        setDatos(r);
        setError('');
        programarRecordatorios(r.cobros || []);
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

  const volverALista = useCallback(() => {
    setVista(null);
    cargar(true);
  }, [cargar]);

  // Hace una acción sobre un cobro, muestra el mensaje y recarga la lista
  async function ejecutar(cobro, accion, textoListo, tituloError) {
    setMarcando(cobro.id);
    setMensaje('');
    try {
      const r = await accion();
      if (textoListo) setMensaje(textoListo);
      await cargar(true);
      return r || true;
    } catch (e) {
      if (e.estado === 401 || e.message === 'SIN_SESION') {
        alVencerSesion();
        return null;
      }
      Alert.alert(tituloError, e.message);
      return null;
    } finally {
      setMarcando(null);
    }
  }

  // «Pagó todo»: lo que falta se registra como el último abono, con su recibo
  function confirmarPagoTotal(cobro) {
    const pregunta = cobro.abonos > 0 ? `los ${dinero(cobro.saldo)} que le faltaban` : `los ${dinero(cobro.saldo)}`;
    Alert.alert('Pagó todo', `¿${cobro.cliente} ya te pagó ${pregunta}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Sí, ya me pagó',
        onPress: async () => {
          const r = await ejecutar(
            cobro,
            () => marcarCobrado(cobro.id),
            `Listo: ${cobro.cliente} terminó de pagar. Registré ${dinero(cobro.saldo)} en tus ingresos.`,
            'No se pudo marcar'
          );
          if (r?.abono_id) {
            Alert.alert('¿Le mandas el recibo?', `Ya está listo el recibo de ${dinero(r.monto)} para ${cobro.cliente}.`, [
              { text: 'Ahora no', style: 'cancel' },
              { text: 'Ver recibo', onPress: () => alVerRecibo({ cobroId: cobro.id, abonoId: r.abono_id }) },
            ]);
          }
        },
      },
    ]);
  }

  // ---- Fecha de pago ----
  function guardarFecha(cobro, fecha) {
    ejecutar(
      cobro,
      () => cambiarFechaCobro(cobro.id, fecha),
      fecha ? `Listo: ${cobro.cliente} te paga el ${fechaConDia(fecha).toLowerCase()}.` : `Listo: el cobro de ${cobro.cliente} quedó sin fecha.`,
      'No se pudo cambiar la fecha'
    );
  }

  function abrirCalendario(cobro) {
    DateTimePickerAndroid.open({
      value: cobro.fecha_cobro ? new Date(`${cobro.fecha_cobro}T12:00:00`) : new Date(),
      mode: 'date',
      onValueChange: (_evento, fecha) => fecha && guardarFecha(cobro, aISO(fecha)),
    });
  }

  function cambiarFecha(cobro) {
    if (!cobro.fecha_cobro) return abrirCalendario(cobro);
    Alert.alert('Fecha de cobro', `¿Qué quieres hacer con la fecha de ${cobro.cliente}?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Quitar fecha', onPress: () => guardarFecha(cobro, null) },
      { text: 'Cambiar fecha', onPress: () => abrirCalendario(cobro) },
    ]);
  }

  // ---- Menú ⋮: corregir o borrar ----
  function abrirMenu(cobro) {
    Alert.alert(cobro.cliente, `${cobro.concepto} · ${dinero(cobro.monto)}`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Borrar', style: 'destructive', onPress: () => confirmarBorrar(cobro) },
      { text: 'Corregir', onPress: () => abrirEditor(cobro) },
    ]);
  }

  function confirmarBorrar(cobro) {
    if (cobro.abonos > 0) {
      Alert.alert(
        'No se puede borrar',
        `${cobro.cliente} ya tiene abonos. Si fueron un error, bórralos primero en «Ver abonos» (mantén presionado cada uno).`
      );
      return;
    }
    Alert.alert(
      'Borrar cobro',
      `¿Borrar el cobro de ${cobro.cliente} por ${dinero(cobro.monto)}? Úsalo solo si se anotó por error o está repetido. No se registra ningún ingreso.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Sí, borrar',
          style: 'destructive',
          onPress: () =>
            ejecutar(cobro, () => borrarCobro(cobro.id), `Listo: borré el cobro de ${cobro.cliente}.`, 'No se pudo borrar'),
        },
      ]
    );
  }

  function abrirEditor(cobro) {
    setFormulario({ cliente: cobro.cliente, concepto: cobro.concepto, monto: String(cobro.monto).replace('.', ',') });
    setErrores({});
    setEditando(cobro);
  }

  function cambiarCampo(campo, valor) {
    setFormulario((f) => ({ ...f, [campo]: valor }));
    setErrores((e) => ({ ...e, [campo]: undefined }));
  }

  async function guardarEdicion() {
    const cobro = editando;
    const { errores: encontrados, numero } = validarCobro(formulario, cobro.abonado || 0);
    setErrores(encontrados);
    if (Object.keys(encontrados).length) return;
    setGuardando(true);
    const listo = await ejecutar(
      cobro,
      () => editarCobro(cobro.id, { cliente: formulario.cliente.trim(), concepto: formulario.concepto.trim(), monto: numero }),
      `Listo: corregí el cobro de ${formulario.cliente.trim()}.`,
      'No se pudo corregir'
    );
    setGuardando(false);
    if (listo) setEditando(null);
  }

  // ---- Pantallas que se abren encima ----
  if (vista?.tipo === 'abonar') {
    return (
      <RegistrarAbono
        cobro={vista.cobro}
        alVolver={volverALista}
        alVencerSesion={alVencerSesion}
        alGuardado={(r) =>
          setVista({
            tipo: 'historial',
            cobroId: vista.cobro.id,
            mensaje: r.pagado_completo
              ? `Listo: ${r.cliente} terminó de pagar. Toca «Recibo» para mandárselo.`
              : `Listo: registré el abono de ${dinero(r.abono)}. Le falta ${dinero(r.saldo)}. Toca «Recibo» para mandárselo.`,
          })
        }
      />
    );
  }
  if (vista?.tipo === 'historial') {
    return (
      <HistorialAbonos
        key={vista.cobroId + (vista.mensaje || '')}
        cobroId={vista.cobroId}
        mensajeInicial={vista.mensaje}
        alVolver={volverALista}
        alAbonar={(cobro) => setVista({ tipo: 'abonar', cobro })}
        alVerRecibo={alVerRecibo}
        alVencerSesion={alVencerSesion}
      />
    );
  }

  const lista = datos?.cobros || [];

  return (
    <Pantalla titulo="Cobros pendientes" cargando={cargando} error={error} alRecargar={cargar} refrescando={refrescando}>
      <Aviso texto={mensaje} tipo="info" />

      <View style={estilos.total}>
        <Text style={estilos.totalTitulo}>Te deben en total</Text>
        <Text style={estilos.totalValor}>{dinero(datos?.total_pendiente || 0)}</Text>
        <Text style={estilos.totalClientes}>{lista.length === 1 ? '1 cobro' : `${lista.length} cobros`}</Text>
      </View>

      {lista.length === 0 ? (
        <Tarjeta estilo={{ alignItems: 'center', paddingVertical: 28 }}>
          <Ionicons name="checkmark-done" size={40} color={colores.verde} />
          <Text style={estilos.vacioTitulo}>Nadie te debe por ahora</Text>
        </Tarjeta>
      ) : (
        lista.map((c) => (
          <TarjetaCobro
            key={c.id}
            c={c}
            ocupado={!!marcando}
            marcando={marcando === c.id}
            alMenu={() => abrirMenu(c)}
            alFecha={() => cambiarFecha(c)}
            alAbonar={() => setVista({ tipo: 'abonar', cobro: c })}
            alPagarTodo={() => confirmarPagoTotal(c)}
            alVerAbonos={() => setVista({ tipo: 'historial', cobroId: c.id })}
          />
        ))
      )}

      <Text style={estilos.consejo}>
        Toca la fecha para cambiarla y los tres puntos para corregir o borrar. También puedes decírselo al agente: «Don Luis me
        debe 30, me paga el viernes» o «Don José me abonó 40».
      </Text>

      <Modal
        visible={!!editando}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => !guardando && setEditando(null)}
      >
        <AreaSobreTeclado style={estilos.fondoModal}>
          <View style={estilos.tarjetaModal}>
            <Text style={estilos.tituloModal}>Corregir cobro</Text>
            <Campo
              etiqueta="Cliente"
              value={formulario.cliente}
              onChangeText={(v) => cambiarCampo('cliente', v)}
              maxLength={40}
              autoCapitalize="words"
              error={errores.cliente}
            />
            <Campo
              etiqueta="¿Por qué te debe?"
              value={formulario.concepto}
              onChangeText={(v) => cambiarCampo('concepto', v)}
              maxLength={60}
              error={errores.concepto}
            />
            <Campo
              etiqueta="Monto total ($)"
              value={formulario.monto}
              onChangeText={(v) => cambiarCampo('monto', montoConDecimales(v))}
              keyboardType="decimal-pad"
              maxLength={9}
              error={errores.monto}
            />
            <View style={estilos.botonesModal}>
              <Boton
                titulo="Cancelar"
                tipo="secundario"
                onPress={() => setEditando(null)}
                deshabilitado={guardando}
                estilo={{ flex: 1, marginRight: 10 }}
              />
              <Boton titulo="Guardar" onPress={guardarEdicion} cargando={guardando} estilo={{ flex: 1 }} />
            </View>
          </View>
        </AreaSobreTeclado>
      </Modal>
    </Pantalla>
  );
}

const estilos = StyleSheet.create({
  total: { backgroundColor: colores.oscuro, borderRadius: 20, padding: 18, marginBottom: 14 },
  totalTitulo: { fontFamily: letras.media, fontSize: 14, color: colores.verdeClaro },
  totalValor: { fontFamily: letras.titulo, fontSize: 38, color: colores.blanco, marginTop: 2 },
  totalClientes: { fontFamily: letras.normal, fontSize: 14, color: colores.verdeClaro, marginTop: 2 },
  filaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cliente: { flex: 1, fontFamily: letras.subtitulo, fontSize: 18, color: colores.oscuro, marginRight: 10 },
  etiquetaSaldo: { fontFamily: letras.normal, fontSize: 11.5, color: colores.gris },
  monto: { fontFamily: letras.titulo, fontSize: 20, color: colores.oscuro },
  botonMenu: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginLeft: 4, marginRight: -8 },
  concepto: { fontFamily: letras.normal, fontSize: 14.5, color: colores.gris, marginTop: 2 },
  barra: { height: 8, borderRadius: 4, backgroundColor: colores.arena, marginTop: 10, overflow: 'hidden' },
  relleno: { height: 8, borderRadius: 4, backgroundColor: colores.verde },
  abonado: { fontFamily: letras.normal, fontSize: 13, color: colores.gris },
  estado: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, height: 34, borderRadius: 10 },
  textoEstado: { fontFamily: letras.negrita, fontSize: 13, marginLeft: 6 },
  verAbonos: { flexDirection: 'row', alignItems: 'center', height: 40 },
  textoVerAbonos: { fontFamily: letras.negrita, fontSize: 14, color: colores.verde, marginRight: 2 },
  boton: { flex: 1, height: 44, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  botonLleno: { backgroundColor: colores.verde, marginRight: 10 },
  botonBorde: { borderWidth: 1.5, borderColor: colores.verde },
  textoBoton: { fontFamily: letras.negrita, fontSize: 14, marginLeft: 4 },
  vacioTitulo: { fontFamily: letras.subtitulo, fontSize: 17, color: colores.oscuro, marginTop: 10 },
  consejo: { fontFamily: letras.normal, fontSize: 14, color: colores.gris, textAlign: 'center', marginTop: 8, lineHeight: 20, paddingHorizontal: 10 },
  fondoModal: { flex: 1, backgroundColor: 'rgba(16, 41, 46, 0.55)', justifyContent: 'center', padding: 20 },
  tarjetaModal: { backgroundColor: colores.crema, borderRadius: 22, padding: 20 },
  tituloModal: { fontFamily: letras.titulo, fontSize: 22, color: colores.oscuro, marginBottom: 14 },
  botonesModal: { flexDirection: 'row', marginTop: 4 },
});
