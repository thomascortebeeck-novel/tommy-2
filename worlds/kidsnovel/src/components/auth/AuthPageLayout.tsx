import React from 'react';
import { Link } from 'react-router-dom';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import logoColor from '@/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png';

interface AuthPageLayoutProps {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
}

export const AuthPageLayout: React.FC<AuthPageLayoutProps> = ({ children, title, subtitle }) => {
  return (
    <div className="min-h-screen bg-vanilla-light flex flex-col">
      <div className="absolute top-4 right-4 z-10">
        <LanguageSwitcher />
      </div>
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex justify-center">
            <Link to="/">
              <img src={logoColor} alt="KidsNovel" className="h-12 cursor-pointer hover:opacity-80 transition-opacity" />
            </Link>
          </div>
          {title && (
            <div className="text-center space-y-2">
              <h1 className="text-3xl font-bold">{title}</h1>
              {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
            </div>
          )}
          <div className="bg-card rounded-2xl shadow-card p-6 sm:p-8">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};
