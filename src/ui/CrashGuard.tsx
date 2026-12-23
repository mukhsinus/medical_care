import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import type { Dict } from "@/locales/ru";

/**
 * One broken page must not leave a white screen: the header stays and there is a way out.
 * Around the whole site it stands without `t`: the words may be the very thing that is missing.
 */
export class CrashGuard extends Component<{ children: ReactNode; t?: Dict }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }
  render() {
    if (!this.state.broken) return this.props.children;
    const { t } = this.props;
    return (
      <section className="page">
        <h1 className="h2">{t ? t.errors.page : ":("}</h1>
        <div className="row-gap">
          <button className="pill dark" type="button" onClick={() => location.reload()}>
            {t ? t.errors.retry : "↻ medicare.uz"}
          </button>
          <a className="pill line" href="tel:+998559013022">
            +998 55 901 3022
          </a>
        </div>
      </section>
    );
  }
}
