import React, { useRef, useState, type DragEvent, type ChangeEvent } from 'react';
import { UploadCloud, FolderOpen } from 'lucide-react';

interface FilePickerProps {
  onFilesSelected: (files: File[]) => void;
  disabled?: boolean;
}

export const FilePicker: React.FC<FilePickerProps> = ({ onFilesSelected, disabled = false }) => {
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (disabled) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const filesArray = Array.from(e.dataTransfer.files);
      onFilesSelected(filesArray);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const filesArray = Array.from(e.target.files);
      onFilesSelected(filesArray);
      // Reset input value so same files can be chosen again if needed
      e.target.value = '';
    }
  };

  const triggerPicker = () => {
    if (!disabled && inputRef.current) {
      inputRef.current.click();
    }
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={triggerPicker}
      className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all duration-200 ${
        isDragging
          ? 'border-emerald-500 bg-emerald-50/60 scale-[1.01]'
          : disabled
            ? 'border-slate-200 bg-slate-50/50 cursor-not-allowed opacity-60'
            : 'border-slate-200/90 hover:border-emerald-400/80 hover:bg-slate-50/60 bg-white'
      }`}
    >
      <input
        type="file"
        ref={inputRef}
        multiple
        onChange={handleFileInputChange}
        disabled={disabled}
        className="hidden"
      />

      <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3 shadow-xs">
        <UploadCloud className="w-6 h-6 stroke-[2]" />
      </div>

      <h3 className="text-sm font-semibold text-slate-800 mb-1">
        Choose files or drag & drop here
      </h3>
      <p className="text-xs text-slate-500 max-w-xs mx-auto mb-4">
        Supports any file format (photos, 4K videos, documents, APKs) up to 20 GB.
      </p>

      <button
        type="button"
        disabled={disabled}
        className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white text-xs font-medium rounded-xl shadow-xs transition-colors"
      >
        <FolderOpen className="w-4 h-4" />
        <span>Select Files from Mac</span>
      </button>

      <p className="text-[11px] text-slate-500 mt-2.5">
        Tip: Click the green <span className="font-semibold text-emerald-700">"Insert from Phone"</span> button above to snap photos directly with your phone!
      </p>
    </div>
  );
};
