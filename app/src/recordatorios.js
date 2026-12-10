// Recordatorios de cobro: un aviso en el celular a las 8:00 del día en que un cliente debe pagar.
// Son notificaciones LOCALES (las programa el propio celular): no necesitan internet ni servidor.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { dinero } from './formato';

const CANAL = 'cobros';
const HORA_DEL_AVISO = 8;

// Mostrar el aviso aunque la app esté abierta
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function tengoPermiso() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CANAL, {
      name: 'Recordatorios de cobro',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const actual = await Notifications.getPermissionsAsync();
  if (actual.granted) return true;
  if (!actual.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

// Borra los avisos anteriores y programa uno por cada cobro pendiente con fecha futura.
// Devuelve cuántos avisos quedaron programados.
export async function programarRecordatorios(cobros = []) {
  try {
    const ahora = new Date();
    const pendientes = cobros
      .filter((c) => c.fecha_cobro)
      .map((c) => {
        const [a, m, d] = c.fecha_cobro.split('-').map(Number);
        return { ...c, cuando: new Date(a, m - 1, d, HORA_DEL_AVISO, 0, 0) };
      })
      .filter((c) => c.cuando > ahora);

    // Solo se pide permiso cuando hay algo que recordar
    if (pendientes.length === 0) {
      await Notifications.cancelAllScheduledNotificationsAsync();
      return 0;
    }
    if (!(await tengoPermiso())) return 0;

    await Notifications.cancelAllScheduledNotificationsAsync();
    for (const c of pendientes) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Hoy le cobras a ${c.cliente}`,
          body: `${c.concepto}: te debe ${dinero(c.saldo ?? c.monto)}.`,
          data: { cobroId: c.id },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: c.cuando, channelId: CANAL },
      });
    }
    return pendientes.length;
  } catch (e) {
    console.log('[recordatorios] no se pudieron programar:', e?.message);
    return 0;
  }
}

// Cuando el usuario toca un aviso, la app abre la pestaña Cobros
export function alTocarRecordatorio(accion) {
  const sub = Notifications.addNotificationResponseReceivedListener(() => accion());
  return () => sub.remove();
}
