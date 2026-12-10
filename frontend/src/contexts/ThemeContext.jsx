import React, { createContext, useContext, useState, useEffect } from 'react';

const ThemeContext = createContext();

// oxlint-disable-next-line react/only-export-components
export const useTheme = () => useContext(ThemeContext);

export const ThemeProvider = ({ children }) => {
  const queryParams = new URLSearchParams(window.location.search);
  const isPrintMode = queryParams.get('print') === 'true';
  const urlTheme = queryParams.get('theme');

  const [theme, setTheme] = useState(isPrintMode ? (urlTheme || 'light') : 'light'); // 'dark' or 'light'


  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === 'dark') {
      root.classList.remove('light');
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
