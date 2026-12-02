// Arranque de la interfaz: la letra, los estilos, el tema guardado y la app.
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import "leaflet/dist/leaflet.css";
import "./styles/themes.css";
import "./styles/base.css";
import { mount } from "svelte";
import App from "./App.svelte";
import { applyTheme, ui } from "./lib/state.svelte";

applyTheme(ui.theme);

export default mount(App, { target: document.getElementById("app")! });
