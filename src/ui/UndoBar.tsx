import { useEffect } from "react";
import { box, useUndo } from "@/state/box";
import { useLang } from "@/state/lang";

/** "Removed: gauze. Put back": nothing is lost because of one wrong tap. */
export function UndoBar() {
  const last = useUndo();
  const { t } = useLang();
  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(box.forgetUndo, 7000);
    return () => clearTimeout(timer);
  }, [last]);
  return (
    <div className="undo" role="status">
      {last && (
        <div className="undo-in" key={last.text}>
          <span>{last.text}</span>
          {last.lines && (
            <button type="button" onClick={() => box.undo()}>
              {t.undo.back}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
