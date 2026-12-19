import React from "react";
import TroubleMark from "./TroubleMark";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("ErrorBoundary caught an error:", error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    const { inline = false, title, message } = this.props;

    if (inline) {
      return (
        <section className="error-inline" role="alert">
          <div className="error-inline-icon" aria-hidden="true">
            <TroubleMark size={28} />
          </div>
          <div className="error-inline-copy">
            <h2 className="error-inline-title">{title ?? "This section hit a snag"}</h2>
            <p className="error-inline-text">
              {message ?? "Couldn't load the BORG builder right now. Reload the page to try again."}
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={this.handleReload}>
            Reload page
          </button>
        </section>
      );
    }

    return (
      <div className="auth-page error-page">
        <header className="subpage-header-wrap">
          <div className="subpage-header">
            <a href="/" className="subpage-brand" aria-label="BORGwithUS, home">
              <TroubleMark size={28} />
              <span>BORGwithUS</span>
            </a>
            <a href="/" className="subpage-home-pill">
              Back home
            </a>
          </div>
        </header>
        <main className="auth-main">
          <div className="wrap">
            <div className="error-card">
              <div className="error-hero">
                <TroubleMark className="error-watermark" size={160} />
                <div className="error-badge" aria-hidden="true">
                  <TroubleMark size={36} />
                </div>
                <h1 className="error-title">{title ?? "Something spilled"}</h1>
                <p className="error-lede">
                  {message ??
                    "We hit an unexpected snag loading this page. Reload to try again or head back home."}
                </p>
              </div>
              <div className="error-actions">
                <button type="button" className="btn btn-primary" onClick={this.handleReload}>
                  Reload page
                </button>
                <a href="/" className="btn btn-secondary">
                  Back home
                </a>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }
}
