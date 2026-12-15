const OPENCV_CDN_URLS = [
  'https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.10.0-release.1/dist/opencv.js',
  'https://docs.opencv.org/4.10.0/opencv.js',
];

let loadPromise = null;

export function isOpenCvReady() {
  return typeof window !== 'undefined' && Boolean(window.cv && window.cv.Mat);
}

function waitForCvInitialization(timeoutMs = 35000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();

    function checkReady() {
      const cv = window.cv;
      if (cv && cv.Mat) {
        resolve(cv);
        return true;
      }
      return false;
    }

    if (checkReady()) return;

    // @techstark/opencv-js ba’zan Promise qaytaradi
    if (window.cv && typeof window.cv.then === 'function') {
      window.cv
        .then((resolvedCv) => {
          if (resolvedCv && resolvedCv.Mat) {
            window.cv = resolvedCv;
            resolve(resolvedCv);
          } else if (!checkReady()) {
            reject(new Error('OpenCV.js moduli to‘liq ishga tushmadi.'));
          }
        })
        .catch((err) => reject(err));
      return;
    }

    if (window.cv && typeof window.cv === 'object') {
      const prevCallback = window.cv.onRuntimeInitialized;
      window.cv.onRuntimeInitialized = () => {
        if (typeof prevCallback === 'function') prevCallback();
        if (checkReady()) return;
      };
    }

    const interval = setInterval(() => {
      if (checkReady()) {
        clearInterval(interval);
        return;
      }
      if (Date.now() - start > timeoutMs) {
        clearInterval(interval);
        reject(new Error('OpenCV.js WASM ishga tushishi vaqtdan oshib ketdi.'));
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
    script.crossOrigin = 'anonymous';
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

    for (let i = 0; i < OPENCV_CDN_URLS.length; i += 1) {
      const url = OPENCV_CDN_URLS[i];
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
