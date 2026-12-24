import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import App from "@/App";
import { guessLang, isLang, loadDict } from "@/state/lang";
import { CrashGuard } from "@/ui/CrashGuard";
import "@/styles/base.css";
import "@/styles/home.css";
import "@/styles/goods.css";
import "@/styles/shelf.css";
import "@/styles/box.css";
import "@/styles/pages.css";

const first = location.pathname.split("/")[1];
loadDict(isLang(first) ? first : first === "admin" ? "ru" : guessLang()).catch(() => {});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CrashGuard>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </CrashGuard>
  </StrictMode>,
);
