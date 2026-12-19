import React from "react";
import heroSkyClouds from "../assets/brand/hero-sky-clouds-logo-4k.jpg";
import NavBar from "./Navbar";

export default function Home() {
  return (
    <section id="home" className="hero-shell">
      <div
        className="hero-card"
        style={{ backgroundImage: `url(${heroSkyClouds})` }}
        role="region"
        aria-label="BORGwithUS hero"
      >
        <div className="hero-scrim" aria-hidden="true" />
        <NavBar />

        <div className="hero-copy">
          <h1 className="hero-title">BORGwithUS</h1>
          <p className="hero-lede">
            Take your drinking to another level. One gallon jug, three ingredients, and a name nobody forgets.
          </p>
          <div className="hero-actions">
            <a className="btn btn-white" href="#borg">
              Name your BORG
            </a>
            <a className="btn btn-glass" href="#recipe">
              Get the recipe
            </a>
          </div>
        </div>

        <div className="hero-spacer" aria-hidden="true" />
      </div>
    </section>
  );
}
