import React from 'react';
import { LanguageOption } from '../types';

interface LanguageSelectorProps {
  languages: LanguageOption[];
  value: string;
  onChange: (code: string) => void;
  id?: string;
  label?: string;
  className?: string;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  languages,
  value,
  onChange,
  id = 'target-language-select',
  label,
  className = '',
}) => {
  const major = languages.filter((l) => l.group === 'major');
  const global = languages.filter((l) => l.group === 'global');
  const nigerian = languages.filter((l) => l.group === 'nigerian');

  return (
    <div className={className}>
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-slate-700 mb-1.5"
        >
          {label}
        </label>
      )}
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
      >
        {major.length > 0 && (
          <optgroup label="Major World Languages">
            {major.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.name} — {lang.nativeName}
              </option>
            ))}
          </optgroup>
        )}
        {global.length > 0 && (
          <optgroup label="Global &amp; Regional Languages">
            {global.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.name} — {lang.nativeName}
              </option>
            ))}
          </optgroup>
        )}
        {nigerian.length > 0 && (
          <optgroup label="Nigerian Regional Languages">
            {nigerian.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.name} — {lang.nativeName}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </div>
  );
};
