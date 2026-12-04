'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
const Context = createContext<{
  theme: 'light' | 'dark';
  toggle: () => void;
  collapsed: boolean;
  setCollapsed: (value: boolean) => void;
} | null>(null);
export function ShellPreferences({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<'light' | 'dark'>('light'),
    [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return (
    <Context.Provider
      value={{
        theme,
        toggle: () => setTheme((value) => (value === 'light' ? 'dark' : 'light')),
        collapsed,
        setCollapsed,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useShellPreferences() {
  const value = useContext(Context);
  if (!value) throw new Error('Shell preferences provider required');
  return value;
}
