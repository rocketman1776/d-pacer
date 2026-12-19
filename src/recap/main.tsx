import React from "react"
import ReactDOM from "react-dom/client"
import "@fontsource-variable/inter"
// Archivo for the page chrome: self-hosted, the weight axis only (34 kB, not the 88 kB width file the
// planner needs for its wide numbers). The slides use Inter, which loads only once they play.
import "@fontsource-variable/archivo/wght.css"
import RecapApp from "./RecapApp"
import "./recap.css"

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RecapApp />
  </React.StrictMode>,
)
