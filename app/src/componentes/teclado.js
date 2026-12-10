// Teclado del celular.
// En Android el sistema ya achica la pantalla cuando aparece el teclado (se comprobó en el celular),
// así que ahí no hay que dejar espacio extra. En iOS sí hay que dejarlo a mano.
import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

// Altura real del teclado (sirve para saber si está abierto)
export function useAlturaTeclado() {
  const [alto, setAlto] = useState(0);
  useEffect(() => {
    const mostrar = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) =>
      setAlto(e.endCoordinates.height)
    );
    const ocultar = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setAlto(0));
    return () => {
      mostrar.remove();
      ocultar.remove();
    };
  }, []);
  return alto;
}

// Espacio que la pantalla debe dejar abajo por el teclado
export function useEspacioTeclado() {
  const alto = useAlturaTeclado();
  return Platform.OS === 'ios' ? alto : 0;
}
