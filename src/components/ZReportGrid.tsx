import React, { useState } from "react";
import {
  Trash2,
  Plus,
  TrendingUp,
  AlertTriangle,
  Sparkles,
  Image as ImageIcon,
  Copy,
  FolderSync,
  HelpCircle,
  CheckCircle,
} from "lucide-react";
import { ZReportRecord } from "../types";

interface ZReportGridProps {
  records: ZReportRecord[];
  onUpdateRecord: (id: string, updated: Partial<ZReportRecord>) => void;
  onDeleteRecord: (id: string) => void;
  onAddManualRecord: () => void;
  onInspectImage: (imageData: string, filename: string, rawText?: string) => void;
}

export default function ZReportGrid({
  records,
  onUpdateRecord,
  onDeleteRecord,
  onAddManualRecord,
  onInspectImage,
}: ZReportGridProps) {
  const [editingCell, setEditingCell] = useState<{ id: string; field: keyof ZReportRecord } | null>(
    null
  );

  // Helper to parse float securely
  const secureFloat = (val: any): number => {
    const parsed = parseFloat(val);
    return isNaN(parsed) ? 0 : parsed;
  };

  // Tax calculation helper to verify matching sums
  const checkBalance = (r: ZReportRecord) => {
    const matrahCombined =
      secureFloat(r.matrah_1) + secureFloat(r.matrah_10) + secureFloat(r.matrah_20);
    const kdvCombined =
      secureFloat(r.kdv_1) + secureFloat(r.kdv_10) + secureFloat(r.kdv_20);
    const calculatedSum = matrahCombined + kdvCombined;
    const diff = Math.abs(calculatedSum - secureFloat(r.toplam));
    return {
      calculatedSum,
      diff,
      isMismatched: diff > 0.5 && secureFloat(r.toplam) > 0,
    };
  };

  // Find duplicates (identical Tarih, Z No and Toplam)
  const isDuplicate = (r: ZReportRecord, index: number) => {
    return records.some(
      (other, otherIdx) =>
        otherIdx !== index &&
        other.tarih.trim() === r.tarih.trim() &&
        other.z_no.trim() === r.z_no.trim() &&
        secureFloat(other.toplam) === secureFloat(r.toplam) &&
        r.toplam > 0
    );
  };

  // Smart Rebalancing: Correct Toplam or adjust KDV
  const handleSmartBalance = (id: string, r: ZReportRecord) => {
    const matrahCombined =
      secureFloat(r.matrah_1) + secureFloat(r.matrah_10) + secureFloat(r.matrah_20);
    const kdvCombined =
      secureFloat(r.kdv_1) + secureFloat(r.kdv_10) + secureFloat(r.kdv_20);
    const calculatedSum = parseFloat((matrahCombined + kdvCombined).toFixed(2));

    // Update Toplam to match computed values
    onUpdateRecord(id, { toplam: calculatedSum });
  };

  // Quick mathematical taxes autofills (e.g. calculate KDV %20 based on Matrah %20 or vice versa)
  const handleTaxAutofill = (id: string, r: ZReportRecord, rate: 1 | 10 | 20) => {
    if (rate === 20) {
      const mat = secureFloat(r.matrah_20);
      const kdv = parseFloat((mat * 0.20).toFixed(2));
      const newTotal = parseFloat(
        (secureFloat(r.matrah_1) + secureFloat(r.kdv_1) + secureFloat(r.matrah_10) + secureFloat(r.kdv_10) + mat + kdv).toFixed(2)
      );
      onUpdateRecord(id, { kdv_20: kdv, toplam: newTotal });
    } else if (rate === 10) {
      const mat = secureFloat(r.matrah_10);
      const kdv = parseFloat((mat * 0.10).toFixed(2));
      const newTotal = parseFloat(
        (secureFloat(r.matrah_1) + secureFloat(r.kdv_1) + mat + kdv + secureFloat(r.matrah_20) + secureFloat(r.kdv_20)).toFixed(2)
      );
      onUpdateRecord(id, { kdv_10: kdv, toplam: newTotal });
    } else if (rate === 1) {
      const mat = secureFloat(r.matrah_1);
      const kdv = parseFloat((mat * 0.01).toFixed(2));
      const newTotal = parseFloat(
        (mat + kdv + secureFloat(r.matrah_10) + secureFloat(r.kdv_10) + secureFloat(r.matrah_20) + secureFloat(r.kdv_20)).toFixed(2)
      );
      onUpdateRecord(id, { kdv_1: kdv, toplam: newTotal });
    }
  };

  return (
    <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-4 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <div className="text-left">
          <h2 className="text-sm font-bold text-slate-800 flex items-center gap-1.5 uppercase tracking-wide">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            Mali Veri Önizleme & Denetim Paneli
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Otomatik okunan Z raporu verilerini bilgisayar düzeyinde doğrulamak ve düzeltmek için hücreleri tıklayın.
          </p>
        </div>

        <button
          onClick={onAddManualRecord}
          className="flex items-center justify-center gap-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px] uppercase py-1 px-2.5 rounded border border-slate-200 transition-all cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          Mizan Satır Ekle
        </button>
      </div>

      {records.length === 0 ? (
        <div className="border border-dashed border-slate-200 rounded-lg p-10 text-center bg-slate-50/40">
          <FolderSync className="w-8 h-8 text-slate-300 mx-auto mb-2 animate-pulse" />
          <p className="text-xs font-bold text-slate-600">Henüz mizan kaydı bulunmuyor</p>
          <p className="text-[11px] text-slate-400 mt-0.5 max-w-sm mx-auto">
            Sol panelden veya klasör dizininden Z raporu görüntüsü sürükleyerek analizi başlatın.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-lg custom-scrollbar">
          <table className="w-full text-[11px] border-collapse table-fixed min-w-[1200px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold select-none">
                <th className="w-10 py-2 px-2 text-center border-r border-slate-200 text-[10px] uppercase tracking-wider">
                  Foto
                </th>
                <th className="w-44 py-2 px-3 text-left border-r border-slate-200 text-[10px] uppercase tracking-wider">
                  Açıklama / Durum
                </th>
                <th className="w-24 py-2 px-2 text-center border-r border-slate-200 text-[10px] uppercase tracking-wider">
                  Tarih
                </th>
                <th className="w-20 py-2 px-2 text-center border-r border-slate-200 text-[10px] uppercase tracking-wider">
                  Z No
                </th>
                <th className="w-24 py-2 px-2 text-right border-r border-slate-200 text-[10px] uppercase tracking-wider">
                  M %1
                </th>
                <th className="w-20 py-2 px-2 text-right border-r border-slate-200 text-[10px] uppercase tracking-wider">
                  KDV %1
                </th>
                <th className="w-24 py-2 px-2 text-right border-r border-slate-200 text-[10px] uppercase tracking-wider">
                  M %10
                </th>
                <th className="w-20 py-2 px-2 text-right border-r border-slate-200 text-[10px] uppercase tracking-wider">
                  KDV %10
                </th>
                <th className="w-24 py-2 px-2 text-right border-r border-slate-200 text-[10px] uppercase tracking-wider">
                  M %20
                </th>
                <th className="w-20 py-2 px-2 text-right border-r border-slate-200 text-[10px] uppercase tracking-wider">
                  KDV %20
                </th>
                <th className="w-28 py-2 px-2 text-right border-r border-slate-200 text-[10px] uppercase tracking-wider">
                  Z Toplam
                </th>
                <th className="w-[85px] py-2 px-2 text-center text-[10px] uppercase tracking-wider">
                  İşlem
                </th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {records.map((r, rIdx) => {
                const { calculatedSum, diff, isMismatched } = checkBalance(r);
                const duplicate = isDuplicate(r, rIdx);

                return (
                  <tr
                    key={r.id}
                    className={`border-b border-slate-200 transition-all text-[11px] ${
                      duplicate
                        ? "bg-red-50/70 hover:bg-red-100 text-red-900"
                        : isMismatched
                        ? "bg-yellow-50 hover:bg-yellow-100 text-slate-800"
                        : "hover:bg-blue-50 text-slate-700 bg-white"
                    }`}
                  >
                    {/* Image Preview Action */}
                    <td className="py-1 px-1 text-center border-r border-slate-200">
                      {r.imageData ? (
                        <button
                          onClick={() => onInspectImage(r.imageData!, r.filename, r.warning)}
                          className="w-5 h-5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center mx-auto transition-colors cursor-pointer"
                          title="Faturayı / Z Raporunu İncele"
                        >
                          <ImageIcon className="w-3 h-3" />
                        </button>
                      ) : (
                        <span className="text-slate-300 font-mono text-[9px]">-</span>
                      )}
                    </td>

                    {/* Description & Balance warning */}
                    <td className="py-1 px-3 border-r border-slate-200 text-left font-sans truncate">
                      {duplicate ? (
                        <span className="text-red-700 font-bold text-[10px] italic flex items-center gap-1">
                          <Copy className="w-3 h-3" />
                          ⚠️ MÜKERRER KAYIT!
                        </span>
                      ) : isMismatched ? (
                        <div className="leading-tight">
                          <span className="text-rose-600 font-bold text-[10px] italic uppercase">
                            ⚠️ MATEMATİK HATASI!
                          </span>
                          <span className="text-[9px] text-amber-700 block font-mono">
                            Fark: {diff.toFixed(2)} ₺ (Toplam: {r.toplam})
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-500 text-[11px]">Z RAPORU İLE GELİR</span>
                      )}
                    </td>

                    {/* Tarih cell */}
                    <td className="py-1 px-2 border-r border-slate-200 text-center">
                      {editingCell?.id === r.id && editingCell?.field === "tarih" ? (
                        <input
                          type="text"
                          className="w-full border border-slate-300 bg-white rounded px-1 py-0.5 text-[11px] focus:ring-1 focus:ring-blue-400 outline-none font-bold"
                          value={r.tarih}
                          onChange={(e) => onUpdateRecord(r.id, { tarih: e.target.value })}
                          onBlur={() => setEditingCell(null)}
                          autoFocus
                        />
                      ) : (
                        <div
                          onClick={() => setEditingCell({ id: r.id, field: "tarih" })}
                          className="cursor-pointer hover:bg-slate-200 px-1 py-0.5 rounded text-slate-800"
                        >
                          {r.tarih || <span className="text-slate-300 italic">Giriniz</span>}
                        </div>
                      )}
                    </td>

                    {/* Z No cell */}
                    <td className="py-1 px-2 border-r border-slate-200 text-center">
                      {editingCell?.id === r.id && editingCell?.field === "z_no" ? (
                        <input
                          type="text"
                          className="w-full border border-slate-300 bg-white rounded px-1 py-0.5 text-[11px] focus:ring-1 focus:ring-blue-400 outline-none font-bold text-center"
                          value={r.z_no}
                          onChange={(e) => onUpdateRecord(r.id, { z_no: e.target.value })}
                          onBlur={() => setEditingCell(null)}
                          autoFocus
                        />
                      ) : (
                        <div
                          onClick={() => setEditingCell({ id: r.id, field: "z_no" })}
                          className="cursor-pointer hover:bg-slate-200 px-1 py-0.5 rounded text-slate-800 font-bold"
                        >
                          {r.z_no || "0000"}
                        </div>
                      )}
                    </td>

                    {/* Matrah %1 */}
                    <td className="py-1 px-2 border-r border-slate-200 text-right">
                      {editingCell?.id === r.id && editingCell?.field === "matrah_1" ? (
                        <input
                          type="number"
                          step="0.01"
                          className="w-full border border-slate-300 bg-white rounded px-1 py-0.5 text-[11px] text-right outline-none"
                          value={r.matrah_1 || ""}
                          onChange={(e) =>
                            onUpdateRecord(r.id, { matrah_1: secureFloat(e.target.value) })
                          }
                          onBlur={() => setEditingCell(null)}
                          autoFocus
                        />
                      ) : (
                        <div
                          onClick={() => setEditingCell({ id: r.id, field: "matrah_1" })}
                          className="cursor-pointer hover:bg-slate-200 px-1 py-0.5 rounded"
                        >
                          {secureFloat(r.matrah_1).toFixed(2)}
                        </div>
                      )}
                    </td>

                    {/* KDV %1 */}
                    <td className="py-1 px-2 border-r border-slate-200 text-right text-slate-500">
                      {editingCell?.id === r.id && editingCell?.field === "kdv_1" ? (
                        <input
                          type="number"
                          step="0.01"
                          className="w-full border border-slate-300 bg-white rounded px-1 py-0.5 text-[11px] text-right outline-none"
                          value={r.kdv_1 || ""}
                          onChange={(e) =>
                            onUpdateRecord(r.id, { kdv_1: secureFloat(e.target.value) })
                          }
                          onBlur={() => setEditingCell(null)}
                          autoFocus
                        />
                      ) : (
                        <div
                          onClick={() => setEditingCell({ id: r.id, field: "kdv_1" })}
                          className="cursor-pointer hover:bg-slate-200 px-1 py-0.5 rounded flex items-center justify-end gap-1"
                        >
                          <span>{secureFloat(r.kdv_1).toFixed(2)}</span>
                          {secureFloat(r.matrah_1) > 0 && secureFloat(r.kdv_1) === 0 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTaxAutofill(r.id, r, 1);
                              }}
                              className="text-[9px] bg-blue-50 hover:bg-blue-100 text-blue-600 px-1 py-0.1 rounded border border-blue-200 cursor-pointer font-sans"
                            >
                              %1
                            </button>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Matrah %10 */}
                    <td className="py-1 px-2 border-r border-slate-200 text-right">
                      {editingCell?.id === r.id && editingCell?.field === "matrah_10" ? (
                        <input
                          type="number"
                          step="0.01"
                          className="w-full border border-slate-300 bg-white rounded px-1 py-0.5 text-[11px] text-right outline-none"
                          value={r.matrah_10 || ""}
                          onChange={(e) =>
                            onUpdateRecord(r.id, { matrah_10: secureFloat(e.target.value) })
                          }
                          onBlur={() => setEditingCell(null)}
                          autoFocus
                        />
                      ) : (
                        <div
                          onClick={() => setEditingCell({ id: r.id, field: "matrah_10" })}
                          className="cursor-pointer hover:bg-slate-200 px-1 py-0.5 rounded"
                        >
                          {secureFloat(r.matrah_10).toFixed(2)}
                        </div>
                      )}
                    </td>

                    {/* KDV %10 */}
                    <td className="py-1 px-2 border-r border-slate-200 text-right text-slate-500">
                      {editingCell?.id === r.id && editingCell?.field === "kdv_10" ? (
                        <input
                          type="number"
                          step="0.01"
                          className="w-full border border-slate-300 bg-white rounded px-1 py-0.5 text-[11px] text-right outline-none"
                          value={r.kdv_10 || ""}
                          onChange={(e) =>
                            onUpdateRecord(r.id, { kdv_10: secureFloat(e.target.value) })
                          }
                          onBlur={() => setEditingCell(null)}
                          autoFocus
                        />
                      ) : (
                        <div
                          onClick={() => setEditingCell({ id: r.id, field: "kdv_10" })}
                          className="cursor-pointer hover:bg-slate-200 px-1 py-0.5 rounded flex items-center justify-end gap-1"
                        >
                          <span>{secureFloat(r.kdv_10).toFixed(2)}</span>
                          {secureFloat(r.matrah_10) > 0 && secureFloat(r.kdv_10) === 0 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTaxAutofill(r.id, r, 10);
                              }}
                              className="text-[9px] bg-blue-50 hover:bg-blue-100 text-blue-600 px-1 py-0.1 rounded border border-blue-200 cursor-pointer font-sans"
                            >
                              %10
                            </button>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Matrah %20 */}
                    <td className="py-1 px-2 border-r border-slate-200 text-right">
                      {editingCell?.id === r.id && editingCell?.field === "matrah_20" ? (
                        <input
                          type="number"
                          step="0.01"
                          className="w-full border border-slate-300 bg-white rounded px-1 py-0.5 text-[11px] text-right outline-none"
                          value={r.matrah_20 || ""}
                          onChange={(e) =>
                            onUpdateRecord(r.id, { matrah_20: secureFloat(e.target.value) })
                          }
                          onBlur={() => setEditingCell(null)}
                          autoFocus
                        />
                      ) : (
                        <div
                          onClick={() => setEditingCell({ id: r.id, field: "matrah_20" })}
                          className="cursor-pointer hover:bg-slate-200 px-1 py-0.5 rounded"
                        >
                          {secureFloat(r.matrah_20).toFixed(2)}
                        </div>
                      )}
                    </td>

                    {/* KDV %20 */}
                    <td className="py-1 px-2 border-r border-slate-200 text-right text-slate-500">
                      {editingCell?.id === r.id && editingCell?.field === "kdv_20" ? (
                        <input
                          type="number"
                          step="0.01"
                          className="w-full border border-slate-300 bg-white rounded px-1 py-0.5 text-[11px] text-right outline-none"
                          value={r.kdv_20 || ""}
                          onChange={(e) =>
                            onUpdateRecord(r.id, { kdv_20: secureFloat(e.target.value) })
                          }
                          onBlur={() => setEditingCell(null)}
                          autoFocus
                        />
                      ) : (
                        <div
                          onClick={() => setEditingCell({ id: r.id, field: "kdv_20" })}
                          className="cursor-pointer hover:bg-slate-200 px-1 py-0.5 rounded flex items-center justify-end gap-1"
                        >
                          <span>{secureFloat(r.kdv_20).toFixed(2)}</span>
                          {secureFloat(r.matrah_20) > 0 && secureFloat(r.kdv_20) === 0 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTaxAutofill(r.id, r, 20);
                              }}
                              className="text-[9px] bg-blue-50 hover:bg-blue-100 text-blue-600 px-1 py-0.1 rounded border border-blue-200 cursor-pointer font-sans"
                            >
                              %20
                            </button>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Toplam */}
                    <td className="py-1 px-2 border-r border-slate-200 text-right font-bold text-slate-900">
                      {editingCell?.id === r.id && editingCell?.field === "toplam" ? (
                        <input
                          type="number"
                          step="0.01"
                          className="w-full border border-slate-300 bg-white rounded px-1 py-0.5 text-[11px] text-right font-bold outline-none"
                          value={r.toplam || ""}
                          onChange={(e) =>
                            onUpdateRecord(r.id, { toplam: secureFloat(e.target.value) })
                          }
                          onBlur={() => setEditingCell(null)}
                          autoFocus
                        />
                      ) : (
                        <div
                          onClick={() => setEditingCell({ id: r.id, field: "toplam" })}
                          className="cursor-pointer hover:bg-slate-200 px-1 py-0.5 rounded"
                        >
                          {secureFloat(r.toplam).toFixed(2)}
                        </div>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-1 px-2 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {isMismatched && (
                          <button
                            onClick={() => handleSmartBalance(r.id, r)}
                            className="bg-amber-100 hover:bg-amber-200 text-amber-800 p-1 rounded transition-all flex items-center justify-center cursor-pointer"
                            title="Auto-Dengele (Top = Matrah+KDV)"
                          >
                            <Sparkles className="w-3 h-3 text-amber-700" />
                          </button>
                        )}
                        <button
                          onClick={() => onDeleteRecord(r.id)}
                          className="text-slate-400 hover:text-rose-600 p-1 rounded transition-all flex items-center justify-center cursor-pointer"
                          title="Sil"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
