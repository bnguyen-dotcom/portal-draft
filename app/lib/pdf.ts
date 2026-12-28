import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont } from "pdf-lib";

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
  const fit = (text: string, font: PDFFont, fontSize: number, width: number) => {
    let result = clean(text);
    if (font.widthOfTextAtSize(result, fontSize) <= width) return result;
    while (
      result &&
      font.widthOfTextAtSize(`${result}…`, fontSize) > width
    ) {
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
  const write = (text: string, fontSize: number, font = regular, color = black) => {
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

  write(title, 15, bold);
  for (const line of subtitle) write(line, 9.5, regular, gray);
  y -= 8;

  return {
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
    /** Adds a table, repeating the header on every page. */
    table(columns: Column[], rows: (string | number)[][], totalRow = false) {
      const tableWidth = columns.reduce((sum, column) => sum + column.width, 0);
      const drawRow = (cells: (string | number)[], font: PDFFont) => {
        y -= ROW_HEIGHT;
        let x = MARGIN;
        columns.forEach((column, index) => {
          const text = fit(String(cells[index]), font, FONT_SIZE, column.width - 4);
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
        page.drawText(label, { x, y: y - 11, size: 8, font: regular, color: gray });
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
