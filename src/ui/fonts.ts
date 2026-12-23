import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/libre-caslon-text/400.css';
import '@fontsource/libre-caslon-text/700.css';
import '@fontsource-variable/noto-kufi-arabic';
import '@fontsource/noto-sans-tifinagh';
/** Canvas text only uses fonts that are already loaded. */
export const fontsReady = () => Promise.all(['600 40px "Archivo Variable"', '400 40px "Libre Caslon Text"', '600 40px "Noto Kufi Arabic Variable"', '400 40px "Noto Sans Tifinagh"'].map((f, i) => document.fonts.load(f, i === 2 ? 'سوس' : i === 3 ? 'ⵙⵓⵙ' : 'Aé')).concat([document.fonts.load('700 expanded 40px "Archivo Variable"')]).map(p => p.catch(() => []))).then(() => {});
