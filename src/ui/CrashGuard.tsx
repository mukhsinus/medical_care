import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

/** One broken page must not leave a white screen: the header stays and there is a way out. */
export class CrashGuard extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <section className="page">
        <h1 className="h2">:(</h1>
        <div className="row-gap">
          <button className="pill dark" type="button" onClick={() => location.reload()}>
            ↻ medicare.uz
          </button>
          <a className="pill line" href="tel:+998559013022">
            +998 55 901 3022
          </a>
        </div>
      </section>
    );
  }
}
