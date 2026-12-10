// Teclado del celular.
// En Expo Go la pantalla se achica sola cuando aparece el teclado, pero en la APK no (la app ocupa toda
// la pantalla, «edge-to-edge»). Por eso no se adivina: se MIDE cuánto tapa el teclado y se sube el
// contenido justo eso. Si la pantalla ya se achicó, el teclado no tapa nada y no se sube nada.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';

const EVENTO_MOSTRAR = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
const EVENTO_OCULTAR = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

// Altura del teclado (sirve para saber si está abierto, por ejemplo para esconder las pestañas)
export function useAlturaTeclado() {
  const [alto, setAlto] = useState(0);
  useEffect(() => {
    const mostrar = Keyboard.addListener(EVENTO_MOSTRAR, (e) => setAlto(e.endCoordinates.height));
    const ocultar = Keyboard.addListener(EVENTO_OCULTAR, () => setAlto(0));
    return () => {
      mostrar.remove();
      ocultar.remove();
    };
  }, []);
  return alto;
}

// Ya no hace falta en cada pantalla: AreaSobreTeclado lo resuelve para toda la app.
export function useEspacioTeclado() {
  return 0;
}

// Contenedor que se encoge para que nada quede debajo del teclado.
// Se usa una vez para toda la app (App.js) y otra en cada ventana Modal (son ventanas aparte).
export function AreaSobreTeclado({ children, style }) {
  const area = useRef(null);
  const bordeTeclado = useRef(null); // dónde empieza el teclado (en la pantalla)
  const [solape, setSolape] = useState(0);

  const medir = useCallback(() => {
    if (bordeTeclado.current == null || !area.current) {
      setSolape(0);
      return;
    }
    area.current.measureInWindow((_x, y, _ancho, alto) => {
      setSolape(Math.max(0, Math.round(y + alto - bordeTeclado.current)));
    });
  }, []);

  useEffect(() => {
    const mostrar = Keyboard.addListener(EVENTO_MOSTRAR, (e) => {
      bordeTeclado.current = e.endCoordinates.screenY;
      medir();
    });
    const ocultar = Keyboard.addListener(EVENTO_OCULTAR, () => {
      bordeTeclado.current = null;
      setSolape(0);
    });
    return () => {
      mostrar.remove();
      ocultar.remove();
    };
  }, [medir]);

  // Se respeta el espacio de abajo que ya tenía el estilo y se le suma lo que tapa el teclado
  const base = StyleSheet.flatten(style) || {};
  const espacioBase = base.paddingBottom ?? base.paddingVertical ?? base.padding ?? 0;

  return (
    // onLayout vuelve a medir cuando la pantalla cambia de tamaño (por ejemplo, si el sistema la achicó)
    <View ref={area} onLayout={medir} style={[{ flex: 1 }, style, { paddingBottom: espacioBase + solape }]}>
      {children}
    </View>
  );
}
