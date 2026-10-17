import { databases } from "@/handlers/appwrite";
import { useState, useEffect } from "react";
import TheoryQuestion from "@/components/formsubmit/questionTemplate/theory.json";
import PracticalQuestion from "@/components/formsubmit/questionTemplate/practical.json";
import AvgFeedback from "./AvgFeedback";
import { Query } from "appwrite";

// shadcn/ui table imports
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import TeacherWiseReport from "./TeacherWiseReport";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { toast } from "sonner";

type FacultyFeedback = {
  facultyName: string;
  subject: string;
  averageFeedback: number;
  className?: string;
  questionRatings: number[];
};

type FormSummaryProps = {
  id: string;
  type: string;
  formName?: string;
  branch?: string;
};

const FormSummary = ({ id, type, formName = "", branch = "" }: FormSummaryProps) => {
  const [noEntry, setNoEntry] = useState(false);
  const [facultyFeedback, setFacultyFeedback] = useState<FacultyFeedback[]>([]);
  const questions =
    type === "Theory"
      ? Object.values(TheoryQuestion)
      : Object.values(PracticalQuestion);

  useEffect(() => {
    const fetchReport = async () => {
      try {
        const reportData = await databases.getRow({
          databaseId: import.meta.env.VITE_DATABASE_ID,
          tableId: "report",
          rowId: id,
          queries: [Query.select(["report", "TotalSubmissions"])],
        });

        if (reportData.TotalSubmissions === 0) {
          setNoEntry(true);
          return;
        }

        const existingReport = reportData;

        const parsedReport: Record<string, number[]> = JSON.parse(
          existingReport.report || "{}",
        );
        const totalSubmissions = existingReport.TotalSubmissions;

        const dynamicFacultyFeedback: FacultyFeedback[] = Object.keys(
          parsedReport,
        ).map((facultyKey) => {
          const ratings = parsedReport[facultyKey].map(
            (val) => val / totalSubmissions,
          );
          const sum = ratings.reduce((acc, val) => acc + val, 0);
          const avg = sum / ratings.length;
          const [facultyName, subject] = facultyKey.split(" - ");

          // Extract subject name without code

          return {
            facultyName,
            subject, // Extract subject name without code
            questionRatings: ratings,
            averageFeedback: avg * 20,
            className: "Your Class Here",
          };
        });

        setFacultyFeedback(dynamicFacultyFeedback);
      } catch (error) {
        console.error("Error fetching report:", error);
      }
    };

    fetchReport();
  }, [id, type]);

  const handleExport = async () => {
    const t = toast.loading("Preparing Excel file...");
    try {
      await exportToExcel();
      toast.success("Excel file downloaded", { id: t });
    } catch (error) {
      console.error("Excel export failed:", error);
      toast.error("Excel export failed. Please try again.", { id: t });
    }
  };

  const exportToExcel = async () => {
    const xl = await import("wasm-xlsxwriter/web");
    await xl.default();
    const wb = new xl.Workbook();

    const bold = new xl.Format().setBold();
    const title = new xl.Format().setBold().setFontSize(13);
    const big = new xl.Format().setBold().setFontSize(14);
    const head = new xl.Format()
      .setBold()
      .setAlign(xl.FormatAlign.Center)
      .setTextWrap()
      .setBorderBottom(xl.FormatBorder.Thin);
    const wrap = new xl.Format().setTextWrap().setAlign(xl.FormatAlign.Top);
    const num = new xl.Format().setNumFormat("0.00");
    const numBold = new xl.Format().setNumFormat("0.00").setBold();

    const round = (n: number, d = 2) => Number(n.toFixed(d));
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

    const usedNames = new Set<string>();
    const sheetName = (raw: string) => {
      const base =
        raw.replace(/[\\/?*[\]:']/g, "").trim().slice(0, 28) || "Sheet";
      let name = base;
      for (let i = 2; usedNames.has(name.toLowerCase()); i++)
        name = `${base} ${i}`;
      usedNames.add(name.toLowerCase());
      return name;
    };

    // Build one sheet at a time; returns the sheet name and the next free row.
    const startSheet = (
      ws: import("wasm-xlsxwriter/web").Worksheet,
      name: string,
      heading: string,
      widths: number[],
    ) => {
      const finalName = sheetName(name);
      ws.setName(finalName);
      widths.forEach((w, i) => ws.setColumnWidth(i, w));
      ws.writeStringWithFormat(0, 0, formName, big);
      ws.writeStringWithFormat(
        1,
        0,
        type === "Theory" ? "THEORY REPORT" : "PRACTICAL REPORT",
        bold,
      );
      ws.writeStringWithFormat(2, 0, branch.toUpperCase(), bold);
      ws.writeStringWithFormat(4, 0, heading, title);
      return finalName;
    };
    const headerRow = (
      ws: import("wasm-xlsxwriter/web").Worksheet,
      row: number,
      cells: string[],
    ) => cells.forEach((c, i) => ws.writeStringWithFormat(row, i, c, head));

    const makeChart = (
      chartTitle: string,
      sheet: string,
      firstRow: number,
      lastRow: number,
      catCol: number,
      valCol: number,
      max: number,
    ) => {
      const series = new xl.ChartSeries()
        .setCategories(
          xl.ChartRange.newFromRange(sheet, firstRow, catCol, lastRow, catCol),
        )
        .setValues(
          xl.ChartRange.newFromRange(sheet, firstRow, valCol, lastRow, valCol),
        )
        .setDataLabel(new xl.ChartDataLabel().showValue());
      const chart = xl.Chart.newColumn().pushSeries(series);
      chart.title().setName(chartTitle);
      chart.legend().setHidden();
      chart.yAxis().setMin(0).setMax(max);
      chart.setWidth(720).setHeight(360);
      return chart;
    };

    // 1. Summary
    {
      const ws = wb.addWorksheet();
      startSheet(ws, "Summary", "Summary", [28, 40]);
      headerRow(ws, 5, [
        "Name of Faculty",
        "Subject",
        ...questions.map((_, i) => `Q${i + 1}`),
        "Total Avg",
        "Avg Feedback (%)",
      ]);
      for (let c = 2; c < questions.length + 4; c++) ws.setColumnWidth(c, 10);
      facultyFeedback.forEach((f, i) => {
        const r = 6 + i;
        const totalAvg = mean(f.questionRatings);
        ws.writeString(r, 0, f.facultyName);
        ws.writeString(r, 1, f.subject);
        f.questionRatings.forEach((q, qi) =>
          ws.writeNumberWithFormat(r, 2 + qi, round(q), num),
        );
        ws.writeNumberWithFormat(r, 2 + questions.length, round(totalAvg), num);
        ws.writeNumber(r, 3 + questions.length, round((totalAvg / 5) * 100, 1));
      });
    }

    // 2. Faculty Feedback Table + chart
    {
      const ws = wb.addWorksheet();
      const name = startSheet(ws, "Faculty Feedback", "Faculty Feedback Table", [
        28, 40, 18,
      ]);
      headerRow(ws, 5, ["Faculty", "Subject", "Average Feedback"]);
      facultyFeedback.forEach((f, i) => {
        ws.writeString(6 + i, 0, f.facultyName);
        ws.writeString(6 + i, 1, f.subject.split("(")[0].trim());
        ws.writeNumberWithFormat(6 + i, 2, round(f.averageFeedback), num);
      });
      const last = 5 + facultyFeedback.length;
      ws.insertChart(
        last + 2,
        0,
        makeChart("Faculty Feedback in Percentage", name, 6, last, 1, 2, 100),
      );
    }

    // 3. One sheet per teacher: table + chart
    facultyFeedback.forEach((f) => {
      const ws = wb.addWorksheet();
      const name = startSheet(
        ws,
        `${f.facultyName} - ${f.subject.split("(")[0]}`,
        `${f.facultyName} – ${f.subject}`,
        [8, 90, 10],
      );
      headerRow(ws, 5, ["No", "Question", "Rating"]);
      f.questionRatings.forEach((r, i) => {
        ws.writeString(6 + i, 0, `Q${i + 1}`);
        ws.writeStringWithFormat(6 + i, 1, questions[i], wrap);
        ws.writeNumberWithFormat(6 + i, 2, round(r), num);
      });
      const last = 5 + f.questionRatings.length;
      const avg = mean(f.questionRatings);
      ws.writeStringWithFormat(last + 1, 1, "Average Rating", bold);
      ws.writeNumberWithFormat(last + 1, 2, round(avg), numBold);
      ws.writeStringWithFormat(last + 2, 1, "AVG FEEDBACK (%)", bold);
      ws.writeNumberWithFormat(last + 2, 2, round(avg * 20), numBold);
      ws.insertChart(
        last + 4,
        1,
        makeChart("Question-wise Rating Chart", name, 6, last, 0, 2, 5),
      );
    });

    const buffer = wb.saveToBufferSync();
    const url = URL.createObjectURL(
      new Blob([buffer as BlobPart], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download =
      `${formName} ${branch} ${type} report`.trim().replace(/[^\w-]+/g, "_") +
      ".xlsx";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (noEntry) {
    return (
      <div className="text-center mt-6 font-medium text-red-500">
        No feedback submitted yet.
      </div>
    );
  }

  return (
    <>
      <style>
        {`
          @media print {
            body {
              margin: 10mm;
              font-size: 9px;
              zoom: 0.85;
            }

            .print-container {
              page-break-inside: avoid;
              break-inside: avoid;
            }

            table {
              border-collapse: collapse;
              width: 100%;
              table-layout: fixed;
            }

            th, td {
              border: 1px solid #000 !important;
              padding: 4px !important;
              text-align: center;
              font-size: 9px !important;
              word-break: break-word;
            }

            th {
              
            }

            tr {
              page-break-inside: avoid;
            }

            .rotate-header {
              writing-mode: vertical-rl;
              transform: rotate(180deg);
              white-space: nowrap;
              vertical-align: middle;
              font-size: 9px !important;
              width: 24px;
              height: auto;
            }

            .name-header {
              width: 112px;
            }

            .subject-header {
              width: 36px;
            }

            canvas {
              max-width: 100% !important;
              height: auto !important;
            }
          }
            .rotate-header {
              writing-mode: vertical-rl;
              transform: rotate(180deg);
              white-space: nowrap;
              vertical-align: middle;
              font-size: 9px !important;
              width: 18px;
              height: auto;
            }

            .name-header {
              width: 112px;
            }

            .subject-header {
              width: 72px;
            }
        `}
      </style>

      <div className="print-container mt-6">
        <h2
          className="text-2xl text-primary font-bold mb-4 text-center
        "
        >
          Summary
        </h2>
        <div className="flex justify-end w-3/4 mx-auto print:hidden">
          <Button
            variant="outline"
            onClick={handleExport}
            disabled={facultyFeedback.length === 0}
          >
            <Download className="w-4 h-4 mr-2" />
            Export Excel
          </Button>
        </div>
        <Table className="table-auto border-border rounded-md shadow-sm overflow-hidden w-3/4 my-4 mx-auto">
          <TableHeader>
            <TableRow className="">
              <TableHead className="name-header border border-gray-300 px-2 py-1 text-center font-semibold">
                Name of Faculty
              </TableHead>
              <TableHead className="subject-header border border-gray-300 px-2 py-1 text-center font-semibold">
                Subject
              </TableHead>
              {questions.map((q, idx) => (
                <TableHead
                  key={idx}
                  className="rotate-header border border-gray-300 px-2 py-1 text-center font-semibold text-xl"
                >
                  {q}
                </TableHead>
              ))}
              <TableHead className="rotate-header border border-gray-300 px-2 py-1 text-center font-semibold">
                Total Avg
              </TableHead>
              <TableHead className="rotate-header border border-gray-300 px-2 py-1 text-center font-semibold">
                Avg Feedback (%)
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {facultyFeedback.map((f, idx) => {
              const totalAvg =
                f.questionRatings.reduce((acc, val) => acc + val, 0) /
                f.questionRatings.length;
              return (
                <TableRow
                  key={idx}
                  className="border border-gray-200 hover:bg-gray-50"
                >
                  <TableCell className="border border-gray-300 px-2 py-1 text-center">
                    {f.facultyName}
                  </TableCell>
                  <TableCell className="border border-gray-300 px-2 py-1 text-center">
                    {f.subject}
                  </TableCell>
                  {f.questionRatings.map((rating, qIdx) => (
                    <TableCell
                      key={qIdx}
                      className="border border-gray-300 px-2 py-1 text-center"
                    >
                      {rating.toFixed(2)}
                    </TableCell>
                  ))}
                  <TableCell className="border border-gray-300 px-2 py-1 text-center">
                    {totalAvg.toFixed(2)}
                  </TableCell>
                  <TableCell className="border border-gray-300 px-2 py-1 text-center">
                    {((totalAvg / 5) * 100).toFixed(1)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {facultyFeedback.length > 0 && (
        <div className="print-container mt-6">
          <AvgFeedback data={facultyFeedback} />
          {facultyFeedback.length > 0 && (
            <div className="print-container">
              {facultyFeedback.map((f, idx) => (
                <TeacherWiseReport
                  key={idx}
                  teacherName={f.facultyName}
                  subject={f.subject}
                  questions={questions}
                  ratings={f.questionRatings}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
};

export default FormSummary;
