import { render } from "@solidjs/web";
import "./style.css";
import "@fontsource-variable/inter/opsz.css";
import { App } from "./app/App";

render(() => <App />, document.querySelector("#root")!);
