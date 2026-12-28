"use client";

import { Download, FileSpreadsheet, Printer, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { isAINotConfigured, useAIReport } from "@/components/ai/ai-hooks";
import { AINotConfigured, AIThinking } from "@/components/ai/ai-states";
import { Markdown } from "@/components/ai/markdown";
import { useMonth } from "@/components/shared/month-context";
import { PageHeader } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/misc";
import { useAIReports, useAIStatus, useByCategory, useMe, useSummary, useWallets } from "@/hooks/use-api";
import { download, errorMessage } from "@/lib/api";
import { formatMoney, formatPercent, monthLabel } from "@/lib/format";
import { monthRange } from "@/lib/month";

export default function ReportsPage() {
  const { month } = useMonth();
  const me = useMe();
  const currency = me.data?.base_currency ?? "UZS";
  const wallets = useWallets(true);
  const summary = useSummary(month);
  const categories = useByCategory(month);
  const ai = useAIStatus();
  const saved = useAIReports("monthly_report");
  const report = useAIReport();
  const range = monthRange(month);
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [walletId, setWalletId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const existing = saved.data?.find((r) => r.period === month);
  const shown = report.data?.period === month ? report.data : existing;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
      toast.success("Файл скачан");
    } catch (e) {
      toast.error("Не удалось скачать файл", { description: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const s = summary.data;
  return (
    <>
      <PageHeader title="Отчёты и экспорт" description="CSV открывается в Excel и Google Таблицах. Печатная версия сохраняется в PDF через диалог печати." />
      <div className="grid grid-cols-1 *:min-w-0 gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="no-print grid content-start gap-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Операции в CSV</CardTitle>
                <CardDescription>Все поля, суммы в валюте кошелька и в {currency}</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="С" htmlFor="ex-from">
                  <Input id="ex-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
                </Field>
                <Field label="По" htmlFor="ex-to">
                  <Input id="ex-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
                </Field>
              </div>
              <Field label="Кошелёк" htmlFor="ex-wallet">
                <NativeSelect id="ex-wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                  <option value="">Все кошельки</option>
                  {wallets.data?.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Button
                disabled={!from || !to || from > to}
                loading={busy === "tx"}
                onClick={() => run("tx", () => download("reports/transactions.csv", { date_from: from, date_to: to, wallet_id: walletId }, "transactions.csv"))}
              >
                <Download /> Скачать операции
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Сводка за месяц</CardTitle>
                <CardDescription>{monthLabel(month)}: итоги, категории, бюджеты</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid gap-2">
              <Button variant="outline" loading={busy === "m"} onClick={() => run("m", () => download("reports/monthly.csv", { month }, `report_${month}.csv`))}>
                <FileSpreadsheet /> Скачать CSV
              </Button>
              <Button variant="outline" onClick={() => window.print()}>
                <Printer /> Печать или PDF
              </Button>
            </CardContent>
          </Card>
        </div>

        <Card className={report.isPending ? "border-beam print:border-0" : "print:border-0"}>
          <CardHeader>
            <div>
              <CardTitle className="text-lg">Отчёт за {monthLabel(month).toLowerCase()}</CardTitle>
              <CardDescription>
                {me.data?.name}
                {me.data?.is_demo && ", демо-данные"}. Валюта отчёта: {currency}.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-6">
            {!s ? (
              <Skeleton className="h-24" />
            ) : (
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  ["Доходы", formatMoney(s.income, currency)],
                  ["Расходы", formatMoney(s.expense, currency)],
                  ["Итог месяца", formatMoney(s.net, currency, { signed: true })],
                  ["Норма сбережений", formatPercent(s.savings_rate)],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-muted-foreground">{k}</dt>
                    <dd className="mt-1 font-semibold tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
            {!!s?.approximate_count && (
              <p className="text-sm text-muted-foreground">
                Операций, пересчитанных по приблизительному курсу: {s.approximate_count}. Настоящий курс на их даты неизвестен; его можно указать в настройках.
              </p>
            )}
            {categories.data && categories.data.length > 0 && (
              <table className="w-full text-sm">
                <caption className="mb-2 text-left text-sm font-medium">Расходы по категориям</caption>
                <tbody>
                  {categories.data.map((c) => (
                    <tr key={c.category_id ?? "none"} className="border-b last:border-0">
                      <td className="py-1.5">{c.name}</td>
                      <td className="py-1.5 text-right text-muted-foreground tabular-nums">{formatPercent(c.share, 1)}</td>
                      <td className="py-1.5 text-right tabular-nums">{formatMoney(c.total, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <section className="grid gap-3 border-t pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Комментарий ИИ</h2>
                {ai.data?.enabled && (
                  <Button size="sm" variant="outline" className="no-print" loading={report.isPending} onClick={() => report.mutate({ task: "monthly-report", body: { month } })}>
                    <Sparkles /> {shown ? "Сформировать заново" : "Сформировать отчёт"}
                  </Button>
                )}
              </div>
              {ai.data && !ai.data.enabled ? (
                <AINotConfigured compact />
              ) : report.isPending ? (
                <AIThinking label="ИИ готовит ежемесячный отчёт…" />
              ) : report.isError && isAINotConfigured(report.error) ? (
                <AINotConfigured />
              ) : shown ? (
                <Markdown>{shown.content}</Markdown>
              ) : (
                <p className="text-sm text-muted-foreground">Отчёт ИИ за этот месяц ещё не сформирован.</p>
              )}
            </section>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
