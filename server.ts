import express from "express";
import path from "path";
import dotenv from "dotenv";
import fs from "fs";
import AdmZip from "adm-zip";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const app = express();
const PORT = 3000;

// Helper to recursively add files to ZIP
function addDirectoryToZip(zip: AdmZip, currentDir: string, zipPathPrefix = "") {
  const items = fs.readdirSync(currentDir);
  for (const item of items) {
    if (
      item === "node_modules" ||
      item === "dist" ||
      item === ".git" ||
      item === ".github" ||
      item === "package-lock.json"
    ) {
      continue;
    }
    const fullPath = path.join(currentDir, item);
    const relativeZipPath = zipPathPrefix ? `${zipPathPrefix}/${item}` : item;
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      addDirectoryToZip(zip, fullPath, relativeZipPath);
    } else if (stat.isFile()) {
      zip.addFile(relativeZipPath, fs.readFileSync(fullPath));
    }
  }
}

// Increase body payload limits to support large image base64 transmissions
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Endpoint to package the source and download as a ZIP file
app.get("/api/download-zip", (req, res) => {
  try {
    const zip = new AdmZip();
    addDirectoryToZip(zip, process.cwd());
    const buffer = zip.toBuffer();

    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", "attachment; filename=zrapor-app-source.zip");
    res.send(buffer);
  } catch (err: any) {
    console.error("ZIP oluşturulurken hata:", err);
    res.status(500).json({ error: "ZIP oluşturulamadı: " + err.message });
  }
});

// Initialize the Google Gen AI Client on the server side
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// API endpoint to process single Z-Report image
app.post("/api/process-zreport", async (req, res) => {
  try {
    const { base64, mimeType, filename } = req.body;

    if (!base64) {
      return res.status(400).json({ error: "Görsel verisi (base64) eksik." });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: "Sistemde GEMINI_API_KEY bulunamadı. Lütfen Ayarlar > Secrets panelinden ekleyin.",
      });
    }

    const currentMime = mimeType || "image/jpeg";

    const prompt = `Görseldeki mali Z Rapor(lar)ını ya da günlük satış raporlarını dikkatlice incele. 
Tüm verileri çıkar. Matrah ve KDV tutarlarını kuruşu kuruşuna doğrula.
Eğer görselde birden fazla Z raporu veya fiş varsa her birini ayrı bir kayıt olarak listele.
Eğer tarih GG.AA.YYYY formatında yazılmamışsa, onu GG.AA.YYYY formatına düzelt.
Z No alanını sadece sayısal ya da özgün kod olacak şekilde yakala (örn: "0045" veya "45").
Matrah ve KDV alanlarında %1, %10 (veya eski %8), %20 (veya eski %18) oranlarını tespit et.
NOT: Eğer raporda %8 KDV varsa bunu %10; %18 KDV varsa bunu %20 alanlarına yazıp orijinal değerleri kuruşu kuruşuna buraya aktar.
Genel Toplam (toplam) değerini de kesinlikle belirt. Tüm sayıları ondalık sayı (float) olarak ver.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: [
        {
          inlineData: {
            mimeType: currentMime,
            data: base64,
          },
        },
        { text: prompt },
      ],
      config: {
        systemInstruction: "Sen uzman bir Türk serbest muhasebeci mali müşavir asistanısın. Görsellerden mali Z Raporu verilerini kuruşu kuruşuna, hatasız ve noksansız biçimde çıkarırsın.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            records: {
              type: Type.ARRAY,
              description: "Görselde tespit edilen Z Raporu veya fiş kayıtları listesi",
              items: {
                type: Type.OBJECT,
                properties: {
                  tarih: {
                    type: Type.STRING,
                    description: "Rapordaki tarih (GG.AA.YYYY formatında, örn: 12.06.2026)",
                  },
                  z_no: {
                    type: Type.STRING,
                    description: "Z raporu numarası (örn: '143' veya '0143')",
                  },
                  matrah_1: {
                    type: Type.NUMBER,
                    description: "%1 KDV oranı matrah tutarı (KDV hariç tutar)",
                  },
                  kdv_1: {
                    type: Type.NUMBER,
                    description: "%1 oranına ait KDV tutarı",
                  },
                  matrah_10: {
                    type: Type.NUMBER,
                    description: "%10 veya %8 oranına ait matrah tutarı (KDV hariç tutar)",
                  },
                  kdv_10: {
                    type: Type.NUMBER,
                    description: "%10 veya %8 oranına ait KDV tutarı",
                  },
                  matrah_20: {
                    type: Type.NUMBER,
                    description: "%20 veya %18 oranına ait matrah tutarı (KDV hariç tutar)",
                  },
                  kdv_20: {
                    type: Type.NUMBER,
                    description: "%20 veya %18 oranına ait KDV tutarı",
                  },
                  toplam: {
                    type: Type.NUMBER,
                    description: "Z Raporundaki genel toplam tutar (KDV dahil tutar)",
                  },
                },
                required: ["tarih", "z_no", "toplam"],
              },
            },
          },
          required: ["records"],
        },
      },
    });

    const resultText = response.text;
    if (!resultText) {
      throw new Error("Gemini API'den boş yanıt döndü.");
    }

    const data = JSON.parse(resultText);
    res.json({ filename, records: data.records || [] });
  } catch (error: any) {
    console.error("Z-Raporu işlenirken hata oluştu:", error);
    res.status(500).json({ error: error.message || "Bilinmeyen sunucu hatası." });
  }
});

// Configure Vite or Serve static assets
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Z-Raporu sunucusu http://0.0.0.0:${PORT} adresinde çalışıyor`);
  });
}

startServer();
