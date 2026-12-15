import { ref, watch } from 'vue';

const THEME_STORAGE_KEY = 'omr-theme';

function resolveInitialTheme() {
  if (typeof window === 'undefined') return false;
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'dark') return true;
  if (saved === 'light') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

const isDark = ref(resolveInitialTheme());

function applyThemeClass(dark) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', dark);
}

applyThemeClass(isDark.value);

watch(isDark, (val) => {
  applyThemeClass(val);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, val ? 'dark' : 'light');
  } catch {
    // localStorage cheklangan muhitda jim o‘tkazib yuboriladi
  }
});

export function useTheme() {
  function toggleTheme() {
    isDark.value = !isDark.value;
  }

  return {
    isDark,
    toggleTheme,
  };
}
