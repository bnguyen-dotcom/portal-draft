import {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
} from "pdf-lib";
import type { Drawing, Ink } from "../dashboard/reports/shapes";

export type Column = {
  label: string;
  width: number;
  align?: "left" | "right" | "center";
};

const MARGIN = 36;
const FONT_SIZE = 8.5;
const ROW_HEIGHT = 13;
const black = rgb(0, 0, 0);
const gray = rgb(0.4, 0.4, 0.4);
const light = rgb(0.93, 0.93, 0.94);

/** Colors for charts on paper: the ones for light pages in reports/chart.tsx. */
const inks: Record<string, string> = {
  text: "191919",
  muted: "666666",
  grid: "e7e7e7",
  blank: "f4f4f5",
  forecast: "a1a1aa",
  white: "ffffff",
  black: "191919",
  s0: "257de0",
  s1: "f47230",
  s2: "00b894",
  s3: "f2a600",
  s4: "ee7fac",
  s5: "008a17",
  s6: "6a4ce2",
  s7: "ec4647",
  q0: "cce3fd",
  q1: "b6d5f8",
  q2: "9dc8f7",
  q3: "84b9f3",
  q4: "6aabf1",
  q5: "338ced",
  q6: "2370cd",
  q7: "1757ac",
  q8: "0e3d7e",
  d0: "dc3c3d",
  d1: "f3aaa8",
  d2: "84b9f3",
  d3: "1b64be",
  dt0: "ffffff",
  dt1: "191919",
  dt2: "191919",
  dt3: "ffffff",
};
function inkColor(ink: Ink) {
  const hex = inks[ink] ?? (/^t[5-8]$/.test(ink) ? inks.white : inks.text);
  const [r, g, b] = [0, 2, 4].map(
    (start) => parseInt(hex.slice(start, start + 2), 16) / 255,
  );
  return rgb(r, g, b);
}

