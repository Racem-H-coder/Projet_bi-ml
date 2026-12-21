const SCRIPT_THEME = 'try{if(localStorage.getItem("vigie-theme")==="jour")document.documentElement.dataset.theme="jour"}catch(e){}';

/** Applique le thème mémorisé avant le premier rendu (évite un flash en mode Jour). */
export function BasculeThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT_THEME }} />;
}
