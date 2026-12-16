/** Client-side photo work stays inside event handlers; no browser globals at import. */
export const PHOTO_LIMIT = 200 * 1024;
export function photoDimensions(width: number, height: number) {
  const scale = Math.min(1, 1200 / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
export function validatePhoto(file: Blob) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choisissez une photo JPEG, PNG ou WebP.');
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('La photo doit faire moins de 20 Mo.');
}
export async function compressPhoto(file: File): Promise<Blob> {
  validatePhoto(file);
  const image = await createImageBitmap(file);
  try {
    const size = photoDimensions(image.width, image.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width; canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Votre téléphone ne peut pas préparer cette photo.');
    context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.7, 0.55, 0.4]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= PHOTO_LIMIT) return blob;
    }
    throw new Error('Photo trop détaillée : reprenez-la de plus loin pour alléger l’envoi.');
  } finally { image.close(); }
}

function photoDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('recychub-photos', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('photos');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Impossible de garder la photo sur ce téléphone. Gardez le formulaire ouvert.'));
  });
}
export async function storePhoto(id: string, photo: Blob) {
  const db = await photoDatabase();
  try { await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite'); tx.objectStore('photos').put(photo, id);
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error('Espace insuffisant pour garder la photo.')); tx.onabort = () => reject(new Error('Photo non enregistrée.'));
  }); } finally { db.close(); }
}
export async function readPhoto(id: string): Promise<Blob | undefined> {
  const db = await photoDatabase();
  try { return await new Promise((resolve, reject) => {
    const request = db.transaction('photos').objectStore('photos').get(id);
    request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : undefined);
    request.onerror = () => reject(new Error('Photo enregistrée illisible.'));
  }); } finally { db.close(); }
}
export async function removePhoto(id: string) {
  const db = await photoDatabase();
  try { await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite'); tx.objectStore('photos').delete(id);
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error('Suppression locale impossible.'));
  }); } finally { db.close(); }
}
