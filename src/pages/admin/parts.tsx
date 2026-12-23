import { Search } from "@/ui/icons";
import type { Pages } from "./types";

export function Find({ label, value, set }: { label: string; value: string; set: (text: string) => void }) {
  return (
    <label className="adm-find">
      <Search />
      <input type="search" aria-label={label} placeholder={label} autoComplete="off" value={value} onChange={(e) => set(e.target.value)} />
    </label>
  );
}

export function Pager({ at, set }: { at: Pages; set: (page: string) => void }) {
  if (at.pages < 2) return null;
  return (
    <nav className="adm-pager" aria-label="Страницы">
      <button className="pill line small" type="button" disabled={at.page < 2} onClick={() => set(String(at.page - 1))}>
        Назад
      </button>
      <span>
        {at.page} из {at.pages}
      </span>
      <button className="pill line small" type="button" disabled={at.page >= at.pages} onClick={() => set(String(at.page + 1))}>
        Дальше
      </button>
    </nav>
  );
}
