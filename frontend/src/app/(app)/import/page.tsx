"use client";

import { CircleCheck, FileUp, Sparkles, Upload } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { useAICategorize } from "@/components/ai/ai-hooks";
import { PageHeader } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Badge } from "@/components/ui/misc";
import { Switch } from "@/components/ui/switch";
import { useAIStatus, useFinanceMutation, useWallets } from "@/hooks/use-api";
import { api, errorMessage } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import type { CsvImportResult, CsvMapping, CsvPreview } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX_BYTES = 2 * 1024 * 1024;

export default function ImportPage() {
  const wallets = useWallets();
  const ai = useAIStatus();
  const categorize = useAICategorize();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [mapping, setMapping] = useState<CsvMapping | null>(null);
  const [walletId, setWalletId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CsvImportResult | null>(null);
  const [dragging, setDragging] = useState(false);

  const loadPreview = async (f: File, m?: CsvMapping | null) => {
    setLoading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", f);
      if (m) form.append("mapping", JSON.stringify(m));
      const data = await api<CsvPreview>("imports/csv/preview", { method: "POST", body: form });
      setPreview(data);
      setMapping(data.mapping ?? { date: data.headers[0], amount: data.headers[1] ?? null, description: null, invert_sign: false });
    } catch (e) {
      setError(errorMessage(e));
      setPreview(null);
    } finally {
      setLoading(false);
    }
  };

  const pick = (f: File | undefined) => {
    if (!f) return;
    setResult(null);
    if (!/\.(csv|txt)$/i.test(f.name)) return setError("Нужен файл .csv — выгрузка операций из интернет-банка.");
    if (f.size > MAX_BYTES) return setError("Файл больше 2 МБ. Разбейте выписку на несколько периодов.");
    setFile(f);
    void loadPreview(f);
  };

  const commit = useFinanceMutation(
    async () => {
      const form = new FormData();
      form.append("file", file!);
      form.append("wallet_id", walletId);
      form.append("mapping", JSON.stringify(mapping));
      return api<CsvImportResult>("imports/csv/commit", { method: "POST", body: form });
    },
    { success: (r) => `Импортировано операций: ${r.imported}`, error: "Импорт не выполнен" },
  );

  const setColumn = (key: keyof CsvMapping, value: string) => setMapping((m) => (m ? { ...m, [key]: value || null } : m));
  const validRows = preview?.rows.filter((r) => !r.error).length ?? 0;
  const mode = mapping?.amount ? "single" : "split";
  const selectedWallet = wallets.data?.find((w) => w.id === walletId);

  return (
    <>
      <PageHeader title="Импорт банковской выписки" description="Загрузите CSV из интернет-банка. Повторная загрузка того же файла не создаст дубликатов." />
      <div className="grid grid-cols-1 *:min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid content-start gap-4">
          <Card>
            <CardContent className="pt-5">
              <div
                role="button"
                tabIndex={0}
                onClick={() => inputRef.current?.click()}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  pick(e.dataTransfer.files[0]);
                }}
                className={cn(
                  "flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors hover:bg-muted/50",
                  dragging && "border-primary bg-accent/60",
                )}
                aria-label="Выбрать CSV-файл"
              >
                <span className="grid size-12 place-items-center rounded-2xl bg-accent text-accent-foreground">
                  <FileUp className="size-5" aria-hidden />
                </span>
                {file ? (
                  <p className="text-sm">
                    <span className="font-medium">{file.name}</span>
                    <span className="text-muted-foreground"> — {(file.size / 1024).toFixed(1)} КБ. Нажмите, чтобы выбрать другой.</span>
                  </p>
                ) : (
                  <>
                    <p className="font-medium">Перетащите CSV сюда или нажмите, чтобы выбрать</p>
                    <p className="text-sm text-muted-foreground">UTF-8 или Windows-1251, разделитель «;», «,» или табуляция, до 2 МБ</p>
                  </>
                )}
                <input ref={inputRef} type="file" accept=".csv,text/csv,.txt" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
              </div>
              {error && (
                <p role="alert" className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}
            </CardContent>
          </Card>

          {preview && mapping && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Предпросмотр</CardTitle>
                  <CardDescription>
                    Строк в файле: {preview.total_rows}. Показаны первые {preview.rows.length}; распознано {validRows}.
                  </CardDescription>
                </div>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="border-y text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2 font-medium">Строка</th>
                      <th className="py-2 font-medium">Дата</th>
                      <th className="py-2 font-medium">Описание</th>
                      <th className="px-5 py-2 text-right font-medium">Сумма</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.slice(0, 12).map((r) => (
                      <tr key={r.line} className={cn("border-b last:border-0", r.error && "bg-destructive/5")}>
                        <td className="px-5 py-2 text-muted-foreground tabular-nums">{r.line}</td>
                        <td className="py-2 whitespace-nowrap">{r.date ? formatDate(r.date, true) : "—"}</td>
                        <td className="max-w-[18rem] truncate py-2">{r.error ? <span className="text-destructive">{r.error}</span> : r.description || "—"}</td>
                        <td className={cn("px-5 py-2 text-right tabular-nums whitespace-nowrap", r.kind === "income" && "text-income")}>
                          {r.amount !== null && r.kind ? formatMoney(r.kind === "income" ? r.amount : -r.amount, selectedWallet?.currency ?? "UZS", { signed: true }) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>

        <div className="grid content-start gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Настройка импорта</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              {!preview || !mapping ? (
                <p className="text-sm text-muted-foreground">{loading ? "Читаем файл…" : "Колонки определятся автоматически после загрузки файла."}</p>
              ) : (
                <>
                  <Field label="Колонка даты" htmlFor="m-date">
                    <NativeSelect id="m-date" value={mapping.date} onChange={(e) => setColumn("date", e.target.value)}>
                      {preview.headers.map((h) => (
                        <option key={h}>{h}</option>
                      ))}
                    </NativeSelect>
                  </Field>
                  <Field label="Колонка описания" htmlFor="m-desc">
                    <NativeSelect id="m-desc" value={mapping.description ?? ""} onChange={(e) => setColumn("description", e.target.value)}>
                      <option value="">Нет</option>
                      {preview.headers.map((h) => (
                        <option key={h}>{h}</option>
                      ))}
                    </NativeSelect>
                  </Field>
                  <Field label="Как указана сумма" htmlFor="m-mode">
                    <NativeSelect
                      id="m-mode"
                      value={mode}
                      onChange={(e) =>
                        setMapping((m) =>
                          m && (e.target.value === "single" ? { ...m, amount: preview.headers[0], debit: null, credit: null } : { ...m, amount: null, debit: preview.headers[0], credit: preview.headers[0] }),
                        )
                      }
                    >
                      <option value="single">Одна колонка, расход со знаком минус</option>
                      <option value="split">Две колонки: расход и приход</option>
                    </NativeSelect>
                  </Field>
                  {mode === "single" ? (
                    <Field label="Колонка суммы" htmlFor="m-amount">
                      <NativeSelect id="m-amount" value={mapping.amount ?? ""} onChange={(e) => setColumn("amount", e.target.value)}>
                        {preview.headers.map((h) => (
                          <option key={h}>{h}</option>
                        ))}
                      </NativeSelect>
                    </Field>
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Расход" htmlFor="m-debit">
                        <NativeSelect id="m-debit" value={mapping.debit ?? ""} onChange={(e) => setColumn("debit", e.target.value)}>
                          {preview.headers.map((h) => (
                            <option key={h}>{h}</option>
                          ))}
                        </NativeSelect>
                      </Field>
                      <Field label="Приход" htmlFor="m-credit">
                        <NativeSelect id="m-credit" value={mapping.credit ?? ""} onChange={(e) => setColumn("credit", e.target.value)}>
                          {preview.headers.map((h) => (
                            <option key={h}>{h}</option>
                          ))}
                        </NativeSelect>
                      </Field>
                    </div>
                  )}
                  <label className="flex items-center gap-3 text-sm">
                    <Switch checked={mapping.invert_sign} onCheckedChange={(v) => setMapping((m) => (m ? { ...m, invert_sign: v } : m))} />
                    Поменять знак (если расходы в файле положительные)
                  </label>
                  <Button variant="outline" size="sm" loading={loading} onClick={() => file && loadPreview(file, mapping)}>
                    Обновить предпросмотр
                  </Button>
                  <Field label="В какой кошелёк" htmlFor="m-wallet" hint="Суммы считаются в валюте кошелька">
                    <NativeSelect id="m-wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                      <option value="">Выберите…</option>
                      {wallets.data?.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} · {w.currency}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                  <Button
                    disabled={!walletId || validRows === 0}
                    loading={commit.isPending}
                    onClick={() =>
                      commit.mutate(undefined, {
                        onSuccess: (r) => {
                          setResult(r);
                          if (r.errors) toast.warning(`Пропущено строк с ошибками: ${r.errors}`);
                        },
                      })
                    }
                  >
                    <Upload /> Импортировать
                  </Button>
                </>
              )}
            </CardContent>
          </Card>

          {result && (
            <Card role="status">
              <CardContent className="grid gap-3 pt-5">
                <p className="flex items-center gap-2 font-medium">
                  <CircleCheck className="size-5 text-income" aria-hidden /> Импорт завершён
                </p>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="income">Добавлено {result.imported}</Badge>
                  <Badge variant="muted">Дубликатов {result.duplicates}</Badge>
                  {result.errors > 0 && <Badge variant="warning">Ошибок {result.errors}</Badge>}
                  <Badge variant="default">Категория по истории {result.auto_categorized}</Badge>
                </div>
                {ai.data?.enabled && result.imported > result.auto_categorized && (
                  <Button variant="outline" loading={categorize.isPending} onClick={() => categorize.mutate(result.transaction_ids.slice(0, 100))}>
                    <Sparkles /> Распределить остальные с ИИ
                  </Button>
                )}
                <Button asChild variant="ghost">
                  <Link href="/transactions">Открыть операции</Link>
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
