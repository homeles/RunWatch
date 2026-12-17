import React, { useEffect, useId, useRef } from 'react';
import { Icon } from '../../common/components/Watch';

export default function SettingsDialog({ title, children, onClose, actions }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    return () => dialog.close?.();
  }, []);
  return (
    <dialog
      ref={ref}
      className="pane settings-dialog"
      aria-labelledby={titleId}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div>
        <div className="ph">
          <h2 id={titleId}>{title}</h2>
          <div className="space" />
          <button type="button" className="link" aria-label="Close dialog" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="settings-content">{children}</div>
        <div className="settings-actions">
          <button type="button" className="ctrl" onClick={onClose}>
            {actions ? 'Cancel' : 'Close'}
          </button>
          {actions}
        </div>
      </div>
    </dialog>
  );
}
