import React, { useState, useRef } from "react";
import { Upload, FileImage, ShieldCheck, RefreshCw, AlertTriangle, Play } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { ProcessingFile } from "../types";

interface ZReportUploaderProps {
  files: ProcessingFile[];
  onFilesSelected: (selectedFiles: File[]) => void;
  onStartProcessing: () => void;
  onClear: () => void;
  isProcessing: boolean;
}

export default function ZReportUploader({
  files,
  onFilesSelected,
  onStartProcessing,
  onClear,
  isProcessing,
}: ZReportUploaderProps) {
  const [isDragActive, setIsDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setIsDragActive(true);
    } else if (e.type === "dragleave") {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const selected = (Array.from(e.dataTransfer.files) as File[]).filter((file) =>
        file.type.startsWith("image/")
      );
      if (selected.length > 0) {
        onFilesSelected(selected);
      }
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selected = (Array.from(e.target.files) as File[]).filter((file) =>
        file.type.startsWith("image/")
      );
      onFilesSelected(selected);
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  return (
    <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-4">
      <h2 className="text-xs font-bold text-slate-800 mb-3 flex items-center gap-1.5 uppercase tracking-wide">
        <Upload className="w-4 h-4 text-emerald-600" />
        Belge ve Z Raporu Kaynakları
      </h2>

      {/* Drag & Drop Area */}
      <div
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`relative overflow-hidden cursor-pointer rounded border border-dashed transition-all duration-300 p-4 text-center flex flex-col items-center justify-center ${
          isDragActive
            ? "border-emerald-500 bg-emerald-50/20"
            : "border-slate-300 hover:border-emerald-400 hover:bg-slate-50/60"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          multiple
          accept="image/*"
          onChange={handleChange}
          disabled={isProcessing}
        />

        <Upload className="w-5 h-5 text-slate-400 mb-2" />

        <p className="text-[11px] font-bold text-slate-700">
          Z Raporlarınızı sürükleyin veya <span className="text-blue-600 underline">seçin</span>
        </p>
        <p className="text-[10px] text-slate-400 mt-1">
          PNG, JPG, JPEG, WEBP taramaları desteklenir
        </p>

        {isDragActive && (
          <div className="absolute inset-0 bg-emerald-500/10 backdrop-blur-3xs flex items-center justify-center pointer-events-none">
            <span className="text-emerald-700 font-bold text-xs">
              Dosyayı Bırakın
            </span>
          </div>
        )}
      </div>

      {/* File List */}
      {files.length > 0 && (
        <div className="mt-4 border-t border-slate-200 pt-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-600 uppercase">
              Aktif Kuyruk ({files.length})
            </span>
            <button
              onClick={onClear}
              disabled={isProcessing}
              className="text-[10px] font-bold text-rose-600 hover:text-rose-700 disabled:opacity-40 transition-colors uppercase cursor-pointer"
            >
              Temizle
            </button>
          </div>

          <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
            <AnimatePresence initial={false}>
              {files.map((file) => (
                <motion.div
                  key={file.id}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  className="flex items-center justify-between p-2 bg-slate-50 hover:bg-slate-100 rounded border border-slate-200 transition-colors"
                >
                  <div className="flex items-center gap-2 overflow-hidden mr-3">
                    <FileImage className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <div className="text-left overflow-hidden">
                      <p className="text-[11px] font-medium text-slate-700 truncate">
                        {file.filename}
                      </p>
                      <p className="text-[9px] text-slate-400">{formatSize(file.size)}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    {/* Status Indicator */}
                    {file.status === "idle" && (
                      <span className="text-[9px] bg-slate-200 text-slate-600 px-1.5 py-0.2 rounded font-bold uppercase">
                        Bekliyor
                      </span>
                    )}
                    {file.status === "processing" && (
                      <span className="text-[9px] bg-blue-50 text-blue-600 px-1.5 py-0.2 rounded font-bold flex items-center gap-1 border border-blue-100 select-none uppercase">
                        <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                        Analiz...
                      </span>
                    )}
                    {file.status === "success" && (
                      <span className="text-[9px] bg-emerald-50 text-emerald-600 px-1.5 py-0.2 rounded font-bold flex items-center gap-1 border border-emerald-100 uppercase">
                        <ShieldCheck className="w-2.5 h-2.5" />
                        Tamam
                      </span>
                    )}
                    {file.status === "error" && (
                      <div className="flex items-center">
                        <span className="text-[9px] bg-rose-50 text-rose-600 px-1.5 py-0.2 rounded font-bold flex items-center gap-1 border border-rose-100 uppercase" title={file.error}>
                          Hata
                        </span>
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          <div className="mt-3">
            <button
              onClick={onStartProcessing}
              disabled={isProcessing || !files.some((f) => f.status === "idle")}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-1.5 px-3 rounded shadow-sm hover:shadow-md transition-all flex items-center justify-center gap-1.5 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed cursor-pointer uppercase"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  İnceleniyor...
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 fill-current" />
                  İncelemeyi Başlat
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
