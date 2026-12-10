// Muestra la respuesta del agente: **texto** en negrita y las listas con viñetas
import { Text } from 'react-native';
import { colores, letras } from '../tema';

function conNegritas(linea, clave) {
  return linea.split('**').map((parte, i) =>
    i % 2 === 1 ? (
      <Text key={`${clave}-${i}`} style={{ fontFamily: letras.negrita }}>
        {parte}
      </Text>
    ) : (
      parte
    )
  );
}

export default function TextoAgente({ texto, color = colores.oscuro }) {
  const lineas = (texto || '').replace(/\r/g, '').split('\n');
  return (
    <Text style={{ fontFamily: letras.normal, fontSize: 15.5, lineHeight: 22, color }}>
      {lineas.map((linea, i) => {
        const vineta = /^\s*[-*•]\s+/.test(linea);
        const limpia = vineta ? linea.replace(/^\s*[-*•]\s+/, '') : linea;
        return (
          <Text key={i}>
            {vineta ? '•  ' : ''}
            {conNegritas(limpia, i)}
            {i < lineas.length - 1 ? '\n' : ''}
          </Text>
        );
      })}
    </Text>
  );
}
