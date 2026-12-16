import { useEffect, useRef } from "react";
import { Vision } from "./Media";
export function CaptureDialog({
  source,
  close,
}: {
  source: "camera" | "screen";
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="Visual context"
      onCancel={close}
      className="center capture"
    >
      <div className="wrap">
        <div className="row">
          <strong>Visual context · {source}</strong>
          <button onClick={close}>Close and discard</button>
        </div>
        <Vision source={source} close={close} />
      </div>
    </dialog>
  );
}
