import { createContext, useContext } from "react";
import type { Account } from "../types/account";
import type { Transaction } from "../types/transaction";
import type { Change, DateWindow, Ledger } from "./ledger";
import type { Source } from "./store";
export type Popup =
  | { name: "account"; account?: Account }
  | { name: "entry"; entry?: Transaction; from?: string; to?: string }
  | { name: "settings" | "import" | "date" | "start" };
export type Filters = {
  account?: string;
  category?: string;
  type?: string;
  period?: boolean;
  review?: string;
};
export type Manager = {
  book: Ledger;
  source: Source;
  today: string;
  range: DateWindow;
  anchor: string;
  money: (amount: number) => string;
  save: (change: Change) => Promise<void>;
  saving: boolean;
  open: (popup: Popup | null) => void;
  history: (filters?: Filters) => void;
  jump: (date: string) => void;
};
export const Context = createContext<Manager | null>(null);
export function useManager() {
  return useContext(Context)!;
}
