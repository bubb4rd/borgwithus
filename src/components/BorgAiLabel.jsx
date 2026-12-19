import React, { useId, useRef } from "react";
import { createPortal } from "react-dom";

export function useBorgAiBeta() {
  const dialogRef = useRef(null);
  const titleId = useId();

  const open = () => {
    if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  };
  const close = () => dialogRef.current?.close();

  const dialog = createPortal(
    <dialog
      ref={dialogRef}
      className="beta-dialog"
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="bwu-modal-card">
        <div className="bwu-modal-head">
          <div>
            <p className="bwu-modal-eyebrow">Heads up</p>
            <h2 id={titleId} className="bwu-modal-title">
              BORG AI is in beta
            </h2>
          </div>
          <button type="button" className="bwu-modal-close" aria-label="Close" onClick={close}>
            ×
          </button>
        </div>
        <div className="bwu-modal-body">
          <p>
            It&apos;s still early days. The AI can come up with names that miss the mark, make no sense, or
            sound a lot like ones we already have, and sometimes it times out or crashes outright.
          </p>
          <p>If it comes up empty, your credit is refunded. Keep the good ones, roll past the rest.</p>
        </div>
        <div className="bwu-modal-actions">
          <button type="button" className="btn btn-primary" onClick={close} autoFocus>
            Got it
          </button>
        </div>
      </div>
    </dialog>,
    document.body
  );

  return { open, dialog };
}

export default function BorgAiLabel() {
  const { open, dialog } = useBorgAiBeta();

  return (
    <>
      <button type="button" className="ai-brand" aria-haspopup="dialog" onClick={open}>
        BORG AI
      </button>
      {dialog}
    </>
  );
}
