import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';

type Theme = 'light' | 'dark' | 'system';

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  effectiveTheme: 'light' | 'dark';
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [theme, setThemeState] = useState<Theme>('system');
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>('light');

  // Function to get system theme
  const getSystemTheme = (): 'light' | 'dark' => {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  };

  // Function to calculate effective theme
  const calculateEffectiveTheme = (currentTheme: Theme): 'light' | 'dark' => {
    if (currentTheme === 'system') {
      return getSystemTheme();
    }
    return currentTheme;
  };

  // Apply theme to document
  const applyTheme = (themeToApply: 'light' | 'dark') => {
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(themeToApply);
    setEffectiveTheme(themeToApply);
  };

  // Set theme and update via API
  const setTheme = async (newTheme: Theme) => {
    setThemeState(newTheme);
    const effective = calculateEffectiveTheme(newTheme);
    applyTheme(effective);

    // Update user's theme preference via API
    if (user) {
      try {
        await api.put('/api/profile', { theme_mode: newTheme });
      } catch (error) {
        console.error('Failed to update theme preference:', error);
      }
    }
  };

  // Load user's theme preference from API
  useEffect(() => {
    if (user) {
      const loadUserTheme = async () => {
        try {
          const data = await api.get<{ theme_mode?: string }>('/api/profile');

          if (data?.theme_mode) {
            const userTheme = data.theme_mode as Theme;
            setThemeState(userTheme);
            const effective = calculateEffectiveTheme(userTheme);
            applyTheme(effective);
          }
        } catch (error) {
          console.error('Failed to load theme preference:', error);
        }
      };

      loadUserTheme();
    }
  }, [user]);

  // Listen for system theme changes
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const handleChange = () => {
      if (theme === 'system') {
        const systemTheme = getSystemTheme();
        applyTheme(systemTheme);
      }
    };

    mediaQuery.addEventListener('change', handleChange);

    // Apply initial theme
    const effective = calculateEffectiveTheme(theme);
    applyTheme(effective);

    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, effectiveTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
