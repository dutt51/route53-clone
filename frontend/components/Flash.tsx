"use client";
import { createContext, useCallback, useContext, useState } from "react";

type Kind = "success" | "error" | "info";
interface Item { id: number; kind: Kind; text: string }
const Ctx = createContext<{ flash: (kind: Kind, text: string) => void }>({ flash: () => {} });
export const useFlash = () => useContext(Ctx);

let counter = 0;
export function FlashProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const dismiss = (id: number) => setItems((l) => l.filter((i) => i.id !== id));
  const flash = useCallback((kind: Kind, text: string) => {
    const id = ++counter;
    setItems((l) => [...l, { id, kind, text }]);
    setTimeout(() => setItems((l) => l.filter((i) => i.id !== id)), 8000);
  }, []);

  return (
    <Ctx.Provider value={{ flash }}>
      <div className="flashes">
        {items.map((i) => (
          <div key={i.id} className={`flash ${i.kind}`}>
            <span className="flash-icon">{i.kind === "success" ? "✔" : i.kind === "error" ? "✖" : "i"}</span>
            <span className="flash-text">{i.text}</span>
            <button className="flash-x" onClick={() => dismiss(i.id)} aria-label="Dismiss">×</button>
          </div>
        ))}
      </div>
      {children}
    </Ctx.Provider>
  );
}
