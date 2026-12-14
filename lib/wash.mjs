export function dimensions(width, height) {
  if (!width || !height) throw new Error('Invalid image');
  const factor = Math.min(1, 1600 / Math.max(width, height));
  return [width, height].map(value => Math.max(1, Math.round(value * factor)));
}

export async function preparePhoto(file) {
  const url = URL.createObjectURL(file);
  const image = new Image();
  const canvas = document.createElement('canvas');
  try {
    // Native image decoding applies camera EXIF orientation on modern iOS and Android.
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    });
    const [width, height] = dimensions(image.naturalWidth, image.naturalHeight);
    const fits = width === image.naturalWidth && height === image.naturalHeight;
    const suitable = fits && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
    if (suitable && file.size <= 600000) return file;
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const encode = quality => new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob?.size && blob.type === 'image/jpeg'
        ? resolve(blob) : reject(new Error('JPEG encoding failed')), 'image/jpeg', quality);
    });
    let blob = await encode(0.83);
    if (blob.size > 600000) {
      const smaller = await encode(0.79).catch(() => null);
      if (smaller && smaller.size < blob.size) blob = smaller;
    }
    if (suitable && file.size <= blob.size) return file;
    return new File([blob], 'wash.jpg', { type: 'image/jpeg' });
  } finally {
    canvas.width = canvas.height = 0;
    URL.revokeObjectURL(url);
  }
}

export function photoSlots() {
  const versions = [0, 0];
  const urls = [null, null];
  function clear(index) {
    versions[index]++;
    if (urls[index]) URL.revokeObjectURL(urls[index]);
    urls[index] = null;
  }
  return {
    clear,
    dispose() { clear(0); clear(1); },
    async capture(index, file, prepare = preparePhoto) {
      clear(index);
      const version = versions[index];
      try {
        const ready = await prepare(file);
        if (versions[index] !== version) return null;
        urls[index] = URL.createObjectURL(ready);
        return { file: ready, url: urls[index] };
      } catch (error) {
        if (versions[index] === version) throw error;
        return null;
      }
    },
  };
}

// A new polling session waits for any previous request to settle before refreshing.
export function waitingPoller() {
  let pending;
  return function start(fetchCars) {
    let stopped = false;
    let timer;
    async function tick() {
      if (pending) await pending;
      if (stopped) return;
      pending = fetchCars(() => !stopped);
      await pending;
      pending = null;
      if (!stopped) timer = setTimeout(tick, 5000);
    }
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  };
}
