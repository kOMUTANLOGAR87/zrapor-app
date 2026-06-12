export interface ZReportRecord {
  id: string; // Unique transient UI identification
  filename: string;
  tarih: string;
  z_no: string;
  matrah_1: number;
  kdv_1: number;
  matrah_10: number;
  kdv_10: number;
  matrah_20: number;
  kdv_20: number;
  toplam: number;
  imageData?: string; // Base64 representation for frontend image preview and zooming
  warning?: string;
}

export interface ProcessingFile {
  id: string;
  filename: string;
  size: number;
  status: "idle" | "processing" | "success" | "error";
  progress: number;
  error?: string;
}