/** Builds a letter-size PDF from headings, text and tables. */
export async function createPdf({
  title,
  subtitle,
  footer,
  landscape = false,
  watermark,
}: {
  title: string;
  subtitle: string[];
  footer: string;
  landscape?: boolean;
  /** A word printed large and faint across every page. */
  watermark?: string;
}) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const size: [number, number] = landscape ? [792, 612] : [612, 792];
  const supported = new Set(regular.getCharacterSet());

  // The built-in fonts only have Western letters. Others lose their accents
  // where possible, so "Nguyễn" prints as "Nguyen".
  const clean = (text: string) =>
    [...text.normalize("NFC")]
      .map((char) => {
        if (supported.has(char.codePointAt(0)!)) return char;
        const plain = char === "đ" ? "d" : char === "Đ" ? "D" : char;
        const base = plain.normalize("NFD")[0];
        return supported.has(base.codePointAt(0)!) ? base : "?";
      })
      .join("");
  const fit = (
    text: string,
    font: PDFFont,
    fontSize: number,
    width: number,
  ) => {
    let result = clean(text);
    if (font.widthOfTextAtSize(result, fontSize) <= width) return result;
    while (result && font.widthOfTextAtSize(`${result}…`, fontSize) > width) {
      result = result.slice(0, -1);
    }
    return `${result}…`;
  };

  let page = pdf.addPage(size);
  let y = size[1] - MARGIN;
  const addPage = () => {
    page = pdf.addPage(size);
    y = size[1] - MARGIN;
  };
  const ensure = (height: number) => {
    if (y - height < MARGIN + 16) addPage();
  };
  const write = (
    text: string,
    fontSize: number,
    font = regular,
    color = black,
  ) => {
    ensure(fontSize + 5);
    y -= fontSize + 5;
    page.drawText(fit(text, font, fontSize, size[0] - 2 * MARGIN), {
      x: MARGIN,
      y,
      size: fontSize,
      font,
      color,
    });
  };

  const writeTitle = (text: string, lines: string[]) => {
    write(text, 15, bold);
    for (const line of lines) write(line, 9.5, regular, gray);
    y -= 8;
  };
  writeTitle(title, subtitle);

  return {
    /** Starts another document on a new page, with its own title. */
    next(text: string, lines: string[]) {
      addPage();
      writeTitle(text, lines);
    },
    heading(text: string) {
      ensure(60);
      y -= 8;
      write(text, 11, bold);
      y -= 3;
    },
    /** Adds a paragraph, wrapped to the page. */
    paragraph(text: string) {
      let line = "";
      for (const word of clean(text).split(" ")) {
        const longer = line ? `${line} ${word}` : word;
        if (regular.widthOfTextAtSize(longer, 9) > size[0] - 2 * MARGIN) {
          write(line, 9);
          line = word;
        } else line = longer;
      }
      if (line) write(line, 9);
      y -= 4;
    },
    /** Adds a chart from reports/shapes.ts, shrunk to fit the page. */
    chart({ width, height, shapes, legend }: Drawing) {
      const room = size[1] - 2 * MARGIN - 110;
      const scale = Math.min(1, (size[0] - 2 * MARGIN) / width, room / height);
      ensure(height * scale + (legend.length > 0 ? 24 : 6));
      if (legend.length > 0) {
        let x = MARGIN;
        y -= 14;
        for (const { label, ink } of legend) {
          const text = fit(label, regular, 8, 150);
          page.drawRectangle({
            x,
            y,
            width: 8,
            height: 8,
            color: inkColor(ink),
          });
          page.drawText(text, { x: x + 12, y: y + 1, size: 8, font: regular });
          x += 28 + regular.widthOfTextAtSize(text, 8);
        }
        y -= 8;
      }
      const top = y;
      const px = (x: number) => MARGIN + x * scale;
      const py = (down: number) => top - down * scale;
      for (const shape of shapes) {
        switch (shape.type) {
          case "rect":
            if (shape.fill === "none") break;
            page.drawRectangle({
              x: px(shape.x),
              y: py(shape.y + shape.h),
              width: shape.w * scale,
              height: shape.h * scale,
              color: inkColor(shape.fill),
            });
            break;
          case "line":
            page.drawLine({
              start: { x: px(shape.x1), y: py(shape.y1) },
              end: { x: px(shape.x2), y: py(shape.y2) },
              thickness: shape.width * scale,
              color: inkColor(shape.stroke),
            });
            break;
          case "path":
            page.drawSvgPath(shape.d, {
              x: MARGIN,
              y: top,
              scale,
              color: shape.fill ? inkColor(shape.fill) : undefined,
              opacity: shape.opacity,
              borderColor: shape.stroke ? inkColor(shape.stroke) : undefined,
              borderWidth: shape.width,
              borderDashArray: shape.isDashed ? [5, 5] : undefined,
            });
            break;
          case "circle":
            if (shape.fill === "none") break;
            page.drawCircle({
              x: px(shape.x),
              y: py(shape.y),
              size: shape.r * scale,
              color: inkColor(shape.fill),
            });
            break;
          case "text": {
            const font = shape.isBold ? bold : regular;
            const fontSize = (shape.size ?? 12) * scale * 0.9;
            const text = clean(shape.text);
            const width = font.widthOfTextAtSize(text, fontSize);
            page.drawText(text, {
              x:
                px(shape.x) -
                (shape.anchor === "end"
                  ? width
                  : shape.anchor === "middle"
                    ? width / 2
                    : 0),
              y: py(shape.y),
              size: fontSize,
              font,
              color: inkColor(shape.ink),
            });
          }
        }
      }
      y = top - height * scale - 8;
    },
    /** Adds a table, repeating the header on every page. */
    table(columns: Column[], rows: (string | number)[][], totalRow = false) {
      const tableWidth = columns.reduce((sum, column) => sum + column.width, 0);
      const drawRow = (cells: (string | number)[], font: PDFFont) => {
        y -= ROW_HEIGHT;
        let x = MARGIN;
        columns.forEach((column, index) => {
          const text = fit(
            String(cells[index]),
            font,
            FONT_SIZE,
            column.width - 4,
          );
          const space =
            column.width - 4 - font.widthOfTextAtSize(text, FONT_SIZE);
          const offset =
            column.align === "right"
              ? space
              : column.align === "center"
                ? space / 2
                : 0;
          page.drawText(text, {
            x: x + 2 + offset,
            y: y + 3.5,
            size: FONT_SIZE,
            font,
            color: black,
          });
          x += column.width;
        });
      };
      const drawHeader = () => {
        page.drawRectangle({
          x: MARGIN,
          y: y - ROW_HEIGHT,
          width: tableWidth,
          height: ROW_HEIGHT,
          color: light,
        });
        drawRow(
          columns.map((column) => column.label),
          bold,
        );
      };
      ensure(ROW_HEIGHT * 3);
      drawHeader();
      rows.forEach((cells, index) => {
        if (y - ROW_HEIGHT < MARGIN + 16) {
          addPage();
          drawHeader();
        }
        const isTotal = totalRow && index === rows.length - 1;
        drawRow(cells, isTotal ? bold : regular);
        page.drawLine({
          start: { x: MARGIN, y },
          end: { x: MARGIN + tableWidth, y },
          thickness: 0.4,
          color: light,
        });
      });
      y -= 8;
    },
    /** Adds a statement with lines to sign, print a name and date. */
    signature(statement: string, role: string) {
      ensure(75);
      this.paragraph(statement);
      y -= 26;
      let x = MARGIN;
      for (const [label, width] of [
        [role, 210],
        ["Printed name", 170],
        ["Date", 100],
      ] as const) {
        page.drawLine({
          start: { x, y },
          end: { x: x + width, y },
          thickness: 0.7,
          color: black,
        });
        page.drawText(label, {
          x,
          y: y - 11,
          size: 8,
          font: regular,
          color: gray,
        });
        x += width + 20;
      }
      y -= 20;
    },
    async save() {
      const pages = pdf.getPages();
      pages.forEach((item, index) => {
        if (watermark) {
          const angle = Math.PI / 4;
          const half = bold.widthOfTextAtSize(watermark, 88) / 2;
          item.drawText(watermark, {
            x: size[0] / 2 - half * Math.cos(angle) + 22,
            y: size[1] / 2 - half * Math.sin(angle) - 22,
            size: 88,
            font: bold,
            color: gray,
            opacity: 0.13,
            rotate: degrees(45),
          });
        }
        item.drawText(clean(footer), {
          x: MARGIN,
          y: 22,
          size: 7.5,
          font: regular,
          color: gray,
        });
        const label = `Page ${index + 1} of ${pages.length}`;
        item.drawText(label, {
          x: size[0] - MARGIN - regular.widthOfTextAtSize(label, 7.5),
          y: 22,
          size: 7.5,
          font: regular,
          color: gray,
        });
      });
      return pdf.save();
    },
  };
}
