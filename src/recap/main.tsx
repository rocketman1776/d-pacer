import React from "react"
import ReactDOM from "react-dom/client"
import "@fontsource-variable/inter"
import RecapApp from "./RecapApp"
import "./recap.css"

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RecapApp />
  </React.StrictMode>,
)
