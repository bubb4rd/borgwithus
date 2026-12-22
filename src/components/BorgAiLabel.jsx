import React from "react";
import { Link } from "react-router-dom";

// Linked "BORG AI" wordmark for headings: opens the dedicated BORG AI page.
export default function BorgAiLabel() {
  return (
    <Link to="/borgai" className="ai-brand">
      BORG AI
    </Link>
  );
}
