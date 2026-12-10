// Botón «atrás» de Android para las pantallas que se abren encima de otra
// (registrar abono, historial, recibo).
// Se registra UNA sola vez al abrir la pantalla: así la última que se abrió es la primera en
// responder, y «atrás» siempre cierra lo que está encima.
import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

export function useAtras(accion) {
  const ultima = useRef(accion);
  ultima.current = accion;

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      ultima.current();
      return true;
    });
    return () => sub.remove();
  }, []);
}
