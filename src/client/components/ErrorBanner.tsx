import React from 'react';
import { AlertCircle, X } from 'lucide-react';

interface ErrorBannerProps {
  message: string;
  onDismiss?: () => void;
  className?: string;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({ message, onDismiss, className = '' }) => {
  if (!message) return null;

  return (
    <div
      role="alert"
      className={`flex items-start gap-3 p-3.5 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-800 text-sm animate-in fade-in duration-200 ${className}`}
    >
      <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
      <div className="flex-1 font-normal leading-relaxed">{message}</div>
      {onDismiss && (
        <button
          onClick={onDismiss}
          className="p-1 rounded-md text-rose-400 hover:text-rose-700 hover:bg-rose-100/60 transition-colors"
          aria-label="Dismiss error"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
