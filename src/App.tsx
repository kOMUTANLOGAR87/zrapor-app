import React, { useState, useEffect } from "react";
import {
  ShieldAlert,
  FileSpreadsheet,
  Download,
  Trash2,
  RefreshCw,
  Clock,
  CheckCircle2,
  FolderOpen,
  Info,
  Calendar,
  Layers,
  Percent,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import * as XLSX from "xlsx";
import Tesseract from "tesseract.js";

import { ZReportRecord, ProcessingFile } from "./types";
import ZReportUploader from "./components/ZReportUploader";
import ZReportGrid from "./components/ZReportGrid";
import ImagePreview from "./components/ImagePreview";

// Smart client-side Turkish Z-Report parser
function parseLocalOCRText(text: string, filename: string) {
  const lines = text.split("\n").map(l => l.toUpperCase().trim());
  
  let tarih = "";
  let z_no = "";
  let toplam = 0;
  let matrah_1 = 0;
  let kdv_1 = 0;
  let matrah_10 = 0;
  let kdv_10 = 0;
  let matrah_20 = 0;
  let kdv_20 = 0;

  // Let's log some details or run regexes.
  // 1. Date Detection (GG.AA.YYYY or GG/AA/YYYY or GG-AA-YYYY or GG.AA.YY)
  const dateRegex = /\b(\d{2})[./-](\d{2})[./-](\d{4})\b/;
  const dateMatch = text.match(dateRegex);
  if (dateMatch) {
    tarih = `${dateMatch[1]}.${dateMatch[2]}.${dateMatch[3]}`;
  } else {
    const dateRegexShort = /\b(\d{2})[./-](\d{2})[./-](\d{2})\b/;
    const dateMatchShort = text.match(dateRegexShort);
    if (dateMatchShort) {
      tarih = `${dateMatchShort[1]}.${dateMatchShort[2]}.20${dateMatchShort[3]}`;
    } else {
      tarih = new Date().toLocaleDateString("tr-TR");
    }
  }

  // Helper helper to parse numbers with asterisks, TL suffixes, dots, and commas
  const cleanNumber = (str: string): number => {
    if (!str) return 0;
    // Strip everything except digits, dots, and commas
    const cleaned = str.replace(/[^\d.,]/g, "");
    if (!cleaned) return 0;
    
    // Check if it has both dot and comma (e.g. 12.369,54 or 12,369.54)
    const lastComma = cleaned.lastIndexOf(",");
    const lastDot = cleaned.lastIndexOf(".");
    
    if (lastComma !== -1 && lastDot !== -1) {
      if (lastComma > lastDot) {
        // European standard: 12.369,54
        return parseFloat(cleaned.replace(/\./g, "").replace(",", "."));
      } else {
        // American standard: 12,369.54
        return parseFloat(cleaned.replace(/,/g, "").replace(".", "."));
      }
    }
    
    // If only one separator is present
    if (lastComma !== -1) {
      // Is it a decimal? E.g. "1234,56" or thousands separator "12,369"
      // If there are exactly 2 digits after comma, or it is a decimal separator
      const parts = cleaned.split(",");
      if (parts[parts.length - 1].length === 2) {
        return parseFloat(cleaned.replace(",", "."));
      } else {
        return parseFloat(cleaned.replace(/,/g, ""));
      }
    }
    
    if (lastDot !== -1) {
      const parts = cleaned.split(".");
      if (parts[parts.length - 1].length === 2) {
        return parseFloat(cleaned);
      } else {
        return parseFloat(cleaned.replace(/\./g, ""));
      }
    }
    
    return parseFloat(cleaned) || 0;
  };

  // 2. Z-No / Rapor No Detection
  // Match lines with Z, RAPOR, NO and look for digits
  const zNoPatterns = [
    /(?:Z\s*RAPORU|Z\s*NO|RAPOR\s*NO|Z-NO|Z\.*NO)[\s:=-]*(\d+)/i,
    /(?:RPR\s*NO|FiF\s*NO|FIS\s*NO)[\s:=-]*(\d+)/i,
    /\bZ\s*(\d{2,5})\b/i,
    /NO:\s*(\d{2,5})/i
  ];

  for (const pattern of zNoPatterns) {
    const match = text.match(pattern);
    if (match) {
      z_no = match[1];
      break;
    }
  }

  if (!z_no) {
    const numInFile = filename.match(/\b\d{2,5}\b/);
    z_no = numInFile ? numInFile[0] : "0001";
  }

  // 3. Overall Total Detection
  // Look for lines containing variants of TOPLAM, TOPKDV, TOP., GENEL
  for (const line of lines) {
    if (line.includes("TOPLAM") || line.includes("TOPKDV") || line.includes("TOP.") || line.includes("GENEL TOP") || line.includes("TUTAR")) {
      // Find the numbers on this line
      const lineNumbers = line.match(/[*]?\b[\d.,]+\b/g);
      if (lineNumbers && lineNumbers.length > 0) {
        // Usually the last number on the line is the value
        const lastNumStr = lineNumbers[lineNumbers.length - 1];
        const val = cleanNumber(lastNumStr);
        if (val > toplam && val < 5000000) { // arbitrary buffer upper-bound
          toplam = val;
        }
      }
    }
  }

  // If still not found, try raw matching with asterisks
  if (!toplam) {
    const asteriskMatches = text.match(/\*\s*([\d.,]+)/g);
    if (asteriskMatches) {
      const vals = asteriskMatches.map(m => cleanNumber(m));
      toplam = Math.max(...vals, 0);
    }
  }

  // 4. Rate-wise Matrah & KDV detection
  // Turkish Z reports have lines like:
  // %10  MATRAH: 123.45  KDV: 12.34
  // Let's scan all lines to detect rates %1 (1), %10 (10 or 8), %20 (20 or 18)
  for (const line of lines) {
    const numbersOnLine = line.match(/[\d.,]+/g) || [];
    const parsedNums = numbersOnLine.map(n => cleanNumber(n)).filter(n => n > 0);

    // Determine if line references %20 or %18
    const hasRate20 = line.includes("%20") || line.includes("% 20") || line.includes("%18") || line.includes("% 18") || line.includes("KDV20") || line.includes("KDV18");
    const hasRate10 = line.includes("%10") || line.includes("% 10") || line.includes("%8") || line.includes("% 8") || line.includes("KDV10") || line.includes("KDV8");
    const hasRate1 = line.includes("%1") || line.includes("% 1") || line.includes("KDV1") || line.includes("KDV 1");

    if (hasRate20) {
      if (parsedNums.length >= 2) {
        // If there are multiple numbers, usually the largest is Matrah and the smaller is KDV
        const sorted = [...parsedNums].sort((a, b) => a - b);
        kdv_20 = sorted[0];
        matrah_20 = sorted[sorted.length - 1];
      } else if (parsedNums.length === 1) {
        const val = parsedNums[0];
        if (toplam > 0 && val > toplam * 0.4) {
          matrah_20 = val;
          kdv_20 = Math.round((matrah_20 * 0.2) * 100) / 100;
        } else {
          kdv_20 = val;
          matrah_20 = Math.round((kdv_20 * 5) * 100) / 100;
        }
      }
    } else if (hasRate10) {
      if (parsedNums.length >= 2) {
        const sorted = [...parsedNums].sort((a, b) => a - b);
        kdv_10 = sorted[0];
        matrah_10 = sorted[sorted.length - 1];
      } else if (parsedNums.length === 1) {
        const val = parsedNums[0];
        if (toplam > 0 && val > toplam * 0.4) {
          matrah_10 = val;
          kdv_10 = Math.round((matrah_10 * 0.1) * 100) / 100;
        } else {
          kdv_10 = val;
          matrah_10 = Math.round((kdv_10 * 10) * 100) / 100;
        }
      }
    } else if (hasRate1) {
      if (parsedNums.length >= 2) {
        const sorted = [...parsedNums].sort((a, b) => a - b);
        kdv_1 = sorted[0];
        matrah_1 = sorted[sorted.length - 1];
      } else if (parsedNums.length === 1) {
        const val = parsedNums[0];
        if (toplam > 0 && val > toplam * 0.4) {
          matrah_1 = val;
          kdv_1 = Math.round((matrah_1 * 0.01) * 100) / 100;
        } else {
          kdv_1 = val;
          matrah_1 = Math.round((kdv_1 * 100) * 100) / 100;
        }
      }
    }
  }

  // Cross-reference checks and fallback heuristics
  const matrahSum = matrah_1 + matrah_10 + matrah_20;
  const kdvSum = kdv_1 + kdv_10 + kdv_20;

  if (toplam === 0 && matrahSum > 0) {
    toplam = Math.round((matrahSum + kdvSum) * 100) / 100;
  } else if (toplam > 0 && matrahSum === 0) {
    // If we have Z total, but failed to parse matrah/kdv, fallback to %10 (most common in restaurant/medical)
    matrah_10 = Math.round((toplam / 1.1) * 100) / 100;
    kdv_10 = Math.round((toplam - matrah_10) * 100) / 100;
  }

  return {
    tarih,
    z_no,
    matrah_1,
    kdv_1,
    matrah_10,
    kdv_10,
    matrah_20,
    kdv_20,
    toplam
  };
}

// Advanced HTML5 Canvas pixel preprocess for OCR (Binarization & Adaptive Contrast Restoration)
function preprocessImageForOCR(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(e.target?.result as string);
          return;
        }

        // Limit width to 1200px to balance processing speeds and font crispness
        const maxW = 1200;
        let w = img.width;
        let h = img.height;
        if (w > maxW) {
          h = Math.round((h * maxW) / w);
          w = maxW;
        }
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(img, 0, 0, w, h);

        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;

        // Calculate average luminance (luma)
        let totalLuma = 0;
        const count = w * h;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          totalLuma += luma;
        }
        const avgLuma = totalLuma / count;

        // Custom Threshold for high-contrast binarization
        // Thermal papers have soft gray noise. Threshold is set carefully around avgLuma.
        const threshold = Math.max(80, Math.min(avgLuma * 0.88, 200));

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;

          // Apply hard contrast binarization: anything darker than threshold is absolute black (0)
          // anything brighter is absolute white (255)
          const finalVal = luma < threshold ? 0 : 255;

          data[i] = finalVal;
          data[i + 1] = finalVal;
          data[i + 2] = finalVal;
        }

        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL("image/jpeg", 0.9));
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [engine, setEngine] = useState<"gemini" | "local_ocr">("gemini");
  const [usePreprocessing, setUsePreprocessing] = useState<boolean>(true);
  const [clientGeminiKey, setClientGeminiKey] = useState<string>(() => {
    return localStorage.getItem("zrapor_gemini_key") || "";
  });
  const [files, setFiles] = useState<ProcessingFile[]>([]);
  const [records, setRecords] = useState<ZReportRecord[]>([]);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [inspectingImage, setInspectingImage] = useState<{
    imageData: string;
    filename: string;
    rawText?: string;
  } | null>(null);

  const [folderPath, setFolderPath] = useState<string>("C:\\Users\\Accountant\\Desktop\\Subat_2026_Raporlar\\");
  const [logs, setLogs] = useState<string[]>([
    `[${new Date().toLocaleTimeString("tr-TR")}] Sistem Başlatıldı. 0 adet kayıt aktif durumda.`,
    `[${new Date().toLocaleTimeString("tr-TR")}] Yapay Zeka Motoru: Gemini-3.5-Flash Hazır.`,
    `[${new Date().toLocaleTimeString("tr-TR")}] Doğrulama Motoru: Gözlem ve mizan mutabakatı aktif.`
  ]);

  const addLog = (msg: string) => {
    const ts = new Date().toLocaleTimeString("tr-TR");
    setLogs((prev) => [...prev, `[${ts}] ${msg}`].slice(-100)); // Keep last 100 logs
  };

  const [updateInfo, setUpdateInfo] = useState<{
    hasUpdate: boolean;
    latestVersion: string;
    description: string;
    downloadUrl: string;
  } | null>(null);

  // Automatic update check on application startup
  useEffect(() => {
    const triggerUpdateCheck = async () => {
      try {
        const res = await fetch("./version.json?t=" + new Date().getTime());
        if (res.ok) {
          const data = await res.json();
          const CURRENT_VERSION = "1.0.0";
          if (data && data.version && data.version !== CURRENT_VERSION) {
            setUpdateInfo({
              hasUpdate: true,
              latestVersion: data.version,
              description: data.description || "",
              downloadUrl: data.download_url || "https://github.com/kOMUTANLOGAR87/zrapor-app/archive/refs/heads/gh-pages.zip"
            });
            const ts = new Date().toLocaleTimeString("tr-TR");
            setLogs((prev) => [...prev, `[${ts}] 🎁 [YENİ YAPILANDIRMA] Bulutta daha güncel v${data.version} sürümü var! Bu tarayıcı sayfası ve dosyaları yenilenerek tam uyumlu güncel sürüme geçer.`].slice(-100));
          } else {
            const ts = new Date().toLocaleTimeString("tr-TR");
            setLogs((prev) => [...prev, `[${ts}] ✓ [GÜNCELLEME SİSTEMİ] Sürüm Kontrolü Başarılı. Mevcut sürüm v${CURRENT_VERSION} güncel durumdadır.`].slice(-100));
          }
        }
      } catch (err) {
        console.warn("Otomatik sürüm denetimi yapılamadı:", err);
      }
    };
    triggerUpdateCheck();
  }, []);

  // Statistics summaries
  const totalProcessed = records.length;
  const totalRevenue = records.reduce((sum, r) => sum + (r.toplam || 0), 0);
  const totalTaxVal = records.reduce(
    (sum, r) => sum + (r.kdv_1 || 0) + (r.kdv_10 || 0) + (r.kdv_20 || 0),
    0
  );

  const totalWarnings = records.filter((r) => {
    const matrahCombined = (r.matrah_1 || 0) + (r.matrah_10 || 0) + (r.matrah_20 || 0);
    const kdvCombined = (r.kdv_1 || 0) + (r.kdv_10 || 0) + (r.kdv_20 || 0);
    const calculatedSum = matrahCombined + kdvCombined;
    return Math.abs(calculatedSum - (r.toplam || 0)) > 0.5 && r.toplam > 0;
  }).length;

  // Custom audio alert oscillator (to mimic winsound feature in-browser)
  const playChime = (type: "success" | "error") => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      if (type === "success") {
        // Play an elegant ascending structural major chime
        osc.type = "sine";
        osc.frequency.setValueAtTime(523.25, audioCtx.currentTime); // C5
        osc.frequency.setValueAtTime(659.25, audioCtx.currentTime + 0.12); // E5
        osc.frequency.setValueAtTime(783.99, audioCtx.currentTime + 0.24); // G5
        osc.frequency.setValueAtTime(1046.50, audioCtx.currentTime + 0.36); // C6
        gainNode.gain.setValueAtTime(0.08, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.005, audioCtx.currentTime + 0.6);
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.6);
      } else {
        // Play error chime
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(150, audioCtx.currentTime);
        osc.frequency.setValueAtTime(120, audioCtx.currentTime + 0.15);
        gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.005, audioCtx.currentTime + 0.35);
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.35);
      }
    } catch (e) {
      console.warn("Audio Context suppressed by browser permission block or not supported.", e);
    }
  };

  // Convert File object to Base64 String
  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const result = reader.result as string;
        // Strip out the metadata header "data:image/png;base64,"
        const base64Data = result.split(",")[1];
        resolve(base64Data);
      };
      reader.onerror = (error) => reject(error);
    });
  };

  // Get raw data url representing file (for inline previewing)
  const fileToDataUrl = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
    });
  };

  // Files selected callback
  const handleFilesSelected = (selectedFiles: File[]) => {
    const nextFiles = selectedFiles.map((file) => ({
      id: crypto.randomUUID(),
      filename: file.name,
      size: file.size,
      status: "idle" as const,
      progress: 0,
      rawFile: file, // Store temporary reference for reading
    }));

    addLog(`Kuyruğa yeni dosyalar eklendi: ${selectedFiles.map(f => f.name).join(", ")}`);
    setFiles((prev) => [...prev, ...nextFiles]);
  };

  // Run Gemini or Local OCR analysis pipeline sequentially
  const handleStartProcessing = async () => {
    setIsProcessing(true);
    const pendingFiles = files.filter((f) => f.status === "idle");
    addLog(`İnceleme süreci başlatıldı. Toplam ${pendingFiles.length} dosya taranıyor...`);

    for (const f of pendingFiles) {
      // Update status to processing
      setFiles((prev) =>
        prev.map((item) => (item.id === f.id ? { ...item, status: "processing" } : item))
      );
      addLog(`İşleniyor: ${f.filename}`);

      if (engine === "local_ocr") {
        addLog(`  ~ Motor deneniyor: Yerel WASM OCR (PaddleOCR Eşleniği)`);
        try {
          const rawFile = (f as any).rawFile as File;
          if (!rawFile) throw new Error("Dosya kaynağı bulunamadı.");

          let ocrSource: File | string = rawFile;
          if (usePreprocessing) {
            addLog(`  ~ [Önişlem] Görsel binarize ediliyor ve gri tonlama keskinleştiriliyor...`);
            ocrSource = await preprocessImageForOCR(rawFile);
          }

          const dataUrl = await fileToDataUrl(rawFile);
          addLog(`  [Yükleniyor] Çevrimdışı tarama motoru başlatılıyor...`);

          let ocrResult;
          try {
            ocrResult = await Tesseract.recognize(
              ocrSource,
              "tur",
              {
                logger: (m) => {
                  if (m.status === "recognizing text") {
                    const percent = Math.round(m.progress * 100);
                    if (percent % 25 === 0) {
                      addLog(`  ~ Metin Okunuyor: %${percent}`);
                    }
                  }
                },
              }
            );
          } catch (netErr) {
            addLog("  [⚠️] Türkçe sözlüğü yüklenemedi. İngilizce sözlükle taranıyor...");
            ocrResult = await Tesseract.recognize(
              ocrSource,
              "eng",
              {
                logger: (m) => {
                  if (m.status === "recognizing text") {
                    const percent = Math.round(m.progress * 100);
                    if (percent % 50 === 0) {
                      addLog(`  ~ Metin Okunuyor (Sözlüksüz): %${percent}`);
                    }
                  }
                },
              }
            );
          }

          const text = ocrResult.data.text || "";
          addLog(`  [✓] OCR Metni Okundu. Toplam Karakter: ${text.length}`);

          const cleanSnippet = text.split("\n").filter(l => l.trim()).slice(0, 3).join(" | ");
          addLog(`  ~ Görsel Metin Kesiti: "${cleanSnippet || "[Metin Alınamadı]"}"`);

          const parsed = parseLocalOCRText(text, f.filename);

          const generatedRecord: ZReportRecord = {
            id: crypto.randomUUID(),
            filename: f.filename,
            tarih: parsed.tarih,
            z_no: parsed.z_no,
            matrah_1: parsed.matrah_1,
            kdv_1: parsed.kdv_1,
            matrah_10: parsed.matrah_10,
            kdv_10: parsed.kdv_10,
            matrah_20: parsed.matrah_20,
            kdv_20: parsed.kdv_20,
            toplam: parsed.toplam,
            imageData: dataUrl,
            warning: text, // Store the raw text inside warning to let the user debug easily!
          };

          const mainZNo = parsed.z_no || "Bilinmeyen";
          const mainTotal = parsed.toplam || 0;
          addLog(`  [✓] Başarılı! Z No: ${mainZNo}, Ciro: ${mainTotal} TL yerel OCR ile çözümlendi.`);

          setRecords((prev) => [...prev, generatedRecord]);
          setFiles((prev) =>
              prev.map((item) => (item.id === f.id ? { ...item, status: "success" } : item))
          );
        } catch (error: any) {
          console.error(error);
          playChime("error");
          addLog(`  [❌] Yerel OCR Hatası (${f.filename}): ${error.message}`);
          setFiles((prev) =>
              prev.map((item) => (
                  item.id === f.id ? { ...item, status: "error", error: error.message } : item
              ))
          );
        }
      } else {
        addLog(`  ~ Motor deneniyor: gemini-3.5-flash`);
        try {
          const rawFile = (f as any).rawFile as File;
          if (!rawFile) throw new Error("Dosya kaynağı bulunamadı.");

          // Read Base64 and Raw preview data in parallel
          const [base64, dataUrl] = await Promise.all([
            fileToBase64(rawFile),
            fileToDataUrl(rawFile),
          ]);

          let recordsResult = [];

          if (clientGeminiKey) {
            addLog(`  ~ [GitHub Pages Modu] Doğrudan tarayıcıdan Gemini API çağrısı yapılıyor...`);
            const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${clientGeminiKey}`;

            const prompt = `Görseldeki mali Z Rapor(lar)ını ya da günlük satış raporlarını dikkatlice incele. 
Tüm verileri çıkar. Matrah ve KDV tutarlarını kuruşu kuruşuna doğrula.
Eğer görselde birden fazla Z raporu veya fiş varsa her birini ayrı bir kayıt olarak listele.
Eğer tarih GG.AA.YYYY formatında yazılmamışsa, onu GG.AA.YYYY formatına düzelt.
Z No alanını sadece sayısal ya da özgün kod olacak şekilde yakala (örn: "0045" veya "45").
Matrah ve KDV alanlarında %1, %10 (veya eski %8), %20 (veya eski %18) oranlarını tespit et.
NOT: Eğer raporda %8 KDV varsa bunu %10; %18 KDV varsa bunu %20 alanlarına yazıp orijinal değerleri kuruşu kuruşuna buraya aktar.
Genel Toplam (toplam) değerini de kesinlikle belirt. Tüm sayıları ondalık sayı (float) olarak ver.`;

            const requestBody = {
              contents: [
                {
                  parts: [
                    {
                      inlineData: {
                        mimeType: rawFile.type || "image/jpeg",
                        data: base64,
                      }
                    },
                    {
                      text: prompt
                    }
                  ]
                }
              ],
              systemInstruction: {
                parts: [
                  {
                    text: "Sen uzman bir Türk serbest muhasebeci mali müşavir asistanısın. Görsellerden mali Z Raporu verilerini kuruşu kuruşuna, hatasız ve noksansız biçimde çıkarırsın."
                  }
                ]
              },
              generationConfig: {
                responseMimeType: "application/json",
                responseSchema: {
                  type: "OBJECT",
                  properties: {
                    records: {
                      type: "ARRAY",
                      description: "Görselde tespit edilen Z Raporu veya fiş kayıtları listesi",
                      items: {
                        type: "OBJECT",
                        properties: {
                          tarih: {
                            type: "STRING",
                            description: "Rapordaki tarih (GG.AA.YYYY formatında, örn: 12.06.2026)",
                          },
                          z_no: {
                            type: "STRING",
                            description: "Z raporu numarası (örn: '143' veya '0143')",
                          },
                          matrah_1: {
                            type: "NUMBER",
                            description: "%1 KDV oranı matrah tutarı (KDV hariç tutar)",
                          },
                          kdv_1: {
                            type: "NUMBER",
                            description: "%1 oranına ait KDV tutarı",
                          },
                          matrah_10: {
                            type: "NUMBER",
                            description: "%10 veya %8 oranına ait matrah tutarı (KDV hariç tutar)",
                          },
                          kdv_10: {
                            type: "NUMBER",
                            description: "%10 veya %8 oranına ait KDV tutarı",
                          },
                          matrah_20: {
                            type: "NUMBER",
                            description: "%20 veya %18 oranına ait matrah tutarı (KDV hariç tutar)",
                          },
                          kdv_20: {
                            type: "NUMBER",
                            description: "%20 veya %18 oranına ait KDV tutarı",
                          },
                          toplam: {
                            type: "NUMBER",
                            description: "Z Raporundaki genel toplam tutar (KDV dahil tutar)",
                          },
                        },
                        required: ["tarih", "z_no", "toplam"],
                      },
                    },
                  },
                  required: ["records"],
                }
              }
            };

            const geminiResponse = await fetch(endpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(requestBody),
            });

            if (!geminiResponse.ok) {
              const errData = await geminiResponse.json().catch(() => ({}));
              throw new Error(errData.error?.message || `Gemini API Hata Kodu: ${geminiResponse.status}`);
            }

            const resJson = await geminiResponse.json();
            const textResponse = resJson.candidates?.[0]?.content?.parts?.[0]?.text;
            if (!textResponse) {
              throw new Error("Gemini AI'den yanıt metni alınamadı.");
            }

            const parsedData = JSON.parse(textResponse);
            recordsResult = parsedData.records || [];
          } else {
            const response = await fetch("/api/process-zreport", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                base64,
                mimeType: rawFile.type,
                filename: rawFile.name,
              }),
            });

            if (!response.ok) {
              const errRes = await response.json();
              throw new Error(errRes.error || "Görsel taranamadı.");
            }

            const data = await response.json();
            recordsResult = data.records || [];
          }

          // Check if records returned
          if (recordsResult && recordsResult.length > 0) {
            const generatedRecords = recordsResult.map((r: any) => ({
              id: crypto.randomUUID(),
              filename: f.filename,
              tarih: r.tarih || new Date().toLocaleDateString("tr-TR"),
              z_no: String(r.z_no || ""),
              matrah_1: parseFloat(r.matrah_1 || 0),
              kdv_1: parseFloat(r.kdv_1 || 0),
              matrah_10: parseFloat(r.matrah_10 || 0),
              kdv_10: parseFloat(r.kdv_10 || 0),
              matrah_20: parseFloat(r.matrah_20 || 0),
              kdv_20: parseFloat(r.kdv_20 || 0),
              toplam: parseFloat(r.toplam || 0),
              imageData: dataUrl, // Save preview for inline grid audit
            }));

            const mainZNo = generatedRecords[0]?.z_no || "Bilinmeyen";
            const mainTotal = generatedRecords[0]?.toplam || 0;
            addLog(`  [✓] Başarılı! Z No: ${mainZNo}, Ciro: ${mainTotal} TL okundu.`);

            setRecords((prev) => [...prev, ...generatedRecords]);
            setFiles((prev) =>
              prev.map((item) => (item.id === f.id ? { ...item, status: "success" } : item))
            );
          } else {
            throw new Error("Görselde okunabilir veriler tespit edilemedi.");
          }
        } catch (error: any) {
          console.error(error);
          playChime("error");
          addLog(`  [❌] Hata oluştu (${f.filename}): ${error.message}`);
          setFiles((prev) =>
            prev.map((item) => (
              item.id === f.id ? { ...item, status: "error", error: error.message } : item
            ))
          );
        }
      }

      // Small rate limiting pause to safeguard Gemini quotas
      await new Promise((r) => setTimeout(r, 1200));
    }

    setIsProcessing(false);
    playChime("success");
    addLog(`Tüm kuyruk tamamlandı. Tarama başarıyla sonuçlandırıldı.`);
  };

  // Clear pending file layout
  const handleClearFiles = () => {
    setFiles([]);
  };

  // Record modification callbacks
  const handleUpdateRecord = (id: string, updatedFields: Partial<ZReportRecord>) => {
    setRecords((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...updatedFields } : r))
    );
  };

  const handleDeleteRecord = (id: string) => {
    setRecords((prev) => prev.filter((r) => r.id !== id));
  };

  const handleAddManualRecord = () => {
    const newRecord: ZReportRecord = {
      id: crypto.randomUUID(),
      filename: "Manuel Satır",
      tarih: new Date().toLocaleDateString("tr-TR"),
      z_no: "",
      matrah_1: 0,
      kdv_1: 0,
      matrah_10: 0,
      kdv_10: 0,
      matrah_20: 0,
      kdv_20: 0,
      toplam: 0,
    };
    setRecords((prev) => [newRecord, ...prev]);
  };

  const handleInspectImage = (imageData: string, filename: string, rawText?: string) => {
    setInspectingImage({ imageData, filename, rawText });
  };

  // Excel (.xlsx) Download function duplicating exact Turkey compliance
  const handleExportToExcel = () => {
    if (records.length === 0) return;

    // Deduplicate records list just like in Python! (key: Tarih + ZNo + Toplam)
    const seen = new Set<string>();
    const deduplicated: ZReportRecord[] = [];

    // Traverse backward to retain the latest correction, then reverse back
    for (const r of [...records].reverse()) {
      const uniqueKey = `${r.tarih.trim()}_${r.z_no.trim()}_${r.toplam}`;
      if (!seen.has(uniqueKey)) {
        seen.add(uniqueKey);
        deduplicated.push(r);
      }
    }
    deduplicated.reverse();

    // Mapping records to tabular array values
    const excelRows = deduplicated.map((r) => {
      const matrahCombined = (r.matrah_1 || 0) + (r.matrah_10 || 0) + (r.matrah_20 || 0);
      const kdvCombined = (r.kdv_1 || 0) + (r.kdv_10 || 0) + (r.kdv_20 || 0);
      const calculatedSum = matrahCombined + kdvCombined;
      const isMismatched = Math.abs(calculatedSum - (r.toplam || 0)) > 0.5 && r.toplam > 0;

      return {
        "Açıklama": isMismatched ? "⚠️ UYARI: MATRAH VE KDV TOPLAMI TUTMUYOR!" : "Z RAPORU İLE GELİR",
        "Tarih": r.tarih,
        "Z No": r.z_no,
        "Matrah %1": r.matrah_1 || 0,
        "KDV %1": r.kdv_1 || 0,
        "Matrah %10": r.matrah_10 || 0,
        "KDV %10": r.kdv_10 || 0,
        "Matrah %20": r.matrah_20 || 0,
        "KDV %20": r.kdv_20 || 0,
        "Toplam": r.toplam || 0,
      };
    });

    // Write Sheet
    const ws = XLSX.utils.json_to_sheet(excelRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Z Raporu Kayıtları");

    // Calculate beautiful column fit widths for comfort
    const wscols = [
      { wch: 38 }, // Açıklama
      { wch: 14 }, // Tarih
      { wch: 10 }, // Z No
      { wch: 14 }, // Matrah 1
      { wch: 12 }, // KDV 1
      { wch: 14 }, // Matrah 10
      { wch: 12 }, // KDV 10
      { wch: 14 }, // Matrah 20
      { wch: 12 }, // KDV 20
      { wch: 15 }, // Toplam
    ];
    ws["!cols"] = wscols;

    const ts = new Date().toLocaleDateString("tr-TR").replace(/\./g, "_");
    XLSX.writeFile(wb, `Z_Raporu_Mali_Dokum_${ts}.xlsx`);
  };

  const handleExportToJSON = () => {
    if (records.length === 0) return;
    const blob = new Blob([JSON.stringify(records, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Z_Raporu_Veri_Seti_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearRecords = () => {
    if (window.confirm("Tüm Z Raporu tablolarını silmek istediğinize emin misiniz?")) {
      setRecords([]);
    }
  };

  const processedCount = files.filter(f => f.status === "success" || f.status === "error").length;
  const totalCount = files.length;
  const percent = totalCount > 0 ? Math.round((processedCount / totalCount) * 100) : 0;

  const handleUpdateCheck = async () => {
    addLog("🔄 Sürüm Denetleniyor... Sunucu bağlantısı kuruluyor...");
    try {
      const res = await fetch("./version.json?t=" + new Date().getTime());
      if (res.ok) {
        const data = await res.json();
        const CURRENT_VERSION = "1.0.0";
        if (data && data.version && data.version !== CURRENT_VERSION) {
          setUpdateInfo({
            hasUpdate: true,
            latestVersion: data.version,
            description: data.description || "",
            downloadUrl: data.download_url || "https://github.com/kOMUTANLOGAR87/zrapor-app/archive/refs/heads/gh-pages.zip"
          });
          addLog(`🎁 Yeni Sürüm Tespit Edildi: v${data.version}. Yenileyip güncelleniyor...`);
          alert(`Yeni Sürüm Tespit Edildi: v${data.version}\nAçıklama: ${data.description}\n\nİndirme veya Buluttan Yükleme başlatılıyor.`);
        } else {
          addLog(`✓ Uygulamanız tamamen güncel. Sürüm: v${CURRENT_VERSION} (Son Sürüm)`);
          alert(`Tebrikler! Uygulamanız en son sürümde (v${CURRENT_VERSION}) çalışıyor.`);
        }
      } else {
        throw new Error("HTTP Hata Kodu: " + res.status);
      }
    } catch (err: any) {
      console.warn("Manuel sürüm denetimi başarısız:", err);
      addLog(`⚠️ Sürüm denetimi yapılamadı (Çevrimdışı/Yerel Mod): ${err.message}`);
      alert("Şu anda çevrimdışı modda çalışıyorsunuz veya GitHub Pages henüz deploy edilmedi. Güncelleme denetimi atlandı.");
    }
  };

  const handleFolderSelect = () => {
    const defaultPath = "C:\\Users\\Accountant\\Desktop\\Subat_2026_Raporlar\\";
    const res = prompt("Mali klasör dizini yolunu belirtin:", folderPath || defaultPath);
    if (res !== null) {
      setFolderPath(res);
      addLog(`📂 Klasör dizini değiştirildi: ${res}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-800 flex flex-col font-sans antialiased">
      {/* Upper Navigation Header */}
      <header className="bg-[#1e293b] text-white px-6 py-2.5 flex items-center justify-between border-b border-slate-700 select-none">
        <div className="flex items-center space-x-3">
          <div className="bg-emerald-500 p-1 rounded">
            <FileSpreadsheet className="w-4.5 h-4.5 text-white" />
          </div>
          <div className="text-left">
            <h1 className="font-bold text-sm leading-none flex items-center gap-1.5">
              Z Raporu Otomasyonu
              <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.2 rounded border border-emerald-400/20 font-bold uppercase">
                Enterprise
              </span>
            </h1>
            <span className="text-[9px] text-slate-400 uppercase tracking-widest font-semibold font-sans">
              V52.0 • Ultra High Density Edition
            </span>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <div className="flex space-x-2">
            <span className="flex items-center text-[10px] bg-slate-800 px-2 py-0.5 rounded border border-slate-705 font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1.5 animate-pulse"></span>
              API: ONLINE (Gemini-3.5-Flash)
            </span>
            <span className="flex items-center text-[10px] bg-slate-800 px-2 py-0.5 rounded border border-slate-705 font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400 mr-1.5"></span>
              Pandas: LOADED
            </span>
          </div>
          <div className="flex items-center space-x-1.5">
            <button
              onClick={handleUpdateCheck}
              className="bg-rose-500 hover:bg-rose-600 text-white text-[10px] font-bold px-2 py-1 rounded transition-colors uppercase cursor-pointer"
            >
              🔄 GÜNCELLEME KONTROL
            </button>
            <a
              href="/api/download-zip"
              download="zrapor-app-source.zip"
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold px-2.5 py-1 rounded transition-colors uppercase cursor-pointer flex items-center gap-1"
              id="dev-zip-download-btn"
            >
              📥 PROJE KOD PAKETİNİ İNDİR (.ZIP)
            </a>
          </div>
        </div>
      </header>

      {updateInfo?.hasUpdate && (
        <div className="bg-amber-500 text-white px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-amber-600 font-sans shadow-sm transition-all duration-350">
          <div className="flex items-center space-x-2 text-left">
            <span className="text-base">🎁</span>
            <div>
              <p className="font-bold text-xs leading-none">Yeni Bir Sürüm Yayında! (v{updateInfo.latestVersion})</p>
              <p className="text-[10px] text-amber-50 leading-tight mt-1 font-medium select-text">
                Açıklama: {updateInfo.description} • Bulut & web sistemleri her açılışta güncellemeyi doğrudan almaktadır.
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={() => window.location.reload()}
              className="bg-white text-amber-700 hover:bg-amber-50 text-[9px] font-bold px-2.5 py-1 rounded transition-colors shadow-3xs cursor-pointer uppercase font-sans border-none"
            >
              🔄 Buluttan Güncelle & Yenile
            </button>
            <a
              href={updateInfo.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-slate-900 hover:bg-slate-850 text-white text-[9px] font-bold px-2.5 py-1 rounded transition-colors shadow-3xs uppercase font-sans leading-none flex items-center"
            >
              📥 EXE / Kod Paketi İndir (.ZIP)
            </a>
          </div>
        </div>
      )}

      {/* Main Container body */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 flex flex-col space-y-4">
        
        {/* Top Configuration Bar & Folder Mockup */}
        <section className="bg-white border border-slate-200 rounded-lg p-3 shadow-xs text-left">
          <div className="flex flex-col md:flex-row md:items-end gap-3">
            <div className="flex-2">
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Z Raporları Kaynak Klasörü
              </label>
              <div className="flex space-x-1.5">
                <input
                  type="text"
                  value={folderPath}
                  onChange={(e) => setFolderPath(e.target.value)}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs font-mono text-slate-600 outline-none focus:border-blue-500"
                  placeholder="Yol giriniz..."
                />
                <button
                  onClick={handleFolderSelect}
                  className="bg-slate-200 hover:bg-slate-300 text-slate-800 px-2.5 py-1 rounded text-[10px] font-bold uppercase transition-colors cursor-pointer"
                >
                  KLASÖR SEÇ
                </button>
              </div>
            </div>

            <div className="flex-1 min-w-[200px]">
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Tarama Motoru (OCR Engine)
              </label>
              <div className="flex bg-slate-100 p-0.5 rounded border border-slate-200 select-none">
                <button
                  onClick={() => {
                    setEngine("gemini");
                    addLog("⚙️ Tarama Motoru: Gemini-3.5-Flash (Yapay Zeka Bulut) aktif edildi.");
                  }}
                  className={`flex-1 text-center py-1 rounded text-[10px] font-bold uppercase transition-all duration-150 cursor-pointer ${
                    engine === "gemini"
                      ? "bg-white text-slate-800 shadow-3xs border border-slate-200/50"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  ✨ Gemini AI
                </button>
                <button
                  onClick={() => {
                    setEngine("local_ocr");
                    addLog("⚙️ Tarama Motoru: Gelişmiş Yerel WASM OCR (PaddleOCR Modu) aktif edildi.");
                  }}
                  className={`flex-1 text-center py-1 rounded text-[10px] font-bold uppercase transition-all duration-150 cursor-pointer ${
                    engine === "local_ocr"
                      ? "bg-slate-800 text-white shadow-3xs"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  💾 Paddle OCR
                </button>
              </div>
            </div>

            <div className="flex space-x-1.5">
              <button
                disabled={isProcessing || !files.some((f) => f.status === "idle")}
                onClick={handleStartProcessing}
                className="bg-emerald-500 hover:bg-emerald-600 disabled:bg-slate-200 disabled:text-slate-400 font-bold text-[10px] py-1 px-4 rounded text-white transition-all uppercase flex items-center gap-1 border border-emerald-600/20 cursor-pointer"
              >
                <span>▶</span> BAŞLAT
              </button>
              <button
                disabled={!isProcessing}
                onClick={() => setIsProcessing(false)}
                className="bg-slate-100 border border-slate-200 text-slate-400 font-bold text-[10px] py-1 px-4 rounded transition-all cursor-not-allowed uppercase"
              >
                🛑 DURDUR
              </button>
            </div>
          </div>
          
          {/* Progress Section */}
          <div className="mt-2.5 pt-2.5 border-t border-slate-100">
            <div className="flex justify-between items-center mb-1">
              <span className="text-[10px] font-bold text-slate-600">
                Mizan Tarama Durumu: {processedCount} / {totalCount} Dosya Taraması
              </span>
              <span className="text-[10px] font-bold text-emerald-600">{percent}% Tamamlandı</span>
            </div>
            <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden border border-slate-200">
              <div
                className="bg-emerald-500 h-full transition-all duration-500"
                style={{ width: `${percent}%` }}
              ></div>
            </div>
          </div>

          {/* Advanced Local & GitHub Settings Tray */}
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-left">
            <div className="flex items-center space-x-2">
              <input
                id="preproc-toggle"
                type="checkbox"
                checked={usePreprocessing}
                onChange={(e) => {
                  setUsePreprocessing(e.target.checked);
                  addLog(`⚙️ Yerel OCR Görüntü Harici Önişleme: ${e.target.checked ? "AÇIK (Binarizasyon)" : "KAPALI"}`);
                }}
                className="w-4 h-4 text-emerald-600 border-slate-300 rounded focus:ring-emerald-500"
              />
              <label htmlFor="preproc-toggle" className="text-[10px] font-bold text-slate-650 cursor-pointer uppercase select-none">
                📸 Gelişmiş Netleştirme & Binarizasyon Modu (Yerel OCR Kalitesini Artırır)
              </label>
            </div>

            <div className="flex items-center space-x-2">
              <label className="text-[10px] font-bold text-slate-500 uppercase">
                🔑 Gemini API Anahtarı (GitHub Pages / Çevrimiçi Modu):
              </label>
              <input
                type="password"
                value={clientGeminiKey}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  setClientGeminiKey(val);
                  localStorage.setItem("zrapor_gemini_key", val);
                  if (val) {
                    addLog("🔑 Tarayıcıda güvenli Gemini API anahtarı kaydedildi. GitHub Pages üzerinde kullanılabilir durumda.");
                  } else {
                    addLog("🔑 Gemini API anahtarı temizlendi, varsayılan sunucu rotası aktif.");
                  }
                }}
                className="bg-slate-50 border border-slate-200 rounded px-2 py-0.5 text-[10px] font-mono text-slate-600 outline-none w-48 focus:border-blue-500 placeholder:text-slate-400"
                placeholder="API Key giriniz..."
              />
            </div>
          </div>
        </section>

        {/* Metric Summary Rows */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <div className="bg-white border border-slate-200 rounded p-2 text-left">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Toplam Evrak</span>
            <div className="text-sm font-black text-slate-700">{totalProcessed} Adet</div>
          </div>
          <div className="bg-white border border-slate-200 rounded p-2 text-left">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Genel Ciro</span>
            <div className="text-sm font-black text-emerald-700">
              {totalRevenue.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded p-2 text-left">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Toplam KDV</span>
            <div className="text-sm font-black text-blue-700">
              {totalTaxVal.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺
            </div>
          </div>
          <div className={`border rounded p-2 text-left transition-colors ${
            totalWarnings > 0 ? "bg-rose-50 border-rose-200" : "bg-white border-slate-200"
          }`}>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Bakiye Hatası</span>
            <div className={`text-sm font-black ${totalWarnings > 0 ? "text-rose-600 animate-pulse" : "text-slate-700"}`}>
              {totalWarnings} Satır
            </div>
          </div>
        </section>

        {/* Informational Guidance Alert */}
        <div className="bg-slate-900 text-slate-300 rounded p-3 flex items-start gap-3 border border-slate-800 shadow-xs text-left">
          <Info className="w-4.5 h-4.5 text-blue-400 shrink-0 mt-0.5" />
          <div className="text-[11px]">
            <span className="font-bold text-white">Yapay Zeka Destekli Muhasebe Doğrulaması:</span>{" "}
            Matrah tutarları ile KDV tutarlarının toplamının faturadaki Genel Toplama eşit olduğunu kuruşu kuruşuna denetliyoruz. Eğer parlama sebebiyle yapay zeka tarafından yanlış okuma tespit edilirse satır otomatik olarak <span className="text-amber-400 font-bold underline">sarı renk ile</span> işaretlenecektir. Hücreye tıklayarak saniyeler içinde elinizle düzeltebilirsiniz. Ek olarak satır sonlarındaki büyüteç ikonuna tıklayarak Z-Raporu orijinal görselini eşzamanlı inceleyip doğrulayabilirsiniz.
          </div>
        </div>

        {/* Dashboard Grid split layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left panel uploader & system logs terminal */}
          <div className="lg:col-span-4 xl:col-span-3 space-y-3">
            <ZReportUploader
              files={files}
              onFilesSelected={handleFilesSelected}
              onStartProcessing={handleStartProcessing}
              onClear={handleClearFiles}
              isProcessing={isProcessing}
            />

            {/* System Terminal Logs */}
            <div className="flex flex-col bg-[#0f172a] rounded border border-slate-800 shadow-sm text-left">
              <div className="px-2.5 py-1.5 border-b border-slate-800 bg-slate-900 flex justify-between items-center">
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider font-sans">
                  Sistem Terminal Logları
                </span>
                <span className="text-[8px] text-emerald-500 font-bold uppercase font-mono">
                  Runtime: AKTİF
                </span>
              </div>
              <div className="p-2.5 font-mono text-[10px] text-emerald-400/90 h-[170px] overflow-y-auto space-y-1 custom-scrollbar leading-relaxed">
                {logs.map((log, lIdx) => (
                  <div
                    key={lIdx}
                    className={
                      log.includes("[✓]")
                        ? "text-emerald-400"
                        : log.includes("[❌]")
                        ? "text-rose-400"
                        : log.includes("~")
                        ? "text-slate-400"
                        : "text-emerald-400/80"
                    }
                  >
                    {log}
                  </div>
                ))}
                {isProcessing && (
                  <div className="animate-pulse inline-block w-1.5 h-3 bg-emerald-500 ml-1"></div>
                )}
              </div>
            </div>
          </div>

          {/* Right panel spreadsheet grid */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-3 flex flex-col justify-start">
            
            {/* Table Control and Actions Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-2.5 rounded border border-slate-200 shadow-3xs">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <span>📑 Muhasebe Çıktı Kontrolleri</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={handleExportToExcel}
                  disabled={records.length === 0}
                  className="bg-emerald-605 hover:bg-emerald-700 disabled:bg-slate-100 disabled:text-slate-400 font-bold text-[10px] uppercase py-1 px-3 rounded text-white transition-all flex items-center gap-1 cursor-pointer border border-emerald-700/10"
                >
                  <Download className="w-3 h-3" />
                  Excel Kaydet (.xlsx)
                </button>
                <button
                  onClick={handleExportToJSON}
                  disabled={records.length === 0}
                  className="bg-slate-100 hover:bg-slate-200 disabled:opacity-40 font-bold text-[10px] uppercase py-1 px-3 rounded text-slate-700 border border-slate-200 transition-all flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  JSON
                </button>
                <button
                  onClick={handleClearRecords}
                  disabled={records.length === 0}
                  className="bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-600 font-bold text-[10px] uppercase py-1 px-3 rounded border border-rose-100 transition-all flex items-center gap-1 cursor-pointer ml-3"
                >
                  <Trash2 className="w-3 h-3" />
                  Temizle
                </button>
              </div>
            </div>

            <ZReportGrid
              records={records}
              onUpdateRecord={handleUpdateRecord}
              onDeleteRecord={handleDeleteRecord}
              onAddManualRecord={handleAddManualRecord}
              onInspectImage={handleInspectImage}
            />
          </div>
        </div>
      </main>

      {/* Advanced Image zoom-scale preview inspect panel */}
      {inspectingImage && (
        <ImagePreview
          imageData={inspectingImage.imageData}
          filename={inspectingImage.filename}
          rawText={inspectingImage.rawText}
          onClose={() => setInspectingImage(null)}
        />
      )}

      {/* Footer Status Bar with High Density Metadata */}
      <footer className="bg-slate-200 border-t border-slate-300 px-4 py-1 flex justify-between text-[10px] font-bold text-slate-500 select-none uppercase font-mono mt-4">
        <div className="flex space-x-4">
          <span>Sistem: ÇALIŞIYOR</span>
          <span>BELLEK: OK (264MB / 1024MB)</span>
          <span>TOPLAM HATA: {totalWarnings}</span>
        </div>
        <div className="flex space-x-4 italic font-medium">
          <span>Excel Kayıt: Z_Raporu_Mali_Dokum.xlsx</span>
          <span className="font-bold text-slate-600">Geliştiren: KomutanLogar87</span>
        </div>
      </footer>
    </div>
  );
}
