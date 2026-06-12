import React, { useState } from "react";
import { X, RotateCw, ZoomIn, ZoomOut, Maximize, Sun, Contrast } from "lucide-react";

interface ImagePreviewProps {
  imageData: string;
  filename: string;
  rawText?: string;
  onClose: () => void;
}

export default function ImagePreview({ imageData, filename, rawText, onClose }: ImagePreviewProps) {
  const [rotation, setRotation] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(1);
  const [contrast, setContrast] = useState<number>(1);
  const [brightness, setBrightness] = useState<number>(1);

  const handleRotate = () => {
    setRotation((prev) => (prev + 90) % 360);
  };

  const handleZoomIn = () => {
    setZoom((prev) => Math.min(prev + 0.2, 3));
  };

  const handleZoomOut = () => {
    setZoom((prev) => Math.max(prev - 0.2, 0.5));
  };

  const handleReset = () => {
    setRotation(0);
    setZoom(1);
    setContrast(1);
    setBrightness(1);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className={`bg-white rounded-3xl overflow-hidden shadow-2xl flex flex-col w-full h-[85vh] transition-all duration-300 ${
        rawText ? "max-w-5xl" : "max-w-3xl"
      }`}>
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm">Görsel Analiz ve Denetim Penceresi</h3>
            <p className="text-slate-400 text-[10px] mt-0.5 truncate max-w-md">{filename}</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tools bar */}
        <div className="bg-slate-50 border-b border-gray-100 px-6 py-3 flex flex-wrap items-center justify-between gap-4 select-none">
          <div className="flex items-center gap-2">
            <button
              onClick={handleRotate}
              className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 hover:border-indigo-400 hover:text-indigo-600 text-xs font-semibold flex items-center gap-1.5 transition-all text-slate-700 cursor-pointer"
              title="90 Derece Döndür"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Döndür
            </button>
            <button
              onClick={handleZoomIn}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 hover:border-indigo-400 text-slate-700 transition-all cursor-pointer"
              title="Yakınlaştır"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleZoomOut}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 hover:border-indigo-400 text-slate-700 transition-all cursor-pointer"
              title="Uzaklaştır"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleReset}
              className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 hover:border-indigo-400 text-xs font-semibold transition-all text-slate-600 cursor-pointer"
            >
              Sıfırla
            </button>
          </div>

          {/* Quick CSS enhancement filters */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-slate-500">
              <Contrast className="w-3.5 h-3.5 text-indigo-500" />
              <span className="text-[10px] font-bold">Kontrast:</span>
              <input
                type="range"
                min="0.5"
                max="2.5"
                step="0.1"
                className="w-16 accent-indigo-600 cursor-pointer"
                value={contrast}
                onChange={(e) => setContrast(parseFloat(e.target.value))}
              />
            </div>
            <div className="flex items-center gap-1.5 text-slate-500">
              <Sun className="w-3.5 h-3.5 text-amber-500" />
              <span className="text-[10px] font-bold">Parlaklık:</span>
              <input
                type="range"
                min="0.5"
                max="2.0"
                step="0.1"
                className="w-16 accent-indigo-600 cursor-pointer"
                value={brightness}
                onChange={(e) => setBrightness(parseFloat(e.target.value))}
              />
            </div>
          </div>
        </div>

        {/* Image Stage split area */}
        <div className="flex-1 flex overflow-hidden bg-slate-950">
          
          {/* Main Zoomable Image Canvas */}
          <div className="flex-1 overflow-auto p-6 flex items-center justify-center relative custom-scrollbar select-none">
            <div
              className="transition-all duration-200 ease-out flex items-center justify-center max-w-full max-h-full"
              style={{
                transform: `rotate(${rotation}deg) scale(${zoom})`,
                filter: `contrast(${contrast}) brightness(${brightness})`,
              }}
            >
              <img
                src={imageData}
                alt="Z Raporu Kaynağı"
                className="max-h-[50vh] object-contain rounded-sm shadow-xl select-none"
                draggable="false"
              />
            </div>
          </div>

          {/* OCR Decoded Raw Text Area */}
          {rawText && (
            <div className="w-80 border-l border-slate-800 bg-[#0f172a] p-4 flex flex-col justify-start text-left select-text">
              <div className="pb-2 border-b border-slate-800 mb-3 flex justify-between items-center select-none">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-sans">
                  Yerel OCR Metin Dökümü
                </span>
                <span className="text-[8px] bg-emerald-500/10 text-emerald-400 px-1.5 py-0.2 rounded font-mono font-bold uppercase">
                  PaddleOCR
                </span>
              </div>
              <div className="flex-1 overflow-y-auto font-mono text-[10px] text-emerald-400/90 leading-relaxed custom-scrollbar bg-slate-900/50 p-3 rounded border border-slate-800">
                {rawText.split("\n").map((line, lIdx) => (
                  <div key={lIdx} className="hover:bg-slate-800/60 px-1 py-0.5 rounded select-text">
                    {line.trim() ? (
                      <span className="font-mono">{line}</span>
                    ) : (
                      <span className="block h-2 bg-slate-900/20"></span>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-3 text-[9px] text-slate-500 italic select-none">
                * Kelime dökümü, görseldeki karaktersel piksellerin doğrudan dönüştürülmüş halidir.
              </div>
            </div>
          )}

        </div>

        {/* Tip footer */}
        <div className="bg-slate-50 px-6 py-3 text-center border-t border-gray-100 text-[10px] text-gray-400 font-medium select-none">
          İpucu: Görsel üzerindeki yazıları daha kolay doğrulamak için Zoom ve Kontrast çubuklarını kullanın. {rawText && "Sağ panelde yerel OCR tarafından okunan ham dijital metinleri kopyalayabilirsiniz."}
        </div>
      </div>
    </div>
  );
}
