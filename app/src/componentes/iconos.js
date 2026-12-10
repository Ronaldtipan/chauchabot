// Ícono de cada categoría de gasto (Ionicons)
export const ICONOS_CATEGORIA = {
  materiales: 'construct',
  transporte: 'bus',
  comida: 'restaurant',
  herramientas: 'hammer',
  servicios: 'flash',
  otros: 'ellipsis-horizontal',
  trabajo: 'briefcase',
};

export const iconoCategoria = (nombre) => ICONOS_CATEGORIA[nombre] || 'ellipsis-horizontal';
