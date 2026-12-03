// Prepara una foto de perfil: la recorta en cuadrado, la reduce a 192 px y la
// devuelve como JPEG en texto. Así ocupa unos pocos KB y no hace falta
// almacenamiento aparte.
const SIZE = 192;
const MAX_CHARS = 60000;

function readAsImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se ha podido leer la foto.'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Ese archivo no es una imagen válida.'));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export async function photoToAvatar(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Elige una imagen.');
  if (file.size > 25 * 1024 * 1024) throw new Error('La foto es demasiado grande.');
  let source;
  try {
    // respeta la orientación con la que se hizo la foto
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    source = await readAsImage(file);
  }
  const w = source.width;
  const h = source.height;
  const side = Math.min(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.drawImage(source, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
  for (const quality of [0.82, 0.7, 0.55, 0.4]) {
    const data = canvas.toDataURL('image/jpeg', quality);
    if (data.length <= MAX_CHARS) return data;
  }
  throw new Error('No se ha podido reducir la foto.');
}
