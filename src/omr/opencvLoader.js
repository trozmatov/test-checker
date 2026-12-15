const OPENCV_SOURCES = [
  '/vendor/opencv.js',
  'https://docs.opencv.org/4.10.0/opencv.js',
  'https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.10.0-release.1/dist/opencv.js',
];

let loadPromise = null;

export function isOpenCvReady() {
  return typeof window !== 'undefined' && Boolean(window.cv && window.cv.Mat);
}

function waitForCvInitialization(timeoutMs = 35000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    let settled = false;

    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      clearInterval(interval);
      fn(arg);
    };

    function checkReady() {
      const cv = window.cv;
      if (cv && cv.Mat) {
        finish(resolve, cv);
        return true;
      }
      return false;
    }

    if (checkReady()) return;

    // @techstark/opencv-js Promise qaytaradi
    if (window.cv && typeof window.cv.then === 'function') {
      window.cv
        .then((resolvedCv) => {
          if (resolvedCv && resolvedCv.Mat) {
            window.cv = resolvedCv;
            finish(resolve, resolvedCv);
          } else if (!checkReady()) {
            finish(reject, new Error('OpenCV.js moduli to‘liq ishga tushmadi.'));
          }
        })
        .catch((err) => finish(reject, err));
    } else if (window.cv?.ready && typeof window.cv.ready.then === 'function') {
      window.cv.ready
        .then((resolvedCv) => {
          if (resolvedCv && resolvedCv.Mat) {
            window.cv = resolvedCv;
            finish(resolve, resolvedCv);
          } else {
            checkReady();
          }
        })
        .catch((err) => finish(reject, err));
    } else if (window.cv && typeof window.cv === 'object') {
      const prevCallback = window.cv.onRuntimeInitialized;
      window.cv.onRuntimeInitialized = () => {
        if (typeof prevCallback === 'function') prevCallback();
        checkReady();
      };
    }

    const interval = setInterval(() => {
      if (checkReady()) return;
      if (Date.now() - start > timeoutMs) {
        finish(reject, new Error('OpenCV.js WASM ishga tushishi vaqtdan oshib ketdi.'));
      }
    }, 80);
  });
}

function loadScript(url) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-opencv-src="${url}"]`);
    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error(`OpenCV skriptini yuklab bo‘lmadi: ${url}`)),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    script.dataset.opencvSrc = url;

    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => {
      script.remove();
      reject(new Error(`OpenCV skriptini yuklab bo‘lmadi: ${url}`));
    };

    document.head.appendChild(script);
  });
}

/**
 * OpenCV.js (WASM) kutubxonasini bir marta yuklab, tayyor `cv` obyektini qaytaradi.
 */
export async function loadOpenCv({ onStatus } = {}) {
  if (typeof window === 'undefined') {
    throw new Error('OpenCV.js faqat brauzer muhitida ishlaydi.');
  }

  if (isOpenCvReady()) {
    return window.cv;
  }

  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = (async () => {
    let lastError = null;

    for (let i = 0; i < OPENCV_SOURCES.length; i += 1) {
      const url = OPENCV_SOURCES[i];
      try {
        onStatus?.(
          i === 0
            ? 'OpenCV.js (WASM) yuklanmoqda...'
            : 'Zaxira manbadan OpenCV.js yuklanmoqda...'
        );
        await loadScript(url);
        onStatus?.('WASM dvigateli ishga tushirilmoqda...');
        const cv = await waitForCvInitialization();
        onStatus?.('OpenCV.js tayyor');
        return cv;
      } catch (err) {
        lastError = err;
      }
    }

    loadPromise = null;
    throw lastError || new Error('OpenCV.js yuklanmadi. Internet aloqasini tekshiring.');
  })();

  return loadPromise;
}
