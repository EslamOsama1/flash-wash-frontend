/* Temporarily disabled: attendance geolocation.
// Accuracy is a sampling limit only. The server still checks the exact distance.
export function getAttendanceLocation(radius) {
    const geo = navigator.geolocation;
    if (!geo) throw new Error('Location is unavailable. Use HTTPS or localhost and enable location access.');
    const limit = radius > 0 ? Math.min(radius, 50) : 50;
    const deadline = Date.now() + 10000;

    return new Promise((resolve, reject) => {
        let best = Infinity;
        let retry;
        let finished = false;
        const timer = setTimeout(() => {
            finished = true;
            clearTimeout(retry);
            reject(new Error(Number.isFinite(best)
                ? `Location accuracy was ±${Math.ceil(best)} m. Need ±${limit} m or better. Move to an open area and retry.`
                : 'Location timed out. Enable precise location and try again.'));
        }, 10000);

        function sample() {
            const remaining = deadline - Date.now();
            if (finished || remaining <= 0) return;
            geo.getCurrentPosition(({ coords }) => {
                if (finished || Date.now() >= deadline) return;
                const { latitude, longitude, accuracy } = coords;
                if (Number.isFinite(accuracy) && accuracy > 0 &&
                    Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
                    Number.isFinite(longitude) && Math.abs(longitude) <= 180) {
                    best = Math.min(best, accuracy);
                    if (accuracy <= limit) {
                        clearTimeout(timer);
                        resolve({ latitude, longitude });
                        return;
                    }
                }
                retry = setTimeout(sample, 1000);
            }, error => {
                if (finished) return;
                if (error.code === 1) {
                    clearTimeout(timer);
                    reject(new Error('Allow location access in your browser and device settings, then retry.'));
                } else {
                    retry = setTimeout(sample, 1000);
                }
            }, { enableHighAccuracy: true, maximumAge: 0, timeout: remaining });
        }
        sample();
    });
}
*/
