import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import App from "@/App";
import { guessLang, isLang, loadDict } from "@/state/lang";
import "@/styles/base.css";
import "@/styles/home.css";
import "@/styles/goods.css";
import "@/styles/shelf.css";
import "@/styles/box.css";
import "@/styles/pages.css";

const first = location.pathname.split("/")[1];
void loadDict(isLang(first) ? first : first === "admin" ? "ru" : guessLang());

// after an update the files of the old version are gone: load the page once more
window.addEventListener("vite:preloadError", (e) => {
  if (sessionStorage.getItem("mc_reloaded")) return;
  sessionStorage.setItem("mc_reloaded", "1");
  e.preventDefault();
  location.reload();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
